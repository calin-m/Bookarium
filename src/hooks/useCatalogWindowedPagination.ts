'use client';

/**
 * @module src/hooks/useCatalogWindowedPagination
 * @scope Windowed 24-batch sub-pagination, predictive next-page prefetching (`usePrefetchNextPage`), defensive partial-batch auto-clamping, smooth `#catalog-section` scrolling, and sort scroll-lock RAF restoration for `HomeClient`.
 * @invariant Keep `pendingPageScrollRef` and `pendingSortScrollLockRef` strictly inside callbacks/effects (zero render-phase `.current` reads/writes), skip unpopulated trailing slices when advancing past a partial upstream batch, and auto-clamp deep-linked out-of-range sub-pages cleanly once loaded.
 * @rationale Extracting ~165 lines of windowed batch slicing and scroll choreography keeps `HomeClient` focused on view switching, offline fallback orchestration, and overlay wiring.
 * @adr ADR-010, ADR-038, ADR-080
 */

import { useEffect, useRef, useCallback } from 'react';
import type { CatalogBook, CatalogResponse } from '@/types/book.types';
import { usePrefetchNextPage } from '@/hooks/queries/useBooks';
import { smartScrollToContent } from '@/lib/scroll-utils';

type CatalogQueryParams = Parameters<typeof usePrefetchNextPage>[0];

export interface UseCatalogWindowedPaginationOptions<TFilters = Record<string, unknown>> {
  activeView: 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
  isOffline: boolean;
  booksData?: CatalogResponse | null;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  queryParams: CatalogQueryParams;
  page: number;
  pageSize: number;
  search?: string;
  topic?: string;
  bookshelf?: string;
  language?: string;
  era?: string;
  format?: string;
  sort?: string;
  paginatedOfflineCatalogBooks: CatalogBook[];
  hasNextOfflinePage: boolean;
  paginatedSavedBooks: CatalogBook[];
  isViewingFavorites: boolean;
  missingFavoriteIds: number[];
  isHealing: boolean;
  setPage: (page: number) => void;
  setPageSize: (size: number) => void;
  setViewMode: (mode: 'grid' | 'shelf') => void;
  handleSortChange: (sort: 'popular' | 'descending' | 'ascending') => void;
  handleApplyFilters: (filters: TFilters) => void;
  handleResetAllFilters: () => void;
}

