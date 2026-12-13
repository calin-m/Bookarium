import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePersonalCollectionsController } from './usePersonalCollectionsController';
import { DOWNLOADED_SHELF_ID, FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import type { CatalogBook } from '@/types/book.types';

const sampleBooks: CatalogBook[] = [
  {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: ['Fiction'],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 50000,
  },
  {
    id: 84,
    title: 'Frankenstein',
    authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
    translators: [],
    subjects: ['Gothic'],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 42000,
  },
];

describe('usePersonalCollectionsController', () => {
  beforeEach(() => {
    useBookshelfStore.setState({
      savedBooks: sampleBooks,
      favoriteBooks: [sampleBooks[0]],
      favoriteBookIds: [1342],
      activeBookshelfId: null,
      cloudBookshelves: [],
      cloudBookshelfItems: [],
    });
    useReaderStore.setState({ readingProgress: {} });
  });

  it('filters, sorts, paginates, and clears General and Favorites shelf collections', async () => {
    const removeAllOfflineBooks = vi.fn().mockResolvedValue(undefined);

    const { result, rerender } = renderHook(
      ({ activeView }) =>
        usePersonalCollectionsController({
          hasMounted: true,
          activeView,
          isMobile: false,
          isOffline: false,
          isBookOffline: (id) => id === 1342,
          offlineBooks: [sampleBooks[0]],
          bookshelfViewMode: 'shelf',
          catalogResults: sampleBooks,
          removeAllOfflineBooks,
        }),
      {
        initialProps: {
          activeView: 'bookshelf' as 'bookshelf' | 'notebook' | 'bookmarks' | 'catalog',
        },
      }
    );

    expect(result.current.isShelf).toBe(true);
    expect(result.current.isViewingGeneral).toBe(true);
    expect(result.current.collectionCount).toBe(2);
    expect(result.current.totalCollectionCount).toBe(4);
    expect(result.current.paginatedSavedBooks).toHaveLength(2);

    // Search filtering on bookshelf
    act(() => {
      result.current.setCollectionSearchQuery('Frankenstein');
    });
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([84]);

    // Toggle sort direction
    act(() => {
      result.current.setShelfSortBy('title_asc');
    });
    expect(result.current.shelfSortBase).toBe('title');
    expect(result.current.shelfSortDir).toBe('asc');

    act(() => {
      result.current.handleCollectionDirectionToggle();
    });
    expect(result.current.shelfSortDir).toBe('desc');

    // Switching to another top-level view resets collection search query
    rerender({ activeView: 'notebook' });
    expect(result.current.collectionSearchQuery).toBe('');
    rerender({ activeView: 'bookshelf' });

    // Switching active shelf to Favorites virtual shelf displays strict favorites and supports clearing
    act(() => {
      result.current.setActiveBookshelfId(FAVORITES_SHELF_ID);
    });
    expect(result.current.isViewingFavorites).toBe(true);
    expect(result.current.collectionCount).toBe(1);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342]);

    // Confirm clear favorites
    act(() => {
      result.current.setConfirmClearType('shelf');
    });
    expect(result.current.clearModalCopy.title).toBe('Clear Favorite Books');

    await act(async () => {
      await result.current.handleConfirmClearCollection();
    });
    expect(result.current.confirmClearType).toBeNull();
    expect(useBookshelfStore.getState().favoriteBookIds).toEqual([]);
  });

  it('excludes is_default shelves from bookshelfDrawerShelves and supports Favorites, Popularity, Progress, and Downloaded shelves', () => {
    useBookshelfStore.setState({
      savedBooks: sampleBooks,
      favoriteBooks: [sampleBooks[0]],
      favoriteBookIds: [1342],
      activeBookshelfId: null,
      cloudBookshelves: [
        {
          id: 'default-shelf',
          user_id: 'u1',
          name: 'Favorites', // Simulated legacy raw DB name on default shelf
          is_default: true,
          created_at: '',
          updated_at: '',
        },
        {
          id: 'custom-shelf',
          user_id: 'u1',
          name: 'Interested In',
          is_default: false,
          created_at: '',
          updated_at: '',
        },
      ],
      cloudBookshelfItems: [
        { bookshelf_id: 'default-shelf', user_id: 'u1', book_id: 1342, created_at: '' },
        { bookshelf_id: 'custom-shelf', user_id: 'u1', book_id: 84, created_at: '' },
      ],
    });
    useReaderStore.setState({ readingProgress: { 84: 45 } });

    const { result } = renderHook(() =>
      usePersonalCollectionsController({
        hasMounted: true,
        activeView: 'bookshelf',
        isMobile: false,
        isOffline: false,
        isBookOffline: (id) => id === 1342,
        offlineBooks: [sampleBooks[0]],
        bookshelfViewMode: 'grid',
        catalogResults: sampleBooks,
      })
    );

    // Leaked is_default shelf name ('Favorites') must NOT duplicate General;
    // virtual Favorites and Downloaded shelves appear in canonical order.
    expect(result.current.bookshelfDrawerShelves.map((s) => s.label)).toEqual([
      'General',
      'Favorites',
      'Downloaded',
      'Interested In',
    ]);
    expect(result.current.shelfSortBy).toBe('recent');
    expect(result.current.bookshelfActiveFilterCount).toBe(0);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342, 84]);

    // 1. Progress sort puts read book (#84: 45%) before unread (#1342: 0%)
    act(() => {
      result.current.handleToolbarShelfSortChange('progress');
    });
    expect(result.current.shelfSortBy).toBe('progress_desc');
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([84, 1342]);

    // 2. Popularity sort orders by download_count descending by default (50000 -> 42000)
    act(() => {
      result.current.handleToolbarShelfSortChange('popularity');
    });
    expect(result.current.shelfSortBy).toBe('downloads_desc');
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342, 84]);

    // 3. Favorites virtual shelf selection and empty-after-custom switch
    act(() => {
      result.current.handleDrawerSelectShelf(FAVORITES_SHELF_ID);
    });
    expect(result.current.isViewingFavorites).toBe(true);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342]);
    expect(result.current.bookshelfActiveFilterCount).toBe(2);

    // 4. Custom shelf ('Interested In', containing only Frankenstein #84) + Downloaded sort
    act(() => {
      result.current.handleDrawerSelectShelf('custom-shelf');
      result.current.handleDrawerShelfSortChange('downloaded');
    });
    expect(result.current.isShelfDirDisabled).toBe(true);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([]);

    // 5. Downloaded virtual shelf retains offline volume (#1342) and selecting 'all' returns to General
    act(() => {
      result.current.handleDrawerSelectShelf(DOWNLOADED_SHELF_ID);
    });
    expect(result.current.isViewingDownloaded).toBe(true);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342]);

    act(() => {
      result.current.handleDrawerSelectShelf('all');
      result.current.handleToolbarShelfSortChange('recent');
    });
    expect(result.current.isViewingGeneral).toBe(true);
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([1342, 84]);
  });

  it('handles grid vs shelf page sizing, page clamping, and Downloaded auto-fallback when offline cache empties', () => {
    const removeAllOfflineBooks = vi.fn().mockResolvedValue(undefined);

    const { result, rerender } = renderHook(
      ({ isMobile, bookshelfViewMode, offlineBookIds, isOfflineLoaded }) =>
        usePersonalCollectionsController({
          hasMounted: true,
          activeView: 'bookshelf',
          isMobile,
          isOffline: false,
          isBookOffline: (id) => offlineBookIds.includes(id),
          isOfflineLoaded,
          offlineBooks: [],
          bookshelfViewMode,
          catalogResults: sampleBooks,
          removeAllOfflineBooks,
        }),
      {
        initialProps: {
          isMobile: false,
          bookshelfViewMode: 'grid' as 'grid' | 'shelf',
          offlineBookIds: [1342] as number[],
          isOfflineLoaded: true,
        },
      }
    );

    expect(result.current.bookshelfPageSize).toBe(24);
    rerender({
      isMobile: true,
      bookshelfViewMode: 'grid',
      offlineBookIds: [1342],
      isOfflineLoaded: true,
    });
    expect(result.current.bookshelfPageSize).toBe(12);

    rerender({
      isMobile: false,
      bookshelfViewMode: 'shelf',
      offlineBookIds: [1342],
      isOfflineLoaded: true,
    });
    expect(result.current.bookshelfPageSize).toBeGreaterThan(0);

    // Out-of-bounds shelfPage clamps back to totalShelfPages (1)
    act(() => {
      result.current.setShelfPage(5);
    });
    expect(result.current.shelfPage).toBe(1);

    // Lifted Downloaded empty auto-fallback restores General when offline books empty after IDB hydration
    act(() => {
      result.current.setActiveBookshelfId(DOWNLOADED_SHELF_ID);
    });
    expect(useBookshelfStore.getState().activeBookshelfId).toBe(DOWNLOADED_SHELF_ID);

    rerender({
      isMobile: false,
      bookshelfViewMode: 'shelf',
      offlineBookIds: [],
      isOfflineLoaded: true,
    });
    expect(useBookshelfStore.getState().activeBookshelfId).toBeNull();
  });

  it('prevents placeholder Volume #<id> savedBooks entries from overwriting authentic favorite or catalog titles', () => {
    const authenticCatalogBook: CatalogBook = {
      ...sampleBooks[0],
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };
    const corruptedSavedBook: CatalogBook = {
      ...sampleBooks[0],
      id: 1342,
      title: 'Volume #1342',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };

    useBookshelfStore.setState({
      savedBooks: [corruptedSavedBook],
      favoriteBooks: [corruptedSavedBook],
      favoriteBookIds: [1342],
      activeBookshelfId: FAVORITES_SHELF_ID,
    });

    const { result, unmount } = renderHook(() =>
      usePersonalCollectionsController({
        hasMounted: true,
        activeView: 'bookshelf',
        isMobile: false,
        isOffline: false,
        isBookOffline: () => false,
        offlineBooks: [],
        bookshelfViewMode: 'grid',
        catalogResults: [authenticCatalogBook],
      })
    );

    expect(result.current.paginatedSavedBooks).toHaveLength(1);
    expect(result.current.paginatedSavedBooks[0].title).toBe('Pride and Prejudice');
    unmount();

    // Also verify authentic favoriteBooks is never overwritten by a placeholder catalog/saved entry
    act(() => {
      useBookshelfStore.setState({
        savedBooks: [corruptedSavedBook],
        favoriteBooks: [authenticCatalogBook],
        favoriteBookIds: [1342],
        activeBookshelfId: FAVORITES_SHELF_ID,
      });
    });

    const { result: secondResult } = renderHook(() =>
      usePersonalCollectionsController({
        hasMounted: true,
        activeView: 'bookshelf',
        isMobile: false,
        isOffline: false,
        isBookOffline: () => false,
        offlineBooks: [],
        bookshelfViewMode: 'grid',
        catalogResults: [],
      })
    );
    expect(secondResult.current.paginatedSavedBooks[0].title).toBe('Pride and Prejudice');
  });

  it('exposes unified activeCollectionView toolbar, drawer, direction, and reset handlers across General and Favorites shelves', () => {
    const { result, rerender } = renderHook(
      ({ activeView }) =>
        usePersonalCollectionsController({
          hasMounted: true,
          activeView,
          isMobile: false,
          isOffline: false,
          isBookOffline: (id) => id === 1342,
          offlineBooks: [sampleBooks[0]],
          bookshelfViewMode: 'shelf',
          catalogResults: sampleBooks,
        }),
      { initialProps: { activeView: 'bookshelf' as 'bookshelf' | 'catalog' } }
    );

    expect(result.current.activeCollectionView.isActive).toBe(true);
    expect(result.current.activeCollectionView.drawerProps.title).toBe('Bookshelf Filters & Sort');
    expect(result.current.activeCollectionView.clearButtonText).toBe('Clear Shelf');

    act(() => {
      result.current.activeCollectionView.toolbarProps.onSortChange('title');
    });
    expect(result.current.shelfSortBy).toBe('title_asc');

    act(() => {
      result.current.activeCollectionView.drawerProps.onSortChange('author');
    });
    act(() => {
      result.current.activeCollectionView.drawerProps.onDirectionChange('desc');
    });
    expect(result.current.shelfSortBy).toBe('author_desc');

    act(() => {
      result.current.activeCollectionView.drawerProps.onResetAll();
    });
    expect(result.current.shelfSortBy).toBe('recent');

    act(() => {
      result.current.setActiveBookshelfId(FAVORITES_SHELF_ID);
    });
    expect(result.current.activeCollectionView.clearButtonText).toBe('Clear Favorites');
    act(() => {
      result.current.activeCollectionView.toolbarProps.onSortChange('popularity');
    });
    expect(result.current.shelfSortBy).toBe('downloads_desc');

    rerender({ activeView: 'catalog' });
    expect(result.current.activeCollectionView.isActive).toBe(false);
  });

  it('memoizes resolvedOfflineBooks cleanly without duplicating shelf items across unrelated state rerenders', () => {
    useBookshelfStore.setState({
      savedBooks: [
        {
          ...sampleBooks[0],
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        },
      ],
      favoriteBooks: [],
      favoriteBookIds: [],
      activeBookshelfId: DOWNLOADED_SHELF_ID,
      cloudBookshelves: [],
      cloudBookshelfItems: [],
    });

    const staleOfflineBook: CatalogBook = {
      ...sampleBooks[0],
      authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
    };

    const { result, rerender } = renderHook(
      ({ offlineBooks }) =>
        usePersonalCollectionsController({
          hasMounted: true,
          activeView: 'bookshelf',
          isMobile: false,
          isOffline: false,
          isBookOffline: () => true,
          offlineBooks,
          catalogResults: [],
        }),
      { initialProps: { offlineBooks: [staleOfflineBook] } }
    );

    const firstPaginated = result.current.paginatedSavedBooks;
    expect(firstPaginated).toHaveLength(1);
    expect(firstPaginated[0].authors[0].name).toBe('Austen, Jane');

    // Rerendering with same memoized dependencies preserves reference identity
    rerender({ offlineBooks: [staleOfflineBook] });
    expect(result.current.paginatedSavedBooks[0]).toEqual(firstPaginated[0]);
  });

  it('derives categoryOptions from shelf tags and filters paginatedSavedBooks via onSelectCategory', () => {
    const { result } = renderHook(() =>
      usePersonalCollectionsController({
        hasMounted: true,
        activeView: 'bookshelf',
        isMobile: false,
        isOffline: false,
        isBookOffline: () => false,
        offlineBooks: [],
        bookshelfViewMode: 'grid',
        catalogResults: sampleBooks,
      })
    );

    const categoryIds = result.current.activeCollectionView.drawerProps.categoryOptions.map(
      (opt) => opt.id
    );
    expect(categoryIds).toContain('fiction');
    expect(categoryIds).toContain('gothic');

    act(() => {
      result.current.activeCollectionView.drawerProps.onSelectCategory('gothic');
    });

    expect(result.current.activeCollectionView.drawerProps.selectedCategory).toBe('gothic');
    expect(result.current.paginatedSavedBooks.map((b) => b.id)).toEqual([84]);
  });
});
