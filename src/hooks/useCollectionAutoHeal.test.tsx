import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { useCollectionAutoHeal } from './useCollectionAutoHeal';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import type { CatalogBook } from '@/types/book.types';

// Mock useBooks hook
const mockUseBooks = vi.fn();
vi.mock('@/hooks/queries/useBooks', () => ({
  useBooks: (params: unknown, options: unknown) => mockUseBooks(params, options),
}));

let mockMounted = true;
vi.mock('@/hooks/useHasMounted', () => ({
  useHasMounted: () => mockMounted,
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const mockCompleteBook: CatalogBook = {
  id: 161,
  title: 'Sense and Sensibility',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Classic'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  content_format: 'txt',
  formats: {},
  download_count: 1000,
};

const mockIncompleteBook: CatalogBook = {
  id: 21839,
  title: 'Sense and Sensibility (Incomplete)',
  authors: [{ name: 'Austen, Jane', birth_year: null, death_year: null }],
  translators: [],
  subjects: ['Classic'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 500,
};

describe('useCollectionAutoHeal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    try {
      sessionStorage.clear();
    } catch {
      // Safe fallback
    }
    useBookshelfStore.setState({
      favoriteBookIds: [],
      favoriteBooks: [],
      savedBooks: [],
      recentBooks: [],
      cloudBookshelfItems: [],
    });
    useReaderStore.setState({
      readingPositions: {},
      readingProgress: {},
      currentBook: null,
    });
    useAnnotationStore.setState({
      annotations: [],
      fellowAnnotations: [],
    });
    useFellowshipStore.setState({
      symposiums: [],
    });
    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stays dormant with 0 query params when all collections are healthy', () => {
    useBookshelfStore.setState({
      favoriteBookIds: [161],
      favoriteBooks: [mockCompleteBook],
      savedBooks: [mockCompleteBook],
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.missingFavoriteIds).toEqual([]);
    expect(result.current.incompleteSavedIds).toEqual([]);
    expect(result.current.totalMissingCount).toBe(0);
    expect(result.current.isHealing).toBe(false);

    expect(mockUseBooks).toHaveBeenCalledWith(undefined, { enabled: false });
  });

  it('detects missing favorite IDs and queries /api/books', async () => {
    useBookshelfStore.setState({
      favoriteBookIds: [161],
      favoriteBooks: [], // missing book object
      savedBooks: [mockCompleteBook],
    });

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.missingFavoriteIds).toEqual([161]);
    expect(result.current.totalMissingCount).toBe(1);
    expect(mockUseBooks).toHaveBeenCalledWith(
      { ids: '161', includeRestrictedMetadata: true },
      { enabled: true }
    );

    // Simulate upstream data arrival
    mockUseBooks.mockReturnValue({
      data: { results: [mockCompleteBook] },
      isLoading: false,
    });
    rerender();

    await waitFor(() => {
      expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().favoriteBooks[0].id).toBe(161);
    });
  });

  it('detects incomplete saved books and enriches author lifespans', async () => {
    useBookshelfStore.setState({
      favoriteBookIds: [],
      favoriteBooks: [],
      savedBooks: [mockIncompleteBook],
    });

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.incompleteSavedIds).toEqual([21839]);
    expect(result.current.totalMissingCount).toBe(1);
    expect(mockUseBooks).toHaveBeenCalledWith(
      { ids: '21839', includeRestrictedMetadata: true },
      { enabled: true }
    );

    const healedBook: CatalogBook = {
      ...mockIncompleteBook,
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };

    mockUseBooks.mockReturnValue({
      data: { results: [healedBook] },
      isLoading: false,
    });
    rerender();

    await waitFor(() => {
      const saved = useBookshelfStore.getState().savedBooks;
      expect(saved[0].authors[0].death_year).toBe(1817);
    });
  });

  it('deduplicates book IDs when a book is in both favorites and bookshelf', () => {
    useBookshelfStore.setState({
      favoriteBookIds: [21839],
      favoriteBooks: [],
      savedBooks: [mockIncompleteBook],
    });

    renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(mockUseBooks).toHaveBeenCalledWith(
      { ids: '21839', includeRestrictedMetadata: true },
      { enabled: true }
    );
  });

  it('does not loop and terminates cleanly when upstream books also lack author lifespans', async () => {
    useBookshelfStore.setState({
      favoriteBookIds: [],
      favoriteBooks: [],
      savedBooks: [mockIncompleteBook],
    });

    mockUseBooks.mockReturnValue({
      data: { results: [mockIncompleteBook] },
      isLoading: false,
    });

    const enrichSpy = vi.spyOn(useBookshelfStore.getState(), 'enrichSavedBooks');

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    rerender();
    rerender();

    expect(enrichSpy).toHaveBeenCalledTimes(1);
    expect(result.current.incompleteSavedIds).toEqual([]);
  });

  it('synchronously enriches featured hero books without firing network queries', async () => {
    const incompleteHomer: CatalogBook = {
      id: 1727,
      title: 'The Odyssey',
      authors: [{ name: 'Homer', birth_year: null, death_year: null }],
      translators: [],
      subjects: ['Epic poetry'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 500,
    };

    useBookshelfStore.setState({
      favoriteBookIds: [],
      favoriteBooks: [],
      savedBooks: [incompleteHomer],
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.incompleteSavedIds).toEqual([]);
    expect(result.current.totalMissingCount).toBe(0);
    expect(mockUseBooks).toHaveBeenCalledWith(undefined, { enabled: false });

    await waitFor(() => {
      const saved = useBookshelfStore.getState().savedBooks;
      expect(saved[0].authors[0].death_year).toBe(-750);
    });
  });

  it('detects incomplete books with empty authors array and queries /api/books', () => {
    const bookWithNoAuthors: CatalogBook = {
      ...mockIncompleteBook,
      id: 9999,
      authors: [],
    };

    useBookshelfStore.setState({
      savedBooks: [bookWithNoAuthors],
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.incompleteSavedIds).toEqual([9999]);
  });

  it('returns empty collections and does not query when not mounted', () => {
    mockMounted = false;
    useBookshelfStore.setState({
      favoriteBookIds: [161],
      savedBooks: [mockIncompleteBook],
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.missingFavoriteIds).toEqual([]);
    expect(result.current.incompleteSavedIds).toEqual([]);
    expect(result.current.totalMissingCount).toBe(0);
    expect(result.current.isHealing).toBe(false);

    mockMounted = true;
  });

  it('suppresses redundant network queries for book IDs already attempted in sessionStorage', () => {
    sessionStorage.setItem('bookarium_auto_heal_attempted', JSON.stringify([21839]));

    useBookshelfStore.setState({
      savedBooks: [mockIncompleteBook],
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.incompleteSavedIds).toEqual([]);
    expect(result.current.totalMissingCount).toBe(0);
    expect(mockUseBooks).toHaveBeenCalledWith(undefined, { enabled: false });
  });

  it('detects and heals incomplete favoriteBooks and readingPositions lacking author lifespans', async () => {
    useBookshelfStore.setState({
      favoriteBookIds: [21839],
      favoriteBooks: [mockIncompleteBook],
      savedBooks: [],
    });
    useReaderStore.setState({
      readingPositions: {
        161: {
          chapterIndex: 1,
          chapterPage: 2,
          globalPage: 10,
          lastReadAt: '2026-09-01T12:00:00Z',
          bookTitle: 'Sense and Sensibility',
          bookAuthors: ['Austen, Jane'], // lacks embedded lifespan
        },
      },
    });

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.missingFavoriteIds).toEqual([21839]);
    expect(result.current.incompleteSavedIds).toEqual([161]);
    expect(result.current.totalMissingCount).toBe(2);

    const healedFavorite: CatalogBook = {
      ...mockIncompleteBook,
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };

    mockUseBooks.mockReturnValue({
      data: { results: [healedFavorite, mockCompleteBook] },
      isLoading: false,
    });
    rerender();

    await waitFor(() => {
      const favs = useBookshelfStore.getState().favoriteBooks;
      expect(favs[0].authors[0].death_year).toBe(1817);
      const pos161 = useReaderStore.getState().readingPositions[161];
      expect(pos161.bookAuthors).toEqual(['Austen, Jane, 1775-1817']);
    });
  });

  it('detects and heals incomplete fellowAnnotations and active symposiums lacking author lifespans', async () => {
    useAnnotationStore.setState({
      fellowAnnotations: [
        {
          id: 'fa-11',
          bookId: 11, // Featured hero book -> healed synchronously on mount
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Down the rabbit-hole',
          color: 'amber',
          createdAt: '2026-10-15T10:00:00Z',
          updatedAt: '2026-10-15T10:00:00Z',
          isFellow: true,
          fellowUsername: 'clara_v',
        },
        {
          id: 'fa-55179',
          bookId: 55179, // Non-featured book -> added to incompleteSavedIds and healed via useBooks
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Along the shore the cloud waves break',
          color: 'amber',
          createdAt: '2026-10-15T10:00:00Z',
          updatedAt: '2026-10-15T10:00:00Z',
          isFellow: true,
          fellowUsername: 'clara_v',
        },
      ],
    });
    useFellowshipStore.setState({
      symposiums: [
        {
          id: 'sym-161',
          book_id: 161,
          book_title: 'Sense and Sensibility',
          book_author: 'Jane Austen',
          status: 'active',
        } as any,
      ],
    });

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    // Book 11 is synchronously healed from FEATURED_HERO_BOOKS, owned 55179 is queued,
    // and unowned symposium-only book 161 is NOT fetched and discarded
    expect(result.current.incompleteSavedIds).toEqual([55179]);
    expect(useAnnotationStore.getState().fellowAnnotations[0].bookTitle).toBe("Alice's Adventures in Wonderland");
    expect(useAnnotationStore.getState().fellowAnnotations[0].bookAuthor).toBe('Lewis Carroll');

    const kingInYellowBook: CatalogBook = {
      ...mockCompleteBook,
      id: 55179,
      title: 'The King in Yellow',
      authors: [{ name: 'Chambers, Robert W.', birth_year: 1865, death_year: 1933 }],
    };

    mockUseBooks.mockReturnValue({
      data: { results: [kingInYellowBook, mockCompleteBook] },
      isLoading: false,
    });
    rerender();

    await waitFor(() => {
      const fellowAnn = useAnnotationStore.getState().fellowAnnotations[1];
      expect(fellowAnn.bookTitle).toBe('The King in Yellow');
      expect(fellowAnn.bookAuthor).toBe('Robert W. Chambers');
    });
  });

  it('disables upstream network query when device is offline', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    useBookshelfStore.setState({
      favoriteBookIds: [161],
      favoriteBooks: [],
      savedBooks: [],
    });

    try {
      renderHook(() => useCollectionAutoHeal(), {
        wrapper: createWrapper(),
      });

      expect(mockUseBooks).toHaveBeenCalledWith(
        { ids: '161', includeRestrictedMetadata: true },
        { enabled: false }
      );
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    }
  });

  it('recognizes embedded lifespans in book.authors, recentBooks, and readingPositions and skips hero books in favoriteBooks', () => {
    sessionStorage.setItem('bookarium_auto_heal_attempted', JSON.stringify([88888]));

    useBookshelfStore.setState({
      favoriteBookIds: [1727, 88888, 1342],
      favoriteBooks: [
        // Incomplete hero book in favoriteBooks -> fast-path enriched, skipped in missingFavoriteIds
        {
          ...mockIncompleteBook,
          id: 1727,
          title: 'The Odyssey',
          authors: [{ name: 'Homer', birth_year: null, death_year: null }],
        },
        // Already attempted book in favoriteBooks -> skipped
        {
          ...mockIncompleteBook,
          id: 88888,
          title: 'Attempted Book',
        },
        // Book with embedded lifespan in author name -> considered complete
        {
          ...mockIncompleteBook,
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane, 1775-1817', birth_year: null, death_year: null }],
        },
      ],
      recentBooks: [mockCompleteBook],
      savedBooks: [],
    });

    useReaderStore.setState({
      readingPositions: {
        // Position with embedded lifespan -> considered complete
        84: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 2,
          lastReadAt: '2026-10-01T00:00:00Z',
          bookTitle: 'Frankenstein',
          bookAuthors: ['Shelley, Mary, 1797-1851'],
        },
        // Position for hero book -> skipped for network query
        11: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 2,
          lastReadAt: '2026-10-01T00:00:00Z',
          bookTitle: 'Alice',
          bookAuthors: [],
        },
      },
    });

    const { result } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(result.current.missingFavoriteIds).toEqual([]);
    expect(result.current.incompleteSavedIds).toEqual([]);
  });

  it('heals sparse readingPositions from local collections without network requests and flags placeholder titles', () => {
    useBookshelfStore.setState({
      favoriteBookIds: [],
      favoriteBooks: [],
      savedBooks: [
        {
          ...mockCompleteBook,
          id: 9201,
          title: 'Local Shelf Monograph',
          authors: [{ name: 'Edgeworth, Maria', birth_year: 1768, death_year: 1849 }],
        },
      ],
      recentBooks: [],
    });

    useReaderStore.setState({
      readingPositions: {
        9201: {
          chapterIndex: 1,
          chapterPage: 4,
          globalPage: 9,
          lastReadAt: '2026-11-27T09:00:00Z',
          bookAuthors: [],
        },
        9202: {
          chapterIndex: 0,
          chapterPage: 3,
          globalPage: 3,
          lastReadAt: '2026-11-27T09:05:00Z',
          bookTitle: 'Gutenberg Volume #9202',
          bookAuthors: ['Austen, Jane (1775-1817)'],
        },
      },
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    // 9201 healed synchronously from local savedBooks with zero API lookup; 9202 queued for placeholder title healing
    expect(useReaderStore.getState().readingPositions[9201]?.bookTitle).toBe(
      'Local Shelf Monograph'
    );
    expect(useReaderStore.getState().readingPositions[9201]?.bookAuthors).toEqual([
      'Edgeworth, Maria, 1768-1849',
    ]);
    expect(result.current.incompleteSavedIds).toEqual([9202]);

    mockUseBooks.mockReturnValue({
      data: {
        results: [
          {
            ...mockCompleteBook,
            id: 9202,
            title: 'Northanger Abbey',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          },
        ],
      },
      isLoading: false,
    });
    rerender();

    expect(useReaderStore.getState().readingPositions[9202]?.bookTitle).toBe('Northanger Abbey');
  });

  it('heals placeholder Volume #<id> titles on savedBooks and favoriteBooks even when author lifespans already exist', async () => {
    useBookshelfStore.setState({
      favoriteBookIds: [1342, 79835],
      favoriteBooks: [
        {
          ...mockCompleteBook,
          id: 1342,
          title: 'Volume #1342',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        },
        {
          ...mockCompleteBook,
          id: 79835,
          title: 'Volume #79835',
          authors: [{ name: 'Classic, Author', birth_year: 1815, death_year: 1888 }],
        },
      ],
      savedBooks: [
        {
          ...mockCompleteBook,
          id: 79835,
          title: 'Volume #79835',
          authors: [{ name: 'Classic, Author', birth_year: 1815, death_year: 1888 }],
        },
      ],
      recentBooks: [],
    });

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: true,
    });

    const { result, rerender } = renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    // 1342 heals synchronously from FEATURED_HERO_BOOKS; 79835 is queued for batched API recovery
    expect(useBookshelfStore.getState().favoriteBooks.find((b) => b.id === 1342)?.title).toBe(
      'Pride and Prejudice'
    );
    expect(result.current.missingFavoriteIds).toEqual([79835]);
    expect(result.current.incompleteSavedIds).toEqual([79835]);

    mockUseBooks.mockReturnValue({
      data: {
        results: [
          {
            ...mockCompleteBook,
            id: 79835,
            title: 'Healed Non-Featured Volume',
            authors: [{ name: 'Classic, Author', birth_year: 1815, death_year: 1888 }],
          },
        ],
      },
      isLoading: false,
    });
    rerender();

    await waitFor(() => {
      expect(useBookshelfStore.getState().favoriteBooks.find((b) => b.id === 79835)?.title).toBe(
        'Healed Non-Featured Volume'
      );
      expect(useBookshelfStore.getState().savedBooks.find((b) => b.id === 79835)?.title).toBe(
        'Healed Non-Featured Volume'
      );
    });
  });

  it('sorts combined missing book IDs ascending for canonical Edge CDN cache keys', () => {
    useBookshelfStore.setState({
      favoriteBookIds: [5002, 2001, 8801],
      favoriteBooks: [],
      savedBooks: [],
      recentBooks: [],
    });

    renderHook(() => useCollectionAutoHeal(), {
      wrapper: createWrapper(),
    });

    expect(mockUseBooks).toHaveBeenCalledWith(
      { ids: '2001,5002,8801', includeRestrictedMetadata: true },
      { enabled: true }
    );
  });
});

