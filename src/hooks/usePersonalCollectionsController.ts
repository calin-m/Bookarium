import { useState, useMemo, useCallback, useEffect } from 'react';

/**
 * @module src/hooks/usePersonalCollectionsController
 * @scope Centralized unified Bookshelf controller (`FAVORITES_SHELF_ID` virtual shelf, conditional `DOWNLOADED_SHELF_ID`, `!is_default` drawer shelf deduplication, derived `categoryOptions`/`selectedCategory` subject/bookshelf chips, dynamic Shelf (`shelfCapacity * 2`) vs. Book Cards (`12`/`24`) pagination, unified sort options w/ `Popularity` & `Progress` `0%` Date Added fallback, lifted `DOWNLOADED_SHELF_ID` auto-fallback, non-regressive placeholder-title deduplication across `uniqueKnownFavoriteBooks`, contextual empty states, active-shelf Clear confirmation incl. `Clear Favorites`, and unified `activeCollectionView` bindings for `HomeClient.tsx`).
 */
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import {
  DEFAULT_BOOKSHELF_VIEW_MODE,
  type BookshelfViewMode,
} from '@/stores/usePreferencesStore';
import { useBookshelfCapacity } from '@/hooks/useBookshelfCapacity';
import { filterBooksSmart } from '@/lib/smart-search';
import { deduplicateRichestBooksById } from '@/lib/book-metadata';
import { resolveBookTags } from '@/lib/book-tags';
import { runPreservingScrollPosition } from '@/lib/scroll-utils';
import {
  DOWNLOADED_SHELF_ID,
  FAVORITES_SHELF_ID,
  sortBooks,
  mergeDownloadedShelfBooks,
  resolveBookshelfViewState,
  filterCustomShelfBooks,
  resolveBookSortKey,
  decomposeBookSortKey,
  BOOKSHELF_BASE_SORT_OPTIONS,
  type BookshelfSortOption,
} from '@/lib/book-sorting';
import { VIEW_CONTENT_CONFIG } from '@/config/views.config';
import type { CatalogView } from '@/hooks/useCatalogFilters';
import type { CatalogBook } from '@/types/book.types';

export interface UsePersonalCollectionsControllerOptions {
  hasMounted: boolean;
  activeView: CatalogView;
  isMobile: boolean;
  isOffline: boolean;
  isBookOffline: (bookId: number) => boolean;
  isOfflineLoaded?: boolean;
  offlineBooks: CatalogBook[];
  bookshelfViewMode?: BookshelfViewMode;
  catalogResults?: CatalogBook[];
  removeAllOfflineBooks?: (books: CatalogBook[]) => Promise<void> | void;
}

const EMPTY_CATALOG_BOOKS: CatalogBook[] = [];
const EMPTY_BOOK_IDS: number[] = [];
const EMPTY_CLOUD_SHELVES: ReturnType<typeof useBookshelfStore.getState>['cloudBookshelves'] = [];
const EMPTY_CLOUD_SHELF_ITEMS: ReturnType<
  typeof useBookshelfStore.getState
>['cloudBookshelfItems'] = [];
const EMPTY_READING_PROGRESS: Record<number, number> = {};

