import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { HomeClient as Home } from './HomeClient';
import { SITE_CONFIG } from '@/config/site-config';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import { mockBooks } from '@/mocks/handlers';
import { ROUTES } from '@/config/routes';

export const mockPush = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  useRouter: () => ({
    push: (...args: any[]) => mockPush(...args),
    replace: vi.fn(),
  }),
  usePathname: () => (typeof window !== 'undefined' ? window.location.pathname : '/'),
  useSearchParams: () => {
    if (mockSearchParams.toString()) {
      return mockSearchParams;
    }
    return new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  },
}));

const pageMockBooks = mockBooks.slice(0, 6);

const mockUsePrefetchNextPage = vi.fn();

vi.mock('@/hooks/queries/useBooks', () => ({
  useBooks: () => ({
    data: {
      count: pageMockBooks.length,
      next: '/api/books?page=2',
      previous: null,
      results: pageMockBooks,
      source: 'supabase',
      latencyMs: 140,
      clientCountry: 'RO',
      jurisdictionRule: 'LIFE_70',
    },
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  usePrefetchNextPage: (...args: any[]) => {
    mockUsePrefetchNextPage(...args);
    return vi.fn();
  },
  useFeaturedQuotes: () => ({
    data: {},
    isLoading: false,
    isError: false,
  }),
  useQuoteEnrichedBooks: () => ({
    data: [],
    isPoolSettled: true,
    isLoading: false,
    isError: false,
  }),
}));

vi.mock('@/hooks/queries/useBookContent', () => ({
  useBookContent: () => ({
    data: 'Sample book text content',
    isLoading: false,
    isError: false,
  }),
}));

vi.mock('@/components/presentation/LiteraryQuotes', () => ({
  LiteraryQuotes: () => <section data-testid="literary-quotes">Words That Shaped Humanity</section>,
}));

vi.mock('@/components/presentation/Footer', () => ({
  Footer: () => <footer data-testid="footer-mock">Footer</footer>,
}));

vi.mock('@/components/reader/BookReaderClient', () => ({
  BookReaderClient: ({ bookId }: { bookId?: string }) => (
    <div data-testid="mock-book-reader-client">Reader {bookId}</div>
  ),
}));

vi.mock('@/components/presentation/HeroFeaturedBook3D', () => ({
  HeroFeaturedBook3D: ({ onReadFeaturedBook, featuredBook }: { onReadFeaturedBook?: (b: any) => void; featuredBook?: any }) => (
    <div data-testid="mock-hero-3d-book">
      Featured 3D Book
      <button
        type="button"
        data-testid="read-featured-btn"
        onClick={() => onReadFeaturedBook?.(featuredBook || mockBooks[0])}
      >
        Read Featured
      </button>
      <button
        type="button"
        data-testid="read-featured-empty-btn"
        onClick={() => onReadFeaturedBook?.(undefined)}
      >
        Read Featured Empty
      </button>
      <button
        type="button"
        data-testid="read-featured-minimal-btn"
        onClick={() => onReadFeaturedBook?.({ id: 1342, title: 'Pride and Prejudice' })}
      >
        Read Featured Minimal
      </button>
    </div>
  ),
}));

const mockIsBookOffline = vi.fn().mockReturnValue(false);
const mockRemoveBook = vi.fn().mockResolvedValue(true);
const mockRemoveAll = vi.fn().mockResolvedValue(undefined);
const mockDownloadBook = vi.fn().mockResolvedValue(true);
let mockOfflineBooks: any[] = [];

vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBookIds: mockOfflineBooks.map((b) => b.id),
    offlineBooks: mockOfflineBooks,
    isLoading: false,
    downloadingIds: [],
    storageQuota: null,
    downloadBook: mockDownloadBook,
    removeBook: mockRemoveBook,
    removeAll: mockRemoveAll,
    isBookOffline: mockIsBookOffline,
    isBookDownloading: vi.fn().mockReturnValue(false),
    refreshOfflineList: vi.fn().mockResolvedValue(undefined),
  }),
}));

const testQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      gcTime: Infinity,
      staleTime: Infinity,
    },
  },
});

function renderHome() {
  let utils: any;
  act(() => {
    utils = render(
      <QueryClientProvider client={testQueryClient}>
        <Home />
      </QueryClientProvider>
    );
  });
  return utils;
}

