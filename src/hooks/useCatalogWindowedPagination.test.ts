import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCatalogWindowedPagination } from './useCatalogWindowedPagination';
import type { CatalogBook, CatalogResponse } from '@/types/book.types';

vi.mock('@/hooks/queries/useBooks', () => ({
  usePrefetchNextPage: () => vi.fn(),
}));

const makeBook = (id: number): CatalogBook => ({
  id,
  title: `Book ${id}`,
  authors: [{ name: 'Author' }],
  translators: [],
  subjects: [],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 100,
  content_format: 'txt',
});

describe('useCatalogWindowedPagination', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('slices 24-item batches, skips partial trailing pages on next, and auto-clamps out-of-range page', () => {
    const setPage = vi.fn();
    const booksData: CatalogResponse = {
      count: 40,
      next: 'cursor-2',
      previous: null,
      results: Array.from({ length: 14 }, (_, i) => makeBook(i + 1)),
    };

    const baseOpts = {
      activeView: 'catalog' as const,
      isOffline: false,
      booksData,
      isLoading: false,
      isFetching: false,
      isError: false,
      queryParams: {},
      pageSize: 8,
      paginatedOfflineCatalogBooks: [],
      hasNextOfflinePage: false,
      paginatedSavedBooks: [],
      isViewingFavorites: false,
      missingFavoriteIds: [],
      isHealing: false,
      setPage,
      setPageSize: vi.fn(),
      setViewMode: vi.fn(),
      handleSortChange: vi.fn(),
      handleApplyFilters: vi.fn(),
      handleResetAllFilters: vi.fn(),
    };

    const { result, rerender } = renderHook(
      (props: { page: number }) =>
        useCatalogWindowedPagination({ ...baseOpts, page: props.page }),
      { initialProps: { page: 1 } }
    );

    expect(result.current.displayedBooks).toHaveLength(8);
    expect(result.current.hasNextSubPage).toBe(true);
    expect(result.current.hasNextPage).toBe(true);

    // Page 2 has remaining 6 items; advancing from page 2 skips empty page 3 to batch 2 (page 4)
    rerender({ page: 2 });
    expect(result.current.displayedBooks).toHaveLength(6);
    expect(result.current.hasNextSubPage).toBe(false);
    act(() => {
      result.current.handlePageChange(3);
    });
    expect(setPage).toHaveBeenCalledWith(4);

    // Auto-clamp when deep-linked onto empty page 3 (sliceStart 16 >= 14) -> clamps to page 2
    setPage.mockClear();
    rerender({ page: 3 });
    expect(setPage).toHaveBeenCalledWith(2);
  });

  it('toggles sort direction with scroll lock', () => {
    const handleSortChange = vi.fn();
    const { result } = renderHook(() =>
      useCatalogWindowedPagination({
        activeView: 'catalog',
        isOffline: false,
        booksData: null,
        isLoading: false,
        isFetching: false,
        isError: false,
        queryParams: {},
        page: 1,
        pageSize: 12,
        sort: 'popular',
        paginatedOfflineCatalogBooks: [],
        hasNextOfflinePage: false,
        paginatedSavedBooks: [],
        isViewingFavorites: false,
        missingFavoriteIds: [],
        isHealing: false,
        setPage: vi.fn(),
        setPageSize: vi.fn(),
        setViewMode: vi.fn(),
        handleSortChange,
        handleApplyFilters: vi.fn(),
        handleResetAllFilters: vi.fn(),
      })
    );

    act(() => {
      result.current.handleSortToggleWithScrollLock();
    });
    expect(handleSortChange).toHaveBeenCalledWith('descending');
  });
});