export function usePersonalCollectionsController({
  hasMounted,
  activeView,
  isMobile,
  isBookOffline,
  isOfflineLoaded = false,
  offlineBooks,
  bookshelfViewMode = DEFAULT_BOOKSHELF_VIEW_MODE,
  catalogResults,
  removeAllOfflineBooks,
}: UsePersonalCollectionsControllerOptions) {
  const [collectionSearchQuery, setCollectionSearchQuery] = useState('');
  const [shelfSortBy, setShelfSortBy] = useState<BookshelfSortOption>('recent');
  const [shelfPage, setShelfPage] = useState(1);
  const [isCollectionSearchOpen, setIsCollectionSearchOpen] = useState(false);
  const [isCollectionFilterDrawerOpen, setIsCollectionFilterDrawerOpen] =
    useState(false);
  const [confirmClearType, setConfirmClearType] = useState<'shelf' | null>(null);

  // Bookshelf store items (hydrated safely on mount)
  const rawSavedBooks = useBookshelfStore((s) => s.savedBooks);
  const rawFavoriteBooks = useBookshelfStore((s) => s.favoriteBooks);
  const rawFavoriteBookIds = useBookshelfStore((s) => s.favoriteBookIds);
  const clearSavedBooks = useBookshelfStore((s) => s.clearSavedBooks);
  const rawActiveBookshelfId = useBookshelfStore((s) => s.activeBookshelfId);
  const setActiveBookshelfId = useBookshelfStore((s) => s.setActiveBookshelfId);
  const rawCloudBookshelves = useBookshelfStore((s) => s.cloudBookshelves);
  const rawCloudBookshelfItems = useBookshelfStore(
    (s) => s.cloudBookshelfItems
  );
  const rawReadingProgress = useReaderStore((s) => s.readingProgress);

  const savedBooks = hasMounted ? rawSavedBooks : EMPTY_CATALOG_BOOKS;
  const favoriteBooks = hasMounted ? rawFavoriteBooks : EMPTY_CATALOG_BOOKS;
  const favoriteBookIds = hasMounted ? rawFavoriteBookIds : EMPTY_BOOK_IDS;
  const activeBookshelfId = hasMounted ? rawActiveBookshelfId : null;
  const cloudBookshelves = hasMounted ? rawCloudBookshelves : EMPTY_CLOUD_SHELVES;
  const cloudBookshelfItems = hasMounted
    ? rawCloudBookshelfItems
    : EMPTY_CLOUD_SHELF_ITEMS;
  const readingProgress = hasMounted ? rawReadingProgress : EMPTY_READING_PROGRESS;

  // Shelf resolution across General, Favorites, Downloaded, and custom shelves
  const {
    defaultShelf,
    currentActiveShelfId,
    activeShelf,
    isViewingDownloaded,
    isViewingFavorites,
    isViewingGeneral,
  } = useMemo(
    () =>
      resolveBookshelfViewState({
        cloudBookshelves,
        activeBookshelfId,
        downloadedShelfId: DOWNLOADED_SHELF_ID,
        favoritesShelfId: FAVORITES_SHELF_ID,
      }),
    [cloudBookshelves, activeBookshelfId]
  );

  // Auto-fallback to General shelf if user was viewing Downloaded virtual shelf and all offline copies are removed
  useEffect(() => {
    if (
      activeView === 'bookshelf' &&
      isOfflineLoaded &&
      activeBookshelfId === DOWNLOADED_SHELF_ID &&
      mergeDownloadedShelfBooks(savedBooks, offlineBooks, isBookOffline).length === 0
    ) {
      setActiveBookshelfId(defaultShelf?.id || null);
    }
  }, [
    activeView,
    isOfflineLoaded,
    activeBookshelfId,
    savedBooks,
    offlineBooks,
    isBookOffline,
    defaultShelf?.id,
    setActiveBookshelfId,
  ]);

  const resolvedOfflineBooks = useMemo(
    () => mergeDownloadedShelfBooks(savedBooks, offlineBooks, isBookOffline),
    [savedBooks, offlineBooks, isBookOffline]
  );

  const uniqueKnownFavoriteBooks = useMemo(() => {
    return deduplicateRichestBooksById([
      favoriteBooks,
      savedBooks,
      offlineBooks,
      catalogResults,
    ]).filter((b) => favoriteBookIds.includes(b.id));
  }, [favoriteBooks, offlineBooks, catalogResults, savedBooks, favoriteBookIds]);

  const currentShelfBooks = useMemo(() => {
    if (isViewingFavorites) {
      return uniqueKnownFavoriteBooks;
    }
    if (isViewingDownloaded) {
      return resolvedOfflineBooks;
    }
    if (cloudBookshelves.length <= 1 || isViewingGeneral) {
      return savedBooks;
    }
    return filterCustomShelfBooks(
      savedBooks,
      cloudBookshelfItems,
      currentActiveShelfId
    );
  }, [
    isViewingFavorites,
    uniqueKnownFavoriteBooks,
    isViewingDownloaded,
    resolvedOfflineBooks,
    cloudBookshelves.length,
    isViewingGeneral,
    cloudBookshelfItems,
    currentActiveShelfId,
    savedBooks,
  ]);

  const [selectedShelfCategory, setSelectedShelfCategory] = useState('');

  const [prevActiveView, setPrevActiveView] = useState(activeView);
  if (prevActiveView !== activeView) {
    setPrevActiveView(activeView);
    setCollectionSearchQuery('');
    setSelectedShelfCategory('');
    setShelfSortBy('recent');
    setShelfPage(1);
    setIsCollectionSearchOpen(false);
    setIsCollectionFilterDrawerOpen(false);
  }

  // Reset shelf page when view, search, sort, active shelf, or view mode changes
  const effectiveShelfKeyId = isViewingFavorites
    ? FAVORITES_SHELF_ID
    : isViewingDownloaded
    ? DOWNLOADED_SHELF_ID
    : isViewingGeneral
    ? 'general'
    : currentActiveShelfId || 'general';
  const [prevShelfKey, setPrevShelfKey] = useState(
    `${activeView}-${collectionSearchQuery}-${selectedShelfCategory}-${shelfSortBy}-${effectiveShelfKeyId}-${bookshelfViewMode}`
  );
  const currentShelfKey = `${activeView}-${collectionSearchQuery}-${selectedShelfCategory}-${shelfSortBy}-${effectiveShelfKeyId}-${bookshelfViewMode}`;
  if (currentShelfKey !== prevShelfKey) {
    setPrevShelfKey(currentShelfKey);
    setShelfPage(1);
  }

  const currentDrawerShelfId = isViewingFavorites
    ? FAVORITES_SHELF_ID
    : isViewingDownloaded
    ? DOWNLOADED_SHELF_ID
    : isViewingGeneral
    ? 'all'
    : currentActiveShelfId || 'all';

  const bookshelfDrawerShelves = useMemo(() => {
    const standard = [
      { id: 'all', label: 'General', count: savedBooks.length },
      {
        id: FAVORITES_SHELF_ID,
        label: 'Favorites',
        count: favoriteBookIds.length,
      },
      ...(resolvedOfflineBooks.length > 0
        ? [
            {
              id: DOWNLOADED_SHELF_ID,
              label: 'Downloaded',
              count: resolvedOfflineBooks.length,
            },
          ]
        : []),
    ];
    // Skip `is_default` shelves so the raw DB name never duplicates `General`
    const custom = cloudBookshelves
      .filter((shelf) => !shelf.is_default)
      .map((shelf) => ({
        id: shelf.id,
        label: shelf.name,
        count: cloudBookshelfItems.filter((item) => item.bookshelf_id === shelf.id)
          .length,
      }));
    return [...standard, ...custom];
  }, [
    savedBooks.length,
    favoriteBookIds.length,
    resolvedOfflineBooks.length,
    cloudBookshelves,
    cloudBookshelfItems,
  ]);

  const {
    baseField: shelfSortBase,
    direction: shelfSortDir,
    isDirectionDisabled: isShelfDirDisabled,
  } = decomposeBookSortKey(shelfSortBy);

  const baseShelfBooksForCategories = useMemo(() => {
    if (shelfSortBy === 'downloaded') {
      return currentShelfBooks.filter((b) => isBookOffline(b.id));
    }
    return currentShelfBooks;
  }, [currentShelfBooks, shelfSortBy, isBookOffline]);

  const bookshelfCategoryOptions = useMemo(() => {
    const counts = new Map<string, { id: string; label: string; count: number }>();
    for (const book of baseShelfBooksForCategories) {
      const tags = resolveBookTags(book.subjects, book.bookshelves).primaryDesktop;
      const seenForBook = new Set<string>();
      for (const rawTag of tags) {
        const label = rawTag.trim();
        const key = label.toLowerCase();
        if (!label || key === 'classics' || key === 'classic' || seenForBook.has(key)) {
          continue;
        }
        seenForBook.add(key);
        const existing = counts.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          counts.set(key, { id: key, label, count: 1 });
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 12);
  }, [baseShelfBooksForCategories]);

  const effectiveSelectedCategory = useMemo(
    () =>
      bookshelfCategoryOptions.some((opt) => opt.id === selectedShelfCategory)
        ? selectedShelfCategory
        : '',
    [bookshelfCategoryOptions, selectedShelfCategory]
  );

  const bookshelfActiveFilterCount = useMemo(() => {
    let count = 0;
    if (!isViewingGeneral) count++;
    if (shelfSortBy !== 'recent') count++;
    if (effectiveSelectedCategory) count++;
    if (collectionSearchQuery.trim().length > 0) count++;
    return count;
  }, [isViewingGeneral, shelfSortBy, effectiveSelectedCategory, collectionSearchQuery]);

  const handleCollectionDirectionToggle = useCallback(() => {
    runPreservingScrollPosition(() => {
      const { baseField, direction, isDirectionDisabled } =
        decomposeBookSortKey(shelfSortBy);
      if (!isDirectionDisabled) {
        const nextDir = direction === 'asc' ? 'desc' : 'asc';
        setShelfSortBy(resolveBookSortKey(baseField, nextDir));
      }
    });
  }, [shelfSortBy]);

  const handleToolbarShelfSortChange = useCallback((newBase: string) => {
    const defaultDir =
      newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
    setShelfSortBy(resolveBookSortKey(newBase, defaultDir));
  }, []);

  const handleDrawerShelfSortChange = useCallback((newBase: string) => {
    const defaultDir =
      newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
    setShelfSortBy(resolveBookSortKey(newBase, defaultDir));
  }, []);

  const handleDrawerShelfDirectionChange = useCallback(
    (newDir: 'asc' | 'desc') => {
      runPreservingScrollPosition(() => {
        setShelfSortBy(resolveBookSortKey(shelfSortBase, newDir));
      });
    },
    [shelfSortBase]
  );

  const handleDrawerSelectShelf = useCallback(
    (shelfId: string) => {
      if (shelfId === 'all') {
        setActiveBookshelfId(null);
      } else {
        setActiveBookshelfId(shelfId);
      }
    },
    [setActiveBookshelfId]
  );

  // Dynamic page sizing: Book Cards uses 2/3/4-column alignment (12/24), Shelf uses 2 rack rows (capacity * 2)
  const shelfCapacity = useBookshelfCapacity();
  const bookshelfPageSize =
    bookshelfViewMode === 'grid' ? (isMobile ? 12 : 24) : shelfCapacity * 2;

  // Smart filtered & sorted collection books (Bookshelf)
  const categoryFilteredShelfBooks = useMemo(() => {
    if (!effectiveSelectedCategory) return baseShelfBooksForCategories;
    return baseShelfBooksForCategories.filter((book) =>
      resolveBookTags(book.subjects, book.bookshelves).primaryDesktop.some(
        (tag) => tag.trim().toLowerCase() === effectiveSelectedCategory
      )
    );
  }, [baseShelfBooksForCategories, effectiveSelectedCategory]);

  const filteredSavedBooks = useMemo(
    () => filterBooksSmart(categoryFilteredShelfBooks, collectionSearchQuery),
    [categoryFilteredShelfBooks, collectionSearchQuery]
  );

  const sortedSavedBooks = useMemo(
    () => sortBooks(filteredSavedBooks, shelfSortBy, readingProgress),
    [filteredSavedBooks, shelfSortBy, readingProgress]
  );

  const totalShelfPages = Math.max(
    1,
    Math.ceil(sortedSavedBooks.length / bookshelfPageSize)
  );
  const safeShelfPage = Math.min(shelfPage, totalShelfPages);
  if (shelfPage > totalShelfPages) {
    setShelfPage(totalShelfPages);
  }

  const paginatedSavedBooks = useMemo(() => {
    const start = (safeShelfPage - 1) * bookshelfPageSize;
    return sortedSavedBooks.slice(start, start + bookshelfPageSize);
  }, [sortedSavedBooks, safeShelfPage, bookshelfPageSize]);

  const viewConfig =
    VIEW_CONTENT_CONFIG[activeView as 'catalog' | 'bookshelf'] ||
    VIEW_CONTENT_CONFIG.catalog;

  const isShelf = activeView === 'bookshelf';
  const collectionCount = isShelf
    ? isViewingFavorites
      ? favoriteBookIds.length
      : currentShelfBooks.length
    : 0;
  const totalCollectionCount = isShelf
    ? savedBooks.length + favoriteBookIds.length + resolvedOfflineBooks.length
    : 0;
  const filteredCollectionBooks = isShelf ? sortedSavedBooks : [];

  const emptyStateCopy = collectionSearchQuery.trim()
    ? {
        title: `No volumes found matching "${collectionSearchQuery}"`,
        description:
          'Try adjusting your search terms, author name, or clear the search query.',
      }
    : isShelf && isViewingFavorites && shelfSortBy === 'downloaded'
    ? {
        title: 'No downloaded favorites',
        description:
          'Favorite volumes saved for offline reading will appear here.',
      }
    : isShelf && isViewingFavorites
    ? {
        title: 'No favorite books yet',
        description:
          'Click the heart icon on any work to save it to your favorites.',
      }
    : isShelf && (shelfSortBy === 'downloaded' || isViewingDownloaded)
    ? {
        title: 'No downloaded volumes',
        description: 'Volumes saved for offline reading will appear here.',
      }
    : isShelf && !isViewingGeneral && activeShelf && !activeShelf.is_default
    ? {
        title: `No books found on "${activeShelf.name}"`,
        description:
          'Add books to this shelf using the "Move to Shelf" selector on book spine hover cards.',
      }
    : {
        title: viewConfig.emptyTitle,
        description: viewConfig.emptyDescription,
      };

  const clearModalCopy = isViewingFavorites
    ? {
        title: 'Clear Favorite Books',
        heading: 'Are you sure you want to clear your favorites?',
        description: `This will remove all ${favoriteBookIds.length} titles from your curated favorites list. This action cannot be undone.`,
        confirmLabel: 'Yes, Clear Favorites',
      }
    : isViewingDownloaded
    ? {
        title: 'Clear Downloaded Books',
        heading: 'Are you sure you want to clear your downloaded shelf?',
        description: `This will remove the offline copies for all ${currentShelfBooks.length} downloaded titles to free up device storage. Your books will remain preserved on your personal bookshelf.`,
        confirmLabel: 'Yes, Clear Downloads',
      }
    : !isViewingGeneral && activeShelf && !activeShelf.is_default
    ? {
        title: `Clear "${activeShelf.name}" Bookshelf`,
        heading: `Are you sure you want to clear your "${activeShelf.name}" shelf?`,
        description: `This will remove all ${currentShelfBooks.length} titles currently on "${activeShelf.name}" from your bookshelf. Titles on your other shelves will not be affected. This action cannot be undone.`,
        confirmLabel: `Yes, Clear "${activeShelf.name}"`,
      }
    : {
        title: 'Clear Personal Bookshelf',
        heading: 'Are you sure you want to clear your bookshelf?',
        description: `This will remove all ${savedBooks.length} titles currently preserved across your personal reading shelves. This action cannot be undone.`,
        confirmLabel: 'Yes, Clear Shelf',
      };

  const handleConfirmClearCollection = useCallback(async () => {
    if (confirmClearType === 'shelf') {
      if (isViewingFavorites) {
        await useBookshelfStore.getState().clearFavoriteBooks();
      } else if (isViewingDownloaded && removeAllOfflineBooks) {
        await removeAllOfflineBooks(currentShelfBooks);
      } else if (!isViewingGeneral && activeShelf && !activeShelf.is_default) {
        await useBookshelfStore.getState().clearCustomShelfBooks(activeShelf.id);
      } else {
        await clearSavedBooks();
      }
    }
    setConfirmClearType(null);
  }, [
    confirmClearType,
    isViewingFavorites,
    isViewingDownloaded,
    removeAllOfflineBooks,
    currentShelfBooks,
    isViewingGeneral,
    activeShelf,
    clearSavedBooks,
  ]);

  const activeFilterCount = bookshelfActiveFilterCount;
  const clearButtonText = isViewingFavorites
    ? 'Clear Favorites'
    : isViewingDownloaded
    ? 'Clear Downloaded Shelf'
    : !isViewingGeneral && activeShelf && !activeShelf.is_default
    ? `Clear "${activeShelf.name}" Shelf`
    : viewConfig.clearButtonText;
  const isClearButtonDisabled = collectionCount === 0;
  const collectionSortDirection = shelfSortDir;
  const isToolbarDirectionDisabled = isShelfDirDisabled;

  const handleResetCollectionFilters = useCallback(() => {
    setCollectionSearchQuery('');
    setSelectedShelfCategory('');
    setActiveBookshelfId(null);
    setShelfSortBy('recent');
  }, [setActiveBookshelfId]);

  const activeCollectionView = {
    isActive: isShelf,
    isClearButtonDisabled,
    clearButtonText,
    activeFilterCount,
    sortDirection: collectionSortDirection,
    isToolbarDirectionDisabled,
    toolbarProps: {
      sortValue: shelfSortBase,
      onSortChange: handleToolbarShelfSortChange,
      sortOptions: BOOKSHELF_BASE_SORT_OPTIONS,
      sortAriaLabel: 'Sort bookshelf',
      sortDirection: collectionSortDirection,
      onDirectionToggle: handleCollectionDirectionToggle,
      isDirectionDisabled: isToolbarDirectionDisabled,
    },
    paginationProps: {
      currentPage: safeShelfPage,
      totalPages: totalShelfPages,
      pageSize: bookshelfPageSize,
      setCollectionPage: setShelfPage,
    },
    drawerProps: {
      title: 'Bookshelf Filters & Sort',
      subtitle:
        activeFilterCount > 0
          ? `${activeFilterCount} active filters`
          : 'Customize shelf view',
      activeFilterCount,
      shelfOptions: bookshelfDrawerShelves,
      selectedShelfId: currentDrawerShelfId,
      categoryOptions: bookshelfCategoryOptions,
      selectedCategory: effectiveSelectedCategory,
      onSelectCategory: setSelectedShelfCategory,
      onSelectShelf: handleDrawerSelectShelf,
      sortOptions: BOOKSHELF_BASE_SORT_OPTIONS,
      selectedSort: shelfSortBase,
      onSortChange: handleDrawerShelfSortChange,
      sortDirection: collectionSortDirection,
      onDirectionToggle: handleCollectionDirectionToggle,
      onDirectionChange: handleDrawerShelfDirectionChange,
      isDirectionDisabled: isShelfDirDisabled,
      onResetAll: handleResetCollectionFilters,
    },
    bottomDockProps: {
      activeFilterCount,
      sortDirection: collectionSortDirection,
      onDirectionToggle: handleCollectionDirectionToggle,
      isDirectionDisabled: isToolbarDirectionDisabled,
    },
  };

  return {
    savedBooks,
    favoriteBookIds,
    clearSavedBooks,
    setActiveBookshelfId,
    resolvedOfflineBooks,
    uniqueKnownFavoriteBooks,
    currentShelfBooks,
    defaultShelf,
    currentActiveShelfId,
    activeShelf,
    isViewingDownloaded,
    isViewingFavorites,
    isViewingGeneral,
    collectionSearchQuery,
    setCollectionSearchQuery,
    shelfSortBy,
    setShelfSortBy,
    shelfPage,
    setShelfPage,
    isCollectionSearchOpen,
    setIsCollectionSearchOpen,
    isCollectionFilterDrawerOpen,
    setIsCollectionFilterDrawerOpen,
    safeShelfPage,
    totalShelfPages,
    bookshelfPageSize,
    paginatedSavedBooks,
    currentDrawerShelfId,
    bookshelfDrawerShelves,
    bookshelfActiveFilterCount,
    shelfSortBase,
    shelfSortDir,
    isShelfDirDisabled,
    handleCollectionDirectionToggle,
    handleToolbarShelfSortChange,
    handleDrawerShelfSortChange,
    handleDrawerShelfDirectionChange,
    handleDrawerSelectShelf,
    viewConfig,
    isShelf,
    collectionCount,
    totalCollectionCount,
    filteredCollectionBooks,
    emptyStateCopy,
    confirmClearType,
    setConfirmClearType,
    clearModalCopy,
    handleConfirmClearCollection,
    activeCollectionView,
  };
}