describe('Home page integration', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockSearchParams = new URLSearchParams();
    testQueryClient.clear();
    useBookshelfStore.getState().clearBookshelf();
    useReaderStore.setState({ isOpen: false, currentBook: null });
    usePreferencesStore.getState().resetAllPreferencesStore();
  });

  it('should render catalog, hero search, sticky toolbar, and books list', () => {
    renderHome();

    expect(screen.getByText(/Timeless Literature/i)).toBeInTheDocument();
    expect(screen.getByTestId('sticky-catalog-toolbar')).toBeInTheDocument();
    expect(screen.getByTestId(`book-card-${mockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Classic of the Day/i })).toBeInTheDocument();
    expect(
      screen.getByText(/Displaying 6 of 6 public domain volumes/i)
    ).toBeInTheDocument();
  });

  it('should handle search, topic, and language change interactions', () => {
    renderHome();

    const searchInput = screen.getByTestId('search-input');
    fireEvent.change(searchInput, { target: { value: 'Frankenstein' } });
    const searchBtn = screen.getByRole('button', { name: /^Search$/i });
    fireEvent.click(searchBtn);

    const topicChip = screen.getByTestId('topic-chip-philosophy');
    fireEvent.click(topicChip);

    const langSelect = screen.getByTestId('language-select');
    fireEvent.change(langSelect, { target: { value: 'en' } });

    expect(screen.getByText(/Search Catalog/i)).toBeInTheDocument();
  });

  it('should open advanced filter drawer and apply era and sort filters', () => {
    renderHome();

    const openFiltersBtn = screen.getByTestId('open-filters-btn');
    fireEvent.click(openFiltersBtn);

    expect(screen.getByTestId('advanced-filter-drawer')).toBeInTheDocument();

    const eraOption = screen.getByTestId('era-option-victorian');
    fireEvent.click(eraOption);

    const applyBtn = screen.getByTestId('apply-filters-btn');
    fireEvent.click(applyBtn);

    expect(screen.queryByTestId('advanced-filter-drawer')).not.toBeInTheDocument();
    expect(
      within(screen.getByTestId('sticky-catalog-toolbar')).getByText(
        /19th Century Victorian & Romantic/i
      )
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('mobile-active-filter-chips')).getByText(
        /19th Century Victorian & Romantic/i
      )
    ).toBeInTheDocument();
  });

  it('should switch to bookshelf view and require confirmation to clear shelf', () => {
    useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
    renderHome();

    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);

    expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
    expect(screen.getByText(/You have 1 titles preserved on your personal shelf/i)).toBeInTheDocument();

    const clearBtn = screen.getByRole('button', { name: /Clear Shelf/i });
    fireEvent.click(clearBtn);

    // Confirmation dialog appears
    expect(screen.getByText('Clear Personal Bookshelf')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to clear your bookshelf/i)).toBeInTheDocument();

    // Cancel preserves shelf
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);

    // Click again and confirm
    fireEvent.click(clearBtn);
    const confirmBtn = screen.getByRole('button', { name: /Yes, Clear Shelf/i });
    fireEvent.click(confirmBtn);
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
  });

  it('should switch to Favorites virtual shelf inside Bookshelf and require confirmation to clear favorites', () => {
    useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0]);
    renderHome();

    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);

    const favPill = screen.getByTestId('favorites-shelf-pill');
    fireEvent.click(favPill);

    expect(screen.getByText('Reading Shelf')).toBeInTheDocument();

    const clearFavBtn = screen.getByRole('button', { name: /Clear Favorites/i });
    fireEvent.click(clearFavBtn);

    // Confirmation dialog appears
    expect(screen.getByText('Clear Favorite Books')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to clear your favorites/i)).toBeInTheDocument();

    // Cancel preserves favorites
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(1);

    // Click again and confirm
    fireEvent.click(clearFavBtn);
    const confirmBtn = screen.getByRole('button', { name: /Yes, Clear Favorites/i });
    fireEvent.click(confirmBtn);
    expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(0);
  });

  it('persists Bookshelf [Grid | Shelf] view mode in preferences and keeps Favorites pill visible in both modes', async () => {
    useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0]);
    renderHome();

    // Switch Catalog to grid explicitly, then visit Bookshelf (defaults to Shelf)
    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);

    expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
    const favPill = screen.getByTestId('favorites-shelf-pill');
    expect(favPill).toBeInTheDocument();

    // Switch Bookshelf to Book Cards (grid) via toolbar SegmentedControl -> persists locally & shows card grid
    const gridBtns = screen.getAllByRole('button', { name: /Grid view/i });
    fireEvent.click(gridBtns[gridBtns.length - 1]);
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('grid');

    fireEvent.click(favPill);
    expect(screen.getByTestId(`book-card-${mockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId('bookshelf-rack')).not.toBeInTheDocument();
    expect(screen.getByTestId('favorites-shelf-pill')).toBeInTheDocument();

    // Toggle back to Shelf view via mobile bottom dock layout button
    fireEvent.click(screen.getByTestId('collection-dock-layout-mode-btn'));
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
    expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
  });

  it('adapts top clear button and confirmation modal to the active custom shelf or downloaded shelf', async () => {
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0], mockBooks[1]],
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, is_public: true, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-1',
          user_id: 'user-1',
          book_id: mockBooks[0].id,
          created_at: '',
        },
        {
          bookshelf_id: 'shelf-2',
          user_id: 'user-1',
          book_id: mockBooks[1].id,
          created_at: '',
        },
      ],
      activeBookshelfId: 'shelf-2',
    });

    renderHome();

    // Navigate to Bookshelf tab
    const bookshelfNavBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfNavBtn);

    // Top clear button should reflect the active custom shelf: 'Clear "Philosophy" Shelf'
    const clearCustomBtn = screen.getByRole('button', { name: /Clear "Philosophy" Shelf/i });
    expect(clearCustomBtn).toBeInTheDocument();

    fireEvent.click(clearCustomBtn);
    expect(screen.getByText('Clear "Philosophy" Bookshelf')).toBeInTheDocument();
    expect(screen.getByText(/Are you sure you want to clear your "Philosophy" shelf\?/i)).toBeInTheDocument();

    const confirmCustomBtn = screen.getByRole('button', { name: /Yes, Clear "Philosophy"/i });
    await act(async () => {
      fireEvent.click(confirmCustomBtn);
    });

    // Philosophy shelf books cleared, General preserved
    expect(useBookshelfStore.getState().savedBooks.map((b) => b.id)).toEqual([mockBooks[0].id]);

    // Now test Downloaded smart shelf
    mockOfflineBooks = [mockBooks[0]];
    mockIsBookOffline.mockImplementation((id: number) => id === mockBooks[0].id);
    try {
      act(() => {
        useBookshelfStore.setState({ activeBookshelfId: '__downloaded__' });
      });

      // Top clear button should reflect Downloaded shelf
      const clearDownloadedBtn = screen.getByRole('button', { name: /Clear Downloaded Shelf/i });
      expect(clearDownloadedBtn).toBeInTheDocument();

      fireEvent.click(clearDownloadedBtn);
      expect(screen.getByText('Clear Downloaded Books')).toBeInTheDocument();
      expect(screen.getByText(/Are you sure you want to clear your downloaded shelf\?/i)).toBeInTheDocument();

      const confirmDownloadsBtn = screen.getByRole('button', { name: /Yes, Clear Downloads/i });
      await act(async () => {
        fireEvent.click(confirmDownloadsBtn);
      });

      expect(mockRemoveAll).toHaveBeenCalled();
    } finally {
      mockOfflineBooks = [];
      mockIsBookOffline.mockReturnValue(false);
    }
  });

  it('should open download hub and close it', () => {
    renderHome();

    expect(screen.getByTestId(`book-card-${mockBooks[0].id}`)).toBeInTheDocument();

    const downloadBtn = screen.getByLabelText(`Download options for ${mockBooks[0].title}`);
    fireEvent.click(downloadBtn);

    expect(screen.getByText('Download Hub')).toBeInTheDocument();
    expect(screen.getByText('EPUB E-Reader')).toBeInTheDocument();

    const closeBtn = screen.getByLabelText('Close modal');
    fireEvent.click(closeBtn);
    expect(screen.queryByText('Download Hub')).not.toBeInTheDocument();
  });

  it('should open 3D book preview modal when book cover is clicked and close it on desktop', () => {
    vi.useFakeTimers();
    const originalWidth = window.innerWidth;
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 1024px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      const previewTrigger = screen.getByLabelText(`Click to preview quotes for ${mockBooks[0].title}`);
      expect(previewTrigger).toBeInTheDocument();
      fireEvent.click(previewTrigger);

      expect(screen.getByTestId('book-preview-modal')).toBeInTheDocument();
      const bookStage = screen.getByTestId('preview-book-stage');
      expect(bookStage).toBeInTheDocument();
      fireEvent.click(bookStage);

      act(() => {
        vi.advanceTimersByTime(1100);
      });

      expect(screen.queryByTestId('book-preview-modal')).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
      vi.useRealTimers();
    }
  });

  it('renders 4 top-level tabs and synchronizes document.title plus always-visible Favorites shelf across views', () => {
    renderHome();
    expect(document.title).toBe(SITE_CONFIG.HOME_TITLE);

    // Switch to Bookshelf & open always-visible Favorites virtual shelf at 0 count
    const bookshelfBtn = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfBtn);
    expect(document.title).toBe('Bookarium | Bookshelf');
    expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
    expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
    expect(useBookshelfStore.getState().activeBookshelfId).toBe(FAVORITES_SHELF_ID);
    expect(screen.getByText('No favorite books yet')).toBeInTheDocument();

    // Switch to Notebook
    const notebookBtn = screen.getByRole('button', { name: /^Notebook/i });
    fireEvent.click(notebookBtn);
    expect(document.title).toBe('Bookarium | Notebook');

    // Switch to Bookmarks
    const bookmarksBtn = screen.getByRole('button', { name: /^Bookmarks/i });
    fireEvent.click(bookmarksBtn);
    expect(document.title).toBe('Bookarium | Bookmarks');

    // Switch back to Catalog
    const catalogBtn = screen.getByRole('button', { name: /^Catalog$/i });
    fireEvent.click(catalogBtn);
    expect(document.title).toBe(SITE_CONFIG.HOME_TITLE);
    expect(screen.getByTestId(`book-card-${mockBooks[0].id}`)).toBeInTheDocument();
  });

  it('navigates to /account when swiping left on mobile while on Bookmarks view', () => {
    vi.useFakeTimers();
    const originalInnerWidth = window.innerWidth;
    const originalMatchMedia = window.matchMedia;

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 500 });
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      // Switch to Bookmarks view
      const bookmarksBtn = screen.getByRole('button', { name: /Bookmarks/i });
      fireEvent.click(bookmarksBtn);

      const mainEl = screen.getByRole('main');

      // Swipe left: touchStart at 450, touchEnd at 350 (|deltaX| = 100px)
      fireEvent.touchStart(mainEl, {
        touches: [{ clientX: 450, clientY: 300 }],
        changedTouches: [{ clientX: 450, clientY: 300 }],
      });

      vi.advanceTimersByTime(100);

      fireEvent.touchEnd(mainEl, {
        touches: [],
        changedTouches: [{ clientX: 350, clientY: 300 }],
      });

      expect(mockPush).toHaveBeenCalledWith(`${ROUTES.ACCOUNT}?dir=forward`);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
      window.matchMedia = originalMatchMedia;
      vi.useRealTimers();
    }
  });

  it('swipes right on Catalog to wrap around to Account page with backward directional slide parameter', () => {
    vi.useFakeTimers();
    const originalInnerWidth = window.innerWidth;
    const originalMatchMedia = window.matchMedia;

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('767px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      const mainEl = screen.getByRole('main');

      // Swipe right on Catalog: touchStart at 350, touchEnd at 450 (deltaX = +100px)
      fireEvent.touchStart(mainEl, {
        touches: [{ clientX: 350, clientY: 300 }],
        changedTouches: [{ clientX: 350, clientY: 300 }],
      });

      vi.advanceTimersByTime(100);

      fireEvent.touchEnd(mainEl, {
        touches: [],
        changedTouches: [{ clientX: 450, clientY: 300 }],
      });

      expect(mockPush).toHaveBeenCalledWith(`${ROUTES.ACCOUNT}?dir=backward`);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
      window.matchMedia = originalMatchMedia;
      vi.useRealTimers();
    }
  });

  it('mounts with animate-view-slide-right when ?dir=backward is in URL and settles cleanly on animationEnd', () => {
    mockSearchParams = new URLSearchParams('dir=backward');
    renderHome();
    const transitionContainer = document.querySelector('.animate-view-slide-right');
    expect(transitionContainer).toBeInTheDocument();

    act(() => {
      fireEvent.animationEnd(transitionContainer!);
    });

    expect(transitionContainer).not.toHaveClass('animate-view-slide-right');
  });

  it('allows user to toggle between 6, 12, and 24 books per page via toolbar', () => {
    renderHome();

    const size6Btn = screen.getByLabelText('Show 6 books per page');
    expect(size6Btn).toBeInTheDocument();
    fireEvent.click(size6Btn);

    const size12Btn = screen.getByLabelText('Show 12 books per page');
    expect(size12Btn).toBeInTheDocument();
    fireEvent.click(size12Btn);

    const size24Btn = screen.getByLabelText('Show 24 books per page');
    expect(size24Btn).toBeInTheDocument();
    fireEvent.click(size24Btn);
  });

  it('prevents search execution on 1-character query in HeroSearch on catalog page', () => {
    renderHome();

    const searchInput = screen.getByTestId('search-input');
    fireEvent.change(searchInput, { target: { value: 'a' } });

    const searchBtn = screen.getByRole('button', { name: /^Search$/i });
    fireEvent.click(searchBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(/Please enter at least 2 characters to search/i);
  });

  it('triggers predictive prefetching when approaching batch end on sub-page 4 (size 6) and on size 24 single-page batches', () => {
    delete (window as any).location;
    (window as any).location = new URL('http://localhost:3000/?page=4&size=6');

    const { unmount } = renderHome();

    // At page=4, size=6, subIndex is (4-1)%4 = 3 -> batch end (3 >= 3) with unfiltered idle prefetch enabled
    expect(mockUsePrefetchNextPage).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1 }),
      true,
      { enableIdlePrefetch: true }
    );
    unmount();

    // At page=1, size=24, subPagesPerBatch=1, subIndex=0 -> 0 >= 0 is true (was dead-coded under old rule)
    mockUsePrefetchNextPage.mockClear();
    (window as any).location = new URL('http://localhost:3000/?page=1&size=24');
    renderHome();
    expect(mockUsePrefetchNextPage).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1 }),
      true,
      { enableIdlePrefetch: true }
    );

    (window as any).location = new URL('http://localhost:3000/');
  });

  // =========================================================================
  // END-TO-END MULTI-STEP USER JOURNEYS (In-Memory E2E via Vitest)
  // =========================================================================
  it('E2E Journey: full catalog search -> preview open -> reader launch -> shelf curation', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 1024px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      renderHome();

    // Step 1: User performs catalog search
    const searchInput = screen.getByTestId('search-input');
    fireEvent.change(searchInput, { target: { value: 'Pride' } });
    const searchBtn = screen.getByRole('button', { name: /^Search$/i });
    fireEvent.click(searchBtn);

    // Step 2: User filters by topic chip
    const topicChip = screen.getByTestId('topic-chip-fiction');
    fireEvent.click(topicChip);

    // Step 3: User opens 3D preview on first book
    const card = screen.getByTestId(`book-card-${mockBooks[0].id}`);
    expect(card).toBeInTheDocument();

    const previewTrigger = screen.getByLabelText(`Click to preview quotes for ${mockBooks[0].title}`);
    fireEvent.click(previewTrigger);
    expect(screen.getByTestId('book-preview-modal')).toBeInTheDocument();

    // Step 4: User launches reader from book card
    const readBtns = screen.getAllByLabelText(`Read ${mockBooks[0].title}`);
    fireEvent.click(readBtns[0]);

    // Verify Reader Store was populated
    expect(useReaderStore.getState().currentBook?.id).toBe(mockBooks[0].id);

    // Step 5: User saves book to personal shelf
    act(() => {
      useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
      useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0]);
    });

    expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
    expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(1);

    // Step 6: User switches to Bookshelf view
    const bookshelfTab = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfTab);

    expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
    expect(screen.getByText('General')).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('should dynamically filter bookshelf books with smart multi-word search in arbitrary order', () => {
    useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
    useBookshelfStore.getState().toggleSaveBook(mockBooks[1]);

    renderHome();

    // Switch to Bookshelf view
    const bookshelfTab = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfTab);

    const searchInput = screen.getByRole('textbox', { name: /search bookshelf/i });
    expect(searchInput).toBeInTheDocument();

    // Search with reverse word order: "austen pride"
    fireEvent.change(searchInput, { target: { value: 'austen pride' } });
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    // Clear search
    const clearBtn = screen.getByRole('button', { name: /clear bookshelf search/i });
    fireEvent.click(clearBtn);
    expect(screen.queryByRole('button', { name: /clear bookshelf search/i })).not.toBeInTheDocument();
  });

  it('should dynamically filter Favorites virtual shelf books and show empty search feedback', () => {
    useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0]);
    useBookshelfStore.getState().syncFavoriteBooks([mockBooks[0]]);

    renderHome();

    // Switch to Bookshelf -> Favorites virtual shelf
    const bookshelfTab = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfTab);
    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));

    const searchInput = screen.getByRole('textbox', { name: /search bookshelf/i });
    expect(searchInput).toBeInTheDocument();

    // Search with non-matching query
    fireEvent.change(searchInput, { target: { value: 'NonExistentVolumeXYZ' } });
    expect(screen.getByText(/No volumes found matching/i)).toBeInTheDocument();

    // Click in-card Clear Search button
    const clearSearchBtn = screen.getByRole('button', { name: /^Clear Search$/i });
    fireEvent.click(clearSearchBtn);
    expect(screen.queryByText(/No volumes found matching/i)).not.toBeInTheDocument();
  });

  it('should switch to Notebook view when Notebook tab in Navbar is clicked', async () => {
    const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Integration test notebook passage',
      color: 'yellow',
      note: 'My favorite quote',
    });

    renderHome();

    // Click Notebook tab in Navbar
    const notebookTab = screen.getByRole('button', { name: /^Notebook/i });
    expect(notebookTab).toBeInTheDocument();
    fireEvent.click(notebookTab);

    // Verify NotebookView rendered
    expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
    expect(screen.getByText(/Integration test notebook passage/i)).toBeInTheDocument();
    expect(screen.getByText('My favorite quote')).toBeInTheDocument();

    act(() => {
      useAnnotationStore.getState().clearAllAnnotations();
    });
  });

  it('switches to Bookmarks view and renders reading ledger when Bookmarks nav tab is clicked', () => {
    useBookshelfStore.setState({ savedBooks: [pageMockBooks[0]] });
    useReaderStore.getState().setProgress(pageMockBooks[0].id, 40);
    useReaderStore.getState().saveReadingPosition(pageMockBooks[0].id, {
      chapterIndex: 1,
      chapterPage: 3,
      globalPage: 15,
      lastReadAt: new Date().toISOString(),
    });

    renderHome();

    // Click Bookmarks tab in Navbar
    const bookmarksTab = screen.getByRole('button', { name: /^Bookmarks/i });
    expect(bookmarksTab).toBeInTheDocument();
    fireEvent.click(bookmarksTab);

    // Verify BookmarksView rendered
    expect(screen.getByRole('heading', { name: 'Bookmarks' })).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('smoothly scrolls to catalog-section and updates display mode when toggling between Cards and Bookshelves', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderHome();

    // Verify initial grid mode
    const gridBtn = screen.getByRole('button', { name: /Grid view/i });
    const shelfBtn = screen.getByRole('button', { name: /Shelf view/i });
    expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
    expect(shelfBtn).toHaveAttribute('aria-pressed', 'false');

    // Click Bookshelves (Shelf) view
    fireEvent.click(shelfBtn);

    // Verify scrollIntoView was triggered on catalog section
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(shelfBtn).toHaveAttribute('aria-pressed', 'true');
    expect(gridBtn).toHaveAttribute('aria-pressed', 'false');

    // Reset mock call count and verify clicking the already-active Shelf view toggles back to Grid view
    scrollIntoViewMock.mockClear();
    fireEvent.click(shelfBtn);

    // Verify scrollIntoView was triggered again
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(gridBtn).toHaveAttribute('aria-pressed', 'true');
    expect(shelfBtn).toHaveAttribute('aria-pressed', 'false');

    // Clicking active Grid view toggles straight back to Shelf view
    fireEvent.click(gridBtn);
    expect(shelfBtn).toHaveAttribute('aria-pressed', 'true');
    expect(gridBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('smoothly scrolls to catalog-section when page size is changed via StickyCatalogToolbar', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderHome();

    // Default pageSize is 12 across viewports; click 6 to change page size
    const size6Btn = screen.getByRole('button', { name: 'Show 6 books per page' });
    const size12Btn = screen.getByRole('button', { name: 'Show 12 books per page' });

    expect(size12Btn).toHaveAttribute('aria-pressed', 'true');
    expect(size6Btn).toHaveAttribute('aria-pressed', 'false');

    act(() => {
      fireEvent.click(size6Btn);
    });

    // Verify scrollIntoView was triggered on catalog-section
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(size6Btn).toHaveAttribute('aria-pressed', 'true');
    expect(size12Btn).toHaveAttribute('aria-pressed', 'false');
  });

  it('smoothly scrolls to catalog-section when filters are applied via Show Results', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderHome();

    // Open filter drawer
    const openFiltersBtn = screen.getByTestId('open-filters-btn');
    fireEvent.click(openFiltersBtn);

    expect(screen.getByTestId('advanced-filter-drawer')).toBeInTheDocument();

    // Select an era
    const eraOption = screen.getByTestId('era-option-victorian');
    fireEvent.click(eraOption);

    scrollIntoViewMock.mockClear();

    // Tap Show Results
    const applyBtn = screen.getByTestId('apply-filters-btn');
    fireEvent.click(applyBtn);

    // Verify scrollIntoView was triggered on catalog-section
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(screen.queryByTestId('advanced-filter-drawer')).not.toBeInTheDocument();
  });

  it('smoothly scrolls to catalog-section when filters are cleared via quick clear button', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    renderHome();

    // Open drawer and apply a filter to activate quick clear button
    fireEvent.click(screen.getByTestId('open-filters-btn'));
    fireEvent.click(screen.getByTestId('era-option-victorian'));
    fireEvent.click(screen.getByTestId('apply-filters-btn'));

    expect(screen.getByTestId('clear-all-filters-btn')).toBeInTheDocument();

    scrollIntoViewMock.mockClear();

    // Click quick clear button
    fireEvent.click(screen.getByTestId('clear-all-filters-btn'));

    // Verify scrollIntoView was triggered on catalog-section
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(screen.queryByTestId('clear-all-filters-btn')).not.toBeInTheDocument();
  });

  it('switches views when swiping horizontally across main on mobile', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      const main = screen.getByRole('main');
      expect(main).toBeInTheDocument();

      // Initially on Catalog
      expect(screen.getByPlaceholderText(/search 78,000\+ books/i)).toBeInTheDocument();

      // Swipe left on Catalog routes forward to Compendium
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 500, clientY: 300 }],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
      });
      expect(mockPush).toHaveBeenCalledWith(`${ROUTES.COMPENDIUM}?dir=forward`);
      mockPush.mockClear();

      // Switch to Bookshelf via navbar to verify in-memory SPA swipes
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();

      // Swipe left from Bookshelf -> Notebook with directional slide-left animation
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 500, clientY: 300 }],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
      });

      // Switches to Notebook with directional slide-left animation
      expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
      const notebookTransitionContainer = screen.getByText('Literary Notebook').closest('.animate-view-slide-left');
      expect(notebookTransitionContainer).toBeInTheDocument();

      // Swipe right (move from 400px to 500px)
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 400, clientY: 300 }],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
      });

      // Switches back to Bookshelf with directional slide-right animation
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const returnTransitionContainer = screen.getByText('Reading Shelf').closest('.animate-view-slide-right');
      expect(returnTransitionContainer).toBeInTheDocument();

      // Swipe right from Bookshelf routes backward to Compendium
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 400, clientY: 300 }],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
      });
      expect(mockPush).toHaveBeenCalledWith(`${ROUTES.COMPENDIUM}?dir=backward`);

      // Firing animationEnd settles the transition container into resting state without duplicate animations
      act(() => {
        fireEvent.animationEnd(returnTransitionContainer!);
      });
      expect(returnTransitionContainer).toHaveAttribute('data-view-transition-stage', 'true');
      expect(returnTransitionContainer).not.toHaveClass('animate-view-slide-right');
      expect(returnTransitionContainer).not.toHaveClass('animate-page-turn');

      // Tapping a header tab (Notebook) from Bookshelf applies forward .animate-view-slide-left on [data-view-transition-stage="true"]
      fireEvent.click(screen.getByRole('button', { name: 'Notebook' }));
      expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
      const headerTapStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(headerTapStage).toHaveClass('animate-view-slide-left');
      expect(headerTapStage).not.toHaveClass('animate-view-slide-right');
      expect(headerTapStage).not.toHaveClass('animate-page-turn');

      // Tapping a header tab backwards (Bookshelf from Notebook) applies backward .animate-view-slide-right
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const headerTapBackwardStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(headerTapBackwardStage).toHaveClass('animate-view-slide-right');
      expect(headerTapBackwardStage).not.toHaveClass('animate-view-slide-left');
      expect(headerTapBackwardStage).not.toHaveClass('animate-page-turn');

      // Tapping Catalog applies asymmetric zero-transition policy (instant return without animation)
      fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
      const catalogReturnStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(catalogReturnStage).not.toHaveClass('animate-view-slide-left');
      expect(catalogReturnStage).not.toHaveClass('animate-view-slide-right');
      expect(catalogReturnStage).not.toHaveClass('animate-page-turn');

      // Tapping Bookshelf from Catalog applies forward .animate-view-slide-left
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const catalogToShelfStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(catalogToShelfStage).toHaveClass('animate-view-slide-left');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('switches views when swiping horizontally across main on tactile tablet devices', () => {
    const originalMatchMedia = window.matchMedia;
    const originalMaxTouchPoints = navigator.maxTouchPoints;
    const originalInnerWidth = window.innerWidth;

    Object.defineProperty(window, 'innerWidth', { value: 1142, writable: true, configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 10, writable: true, configurable: true });

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: coarse)' || query === '(max-width: 1366px)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      const main = screen.getByRole('main');
      expect(main).toBeInTheDocument();

      // Swipe left on main from Catalog routes forward to Compendium
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 500, clientY: 300 }],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
      });
      expect(mockPush).toHaveBeenCalledWith(`${ROUTES.COMPENDIUM}?dir=forward`);

      // Switch to Bookshelf via navbar and swipe left to Notebook with directional slide-left animation
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 500, clientY: 300 }],
          changedTouches: [{ clientX: 500, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 400, clientY: 300 }],
        });
      });
      expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
      const swipeStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(swipeStage).toHaveClass('animate-view-slide-left');
      if (swipeStage) {
        fireEvent.animationEnd(swipeStage);
      }
      expect(swipeStage).not.toHaveClass('animate-view-slide-left');

      // Tapping Catalog on tactile tablet returns in 0ms without animation, then tapping Bookshelf replays slide-left
      fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
      const returnStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(returnStage).not.toHaveClass('animate-view-slide-left');
      expect(returnStage).not.toHaveClass('animate-view-slide-right');

      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const repeatStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(repeatStage).toHaveClass('animate-view-slide-left');
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(navigator, 'maxTouchPoints', { value: originalMaxTouchPoints, writable: true, configurable: true });
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, writable: true, configurable: true });
    }
  });

  it('ignores horizontal touch swipes on non-tactile desktop PCs (> 1366px, pointer: fine) while executing repeatable directional Navbar tab transitions and preserving inner .animate-page-turn containers', () => {
    const originalMatchMedia = window.matchMedia;
    const originalMaxTouchPoints = navigator.maxTouchPoints;
    const originalInnerWidth = window.innerWidth;

    Object.defineProperty(window, 'innerWidth', { value: 1920, writable: true, configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 0, writable: true, configurable: true });

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(pointer: fine)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderHome();

      const main = screen.getByRole('main');
      expect(main).toBeInTheDocument();

      // 1. Horizontal touch swipe on a non-tactile > 1366px desktop PC is suppressed (isSwipeEnabled === false)
      act(() => {
        fireEvent.touchStart(main, {
          touches: [{ clientX: 600, clientY: 300 }],
          changedTouches: [{ clientX: 600, clientY: 300 }],
        });
        fireEvent.touchEnd(main, {
          touches: [],
          changedTouches: [{ clientX: 350, clientY: 300 }],
        });
      });

      expect(screen.queryByText('Reading Shelf')).not.toBeInTheDocument();
      const initialStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(initialStage).not.toHaveClass('animate-view-slide-left');
      expect(initialStage).not.toHaveClass('animate-view-slide-right');

      // 2. Clicking Navbar tabs with a cursor executes directional state transitions and settles on animationEnd
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const shelfStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(shelfStage).toHaveClass('animate-view-slide-left');
      // Inner .animate-page-turn wrapper remains present inside the stage for desktop in-view transitions
      expect(shelfStage?.querySelector('.animate-page-turn')).toBeInTheDocument();
      if (shelfStage) {
        fireEvent.animationEnd(shelfStage);
      }
      expect(shelfStage).not.toHaveClass('animate-view-slide-left');

      // Forward collection switch (Bookshelf -> Notebook)
      fireEvent.click(screen.getByRole('button', { name: 'Notebook' }));
      expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
      const notebookStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(notebookStage).toHaveClass('animate-view-slide-left');
      if (notebookStage) {
        fireEvent.animationEnd(notebookStage);
      }
      expect(notebookStage).not.toHaveClass('animate-view-slide-left');

      // Backward collection switch (Notebook -> Bookshelf)
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const backToShelfStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(backToShelfStage).toHaveClass('animate-view-slide-right');
      if (backToShelfStage) {
        fireEvent.animationEnd(backToShelfStage);
      }
      expect(backToShelfStage).not.toHaveClass('animate-view-slide-right');

      // Return to Catalog executes in 0ms with zero outer animation class
      fireEvent.click(screen.getByRole('button', { name: 'Catalog' }));
      const catalogReturnStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(catalogReturnStage).not.toHaveClass('animate-view-slide-left');
      expect(catalogReturnStage).not.toHaveClass('animate-view-slide-right');

      // Repeating Catalog -> Bookshelf reliably replays .animate-view-slide-left
      fireEvent.click(screen.getByRole('button', { name: 'Bookshelf' }));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
      const repeatDesktopStage = document.querySelector('[data-view-transition-stage="true"]');
      expect(repeatDesktopStage).toHaveClass('animate-view-slide-left');
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(navigator, 'maxTouchPoints', { value: originalMaxTouchPoints, writable: true, configurable: true });
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, writable: true, configurable: true });
    }
  });

  describe('Bookshelf & Favorites Sorting and Pagination', () => {
    const generateBooks = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        ...mockBooks[i % mockBooks.length],
        id: 2000 + i,
        title: `Volume ${String.fromCharCode(65 + (i % 26))} ${i}`,
        authors: [{ name: `Writer ${String.fromCharCode(90 - (i % 26))}`, birth_year: 1800, death_year: 1880 }],
        download_count: (i + 1) * 100,
      }));

    it('renders sort dropdown and bottom pagination on Bookshelf when books exceed 2-shelf capacity on desktop', () => {
      const books = generateBooks(35);
      useBookshelfStore.setState({ savedBooks: books });

      renderHome();

      // Switch to Bookshelf
      const banner = screen.getByRole('banner');
      const bookshelfBtn = within(banner).getByRole('button', { name: /^Bookshelf$/i });
      fireEvent.click(bookshelfBtn);

      // Verify sort dropdown is present
      const sortSelect = screen.getByLabelText('Sort bookshelf');
      expect(sortSelect).toBeInTheDocument();

      // Verify bottom pagination appears (35 items > 28 per page on desktop 1024px)
      const paginationNav = screen.getByTestId('pagination-nav');
      expect(paginationNav).toBeInTheDocument();
      expect(paginationNav).toHaveTextContent(/Showing 1–28 of 35 items/i);

      // Go to next page via bottom pagination
      const nextBtn = within(paginationNav).getByRole('button', { name: /next/i });
      fireEvent.click(nextBtn);

      // Verify page 2 is active
      expect(paginationNav).toHaveTextContent(/Showing 29–35 of 35 items/i);
    });

    it('sorts saved books on Bookshelf by title ascending and author descending', () => {
      const bookAlpha = { ...mockBooks[0], id: 2001, title: 'Alpha Book', authors: [{ name: 'Author Z', birth_year: 1800, death_year: 1880 }] };
      const bookZulu = { ...mockBooks[1], id: 2002, title: 'Zulu Book', authors: [{ name: 'Author A', birth_year: 1800, death_year: 1880 }] };
      useBookshelfStore.setState({ savedBooks: [bookZulu, bookAlpha] });

      renderHome();

      // Switch to Bookshelf
      const banner = screen.getByRole('banner');
      fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));

      const sortSelect = screen.getByLabelText('Sort bookshelf');

      // Sort by Title
      fireEvent.change(sortSelect, { target: { value: 'title' } });
      expect(sortSelect).toHaveValue('title');

      // Sort by Author and toggle direction
      fireEvent.change(sortSelect, { target: { value: 'author' } });
      expect(sortSelect).toHaveValue('author');
      const directionBtn = screen.getByTestId('collection-sort-direction-btn');
      fireEvent.click(directionBtn);
    });

    it('renders sort dropdown and bottom pagination on Favorites shelf in Grid mode when exceeding 24 items even with 0 General books', () => {
      const books = generateBooks(28);
      useBookshelfStore.setState({
        savedBooks: [],
        favoriteBooks: books,
        favoriteBookIds: books.map((b) => b.id),
      });

      renderHome();

      // Switch to Bookshelf, open Favorites shelf, verify clicking active Shelf button flips to Grid view
      const banner = screen.getByRole('banner');
      fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));
      fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
      const shelfButtons = screen.getAllByRole('button', { name: /Shelf view/i });
      fireEvent.click(shelfButtons[shelfButtons.length - 1]);
      expect(usePreferencesStore.getState().bookshelfViewMode).toBe('grid');

      // Verify sort dropdown
      const sortSelect = screen.getByLabelText('Sort bookshelf');
      expect(sortSelect).toBeInTheDocument();

      // Verify pagination
      const paginationNav = screen.getByTestId('pagination-nav');
      expect(paginationNav).toBeInTheDocument();
      expect(paginationNav).toHaveTextContent(/Showing 1–24 of 28 items/i);

      // Sort by popularity
      fireEvent.change(sortSelect, { target: { value: 'popularity' } });
      expect(sortSelect).toHaveValue('popularity');
    });

    it('resets pagination page to 1 when collection search query changes', () => {
      const books = generateBooks(35);
      useBookshelfStore.setState({ savedBooks: books });

      renderHome();

      // Switch to Bookshelf
      const banner = screen.getByRole('banner');
      fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));

      // Navigate to Page 2
      const paginationNav = screen.getByTestId('pagination-nav');
      const nextBtn = within(paginationNav).getByRole('button', { name: 'Go to next page' });
      fireEvent.click(nextBtn);
      expect(paginationNav).toHaveTextContent(/Showing 29–35 of 35 items/i);

      // Type in collection search input
      const searchInput = screen.getByPlaceholderText(/search your bookshelf/i);
      fireEvent.change(searchInput, { target: { value: 'Volume' } });

      // Page should reset to 1
      expect(paginationNav).toHaveTextContent(/Showing 1–28 of 35 items/i);
    });
  });

  it('enforces overflow-x-clip on root and main containers and tightens catalog-section padding', () => {
    const utils = renderHome();

    const main = screen.getByRole('main');
    expect(main).toHaveClass('overflow-x-clip');

    const root = main.parentElement;
    expect(root).toHaveClass('overflow-x-clip');

    const catalogSection = utils.container.querySelector('#catalog-section');
    expect(catalogSection).toHaveClass('pt-6', 'sm:pt-12');
    expect(catalogSection).toHaveClass('[overflow-anchor:none]');
  });

  it('handles HeroSearch onReadFeaturedBook, active filter chip removal, and custom shelf filtering', () => {
    useBookshelfStore.setState({
      savedBooks: [pageMockBooks[0], pageMockBooks[1]],
      cloudBookshelves: [
        { id: 'shelf-default', user_id: 'u1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-custom', user_id: 'u1', name: 'Romanticism', is_default: false, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-custom',
          user_id: 'u1',
          book_id: pageMockBooks[0].id,
          created_at: '',
        },
      ],
      activeBookshelfId: 'shelf-custom',
    });

    renderHome();

    // Click Read Now on featured book in HeroSearch
    const readFeaturedBtn = screen.getByTestId('read-featured-btn');
    fireEvent.click(readFeaturedBtn);
    expect(mockPush).toHaveBeenCalled();

    // Apply topic chip to generate an active filter chip in StickyCatalogToolbar, then remove it
    const topicChip = screen.getByTestId('topic-chip-philosophy');
    fireEvent.click(topicChip);
    const removeChipBtn = within(
      screen.getByTestId('sticky-catalog-toolbar')
    ).getByRole('button', {
      name: /Remove filter Philosophy & Ethics/i,
    });
    fireEvent.click(removeChipBtn);

    // Switch to Bookshelf view and verify custom shelf filtering
    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));
    expect(screen.getAllByText(pageMockBooks[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(pageMockBooks[1].title)).not.toBeInTheDocument();
  });

  it('handles BookPreviewModal onReadBook and BookshelfMobileModal callbacks', () => {
    renderHome();

    const previewTrigger = screen.getByLabelText(`Click to preview quotes for ${mockBooks[0].title}`);
    fireEvent.click(previewTrigger);

    // Both BookPreviewModal (desktop) and BookshelfMobileModal (mobile) receive selectedPreviewBook
    const mobileSheet = screen.getByTestId('mobile-book-action-sheet');
    expect(mobileSheet).toBeInTheDocument();

    // Click Download inside mobile sheet -> opens DownloadDrawer
    const mobileDownloadBtn = within(mobileSheet).getByRole('button', {
      name: `Download ${mockBooks[0].title}`,
    });
    fireEvent.click(mobileDownloadBtn);
    expect(screen.getByText('Download Hub')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close modal'));

    // Re-open preview and click Read inside mobile sheet
    fireEvent.click(previewTrigger);
    const mobileReadBtn = within(screen.getByTestId('mobile-book-action-sheet')).getByRole('button', {
      name: `Read ${mockBooks[0].title}`,
    });
    fireEvent.click(mobileReadBtn);
    expect(mockPush).toHaveBeenCalledWith(ROUTES.READ(mockBooks[0].id));
  });

  it('opens RemoveOfflineBookModal when removing downloaded book from BookshelfMobileModal', async () => {
    mockIsBookOffline.mockReturnValue(true);
    renderHome();

    const previewTrigger = screen.getByLabelText(`Click to preview quotes for ${mockBooks[0].title}`);
    await act(async () => {
      fireEvent.click(previewTrigger);
    });

    const mobileSheet = screen.getByTestId('mobile-book-action-sheet');
    expect(mobileSheet).toBeInTheDocument();

    const offlineBtn = within(mobileSheet).getByRole('button', { name: /remove offline copy/i });
    await act(async () => {
      fireEvent.click(offlineBtn);
    });

    const removeModal = screen.getByTestId('remove-offline-book-dialog');
    expect(removeModal).toBeInTheDocument();

    const confirmBtn = within(removeModal).getByRole('button', { name: /remove download/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(mockRemoveBook).toHaveBeenCalledWith(mockBooks[0].id);
    mockIsBookOffline.mockReturnValue(false);
  });

  it('returns to Catalog from empty NotebookView, BookmarksView, Bookshelf, and Favorites via Explore Catalog', () => {
    useReaderStore.setState({ readingPositions: {}, readingProgress: {} });
    useBookshelfStore.getState().clearBookshelf();
    renderHome();

    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Notebook/i }));
    const browseFromNotebookBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    fireEvent.click(browseFromNotebookBtn);
    expect(screen.getByTestId('sticky-catalog-toolbar')).toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: /^Bookmarks/i }));
    const browseFromBookmarksBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    fireEvent.click(browseFromBookmarksBtn);
    expect(screen.getByTestId('sticky-catalog-toolbar')).toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf/i }));
    const browseFromBookshelfBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    fireEvent.click(browseFromBookshelfBtn);
    expect(screen.getByTestId('sticky-catalog-toolbar')).toBeInTheDocument();

    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf/i }));
    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
    const browseFromFavoritesBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    fireEvent.click(browseFromFavoritesBtn);
    expect(screen.getByTestId('sticky-catalog-toolbar')).toBeInTheDocument();
  });

  it('renders Reader view when served as offline App Shell fallback for /read/[id] route', async () => {
    const originalPathname = window.location.pathname;
    Object.defineProperty(window, 'location', {
      value: {
        ...window.location,
        pathname: '/read/1342',
        search: '',
      },
      configurable: true,
      writable: true,
    });

    renderHome();

    // Should mount the dynamic reader rather than the sticky catalog toolbar
    expect(screen.queryByTestId('sticky-catalog-toolbar')).not.toBeInTheDocument();
    expect(await screen.findByTestId('mock-book-reader-client')).toBeInTheDocument();

    Object.defineProperty(window, 'location', {
      value: {
        ...window.location,
        pathname: originalPathname,
      },
      configurable: true,
      writable: true,
    });
  });

  it('filters bookshelf books to offline books when sorting by Downloaded', async () => {
    mockIsBookOffline.mockImplementation((id: number) => id === pageMockBooks[0].id);
    useBookshelfStore.setState({
      savedBooks: [pageMockBooks[0], pageMockBooks[1]],
      activeBookshelfId: null,
    });

    renderHome();

    // Switch to Bookshelf
    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));

    expect(screen.getAllByText(pageMockBooks[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(pageMockBooks[1].title).length).toBeGreaterThanOrEqual(1);

    const sortSelect = screen.getByRole('combobox', { name: 'Sort bookshelf' });
    fireEvent.change(sortSelect, { target: { value: 'downloaded' } });

    expect(screen.getAllByText(pageMockBooks[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(pageMockBooks[1].title)).not.toBeInTheDocument();
    mockIsBookOffline.mockReturnValue(false);
  });

  it('filters bookshelf books to offline books when active shelf is DOWNLOADED_SHELF_ID', async () => {
    mockIsBookOffline.mockImplementation((id: number) => id === pageMockBooks[0].id);
    useBookshelfStore.setState({
      savedBooks: [pageMockBooks[0], pageMockBooks[1]],
      activeBookshelfId: '__downloaded__',
    });

    renderHome();

    // Switch to Bookshelf
    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf$/i }));

    expect(screen.getAllByText(pageMockBooks[0].title).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(pageMockBooks[1].title)).not.toBeInTheDocument();
    mockIsBookOffline.mockReturnValue(false);
  });

  it('filters Favorites shelf books to offline books when sorting by Downloaded and shows empty state when none are offline', async () => {
    mockIsBookOffline.mockImplementation((id: number) => id === pageMockBooks[0].id);
    useBookshelfStore.setState({
      favoriteBooks: [pageMockBooks[0], pageMockBooks[1]],
      favoriteBookIds: [pageMockBooks[0].id, pageMockBooks[1].id],
    });

    renderHome();

    // Switch to Bookshelf -> Favorites virtual shelf
    const bookshelfBtn = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfBtn);
    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));

    expect(screen.getByTestId(`shelf-book-${pageMockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[1].id}`)).toBeInTheDocument();

    const sortSelect = screen.getByRole('combobox', { name: 'Sort bookshelf' });
    fireEvent.change(sortSelect, { target: { value: 'downloaded' } });

    expect(screen.getByTestId(`shelf-book-${pageMockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`shelf-book-${pageMockBooks[1].id}`)).not.toBeInTheDocument();

    // Now test empty state when 0 books are offline
    mockIsBookOffline.mockReturnValue(false);
    fireEvent.change(sortSelect, { target: { value: 'recent' } });
    fireEvent.change(sortSelect, { target: { value: 'downloaded' } });

    expect(screen.getByRole('heading', { name: /No downloaded/i })).toBeInTheDocument();
  });

  it('shows empty state in Bookshelf when sorting by Downloaded and none are offline', async () => {
    mockIsBookOffline.mockReturnValue(false);
    useBookshelfStore.setState({
      savedBooks: [pageMockBooks[0]],
      activeBookshelfId: null,
    });

    renderHome();

    // Switch to Bookshelf
    const bookshelfTab = screen.getByRole('button', { name: /^Bookshelf$/i });
    fireEvent.click(bookshelfTab);

    const sortSelect = screen.getByRole('combobox', { name: 'Sort bookshelf' });
    fireEvent.change(sortSelect, { target: { value: 'downloaded' } });

    expect(screen.getByText('No downloaded volumes')).toBeInTheDocument();
  });

  it('resets catalog page and filters when clicking Bookarium brand logo in navbar', () => {
    delete (window as any).location;
    (window as any).location = new URL('http://localhost:3000/?page=5&search=austen');

    renderHome();

    // Verify search term is present in HeroSearch
    const searchInput = screen.getByTestId('search-input') as HTMLInputElement;
    expect(searchInput.value).toBe('austen');

    // Click Bookarium brand logo
    const brand = screen.getByLabelText('Bookarium logo, click to refresh catalog');
    act(() => {
      fireEvent.click(brand);
    });

    // Search input should be cleared and page reset to 1
    expect(searchInput.value).toBe('');
    expect(screen.getByText('Page 1')).toBeInTheDocument();
    expect((screen.getByLabelText('Jump to page') as HTMLInputElement).value).toBe('1');

    (window as any).location = new URL('http://localhost:3000/');
  });

  it('resets page to 1 and scrolls to top when clicking the already-active Catalog tab', () => {
    delete (window as any).location;
    (window as any).location = new URL('http://localhost:3000/?page=3');

    const scrollToMock = vi.fn();
    window.scrollTo = scrollToMock;

    renderHome();

    const catalogBtn = screen.getByRole('button', { name: /^Catalog$/i });
    act(() => {
      fireEvent.click(catalogBtn);
    });

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(screen.getByText('Page 1')).toBeInTheDocument();
    expect((screen.getByLabelText('Jump to page') as HTMLInputElement).value).toBe('1');

    (window as any).location = new URL('http://localhost:3000/');
  });

  it('applies responsive padding classes to catalog-section on catalog and py-6 sm:py-12 on collection views', () => {
    const { container } = renderHome();
    const catalogSection = container.querySelector('#catalog-section');
    expect(catalogSection).toBeInTheDocument();
    expect(catalogSection).toHaveClass('pt-6', 'sm:pt-12', 'pb-8', 'sm:pb-12');

    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf/i }));
    expect(container.querySelector('#catalog-section')).toHaveClass('py-6', 'sm:py-12');
    expect(container.querySelector('#catalog-section')).not.toHaveClass('pb-8');

    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
    expect(container.querySelector('#catalog-section')).toHaveClass('py-6', 'sm:py-12');
    expect(container.querySelector('#catalog-section')).not.toHaveClass('pb-8');
  });

  it('renders CatalogOfflineView when offline and 0 books are downloaded, allowing navigation to Bookshelf', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    mockOfflineBooks = [];
    mockIsBookOffline.mockReturnValue(false);

    try {
      renderHome();

      expect(screen.getByTestId('catalog-offline-view')).toBeInTheDocument();
      expect(screen.queryByTestId('sticky-catalog-toolbar')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('offline-nav-bookshelf'));
      expect(screen.getByText('Reading Shelf')).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    }
  });

  it('serves downloaded books locally in Catalog with an Offline Mode banner when offline and downloaded books exist', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    mockOfflineBooks = [pageMockBooks[0], pageMockBooks[1]];
    mockIsBookOffline.mockImplementation((id: number) => id === pageMockBooks[0].id || id === pageMockBooks[1].id);

    try {
      renderHome();

      const banner = screen.getByTestId('catalog-offline-downloaded-banner');
      expect(banner).toHaveTextContent(/Offline Mode — Browsing your 2 downloaded volumes/i);
      expect(screen.getByTestId(`book-card-${pageMockBooks[0].id}`)).toBeInTheDocument();
      expect(screen.getByTestId(`book-card-${pageMockBooks[1].id}`)).toBeInTheDocument();

      // Local search filtering in offline catalog
      const searchInput = screen.getByTestId('search-input');
      fireEvent.change(searchInput, { target: { value: 'Frankenstein' } });
      fireEvent.click(screen.getByRole('button', { name: /^Search$/i }));
      expect(screen.getByTestId(`book-card-${pageMockBooks[1].id}`)).toBeInTheDocument();
    } finally {
      mockOfflineBooks = [];
      mockIsBookOffline.mockReturnValue(false);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    }
  });

  it('filters offline catalog by topic, language, era, and sort order, and supports clearing Downloaded and Custom shelves', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    mockOfflineBooks = [
      pageMockBooks[0],
      pageMockBooks[1],
      {
        ...pageMockBooks[0],
        id: 9991,
        title: 'No Author Book',
        authors: [],
        languages: ['fr'],
      },
      {
        ...pageMockBooks[0],
        id: 9992,
        title: 'Dateless Author Book',
        authors: [{ name: 'Mystery Writer', birth_year: null, death_year: null }],
        languages: ['en'],
      },
    ];
    mockIsBookOffline.mockReturnValue(true);

    try {
      renderHome();

      // Test HeroFeaturedBook3D fallback callbacks
      fireEvent.click(screen.getByTestId('read-featured-minimal-btn'));
      expect(mockPush).toHaveBeenCalledWith(ROUTES.READ(1342));
      fireEvent.click(screen.getByTestId('read-featured-empty-btn'));

      // Filter by topic chip and language in HeroSearch while offline
      fireEvent.click(screen.getByTestId('topic-chip-fiction'));
      fireEvent.change(screen.getByTestId('language-select'), { target: { value: 'en' } });

      // Open filter drawer and apply era ('victorian') and sort ('ascending' then 'descending' then 'popular')
      fireEvent.click(screen.getByTestId('open-filters-btn'));
      expect(screen.getByTestId('advanced-filter-drawer')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('era-option-victorian'));
      fireEvent.click(screen.getByTestId('sort-option-ascending'));
      fireEvent.click(screen.getByTestId('apply-filters-btn'));

      fireEvent.click(screen.getByTestId('open-filters-btn'));
      fireEvent.click(screen.getByTestId('sort-option-descending'));
      fireEvent.click(screen.getByTestId('apply-filters-btn'));

      fireEvent.click(screen.getByTestId('open-filters-btn'));
      fireEvent.click(screen.getByTestId('sort-option-popular'));
      fireEvent.click(screen.getByTestId('apply-filters-btn'));

      // Switch to Bookshelf with Downloaded shelf active and test Clear Downloaded Shelf modal
      act(() => {
        useBookshelfStore.setState({
          savedBooks: [pageMockBooks[0], pageMockBooks[1]],
          activeBookshelfId: '__downloaded__',
          cloudBookshelves: [
            { id: 'shelf-gen', user_id: 'u1', name: 'General', is_default: true, created_at: '', updated_at: '' },
            { id: 'shelf-poetry', user_id: 'u1', name: 'Poetry', is_default: false, is_public: true, created_at: '', updated_at: '' },
          ],
          cloudBookshelfItems: [
            {
              bookshelf_id: 'shelf-poetry',
              user_id: 'u1',
              book_id: pageMockBooks[0].id,
              created_at: '',
            },
          ],
        });
      });

      const banner = screen.getByRole('banner');
      const bookshelfTab = within(banner).getByRole('button', { name: /^Bookshelf$/i });
      fireEvent.click(bookshelfTab);
      // Click already-active Bookshelf tab to reset page
      fireEvent.click(bookshelfTab);

      const clearDownloadedBtn = screen.getByRole('button', { name: /Clear Downloaded Shelf/i });
      fireEvent.click(clearDownloadedBtn);
      expect(screen.getByText(/Are you sure you want to clear your downloaded shelf\?/i)).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Yes, Clear Downloads/i }));
      });

      // Switch active shelf to custom shelf ('shelf-poetry') and test Clear "Poetry" Shelf modal
      act(() => {
        useBookshelfStore.setState({ activeBookshelfId: 'shelf-poetry' });
      });
      const clearCustomBtn = screen.getByRole('button', { name: /Clear "Poetry" Shelf/i });
      fireEvent.click(clearCustomBtn);
      expect(screen.getByText(/Are you sure you want to clear your "Poetry" shelf\?/i)).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Yes, Clear "Poetry"/i }));
      });

      // Switch to Favorites virtual shelf inside Bookshelf and click Clear Favorites trigger
      fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
      expect(screen.getByRole('button', { name: /Clear Favorites/i })).toBeInTheDocument();
    } finally {
      mockOfflineBooks = [];
      mockIsBookOffline.mockReturnValue(false);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    }
  });

  it('preserves direct CatalogBook author metadata when reading the offline Hero spotlight book', () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    mockOfflineBooks = [pageMockBooks[0]];
    mockIsBookOffline.mockImplementation((id: number) => id === pageMockBooks[0].id);

    try {
      renderHome();
      expect(screen.getByTestId('catalog-offline-downloaded-banner')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('read-featured-btn'));

      expect(useReaderStore.getState().currentBook?.authors?.[0]).toEqual(
        pageMockBooks[0].authors[0]
      );
      expect(mockPush).toHaveBeenCalledWith(ROUTES.READ(pageMockBooks[0].id));
    } finally {
      mockOfflineBooks = [];
      mockIsBookOffline.mockReturnValue(false);
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    }
  });

  it('renders mobile capsule dock, handles floating search, filter drawer, and direction toggle on Bookshelf', async () => {
    act(() => {
      useBookshelfStore.setState({
        savedBooks: pageMockBooks.slice(0, 3),
        activeBookshelfId: null,
      });
    });

    renderHome();

    // Switch to Bookshelf view
    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf/i }));

    // Verify CollectionBottomDock is rendered
    const dock = screen.getByTestId('collection-bottom-dock');
    expect(dock).toBeInTheDocument();

    // Toggle Floating Search
    const searchBtn = screen.getByTestId('collection-dock-search-btn');
    fireEvent.click(searchBtn);
    expect(screen.getByTestId('collection-floating-search-wrapper')).toBeInTheDocument();

    // Type query in floating search
    const floatingInput = screen.getByTestId('collection-floating-search-input');
    fireEvent.change(floatingInput, { target: { value: 'Frankenstein' } });

    // Dismiss floating search via backdrop
    fireEvent.click(screen.getByTestId('collection-floating-search-backdrop'));
    expect(screen.queryByTestId('collection-floating-search-wrapper')).not.toBeInTheDocument();

    // Toggle Filter Drawer
    const filtersBtn = screen.getByTestId('collection-dock-filters-btn');
    fireEvent.click(filtersBtn);
    expect(screen.getByTestId('collection-filter-drawer')).toBeInTheDocument();

    // Select shelf in drawer
    const allShelfOption = screen.getByTestId('filter-shelf-all');
    fireEvent.click(allShelfOption);

    // Apply drawer
    fireEvent.click(screen.getByTestId('collection-filter-apply-btn'));
    expect(screen.queryByTestId('collection-filter-drawer')).not.toBeInTheDocument();

    // Toggle Sort Direction
    const scrollIntoViewSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewSpy;

    const directionBtn = screen.getByTestId('collection-dock-direction-btn');
    fireEvent.click(directionBtn);

    // Direction toggle should update state in place without calling scrollIntoView on catalog section
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
  });

  it('preserves scroll position when toggling 2-state sort on mobile sticky dock', () => {
    Object.defineProperty(window, 'scrollY', { value: 650, writable: true, configurable: true });
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;

    renderHome();

    const sortToggleBtn = screen.getByTestId('mobile-dock-sort-toggle-btn');
    expect(sortToggleBtn).toBeInTheDocument();

    fireEvent.click(sortToggleBtn);

    // Should not trigger scroll jumps during sort toggle
    expect(scrollToSpy).not.toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));

    // M-5: Scroll lock ref clears inside requestAnimationFrame callback, restoring scroll even if browser jumped pre-rAF
    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    try {
      scrollToSpy.mockClear();
      Object.defineProperty(window, 'scrollY', { value: 650, writable: true, configurable: true });
      fireEvent.click(sortToggleBtn);

      // Simulate viewport drift to top=100 while rAF is still queued (before callback runs)
      Object.defineProperty(window, 'scrollY', { value: 100, writable: true, configurable: true });
      expect(rafCallbacks.length).toBeGreaterThanOrEqual(1);
      act(() => {
        for (const cb of rafCallbacks.splice(0)) {
          cb(performance.now());
        }
      });
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 650, behavior: 'instant' });
    } finally {
      rafSpy.mockRestore();
    }
  });

  it('eliminates standalone BackToTop button in favor of the universal bottom capsule dock', () => {
    Object.defineProperty(window, 'scrollY', { value: 650, writable: true, configurable: true });
    renderHome();

    expect(screen.queryByTestId('back-to-top-btn')).not.toBeInTheDocument();
  });

  it('allows searching the catalog mid-scroll via the floating capsule dock search button', () => {
    Object.defineProperty(window, 'scrollY', { value: 650, writable: true, configurable: true });
    renderHome();

    // The Catalog capsule dock renders the search trigger
    const searchBtn = screen.getByTestId('mobile-dock-search-btn');
    expect(searchBtn).toBeInTheDocument();

    fireEvent.click(searchBtn);

    // Floating search wrapper should open
    expect(screen.getByTestId('collection-floating-search-wrapper')).toBeInTheDocument();

    // Type query in floating search
    const floatingInput = screen.getByTestId('collection-floating-search-input');
    fireEvent.change(floatingInput, { target: { value: 'Pride and Prejudice' } });
    expect(floatingInput).toHaveValue('Pride and Prejudice');

    // Dismiss floating search via backdrop
    fireEvent.click(screen.getByTestId('collection-floating-search-backdrop'));
    expect(screen.queryByTestId('collection-floating-search-wrapper')).not.toBeInTheDocument();
  });

  it('updates catalog section heading dynamically across Recent, Popular, Oldest, and Search states', () => {
    renderHome();

    expect(screen.getByRole('heading', { level: 2, name: 'Recent Books' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('open-filters-btn'));
    fireEvent.click(screen.getByTestId('sort-option-popular'));
    fireEvent.click(screen.getByTestId('apply-filters-btn'));
    expect(screen.getByRole('heading', { level: 2, name: 'Popular Books' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('open-filters-btn'));
    fireEvent.click(screen.getByTestId('sort-option-ascending'));
    fireEvent.click(screen.getByTestId('apply-filters-btn'));
    expect(screen.getByRole('heading', { level: 2, name: 'Oldest Books' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('open-filters-btn'));
    fireEvent.click(screen.getByTestId('era-option-victorian'));
    fireEvent.click(screen.getByTestId('apply-filters-btn'));
    expect(screen.getByRole('heading', { level: 2, name: 'Search Catalog' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('open-filters-btn'));
    fireEvent.click(screen.getByTestId('sort-option-descending'));
    fireEvent.click(screen.getByTestId('era-option-all'));
    fireEvent.click(screen.getByTestId('apply-filters-btn'));
    expect(screen.getByRole('heading', { level: 2, name: 'Recent Books' })).toBeInTheDocument();
  });

  it('skips phantom empty trailing sub-pages when advancing from a partial catalog batch and auto-clamps deep-linked empty sub-pages', () => {
    // 1. Desktop (pageSize = 16) with 6 results and booksData.next truthy: Next page skips sub-page 2 -> Page 3 (batch 2 start)
    renderHome();
    const paginationBar = screen.getByTestId('catalog-pagination-bar');
    expect(within(paginationBar).getByText('Page 1')).toBeInTheDocument();

    fireEvent.click(within(paginationBar).getByLabelText('Next page'));
    expect(within(screen.getByTestId('catalog-pagination-bar')).getByText('Page 3')).toBeInTheDocument();

    // 2. Deep-linked onto ?page=2 (sliceStart = 16 >= 6 results) auto-clamps back to Page 1
    mockSearchParams = new URLSearchParams('page=2');
    renderHome();
    const clampedBars = screen.getAllByTestId('catalog-pagination-bar');
    expect(within(clampedBars[clampedBars.length - 1]).getByText('Page 1')).toBeInTheDocument();
  });

  it('keeps General strictly separate from Favorites, supports Favorites/Popularity/custom shelves in Filter Drawer, and hydrates /favorites deep links', () => {
    act(() => {
      useBookshelfStore.setState({
        savedBooks: pageMockBooks.slice(0, 2),
        favoriteBooks: [pageMockBooks[2]],
        favoriteBookIds: [pageMockBooks[2].id],
        activeBookshelfId: null,
        cloudBookshelves: [
          {
            id: 'shelf-default',
            user_id: 'u-shelf',
            name: 'Favorites', // Simulated legacy raw DB default shelf name
            is_default: true,
            created_at: '',
            updated_at: '',
          },
          {
            id: 'shelf-interest',
            user_id: 'u-shelf',
            name: 'Interested In',
            is_default: false,
            created_at: '',
            updated_at: '',
          },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-default',
            user_id: 'u-shelf',
            book_id: pageMockBooks[0].id,
            created_at: '',
          },
          {
            bookshelf_id: 'shelf-interest',
            user_id: 'u-shelf',
            book_id: pageMockBooks[1].id,
            created_at: '',
          },
        ],
      });
    });

    const originalLocation = window.location;
    renderHome();

    const banner = screen.getByRole('banner');
    fireEvent.click(within(banner).getByRole('button', { name: /^Bookshelf/i }));

    // General renders only savedBooks (#0, #1), strictly excluding unsaved favorite (#2)
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[1].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`shelf-book-${pageMockBooks[2].id}`)).not.toBeInTheDocument();
    expect(screen.queryByTestId('bookshelf-favorites-filter-btn')).not.toBeInTheDocument();

    // Open filter drawer: leaked raw DB default shelf ('Favorites') and retired Favorites filter controls are absent;
    // virtual Favorites shelf and Popularity sort chip are present.
    fireEvent.click(screen.getByTestId('collection-dock-filters-btn'));
    expect(screen.queryByTestId('filter-shelf-shelf-default')).not.toBeInTheDocument();
    expect(screen.queryByTestId('filter-favorites-only-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('filter-sort-favorites')).not.toBeInTheDocument();
    expect(screen.getByTestId('filter-shelf-all')).toBeInTheDocument();
    expect(screen.getByTestId(`filter-shelf-${FAVORITES_SHELF_ID}`)).toBeInTheDocument();
    expect(screen.getByTestId('filter-shelf-shelf-interest')).toBeInTheDocument();
    expect(screen.getByTestId('filter-sort-popularity')).toBeInTheDocument();

    // Selecting virtual Favorites shelf via drawer displays favorite #2 strictly
    fireEvent.click(screen.getByTestId(`filter-shelf-${FAVORITES_SHELF_ID}`));
    fireEvent.click(screen.getByTestId('collection-filter-apply-btn'));
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[2].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`shelf-book-${pageMockBooks[0].id}`)).not.toBeInTheDocument();

    // Switching to custom shelf ('Interested In') shows only #1, then Drawer Reset All restores General
    fireEvent.click(screen.getByTestId('collection-dock-filters-btn'));
    fireEvent.click(screen.getByTestId('filter-shelf-shelf-interest'));
    fireEvent.click(screen.getByTestId('collection-filter-apply-btn'));
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[1].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`shelf-book-${pageMockBooks[0].id}`)).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('collection-dock-filters-btn'));
    fireEvent.click(screen.getByTestId('collection-filter-reset-btn'));
    fireEvent.click(screen.getByTestId('collection-filter-apply-btn'));
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`shelf-book-${pageMockBooks[1].id}`)).toBeInTheDocument();

    // Legacy /favorites deep-link opens Bookshelf directly on the Favorites virtual shelf
    Object.defineProperty(window, 'location', {
      value: new URL('http://localhost:3000/favorites'),
      configurable: true,
      writable: true,
    });
    try {
      act(() => {
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(useBookshelfStore.getState().activeBookshelfId).toBe(FAVORITES_SHELF_ID);
    } finally {
      Object.defineProperty(window, 'location', {
        value: originalLocation,
        configurable: true,
        writable: true,
      });
    }
  });

  it('renders keyless BookshelfRecommendationsStrip below Bookshelf pagination when online with saved volumes', () => {
    act(() => {
      useBookshelfStore.setState({
        savedBooks: [pageMockBooks[0]],
        favoriteBooks: [],
        favoriteBookIds: [],
        bookRatings: {},
        bookStatuses: {},
      });
    });
    mockSearchParams = new URLSearchParams('view=bookshelf');

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <Home />
      </QueryClientProvider>
    );

    expect(screen.getByTestId('bookshelf-recommendations-strip')).toBeInTheDocument();
    mockSearchParams = new URLSearchParams();
  });

  it('hits exact 0-hit idle preload callbacks (requestIdleCallback, cancelIdleCallback, setTimeout fallback)', async () => {
    const perfModule = await import('@/hooks/usePerformanceTier');
    const perfSpy = vi.spyOn(perfModule, 'usePerformanceTier').mockReturnValue({
      tier: 'high',
      allowHeavyMotion: true,
      enablePrefetching: true,
      cores: 8,
    });
    const origRic = window.requestIdleCallback;
    const origCic = window.cancelIdleCallback;

    try {
      let capturedIdle: IdleRequestCallback | null = null;
      const cancelIdleSpy = vi.fn();
      window.requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
        capturedIdle = cb;
        return 42;
      }) as unknown as typeof window.requestIdleCallback;
      window.cancelIdleCallback = cancelIdleSpy as unknown as typeof window.cancelIdleCallback;

      const { unmount } = renderHome();
      expect(window.requestIdleCallback).toHaveBeenCalled();
      act(() => {
        capturedIdle?.({ didTimeout: false, timeRemaining: () => 50 });
      });
      unmount();
      expect(cancelIdleSpy).toHaveBeenCalledWith(42);

      // setTimeout fallback when requestIdleCallback is unavailable
      vi.useFakeTimers();
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
      delete (window as { cancelIdleCallback?: unknown }).cancelIdleCallback;
      const h2 = renderHome();
      act(() => {
        vi.advanceTimersByTime(1600);
      });
      h2.unmount();
    } finally {
      vi.useRealTimers();
      window.requestIdleCallback = origRic;
      window.cancelIdleCallback = origCic;
      perfSpy.mockRestore();
    }
  });
});