export function useCatalogWindowedPagination<TFilters = Record<string, unknown>>({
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
}: UseCatalogWindowedPaginationOptions<TFilters>) {
  // Windowed Chunk Sub-Pagination Calculations
  const subPagesPerBatch = Math.max(1, Math.floor(24 / pageSize));
  const subIndex = (page - 1) % subPagesPerBatch;
  const sliceStart = subIndex * pageSize;
  const sliceEnd = sliceStart + pageSize;
  const hasNextSubPage = Boolean(booksData?.results && sliceEnd < booksData.results.length);
  const hasNextPage = isOffline
    ? hasNextOfflinePage
    : hasNextSubPage || Boolean(booksData?.next);

  // Predictive Next-Page Prefetching (triggers when approaching next upstream 24-batch)
  const isUnfilteredDefaultBrowse =
    !search && !topic && !bookshelf && !language && !era && !format;
  const isApproachingBatchEnd = subIndex >= Math.max(0, subPagesPerBatch - 1);
  const prefetchNextPage = usePrefetchNextPage(
    queryParams,
    !isOffline && activeView === 'catalog' && isApproachingBatchEnd && Boolean(booksData?.next),
    { enableIdlePrefetch: isUnfilteredDefaultBrowse }
  );

  const pendingPageScrollRef = useRef<number | null>(null);
  const pendingSortScrollLockRef = useRef<number | null>(null);

  const scrollToCatalogSection = useCallback(() => {
    if (typeof window !== 'undefined') {
      const el = document.getElementById('catalog-section');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, []);

  const scrollToCollectionContent = useCallback(() => {
    if (typeof window !== 'undefined') {
      const didScroll = smartScrollToContent('catalog-section', { offsetTop: 80 });
      if (!didScroll) {
        scrollToCatalogSection();
      }
    }
  }, [scrollToCatalogSection]);

  const handlePageChange = useCallback(
    (newPage: number) => {
      const resolvedPage =
        !isOffline &&
        activeView === 'catalog' &&
        newPage > page &&
        !hasNextSubPage &&
        Boolean(booksData?.next)
          ? (Math.floor((page - 1) / subPagesPerBatch) + 1) * subPagesPerBatch + 1
          : newPage;
      pendingPageScrollRef.current = resolvedPage;
      setPage(resolvedPage);
      scrollToCatalogSection();
    },
    [isOffline, activeView, page, hasNextSubPage, booksData?.next, subPagesPerBatch, setPage, scrollToCatalogSection]
  );

  const handleViewModeChange = useCallback(
    (mode: 'grid' | 'shelf') => {
      setViewMode(mode);
      scrollToCatalogSection();
    },
    [setViewMode, scrollToCatalogSection]
  );

  const handlePageSizeChange = useCallback(
    (newSize: number) => {
      setPageSize(newSize);
      scrollToCatalogSection();
    },
    [setPageSize, scrollToCatalogSection]
  );

  const handleApplyFiltersWithScroll = useCallback(
    (filters: TFilters) => {
      handleApplyFilters(filters);
      scrollToCatalogSection();
    },
    [handleApplyFilters, scrollToCatalogSection]
  );

  const handleResetAllFiltersWithScroll = useCallback(() => {
    handleResetAllFilters();
    scrollToCatalogSection();
  }, [handleResetAllFilters, scrollToCatalogSection]);

  const handleSortToggleWithScrollLock = useCallback(() => {
    if (typeof window !== 'undefined') {
      pendingSortScrollLockRef.current = window.scrollY || 0;
    }
    const nextSort = sort === 'popular' ? 'descending' : 'popular';
    handleSortChange(nextSort);
  }, [sort, handleSortChange]);

  // Derive displayed books with windowed sub-page slicing based on active view
  let displayedBooks = isOffline
    ? paginatedOfflineCatalogBooks
    : (booksData?.results || []).slice(sliceStart, sliceEnd);
  let isDisplayLoading = isOffline ? false : isLoading || isFetching;
  let isDisplayError = isOffline ? false : isError;

  if (activeView === 'bookshelf') {
    displayedBooks = paginatedSavedBooks;
    isDisplayLoading = isViewingFavorites && missingFavoriteIds.length > 0 && isHealing;
    isDisplayError = false;
  }

  // Defensive sub-page auto-clamp for partial trailing upstream batches
  useEffect(() => {
    if (
      activeView === 'catalog' &&
      !isOffline &&
      !isDisplayLoading &&
      !isDisplayError &&
      booksData &&
      booksData.results.length > 0 &&
      sliceStart >= booksData.results.length
    ) {
      const batchStartPage = Math.floor((page - 1) / subPagesPerBatch) * subPagesPerBatch + 1;
      const lastPopulatedOffset = Math.max(0, Math.ceil(booksData.results.length / pageSize) - 1);
      const clampedPage = batchStartPage + lastPopulatedOffset;
      if (clampedPage !== page) {
        setPage(clampedPage);
      }
    }
  }, [
    activeView,
    isOffline,
    isDisplayLoading,
    isDisplayError,
    booksData,
    sliceStart,
    page,
    subPagesPerBatch,
    pageSize,
    setPage,
  ]);

  useEffect(() => {
    if (!isDisplayLoading && pendingPageScrollRef.current !== null) {
      if (pendingPageScrollRef.current === page) {
        scrollToCatalogSection();
      }
      pendingPageScrollRef.current = null;
    }
  }, [isDisplayLoading, page, scrollToCatalogSection]);

  useEffect(() => {
    if (pendingSortScrollLockRef.current === null || isDisplayLoading) return;
    const targetY = pendingSortScrollLockRef.current;
    const rafId = requestAnimationFrame(() => {
      pendingSortScrollLockRef.current = null;
      if (typeof window !== 'undefined' && Math.abs((window.scrollY || 0) - targetY) > 2) {
        window.scrollTo({ top: targetY, behavior: 'instant' as ScrollBehavior });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isDisplayLoading, booksData]);

  return {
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
  };
}
