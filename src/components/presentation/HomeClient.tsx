'use client';

/**
 * @module src/components/presentation/HomeClient
 * @scope Primary client workspace shell coordinating Catalog browse/search, Bookshelf, Favorites, Notebook, Bookmarks, and lazy-loaded Focus Reader views while registering live state with persistent `<AppShellChromeProvider />`.
 * @invariant Synchronize URL query parameters and `lastCatalogUrl` memory with `useAppShellChrome`, keep `<Navbar />` mounted once under `(app)/layout.tsx` (falling back to standalone `<Navbar />` outside the provider), and render directional view slides via `HEADER_VIEW_ORDER` and `pendingDirectionRef`.
 * @rationale Centralizes multi-view client navigation and lazy reader orchestration in one component beneath the zero-remount app shell chrome.
 * @adr ADR-008, ADR-080, ADR-093
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Navbar } from '@/components/presentation/Navbar';
import {
  useAppShellChrome,
  useRegisterAppShellChrome,
} from '@/components/presentation/AppShellChromeProvider';
import { HeroSearch } from '@/components/presentation/HeroSearch';
import { StickyCatalogToolbar, type ActiveFilterChip } from '@/components/presentation/StickyCatalogToolbar';
import { BookGrid, type BookViewMode } from '@/components/presentation/BookGrid';
import { EditorialQuoteSection } from '@/components/presentation/EditorialQuoteSection';
import { LiteraryQuotes } from '@/components/presentation/LiteraryQuotes';

const loadBookReaderPage = () =>
  import('@/components/reader/BookReaderClient').then((mod) => ({
    default: mod.BookReaderClient,
  }));
const BookReaderPage = React.lazy(loadBookReaderPage);
const loadNotebookView = () =>
  import('@/components/presentation/NotebookView').then((mod) => ({
    default: mod.NotebookView,
  }));
const loadBookmarksView = () =>
  import('@/components/presentation/BookmarksView').then((mod) => ({
    default: mod.BookmarksView,
  }));

const NotebookView = dynamic(loadNotebookView, {
  ssr: false,
  loading: () => (
    <div
      data-testid="notebook-view-loading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 min-h-[50dvh]"
    />
  ),
});
const BookmarksView = dynamic(loadBookmarksView, {
  ssr: false,
  loading: () => (
    <div
      data-testid="bookmarks-view-loading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 min-h-[50dvh]"
    />
  ),
});

export function preloadSecondaryHomeViews(): Promise<unknown[]> {
  return Promise.all([loadNotebookView(), loadBookmarksView()]);
}

import { CatalogOfflineView } from '@/components/presentation/CatalogOfflineView';
import { HomeOverlays, preloadHomeOverlays } from '@/components/presentation/HomeOverlays';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Footer } from '@/components/presentation/Footer';
import { useBooks } from '@/hooks/queries/useBooks';
import { useCatalogFilters, type CatalogView, extractReaderBookIdFromPath } from '@/hooks/useCatalogFilters';
import { useCatalogWindowedPagination } from '@/hooks/useCatalogWindowedPagination';
import { useMobileViewSwipe } from '@/hooks/useMobileViewSwipe';
import { useViewSwipeTransition } from '@/hooks/useViewSwipeTransition';
import { useTouchDevice } from '@/hooks/useTouchDevice';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { useScrollDirection } from '@/hooks/useScrollDirection';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import {
  usePreferencesStore,
  DEFAULT_BOOKSHELF_VIEW_MODE,
} from '@/stores/usePreferencesStore';
import { schedulePreferencesCloudSync } from '@/lib/preferences-sync';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useOfflineToggleConfirm } from '@/hooks/useOfflineToggleConfirm';
import { useOfflineCatalogFallback } from '@/hooks/useOfflineCatalogFallback';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useCollectionAutoHeal } from '@/hooks/useCollectionAutoHeal';
import { usePersonalCollectionsController } from '@/hooks/usePersonalCollectionsController';
import { useHasMounted } from '@/hooks/useHasMounted';
import type { CatalogBook, CatalogResponse } from '@/types/book.types';
import { LayoutGrid, Library, Trash2, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { CollectionToolbar } from '@/components/presentation/CollectionToolbar';
import { BookshelfShelfControls } from '@/components/presentation/bookshelf/BookshelfShelfControls';
import { BookshelfRecommendationsStrip } from '@/components/presentation/bookshelf/BookshelfRecommendationsStrip';
import { Pagination } from '@/components/ui/Pagination';
import { resolveFeaturedBookPayload } from '@/lib/book-metadata';
import { FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { NAVBAR_VIEW_CONFIG, VIEW_CONTENT_CONFIG } from '@/config/views.config';

const NAVBAR_TRANSITION_ORDER: readonly CatalogView[] = [
  'catalog',
  'bookshelf',
  'notebook',
  'bookmarks',
] as const;

const EMPTY_OFFLINE_BOOKS: CatalogBook[] = [];

export interface HomeClientProps {
  initialCatalogData?: CatalogResponse | null;
}

function HomeContent({ initialCatalogData = null }: HomeClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    hasPersistentShell,
    consumePendingNavigationDirection,
    setLastCatalogUrl,
  } = useAppShellChrome();
  const dirParam = searchParams.get('dir');
  const [initialSwipeDir] = useState<'forward' | 'backward' | null>(() => {
    if (dirParam === 'forward' || dirParam === 'backward') return dirParam;
    return consumePendingNavigationDirection();
  });
  const hasMounted = useHasMounted();
  const stickyScrollEnabled = usePreferencesStore((s) => s.stickyScrollEnabled);
  const shelfFavoriteBooks = useBookshelfStore((s) => s.favoriteBooks);
  const shelfBookRatings = useBookshelfStore((s) => s.bookRatings);
  const shelfBookStatuses = useBookshelfStore((s) => s.bookStatuses);
  const bookmarksCount = useReaderStore((s) => Object.keys(s.readingPositions).length);
  const annotationsCount = useAnnotationStore((s) => s.annotations.length);
  const rawBookshelfViewMode = usePreferencesStore((s) => s.bookshelfViewMode);
  const setStoredBookshelfViewMode = usePreferencesStore((s) => s.setBookshelfViewMode);
  const setBookshelfViewMode = useCallback(
    (nextMode: BookViewMode) => {
      setStoredBookshelfViewMode(nextMode);
      schedulePreferencesCloudSync();
    },
    [setStoredBookshelfViewMode]
  );
  const bookshelfViewMode: BookViewMode = hasMounted
    ? rawBookshelfViewMode
    : DEFAULT_BOOKSHELF_VIEW_MODE;
  const { isHeaderVisible, isToolbarVisible, isDocked } = useScrollDirection({
    enabled: stickyScrollEnabled,
  });
  const [selectedDownloadBook, setSelectedDownloadBook] = useState<CatalogBook | null>(null);
  const [selectedPreviewBook, setSelectedPreviewBook] = useState<CatalogBook | null>(null);
  const [activePreviewBookId, setActivePreviewBookId] = useState<number | null>(null);
  const [previewOriginRect, setPreviewOriginRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const [isCatalogSearchOpen, setIsCatalogSearchOpen] = useState(false);
  const [isShelfManageModalOpen, setIsShelfManageModalOpen] = useState(false);

  const { isOffline } = useNetworkStatus();
  const enablePrefetching = usePerformanceTier().enablePrefetching;

  useEffect(() => {
    if (isOffline || !enablePrefetching || typeof window === 'undefined') return;
    const isIdleSupported = typeof window.requestIdleCallback === 'function';
    const idleId = isIdleSupported
      ? window.requestIdleCallback(() => {
          void preloadHomeOverlays();
          void preloadSecondaryHomeViews();
        })
      : window.setTimeout(() => {
          void preloadHomeOverlays();
          void preloadSecondaryHomeViews();
        }, 1500);
    return () => {
      if (isIdleSupported && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      } else {
        window.clearTimeout(idleId);
      }
    };
  }, [isOffline, enablePrefetching]);
  const {
    isBookOffline,
    isLoaded: isOfflineLoaded,
    downloadBook,
    removeBook,
    removeAll,
    downloadingBookId,
    offlineBookIds,
    offlineBooks = EMPTY_OFFLINE_BOOKS,
  } = useOfflineBooks();
  const {
    bookToRemoveOffline,
    handleToggleOfflineBook: handleToggleOffline,
    closeRemoveOfflineModal,
    confirmRemoveOfflineBook,
  } = useOfflineToggleConfirm<CatalogBook>({
    removeBook,
    isBookOffline,
    downloadBook,
  });

  // Proactively warm Reader JS chunks into the Service Worker cache if offline books exist
  useEffect(() => {
    if (hasMounted && offlineBookIds.length > 0) {
      void loadBookReaderPage().catch(() => {});
    }
  }, [hasMounted, offlineBookIds.length]);

  // Detect if the App Shell was served as offline fallback for a /read/[id] route
  const [offlineReaderBookId, setOfflineReaderBookId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return extractReaderBookIdFromPath(window.location.pathname);
    }
    return null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkPath = () => {
      setOfflineReaderBookId(extractReaderBookIdFromPath(window.location.pathname));
    };
    checkPath();
    window.addEventListener('popstate', checkPath);
    return () => window.removeEventListener('popstate', checkPath);
  }, []);

  // Unified collection auto-healing pipeline (Bookshelf & Favorites metadata enrichment)
  const { isHealing, missingFavoriteIds, incompleteSavedIds } = useCollectionAutoHeal();

  // Centralized Catalog Filters Hook
  const {
    activeView,
    favoritesShortcutSeq,
    search,
    topic,
    bookshelf,
    language,
    era,
    sort,
    format,
    page,
    pageSize,
    viewMode,
    isFilterDrawerOpen,
    queryParams,
    activeFilterChips,
    isMobile,
    setActiveView,
    setPage,
    setPageSize,
    setViewMode,
    setIsFilterDrawerOpen,
    handleSearchChange,
    handleTopicChange,
    handleBookshelfChange,
    handleLanguageChange,
    handleEraChange,
    handleSortChange,
    handleFormatChange,
    handleApplyFilters,
    handleResetAllFilters,
    removeFilterChip,
  } = useCatalogFilters();

  // Synchronize browser tab title with the active navigation view using centralized config
  useEffect(() => {
    if (offlineReaderBookId) return;
    const viewEntry = NAVBAR_VIEW_CONFIG[activeView];
    if (activeView === 'catalog' || !viewEntry) {
      document.title = SITE_CONFIG.HOME_TITLE;
    } else {
      document.title = `${SITE_CONFIG.NAME} | ${viewEntry.label}`;
    }
  }, [activeView, offlineReaderBookId]);

  // Remember latest filtered/paginated Catalog URL for returning from /compendium or /account (CN-10)
  useEffect(() => {
    if (activeView !== 'catalog' || offlineReaderBookId) return;
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (topic) params.set('topic', topic);
    if (bookshelf) params.set('bookshelf', bookshelf);
    if (language) params.set('language', language);
    if (era) params.set('era', era);
    if (sort && sort !== 'descending') params.set('sort', sort);
    if (format) params.set('format', format);
    if (page > 1) params.set('page', String(page));
    if (pageSize !== 12) params.set('size', String(pageSize));
    const qs = params.toString();
    setLastCatalogUrl(qs ? `/?${qs}` : null);
  }, [
    activeView,
    offlineReaderBookId,
    search,
    topic,
    bookshelf,
    language,
    era,
    sort,
    format,
    page,
    pageSize,
    setLastCatalogUrl,
  ]);

  const isDefaultCatalogSeedEligible = Boolean(
    initialCatalogData &&
      !isOffline &&
      activeView === 'catalog' &&
      !search &&
      !topic &&
      !bookshelf &&
      !language &&
      !era &&
      !format &&
      sort === 'descending' &&
      page === 1
  );

  // Server Query (seeded with 24h SSR initial catalog batch on default homepage landing)
  const {
    data: booksData,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useBooks(queryParams, {
    enabled: !isOffline && activeView === 'catalog',
    initialData: isDefaultCatalogSeedEligible ? initialCatalogData : undefined,
  });

  // Personal Collections Controller (Bookshelf sorting, filtering, pagination & clear state)
  const {
    savedBooks,
    favoriteBookIds,
    setActiveBookshelfId,
    collectionSearchQuery,
    setCollectionSearchQuery,
    setShelfPage,
    isCollectionSearchOpen,
    setIsCollectionSearchOpen,
    isCollectionFilterDrawerOpen,
    setIsCollectionFilterDrawerOpen,
    confirmClearType,
    setConfirmClearType,
    resolvedOfflineBooks,
    currentShelfBooks,
    isViewingFavorites,
    paginatedSavedBooks,
    isShelf,
    collectionCount,
    totalCollectionCount,
    filteredCollectionBooks,
    emptyStateCopy,
    clearModalCopy,
    handleConfirmClearCollection,
    activeCollectionView,
  } = usePersonalCollectionsController({
    hasMounted,
    activeView,
    isMobile,
    isOffline,
    isBookOffline,
    isOfflineLoaded,
    offlineBooks,
    bookshelfViewMode,
    catalogResults: booksData?.results,
    removeAllOfflineBooks: removeAll,
  });

  // One-shot legacy `/favorites` or `/?view=favorites|likes` shortcut -> select virtual Favorites shelf
  const consumedFavoritesShortcutSeqRef = useRef<number>(0);
  useEffect(() => {
    if (
      favoritesShortcutSeq > 0 &&
      consumedFavoritesShortcutSeqRef.current !== favoritesShortcutSeq
    ) {
      consumedFavoritesShortcutSeqRef.current = favoritesShortcutSeq;
      setActiveBookshelfId(FAVORITES_SHELF_ID);
    }
  }, [favoritesShortcutSeq, setActiveBookshelfId]);

  // Full-page mobile horizontal swipe navigation between header views
  const isAnyModalActive = Boolean(
    isFilterDrawerOpen ||
    selectedDownloadBook ||
    selectedPreviewBook ||
    confirmClearType ||
    bookToRemoveOffline ||
    isShelfManageModalOpen
  );

  const {
    setSwipeDirection,
    transitionClassName,
    clearTransition,
    triggerOrderedTransition,
    handleTransitionAnimationEnd,
  } = useViewSwipeTransition<CatalogView>({
    initialDirection: initialSwipeDir,
    dirParam,
    activeView,
    instantViews: ['catalog'],
    initialTransitioning: true,
    idleTransitionClassName: 'animate-page-turn',
  });

  const isTouchDevice = useTouchDevice();
  const isSwipeEnabled = (isMobile || isTouchDevice) && !isAnyModalActive;

  const { handleTouchStart, handleTouchEnd, handleTouchCancel } = useMobileViewSwipe({
    activeView,
    onViewChange: (view) => {
      if (view === 'account') {
        const dir = activeView === 'catalog' ? 'backward' : 'forward';
        router.push(`${ROUTES.ACCOUNT}?dir=${dir}`);
      } else if (view === 'compendium') {
        const dir = activeView === 'catalog' ? 'forward' : 'backward';
        router.push(`${ROUTES.COMPENDIUM}?dir=${dir}`);
      } else if (view === 'catalog') {
        clearTransition();
        setActiveView('catalog');
      } else {
        setActiveView(view as CatalogView);
      }
    },
    onSwipeDirection: (dir) => {
      setSwipeDirection(dir);
    },
    enabled: isSwipeEnabled,
  });

  // Local offline catalog filtering & sorting when device is offline and downloaded books exist
  const {
    filteredOfflineCatalogBooks,
    paginatedOfflineCatalogBooks,
    hasNextOfflinePage,
  } = useOfflineCatalogFallback({
    isOffline,
    resolvedOfflineBooks,
    search,
    topic,
    bookshelf,
    language,
    authorYearStart: queryParams.authorYearStart,
    authorYearEnd: queryParams.authorYearEnd,
    sort,
    page,
    pageSize,
  });

  const {
    displayedBooks,
    isDisplayLoading,
    isDisplayError,
    hasNextSubPage,
    hasNextPage,
    prefetchNextPage,
    scrollToCatalogSection,
    scrollToCollectionContent,
    handlePageChange,
    handleViewModeChange,
    handlePageSizeChange,
    handleApplyFiltersWithScroll,
    handleResetAllFiltersWithScroll,
    handleSortToggleWithScrollLock,
  } = useCatalogWindowedPagination({
    activeView,
    isOffline,
    booksData,
    isLoading,
    isFetching,
    isError,
    queryParams,
    page,
    pageSize,
    search,
    topic,
    bookshelf,
    language,
    era,
    format,
    sort,
    paginatedOfflineCatalogBooks,
    hasNextOfflinePage,
    paginatedSavedBooks,
    isViewingFavorites,
    missingFavoriteIds,
    isHealing,
    setPage,
    setPageSize,
    setViewMode,
    handleSortChange,
    handleApplyFilters,
    handleResetAllFilters,
  });

  // Convert chips for toolbar interface
  const toolbarChips: ActiveFilterChip[] = activeFilterChips.map((chip) => ({
    id: chip.id,
    label: chip.label,
    onRemove: () => {
      removeFilterChip(chip.id);
      scrollToCatalogSection();
    },
  }));

  const handleGridDownloadClick = useCallback((book: CatalogBook) => {
    setSelectedDownloadBook(book);
  }, []);

  const handleGridPreviewClick = useCallback(
    (
      book: CatalogBook,
      rect?: { top: number; left: number; width: number; height: number }
    ) => {
      setSelectedPreviewBook(book);
      setActivePreviewBookId(book.id);
      setPreviewOriginRect(rect || null);
    },
    []
  );

  const handleGridBrowseCatalog = useCallback(() => {
    clearTransition();
    setActiveView('catalog');
  }, [clearTransition, setActiveView]);

  const handleGridClearSearch = useCallback(() => {
    setCollectionSearchQuery('');
  }, [setCollectionSearchQuery]);

  const handleGridTopicClick = useCallback(
    (topicName: string) => {
      handleTopicChange(topicName);
      if (activeView !== 'catalog') {
        clearTransition();
        setActiveView('catalog');
      }
    },
    [handleTopicChange, activeView, clearTransition, setActiveView]
  );

  const viewConfig =
    VIEW_CONTENT_CONFIG[activeView as 'catalog' | 'bookshelf'] ||
    VIEW_CONTENT_CONFIG.catalog;

  const handleNavbarBrandReset = useCallback(() => {
    setLastCatalogUrl(null);
    handleResetAllFilters();
    setCollectionSearchQuery('');
    setShelfPage(1);
  }, [setLastCatalogUrl, handleResetAllFilters, setCollectionSearchQuery, setShelfPage]);

  const handleNavbarViewChange = useCallback(
    (view: CatalogView) => {
      if (view === activeView) {
        // User clicked the already-active view tab in navbar: reset page to 1 & scroll to top
        if (view === 'catalog') {
          setPage(1);
        } else if (view === 'bookshelf') {
          setShelfPage(1);
        }
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      if (view === 'catalog') {
        // Asymmetric policy: Returning to catalog is instant with zero animation for maximum speed
        clearTransition();
      } else {
        // Navigating to Bookshelf or between collections: Directional slide
        triggerOrderedTransition(NAVBAR_TRANSITION_ORDER, activeView, view);
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'instant' });
        }
      }
      setActiveView(view);
    },
    [activeView, setPage, setShelfPage, clearTransition, triggerOrderedTransition, setActiveView]
  );

  const navbarHasShadow = !(
    activeView === 'catalog' &&
    (!isOffline || resolvedOfflineBooks.length > 0) &&
    isDocked
  );

  useRegisterAppShellChrome({
    activeView,
    isVisible: isHeaderVisible,
    hasShadow: navbarHasShadow,
    hidden: Boolean(offlineReaderBookId),
    onViewChange: handleNavbarViewChange,
    onBrandReset: handleNavbarBrandReset,
  });

  if (offlineReaderBookId) {
    return (
      <React.Suspense fallback={<div className="min-h-dvh bg-background" />}>
        <BookReaderPage />
      </React.Suspense>
    );
  }

  return (
    <div
      className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme touch-pan-y overflow-x-clip"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      {!hasPersistentShell && (
        <Navbar
          activeView={activeView}
          onBrandReset={handleNavbarBrandReset}
          onViewChange={handleNavbarViewChange}
          isVisible={isHeaderVisible}
          hasShadow={navbarHasShadow}
        />
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 transition-all duration-300 touch-pan-y overflow-x-clip focus:outline-hidden"
      >
        {activeView === 'catalog' && (!isOffline || resolvedOfflineBooks.length > 0) && (
          <HeroSearch
            search={search}
            onSearchChange={(val) => {
              handleSearchChange(val);
              if (val) scrollToCatalogSection();
            }}
            selectedTopic={topic}
            onTopicChange={(nextTopic) => {
              handleTopicChange(nextTopic);
              scrollToCatalogSection();
            }}
            selectedLanguage={language}
            onLanguageChange={(nextLang) => {
              handleLanguageChange(nextLang);
              scrollToCatalogSection();
            }}
            featuredBook={isOffline && resolvedOfflineBooks.length > 0 ? resolvedOfflineBooks[0] : undefined}
            onReadFeaturedBook={(featured) => {
              const { bookPayload, bookId } = resolveFeaturedBookPayload(
                featured,
                displayedBooks[0]
              );
              if (bookPayload) {
                useReaderStore.getState().openReader(bookPayload);
              }
              router.push(ROUTES.READ(bookId));
            }}
          />
        )}

        {/* Sticky Sub-Header Toolbar for Catalog View */}
        {activeView === 'catalog' && (!isOffline || resolvedOfflineBooks.length > 0) && (
          <StickyCatalogToolbar
            page={page}
            onPageChange={handlePageChange}
            hasNextPage={hasNextPage}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            onOpenFilters={() => setIsFilterDrawerOpen((prev) => !prev)}
            isFiltersOpen={isFilterDrawerOpen}
            activeFilterCount={toolbarChips.length}
            activeFilterChips={toolbarChips}
            onClearAllFilters={handleResetAllFiltersWithScroll}
            isFetching={isOffline ? false : isFetching}
            onPrefetchNext={prefetchNextPage}
            latencyMs={booksData?.latencyMs}
            catalogSource={booksData?.source}
            isError={isDisplayError}
            pageSize={pageSize}
            onPageSizeChange={handlePageSizeChange}
            isHeaderVisible={isHeaderVisible}
            isVisible={isToolbarVisible}
            isDocked={isDocked}
            isSearchOpen={isCatalogSearchOpen}
            onSearchToggle={() => setIsCatalogSearchOpen((prev) => !prev)}
            searchQuery={search}
            currentSort={sort}
            onSortToggle={handleSortToggleWithScrollLock}
          />
        )}

        <div
          key={`view-transition-${activeView}`}
          data-view-transition-stage="true"
          className={transitionClassName}
          onAnimationEnd={handleTransitionAnimationEnd}
        >
          {activeView === 'notebook' ? (
            <NotebookView
              onBrowseCatalog={() => {
                clearTransition();
                setActiveView('catalog');
              }}
            />
          ) : activeView === 'bookmarks' ? (
            <BookmarksView
              onBrowseCatalog={() => {
                clearTransition();
                setActiveView('catalog');
              }}
            />
          ) : activeView === 'catalog' && isOffline && resolvedOfflineBooks.length === 0 ? (
            <CatalogOfflineView
              savedCount={savedBooks.length}
              favoriteCount={favoriteBookIds.length}
              bookmarksCount={bookmarksCount}
              annotationsCount={annotationsCount}
              onNavigateView={(view) => {
                if (view === 'catalog') {
                  clearTransition();
                } else {
                  triggerOrderedTransition(NAVBAR_TRANSITION_ORDER, activeView, view);
                }
                setActiveView(view);
              }}
              onOpenFavorites={() => {
                setActiveBookshelfId(FAVORITES_SHELF_ID);
                triggerOrderedTransition(NAVBAR_TRANSITION_ORDER, activeView, 'bookshelf');
                setActiveView('bookshelf');
              }}
            />
          ) : (
            <div
              id="catalog-section"
              className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 ${
                activeView === 'catalog' ? 'pt-6 sm:pt-12 pb-8 sm:pb-12' : 'py-6 sm:py-12'
              } scroll-mt-20 sm:scroll-mt-32 [overflow-anchor:none]`}
            >
              {activeView === 'catalog' && toolbarChips.length > 0 && (
                <div
                  data-testid="mobile-active-filter-chips"
                  data-no-swipe
                  className="sm:hidden mb-4 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
                >
                  {toolbarChips.map((chip) => (
                    <span
                      key={chip.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-mono bg-muted text-foreground border border-border shrink-0"
                    >
                      <span>{chip.label}</span>
                      <button
                        type="button"
                        onClick={chip.onRemove}
                        className="hover:text-destructive rounded-full p-0.5 shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                        aria-label={`Remove filter ${chip.label}`}
                        title={`Remove filter: ${chip.label}`}
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </span>
                  ))}
                  {toolbarChips.length > 1 && (
                    <button
                      type="button"
                      onClick={handleResetAllFiltersWithScroll}
                      className="text-xs font-mono text-primary hover:underline px-1.5 py-1 shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                    >
                      Clear all
                    </button>
                  )}
                </div>
              )}
              {activeView === 'catalog' && isOffline && (
                <div
                  data-testid="catalog-offline-downloaded-banner"
                  className="mb-6 flex items-center justify-center gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm font-medium text-amber-800 dark:text-amber-300 sepia:text-amber-300"
                >
                  <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Offline Mode — Browsing your {resolvedOfflineBooks.length} downloaded{' '}
                    {resolvedOfflineBooks.length === 1 ? 'volume' : 'volumes'}
                  </span>
                </div>
              )}

              {/* Booksaw Centered Section Header */}
              <SectionHeader
                titleAs={activeView === 'catalog' ? 'h2' : 'h1'}
                eyebrow={viewConfig.eyebrow}
                title={viewConfig.getTitle({ search, topic, bookshelf, era, sort })}
                subtitle={
                  activeView === 'bookshelf' && isViewingFavorites
                    ? missingFavoriteIds.length > 0 && isHealing
                      ? `You have ${collectionCount} titles in your favorites (hydrating catalog metadata...)`
                      : `You have ${collectionCount} titles in your favorites`
                    : activeView === 'bookshelf' && incompleteSavedIds.length > 0 && isHealing
                    ? `You have ${collectionCount} titles preserved on your personal shelf (verifying public domain clearance...)`
                    : viewConfig.getSubtitle({
                        count: collectionCount,
                        booksData:
                          activeView === 'catalog' && isOffline
                            ? {
                                count: filteredOfflineCatalogBooks.length,
                                next: null,
                                previous: null,
                                results: filteredOfflineCatalogBooks,
                              }
                            : booksData,
                        displayedCount: displayedBooks.length,
                      })
                }
              >
                {viewConfig.clearType && totalCollectionCount > 0 && (
                  <div className="pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={activeCollectionView.isClearButtonDisabled}
                      onClick={() => setConfirmClearType(viewConfig.clearType!)}
                      className="text-destructive border-border hover:border-destructive hover:bg-destructive/10 gap-1.5 text-xs font-mono uppercase disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {activeCollectionView.clearButtonText}
                    </Button>
                  </div>
                )}
              </SectionHeader>

              {/* Collection Toolbar for Bookshelf */}
              {viewConfig.collectionName && totalCollectionCount > 0 && (
                <CollectionToolbar
                  searchQuery={collectionSearchQuery}
                  onSearchChange={setCollectionSearchQuery}
                  searchPlaceholder={viewConfig.searchPlaceholder!}
                  searchTypewriter={viewConfig.searchTypewriter}
                  searchAriaLabel={`Search ${viewConfig.collectionName}`}
                  clearAriaLabel={`Clear ${viewConfig.collectionName} search`}
                  totalCount={collectionCount}
                  filteredCount={filteredCollectionBooks.length}
                  {...activeCollectionView.toolbarProps}
                  extraControls={
                    <SegmentedControl<BookViewMode>
                      value={bookshelfViewMode}
                      onChange={setBookshelfViewMode}
                      toggleOnActiveClick={true}
                      className="flex items-center bg-muted rounded-lg border border-border overflow-hidden"
                      optionClassName="p-2.5 sm:p-2 rounded-md text-xs transition-all cursor-pointer"
                      activeClassName="bg-card text-foreground shadow-xs ring-2 ring-inset ring-muted"
                      inactiveClassName="text-muted-foreground hover:text-foreground"
                      options={[
                        {
                          value: 'grid',
                          icon: <LayoutGrid className="w-4 h-4 sm:w-3.5 sm:h-3.5" />,
                          ariaLabel: 'Grid view',
                          title:
                            bookshelfViewMode === 'grid'
                              ? 'Cover Grid View active (click to switch to Spine Shelf View)'
                              : 'Cover Grid View (2:3 Portrait Cards)',
                        },
                        {
                          value: 'shelf',
                          icon: <Library className="w-4 h-4 sm:w-3.5 sm:h-3.5" />,
                          ariaLabel: 'Shelf view',
                          title:
                            bookshelfViewMode === 'shelf'
                              ? 'Spine Shelf View active (click to switch to Cover Grid View)'
                              : 'Spine Shelf View (Architectural Bookcase)',
                        },
                      ]}
                    />
                  }
                  singleRowOnMobile={true}
                  hiddenOnMobile={true}
                  className="mb-4 sm:mb-6"
                />
              )}

              {/* Always-visible Multi-Shelf Bar & Modals above Shelf/Card Views on Bookshelf */}
              {isShelf && (
                <div className="mb-4 sm:mb-6">
                  <BookshelfShelfControls
                    books={currentShelfBooks}
                    totalBooksCount={savedBooks.length}
                    favoritesCount={favoriteBookIds.length}
                    downloadedCount={resolvedOfflineBooks.length}
                    onModalOpenChange={setIsShelfManageModalOpen}
                  />
                </div>
              )}

              {/* Book Catalog / Bookshelf Grid */}
              {activeView === 'catalog' && (
                <h2 className="sr-only">Public Domain Book Catalog</h2>
              )}
              <BookGrid
                key={activeView}
                books={displayedBooks}
                isLoading={isDisplayLoading}
                isError={isDisplayError}
                onRetry={refetch}
                page={page}
                pageSize={pageSize}
                onPageChange={activeView === 'catalog' ? handlePageChange : undefined}
                onPrefetchNextPage={
                  activeView === 'catalog' &&
                  !isOffline &&
                  !hasNextSubPage &&
                  Boolean(booksData?.next)
                    ? prefetchNextPage
                    : undefined
                }
                hasNextPage={hasNextPage}
                onDownloadClick={handleGridDownloadClick}
                onPreviewClick={handleGridPreviewClick}
                activePreviewBookId={activePreviewBookId}
                viewMode={activeView === 'bookshelf' ? bookshelfViewMode : viewMode}
                onViewModeChange={
                  activeView === 'bookshelf' ? setBookshelfViewMode : handleViewModeChange
                }
                showViewToggle={false} // Managed by StickyToolbar / CollectionToolbar
                onBrowseCatalog={handleGridBrowseCatalog}
                searchQuery={collectionSearchQuery}
                onClearSearch={collectionSearchQuery.trim() ? handleGridClearSearch : undefined}
                activeView={activeView}
                isViewingFavorites={isShelf && isViewingFavorites}
                onTopicClick={handleGridTopicClick}
                emptyTitle={emptyStateCopy.title}
                emptyDescription={emptyStateCopy.description}
              />

              {/* Pagination for Bookshelf (Threshold-based, hides when <= 12 items on mobile or <= 24 on PC) */}
              {isShelf && (
                <Pagination
                  currentPage={activeCollectionView.paginationProps.currentPage}
                  totalPages={activeCollectionView.paginationProps.totalPages}
                  onPageChange={(newPage) => {
                    activeCollectionView.paginationProps.setCollectionPage(newPage);
                    scrollToCollectionContent();
                  }}
                  totalItems={filteredCollectionBooks.length}
                  pageSize={activeCollectionView.paginationProps.pageSize}
                  className="mt-8"
                />
              )}

              {/* Keyless Edge-CDN-Shared Bookshelf Recommendations */}
              {isShelf && !isOffline && totalCollectionCount > 0 && (
                <BookshelfRecommendationsStrip
                  savedBooks={savedBooks}
                  favoriteBooks={shelfFavoriteBooks}
                  favoriteBookIds={favoriteBookIds}
                  bookRatings={shelfBookRatings}
                  bookStatuses={shelfBookStatuses}
                  isOffline={isOffline}
                  onPreviewClick={handleGridPreviewClick}
                  onDownloadClick={handleGridDownloadClick}
                  onTopicClick={handleGridTopicClick}
                />
              )}
            </div>
          )}
        </div>

        {/* Booksaw Editorial Classic of the Day Section */}
        {activeView === 'catalog' && !isOffline && <EditorialQuoteSection />}

        {/* Booksaw 3-Column Literary Quotes & Passages */}
        {activeView === 'catalog' && !isOffline && <LiteraryQuotes />}
      </main>

      {(() => {
        const closePreview = () => {
          setSelectedPreviewBook(null);
          setActivePreviewBookId(null);
          setPreviewOriginRect(null);
        };
        const readPreviewBook = (book: CatalogBook) => {
          closePreview();
          useReaderStore.getState().openReader(book);
          router.push(ROUTES.READ(book.id));
        };
        return (
          <HomeOverlays
            activeView={activeView}
            selectedPreviewBook={selectedPreviewBook}
            previewOriginRect={previewOriginRect}
            isPreviewOffline={Boolean(selectedPreviewBook && isBookOffline(selectedPreviewBook.id))}
            isPreviewDownloading={Boolean(
              selectedPreviewBook && downloadingBookId === selectedPreviewBook.id
            )}
            onTogglePreviewOffline={(targetBook) => {
              if (
                targetBook.content_format === 'none' &&
                !isBookOffline(targetBook.id)
              ) {
                return;
              }
              return handleToggleOffline(targetBook);
            }}
            onWillClosePreview={() => setActivePreviewBookId(null)}
            onClosePreview={closePreview}
            onReadPreviewBook={readPreviewBook}
            onDownloadFromMobileSheet={(book) => {
              closePreview();
              setSelectedDownloadBook(book);
            }}
            selectedDownloadBook={selectedDownloadBook}
            onCloseDownloadDrawer={() => setSelectedDownloadBook(null)}
            isFilterDrawerOpen={isFilterDrawerOpen}
            onCloseFilterDrawer={() => setIsFilterDrawerOpen(false)}
            era={era}
            onEraChange={handleEraChange}
            sort={sort}
            onSortChange={handleSortChange}
            topic={topic}
            onTopicChange={handleTopicChange}
            bookshelf={bookshelf}
            onBookshelfChange={handleBookshelfChange}
            language={language}
            onLanguageChange={handleLanguageChange}
            format={format}
            onFormatChange={handleFormatChange}
            onApplyFilters={handleApplyFiltersWithScroll}
            onResetAllFilters={handleResetAllFiltersWithScroll}
            catalogFilterCount={toolbarChips.length}
            isCatalogSearchOpen={isCatalogSearchOpen}
            onCloseCatalogSearch={() => setIsCatalogSearchOpen(false)}
            catalogSearchQuery={search}
            onCatalogSearchChange={handleSearchChange}
            onSubmitCatalogSearch={(query) => {
              if (query) {
                scrollToCatalogSection();
              }
            }}
            isCollectionViewActive={activeCollectionView.isActive}
            collectionSearchQuery={collectionSearchQuery}
            onCollectionSearchChange={setCollectionSearchQuery}
            isCollectionSearchOpen={isCollectionSearchOpen}
            onToggleCollectionSearch={() => setIsCollectionSearchOpen((prev) => !prev)}
            onCloseCollectionSearch={() => setIsCollectionSearchOpen(false)}
            isCollectionFilterDrawerOpen={isCollectionFilterDrawerOpen}
            onToggleCollectionFilterDrawer={() =>
              setIsCollectionFilterDrawerOpen((prev) => !prev)
            }
            onCloseCollectionFilterDrawer={() => setIsCollectionFilterDrawerOpen(false)}
            collectionViewConfig={viewConfig}
            totalCollectionCount={totalCollectionCount}
            collectionDrawerProps={activeCollectionView.drawerProps}
            collectionBottomDockProps={{
              ...activeCollectionView.bottomDockProps,
              layoutMode: bookshelfViewMode,
              onLayoutModeToggle: () =>
                setBookshelfViewMode(bookshelfViewMode === 'shelf' ? 'grid' : 'shelf'),
            }}
            confirmClearType={confirmClearType}
            clearModalCopy={clearModalCopy}
            onCloseClearModal={() => setConfirmClearType(null)}
            onConfirmClearCollection={handleConfirmClearCollection}
            bookToRemoveOffline={bookToRemoveOffline}
            onCloseRemoveOfflineModal={closeRemoveOfflineModal}
            onConfirmRemoveOfflineBook={confirmRemoveOfflineBook}
          />
        );
      })()}

      <Footer hasFloatingDock />
    </div>
  );
}

export function HomeClient({ initialCatalogData = null }: HomeClientProps) {
  return (
    <React.Suspense fallback={<div className="min-h-dvh bg-background" />}>
      <HomeContent initialCatalogData={initialCatalogData} />
    </React.Suspense>
  );
}
