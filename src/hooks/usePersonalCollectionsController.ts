import { useState, useMemo, useCallback } from 'react';
import { DOWNLOADED_SHELF_ID } from '@/components/presentation/BookshelfRack';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfCapacity } from '@/hooks/useBookshelfCapacity';
import { filterBooksSmart } from '@/lib/smart-search';
import { deduplicateRichestBooksById } from '@/lib/book-metadata';
import { runPreservingScrollPosition } from '@/lib/scroll-utils';
import {
  sortBooks,
  mergeDownloadedShelfBooks,
  resolveBookshelfViewState,
  filterCustomShelfBooks,
  resolveBookSortKey,
  decomposeBookSortKey,
  BOOKSHELF_BASE_SORT_OPTIONS,
  BOOKSHELF_DRAWER_SORT_OPTIONS,
  FAVORITES_BASE_SORT_OPTIONS,
  type BookshelfSortOption,
  type FavoritesSortOption,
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
  offlineBooks: CatalogBook[];
  catalogResults?: CatalogBook[];
  removeAllOfflineBooks?: (books: CatalogBook[]) => Promise<void> | void;
}

export function usePersonalCollectionsController({
  hasMounted,
  activeView,
  isMobile,
  isOffline,
  isBookOffline,
  offlineBooks,
  catalogResults,
  removeAllOfflineBooks,
}: UsePersonalCollectionsControllerOptions) {
  const [collectionSearchQuery, setCollectionSearchQuery] = useState('');
  const [shelfSortBy, setShelfSortBy] = useState<BookshelfSortOption>('recent');
  const [shelfFavoritesOnly, setShelfFavoritesOnly] = useState(false);
  const [favoritesSortBy, setFavoritesSortBy] =
    useState<FavoritesSortOption>('recent');
  const [shelfPage, setShelfPage] = useState(1);
  const [favoritesPage, setFavoritesPage] = useState(1);
  const [isCollectionSearchOpen, setIsCollectionSearchOpen] = useState(false);
  const [isCollectionFilterDrawerOpen, setIsCollectionFilterDrawerOpen] =
    useState(false);
  const [confirmClearType, setConfirmClearType] = useState<
    'shelf' | 'favorites' | null
  >(null);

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

  const {
    savedBooks,
    favoriteBooks,
    favoriteBookIds,
    activeBookshelfId,
    cloudBookshelves,
    cloudBookshelfItems,
    readingProgress,
  } = hasMounted
    ? {
        savedBooks: rawSavedBooks,
        favoriteBooks: rawFavoriteBooks,
        favoriteBookIds: rawFavoriteBookIds,
        activeBookshelfId: rawActiveBookshelfId,
        cloudBookshelves: rawCloudBookshelves,
        cloudBookshelfItems: rawCloudBookshelfItems,
        readingProgress: rawReadingProgress,
      }
    : {
        savedBooks: [] as CatalogBook[],
        favoriteBooks: [] as CatalogBook[],
        favoriteBookIds: [] as number[],
        activeBookshelfId: null as string | null,
        cloudBookshelves: [] as typeof rawCloudBookshelves,
        cloudBookshelfItems: [] as typeof rawCloudBookshelfItems,
        readingProgress: {} as Record<number, number>,
      };

  // Shelf resolution for general vs custom shelves
  const {
    currentActiveShelfId,
    activeShelf,
    isViewingDownloaded,
    isViewingGeneral,
  } = useMemo(
    () =>
      resolveBookshelfViewState({
        cloudBookshelves,
        activeBookshelfId,
        downloadedShelfId: DOWNLOADED_SHELF_ID,
      }),
    [cloudBookshelves, activeBookshelfId]
  );

  const resolvedOfflineBooks = useMemo(() => {
    return mergeDownloadedShelfBooks(savedBooks, offlineBooks, isBookOffline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    savedBooks,
    offlineBooks,
    isBookOffline,
    isViewingDownloaded,
    isOffline,
  ]);

  const currentShelfBooks = useMemo(() => {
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
    isViewingDownloaded,
    resolvedOfflineBooks,
    cloudBookshelves.length,
    isViewingGeneral,
    cloudBookshelfItems,
    currentActiveShelfId,
    savedBooks,
  ]);

  // Reset collection search query when switching views
  const [prevActiveView, setPrevActiveView] = useState(activeView);
  if (prevActiveView !== activeView) {
    setPrevActiveView(activeView);
    setCollectionSearchQuery('');
  }

  // Reset shelf page when view, search, sort, active shelf, or favorites filter changes
  const effectiveShelfKeyId = isViewingGeneral
    ? 'general'
    : currentActiveShelfId || 'general';
  const [prevShelfKey, setPrevShelfKey] = useState(
    `${activeView}-${collectionSearchQuery}-${shelfSortBy}-${shelfFavoritesOnly}-${effectiveShelfKeyId}`
  );
  const currentShelfKey = `${activeView}-${collectionSearchQuery}-${shelfSortBy}-${shelfFavoritesOnly}-${effectiveShelfKeyId}`;
  if (currentShelfKey !== prevShelfKey) {
    setPrevShelfKey(currentShelfKey);
    setShelfPage(1);
  }

  // Reset favorites page when view, search, or sort changes
  const [prevFavoritesKey, setPrevFavoritesKey] = useState(
    `${activeView}-${collectionSearchQuery}-${favoritesSortBy}`
  );
  const currentFavoritesKey = `${activeView}-${collectionSearchQuery}-${favoritesSortBy}`;
  if (currentFavoritesKey !== prevFavoritesKey) {
    setPrevFavoritesKey(currentFavoritesKey);
    setFavoritesPage(1);
  }

  const currentDrawerShelfId = isViewingDownloaded
    ? DOWNLOADED_SHELF_ID
    : isViewingGeneral
    ? 'all'
    : currentActiveShelfId || 'all';

  const bookshelfDrawerShelves = useMemo(() => {
    const standard = [
      { id: 'all', label: 'All Books', count: savedBooks.length },
      {
        id: DOWNLOADED_SHELF_ID,
        label: 'Downloaded',
        count: resolvedOfflineBooks.length,
      },
    ];
    // Skip `is_default` shelves so the raw DB name never duplicates `All Books` / `General`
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
    resolvedOfflineBooks.length,
    cloudBookshelves,
    cloudBookshelfItems,
  ]);

  const {
    baseField: shelfSortBase,
    direction: shelfSortDir,
    isDirectionDisabled: isShelfDirDisabled,
  } = decomposeBookSortKey(shelfSortBy);

  const isShelfFavoritesActive =
    shelfFavoritesOnly || shelfSortBase === 'favorites';

  const drawerShelfSortBase =
    shelfSortBase === 'favorites' ? 'recent' : shelfSortBase;
  const isDrawerShelfDirDisabled = shelfSortBase === 'downloaded';

  const toolbarShelfSortBase =
    shelfSortBase === 'favorites' ||
    (shelfFavoritesOnly && shelfSortBy === 'recent')
      ? 'favorites'
      : shelfSortBase;
  const isToolbarShelfDirDisabled =
    isShelfDirDisabled || toolbarShelfSortBase === 'favorites';

  const shelfFavoritesCount = useMemo(
    () =>
      currentShelfBooks.filter((b) => favoriteBookIds.includes(b.id)).length,
    [currentShelfBooks, favoriteBookIds]
  );

  const bookshelfActiveFilterCount = useMemo(() => {
    let count = 0;
    if (!isViewingGeneral) count++;
    if (isShelfFavoritesActive) count++;
    if (shelfSortBy !== 'recent' && shelfSortBy !== 'favorites') count++;
    if (collectionSearchQuery.trim().length > 0) count++;
    return count;
  }, [
    isViewingGeneral,
    isShelfFavoritesActive,
    shelfSortBy,
    collectionSearchQuery,
  ]);

  const favoritesActiveFilterCount = useMemo(() => {
    let count = 0;
    if (favoritesSortBy !== 'recent') count++;
    if (collectionSearchQuery.trim().length > 0) count++;
    return count;
  }, [favoritesSortBy, collectionSearchQuery]);

  const {
    baseField: favoritesSortBase,
    direction: favoritesSortDir,
    isDirectionDisabled: isFavoritesDirDisabled,
  } = decomposeBookSortKey(favoritesSortBy);

  const handleCollectionDirectionToggle = useCallback(() => {
    runPreservingScrollPosition(() => {
      const isCurrentShelf = activeView === 'bookshelf';
      if (isCurrentShelf) {
        const { baseField, direction, isDirectionDisabled } =
          decomposeBookSortKey(shelfSortBy);
        if (baseField === 'favorites') {
          setShelfFavoritesOnly(true);
          setShelfSortBy(
            resolveBookSortKey(
              'recent',
              direction === 'asc' ? 'desc' : 'asc'
            ) as BookshelfSortOption
          );
          return;
        }
        if (!isDirectionDisabled) {
          const nextDir = direction === 'asc' ? 'desc' : 'asc';
          setShelfSortBy(
            resolveBookSortKey(baseField, nextDir) as BookshelfSortOption
          );
        }
      } else {
        const { baseField, direction, isDirectionDisabled } =
          decomposeBookSortKey(favoritesSortBy);
        if (!isDirectionDisabled) {
          const nextDir = direction === 'asc' ? 'desc' : 'asc';
          setFavoritesSortBy(
            resolveBookSortKey(baseField, nextDir) as FavoritesSortOption
          );
        }
      }
    });
  }, [activeView, shelfSortBy, favoritesSortBy]);

  const handleToolbarShelfSortChange = useCallback(
    (newBase: string) => {
      if (newBase === 'favorites') {
        setShelfFavoritesOnly(false);
        setShelfSortBy('favorites');
        return;
      }
      const defaultDir =
        newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
      const exitingFavoritesPreset =
        shelfSortBase === 'favorites' ||
        (shelfFavoritesOnly && shelfSortBy === 'recent');
      if (exitingFavoritesPreset) {
        setShelfFavoritesOnly(false);
      }
      setShelfSortBy(
        resolveBookSortKey(newBase, defaultDir) as BookshelfSortOption
      );
    },
    [shelfSortBase, shelfFavoritesOnly, shelfSortBy]
  );

  const handleDrawerShelfSortChange = useCallback(
    (newBase: string) => {
      const defaultDir =
        newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
      if (shelfSortBase === 'favorites') {
        setShelfFavoritesOnly(true);
      }
      setShelfSortBy(
        resolveBookSortKey(newBase, defaultDir) as BookshelfSortOption
      );
    },
    [shelfSortBase]
  );

  const handleDrawerShelfDirectionChange = useCallback(
    (newDir: 'asc' | 'desc') => {
      runPreservingScrollPosition(() => {
        if (shelfSortBase === 'favorites') {
          setShelfFavoritesOnly(true);
          setShelfSortBy(
            resolveBookSortKey('recent', newDir) as BookshelfSortOption
          );
          return;
        }
        setShelfSortBy(
          resolveBookSortKey(shelfSortBase, newDir) as BookshelfSortOption
        );
      });
    },
    [shelfSortBase]
  );

  const handleDrawerFavoritesToggle = useCallback(
    (next: boolean) => {
      setShelfFavoritesOnly(next);
      if (!next && shelfSortBase === 'favorites') {
        setShelfSortBy('recent');
      }
    },
    [shelfSortBase]
  );

  const clearShelfFavoritesFilter = useCallback(() => {
    setShelfFavoritesOnly(false);
    if (shelfSortBase === 'favorites') {
      setShelfSortBy('recent');
    }
  }, [shelfSortBase]);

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

  // Dynamic 2-shelf capacity for Bookshelf rack (2 shelves x capacity)
  const shelfCapacity = useBookshelfCapacity();
  const bookshelfPageSize = shelfCapacity * 2;
  // Responsive grid page size for Favorites (2/3/4-column card grid alignment: 12 on mobile, 24 on desktop)
  const favoritesPageSize = isMobile ? 12 : 24;

  // Smart filtered & sorted collection books (Bookshelf)
  const baseShelfBooks = useMemo(() => {
    let filtered = currentShelfBooks;
    if (shelfSortBy === 'downloaded') {
      filtered = filtered.filter((b) => isBookOffline(b.id));
    }
    if (isShelfFavoritesActive) {
      filtered = filtered.filter((b) => favoriteBookIds.includes(b.id));
    }
    return filtered;
  }, [
    currentShelfBooks,
    shelfSortBy,
    isShelfFavoritesActive,
    favoriteBookIds,
    isBookOffline,
  ]);

  const filteredSavedBooks = useMemo(
    () => filterBooksSmart(baseShelfBooks, collectionSearchQuery),
    [baseShelfBooks, collectionSearchQuery]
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

  // Smart filtered & sorted collection books (Favorites)
  const uniqueKnownFavoriteBooks = useMemo(() => {
    return deduplicateRichestBooksById([
      favoriteBooks,
      savedBooks,
      offlineBooks,
      catalogResults,
    ]).filter((b) => favoriteBookIds.includes(b.id));
  }, [
    favoriteBooks,
    offlineBooks,
    catalogResults,
    savedBooks,
    favoriteBookIds,
  ]);

  const baseFavoriteBooks = useMemo(() => {
    if (favoritesSortBy === 'downloaded') {
      return uniqueKnownFavoriteBooks.filter((b) => isBookOffline(b.id));
    }
    return uniqueKnownFavoriteBooks;
  }, [uniqueKnownFavoriteBooks, favoritesSortBy, isBookOffline]);

  const filteredFavoriteBooks = useMemo(
    () => filterBooksSmart(baseFavoriteBooks, collectionSearchQuery),
    [baseFavoriteBooks, collectionSearchQuery]
  );

  const sortedFavoriteBooks = useMemo(
    () => sortBooks(filteredFavoriteBooks, favoritesSortBy),
    [filteredFavoriteBooks, favoritesSortBy]
  );

  const totalFavoritesPages = Math.max(
    1,
    Math.ceil(sortedFavoriteBooks.length / favoritesPageSize)
  );
  const safeFavoritesPage = Math.min(favoritesPage, totalFavoritesPages);
  if (favoritesPage > totalFavoritesPages) {
    setFavoritesPage(totalFavoritesPages);
  }

  const paginatedFavoriteBooks = useMemo(() => {
    const start = (safeFavoritesPage - 1) * favoritesPageSize;
    return sortedFavoriteBooks.slice(start, start + favoritesPageSize);
  }, [sortedFavoriteBooks, safeFavoritesPage, favoritesPageSize]);

  const viewConfig =
    VIEW_CONTENT_CONFIG[activeView as 'catalog' | 'bookshelf' | 'favorites'] ||
    VIEW_CONTENT_CONFIG.catalog;

  const isShelf = activeView === 'bookshelf';
  const isFavorites = activeView === 'favorites';
  const collectionCount = isShelf
    ? currentShelfBooks.length
    : isFavorites
    ? favoriteBookIds.length
    : 0;
  const totalCollectionCount = isShelf
    ? savedBooks.length
    : isFavorites
    ? favoriteBookIds.length
    : 0;
  const filteredCollectionBooks = isShelf
    ? sortedSavedBooks
    : isFavorites
    ? sortedFavoriteBooks
    : [];

  const emptyStateCopy = collectionSearchQuery.trim()
    ? {
        title: `No volumes found matching "${collectionSearchQuery}"`,
        description:
          'Try adjusting your search terms, author name, or clear the search query.',
      }
    : isShelf && isShelfFavoritesActive
    ? {
        title:
          shelfSortBy === 'downloaded' || isViewingDownloaded
            ? isViewingDownloaded
              ? 'No downloaded favorites yet'
              : 'No downloaded favorites on this shelf'
            : 'No favorited volumes on this shelf',
        description:
          shelfSortBy === 'downloaded' || isViewingDownloaded
            ? 'Volumes saved for offline reading and marked as favorites will appear here.'
            : 'Click the heart icon on any volume on this shelf to mark it as a favorite.',
      }
    : isShelf && (shelfSortBy === 'downloaded' || isViewingDownloaded)
    ? {
        title: 'No downloaded volumes',
        description: 'Volumes saved for offline reading will appear here.',
      }
    : isFavorites && favoritesSortBy === 'downloaded'
    ? {
        title: 'No downloaded favorites',
        description:
          'Favorite volumes saved for offline reading will appear here.',
      }
    : {
        title: viewConfig.emptyTitle,
        description: viewConfig.emptyDescription,
      };

  const clearModalCopy =
    confirmClearType === 'favorites'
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
      if (isViewingDownloaded && removeAllOfflineBooks) {
        await removeAllOfflineBooks(currentShelfBooks);
      } else if (!isViewingGeneral && activeShelf && !activeShelf.is_default) {
        await useBookshelfStore.getState().clearCustomShelfBooks(activeShelf.id);
      } else {
        clearSavedBooks();
      }
    } else if (confirmClearType === 'favorites') {
      useBookshelfStore.getState().clearFavoriteBooks();
    }
    setConfirmClearType(null);
  }, [
    confirmClearType,
    isViewingDownloaded,
    removeAllOfflineBooks,
    currentShelfBooks,
    isViewingGeneral,
    activeShelf,
    clearSavedBooks,
  ]);

  const activeFilterCount = isShelf ? bookshelfActiveFilterCount : favoritesActiveFilterCount;
  const clearButtonText = isShelf
    ? isViewingDownloaded
      ? 'Clear Downloaded Shelf'
      : !isViewingGeneral && activeShelf && !activeShelf.is_default
        ? `Clear "${activeShelf.name}" Shelf`
        : viewConfig.clearButtonText
    : viewConfig.clearButtonText;
  const isClearButtonDisabled = isShelf ? collectionCount === 0 : false;
  const collectionSortDirection = isShelf ? shelfSortDir : favoritesSortDir;
  const isToolbarDirectionDisabled = isShelf ? isToolbarShelfDirDisabled : isFavoritesDirDisabled;

  const handleCollectionToolbarSortChange = useCallback(
    (newBase: string) => {
      if (isShelf) {
        handleToolbarShelfSortChange(newBase);
      } else {
        const defaultDir = newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
        setFavoritesSortBy(resolveBookSortKey(newBase, defaultDir) as FavoritesSortOption);
      }
    },
    [isShelf, handleToolbarShelfSortChange]
  );

  const handleCollectionDrawerSortChange = useCallback(
    (newBase: string) => {
      if (isShelf) {
        handleDrawerShelfSortChange(newBase);
      } else {
        const defaultDir = newBase === 'title' || newBase === 'author' ? 'asc' : 'desc';
        setFavoritesSortBy(resolveBookSortKey(newBase, defaultDir) as FavoritesSortOption);
      }
    },
    [isShelf, handleDrawerShelfSortChange]
  );

  const handleCollectionDrawerDirectionChange = useCallback(
    (newDir: 'asc' | 'desc') => {
      if (isShelf) {
        handleDrawerShelfDirectionChange(newDir);
      } else {
        runPreservingScrollPosition(() => {
          setFavoritesSortBy(resolveBookSortKey(favoritesSortBase, newDir) as FavoritesSortOption);
        });
      }
    },
    [isShelf, handleDrawerShelfDirectionChange, favoritesSortBase]
  );

  const handleResetCollectionFilters = useCallback(() => {
    setCollectionSearchQuery('');
    if (isShelf) {
      setActiveBookshelfId(null);
      setShelfSortBy('recent');
      setShelfFavoritesOnly(false);
    } else {
      setFavoritesSortBy('recent');
    }
  }, [isShelf, setActiveBookshelfId]);

  const activeCollectionView = {
    isActive: isShelf || isFavorites,
    isClearButtonDisabled,
    clearButtonText,
    activeFilterCount,
    sortDirection: collectionSortDirection,
    isToolbarDirectionDisabled,
    toolbarProps: {
      sortValue: isShelf ? toolbarShelfSortBase : favoritesSortBase,
      onSortChange: handleCollectionToolbarSortChange,
      sortOptions: isShelf ? BOOKSHELF_BASE_SORT_OPTIONS : FAVORITES_BASE_SORT_OPTIONS,
      sortAriaLabel: isShelf ? 'Sort bookshelf' : 'Sort favorites',
      sortDirection: collectionSortDirection,
      onDirectionToggle: handleCollectionDirectionToggle,
      isDirectionDisabled: isToolbarDirectionDisabled,
    },
    paginationProps: {
      currentPage: isShelf ? safeShelfPage : safeFavoritesPage,
      totalPages: isShelf ? totalShelfPages : totalFavoritesPages,
      pageSize: isShelf ? bookshelfPageSize : favoritesPageSize,
      setCollectionPage: isShelf ? setShelfPage : setFavoritesPage,
    },
    drawerProps: {
      title: isShelf ? 'Bookshelf Filters & Sort' : 'Favorites Filters & Sort',
      subtitle: activeFilterCount > 0 ? `${activeFilterCount} active filters` : 'Customize shelf view',
      activeFilterCount,
      shelfOptions: isShelf ? bookshelfDrawerShelves : undefined,
      selectedShelfId: isShelf ? currentDrawerShelfId : undefined,
      onSelectShelf: isShelf ? handleDrawerSelectShelf : undefined,
      favoritesOnly: isShelf ? isShelfFavoritesActive : undefined,
      onFavoritesOnlyChange: isShelf ? handleDrawerFavoritesToggle : undefined,
      favoritesOnlyCount: isShelf ? shelfFavoritesCount : undefined,
      sortOptions: isShelf ? BOOKSHELF_DRAWER_SORT_OPTIONS : FAVORITES_BASE_SORT_OPTIONS,
      selectedSort: isShelf ? drawerShelfSortBase : favoritesSortBase,
      onSortChange: handleCollectionDrawerSortChange,
      sortDirection: collectionSortDirection,
      onDirectionToggle: handleCollectionDirectionToggle,
      onDirectionChange: handleCollectionDrawerDirectionChange,
      isDirectionDisabled: isShelf ? isDrawerShelfDirDisabled : isFavoritesDirDisabled,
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
    currentShelfBooks,
    activeShelf,
    isViewingDownloaded,
    isViewingGeneral,
    collectionSearchQuery,
    setCollectionSearchQuery,
    shelfSortBy,
    setShelfSortBy,
    shelfFavoritesOnly,
    setShelfFavoritesOnly,
    isShelfFavoritesActive,
    shelfFavoritesCount,
    favoritesSortBy,
    setFavoritesSortBy,
    shelfPage,
    setShelfPage,
    favoritesPage,
    setFavoritesPage,
    isCollectionSearchOpen,
    setIsCollectionSearchOpen,
    isCollectionFilterDrawerOpen,
    setIsCollectionFilterDrawerOpen,
    safeShelfPage,
    safeFavoritesPage,
    totalShelfPages,
    totalFavoritesPages,
    bookshelfPageSize,
    favoritesPageSize,
    paginatedSavedBooks,
    paginatedFavoriteBooks,
    currentDrawerShelfId,
    bookshelfDrawerShelves,
    bookshelfActiveFilterCount,
    favoritesActiveFilterCount,
    shelfSortBase,
    shelfSortDir,
    isShelfDirDisabled,
    drawerShelfSortBase,
    isDrawerShelfDirDisabled,
    toolbarShelfSortBase,
    isToolbarShelfDirDisabled,
    favoritesSortBase,
    favoritesSortDir,
    isFavoritesDirDisabled,
    handleCollectionDirectionToggle,
    handleToolbarShelfSortChange,
    handleDrawerShelfSortChange,
    handleDrawerShelfDirectionChange,
    handleDrawerFavoritesToggle,
    clearShelfFavoritesFilter,
    handleDrawerSelectShelf,
    viewConfig,
    isShelf,
    isFavorites,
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
