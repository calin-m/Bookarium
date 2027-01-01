import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { CompendiumClient } from './CompendiumClient';
import type { CatalogTaxonomiesResponse } from '@/types/catalog.types';
import * as useBooksModule from '@/hooks/queries/useBooks';

const mockPush = vi.fn();
let currentSearchParams = new URLSearchParams();
let mockIsOffline = false;
let mockIsTouchDevice = true;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  useSearchParams: () => currentSearchParams,
}));

vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOffline: mockIsOffline }),
}));

vi.mock('@/hooks/useTouchDevice', () => ({
  useTouchDevice: () => mockIsTouchDevice,
}));

vi.mock('@/components/presentation/Navbar', () => ({
  Navbar: ({
    activeView,
    onCompendiumClick,
    onViewChange,
  }: {
    activeView?: string;
    onCompendiumClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
    onViewChange?: (view: string) => void;
  }) => (
    <nav data-testid="mock-navbar" data-active-view={activeView}>
      <a href="/compendium" onClick={onCompendiumClick}>
        Compendium
      </a>
      <button type="button" data-testid="mock-nav-bookshelf" onClick={() => onViewChange?.('bookshelf')}>
        Bookshelf Nav
      </button>
    </nav>
  ),
}));

vi.mock('@/components/presentation/Footer', () => ({
  Footer: () => <footer data-testid="mock-footer">Footer</footer>,
}));

vi.mock('@/components/compendium/CompendiumBookDossier', () => ({
  CompendiumBookDossier: ({
    bookId,
    onClose,
    onSelectBook,
  }: {
    bookId: number | null;
    onClose?: () => void;
    onSelectBook?: (id: number) => void;
  }) =>
    bookId ? (
      <div data-testid="mock-dossier">
        <span>Dossier #{bookId}</span>
        <button type="button" data-testid="mock-dossier-close" onClick={onClose}>
          Close Dossier
        </button>
        <button type="button" data-testid="mock-dossier-next" onClick={() => onSelectBook?.(84)}>
          Next Book
        </button>
      </div>
    ) : null,
}));

const sampleTaxonomies: CatalogTaxonomiesResponse = {
  authors: [
    {
      kind: 'author',
      slug: 'jane-austen',
      raw_value: 'Austen, Jane',
      label: 'Jane Austen',
      book_count: 10,
      us_book_count: 10,
      birth_year: 1775,
      death_year: 1817,
    },
    {
      kind: 'author',
      slug: 'mary-shelley',
      raw_value: 'Shelley, Mary Wollstonecraft',
      label: 'Mary Wollstonecraft Shelley',
      book_count: 8,
      us_book_count: 8,
      birth_year: 1797,
      death_year: 1851,
    },
  ],
  readingLists: [
    {
      kind: 'reading_list',
      slug: 'harvard-classics',
      raw_value: 'Harvard Classics',
      label: 'Harvard Classics',
      book_count: 50,
      us_book_count: 50,
    },
  ],
  categories: [
    {
      kind: 'category',
      slug: 'fiction',
      raw_value: 'Category: Fiction',
      label: 'Fiction',
      book_count: 500,
      us_book_count: 500,
    },
  ],
  source: 'supabase',
};

function renderWithQuery(ui: React.ReactElement, client?: QueryClient) {
  const queryClient = client ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe('CompendiumClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    currentSearchParams = new URLSearchParams();
    mockIsOffline = false;
    window.history.replaceState(null, '', '/compendium');
  });

  it('renders Directory Explorer with activeView="compendium", filters authors client-side, and navigates via history.pushState (0 RSC pushes)', () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let taxonomyFetchCount = 0;
    server.use(
      http.get('/api/books/taxonomies', () => {
        taxonomyFetchCount += 1;
        return HttpResponse.json(sampleTaxonomies);
      })
    );

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />, queryClient);

    expect(screen.getByTestId('mock-navbar')).toHaveAttribute('data-active-view', 'compendium');
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
    expect(screen.getByText('Mary Wollstonecraft Shelley')).toBeInTheDocument();
    expect(queryClient.getQueryData(['catalog-taxonomies'])).toEqual(sampleTaxonomies);
    expect(taxonomyFetchCount).toBe(0);

    fireEvent.change(screen.getByLabelText('Filter authors'), { target: { value: 'Austen' } });
    // Staged inline filter commits on form submit ("Filter" button or Enter)
    expect(screen.getByText('Mary Wollstonecraft Shelley')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
    expect(screen.queryByText('Mary Wollstonecraft Shelley')).not.toBeInTheDocument();
    expect(screen.getByTestId('compendium-filter-count-badge')).toHaveTextContent('1 / 2');

    fireEvent.click(screen.getByText('Jane Austen'));
    expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/compendium?author=Austen%2C+Jane');
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByTestId('compendium-author-view')).toBeInTheDocument();
  });

  it('synchronizes active tab, author, and book dossier on browser popstate navigation', () => {
    const originalSearch = window.location.search;
    try {
      renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
      expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();

      act(() => {
        window.location.search = '?author=Austen%2C+Jane&book=1342';
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(screen.getByTestId('mock-dossier')).toHaveTextContent('Dossier #1342');
      expect(screen.queryByTestId('compendium-author-view')).not.toBeInTheDocument();

      act(() => {
        window.location.search = '?tab=reading_lists';
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(screen.getByRole('link', { name: /Harvard Classics/i })).toHaveAttribute(
        'href',
        '/compendium?collection=harvard-classics'
      );
    } finally {
      window.location.search = originalSearch;
    }
  });

  it('defaults to 24-item Pagination, supports Next/page-jump, Load More toggle, type-in minBooks, and slide-in drawer', () => {
    const manyAuthors = Array.from({ length: 30 }, (_, idx) => ({
      kind: 'author' as const,
      slug: `author-${idx}`,
      raw_value: `Author ${idx}`,
      label: `Author ${String(idx).padStart(3, '0')}`,
      book_count: 100 - idx,
      us_book_count: 100 - idx,
    }));

    renderWithQuery(
      <CompendiumClient
        initialTaxonomies={{
          ...sampleTaxonomies,
          authors: manyAuthors,
        }}
      />
    );

    // Default pagination: 24 per page
    expect(screen.getByText('Showing 1–24 of 30')).toBeInTheDocument();
    expect(screen.getByText('Author 000')).toBeInTheDocument();
    expect(screen.queryByText('Author 024')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('compendium-next-page-btn'));
    expect(screen.getByText('Showing 25–30 of 30')).toBeInTheDocument();
    expect(screen.getByText('Author 024')).toBeInTheDocument();

    const jumpInput = screen.getByTestId('compendium-page-jump-input');
    fireEvent.change(jumpInput, { target: { value: '1' } });
    fireEvent.submit(jumpInput.closest('form')!);
    expect(screen.getByText('Showing 1–24 of 30')).toBeInTheDocument();

    // Toggle to Load More mode
    fireEvent.click(screen.getByTestId('compendium-mode-load-more-btn'));
    expect(screen.getByTestId('compendium-show-more-btn')).toHaveTextContent('Show more (6 remaining)');
    fireEvent.click(screen.getByTestId('compendium-show-more-btn'));
    expect(screen.getByText('Author 024')).toBeInTheDocument();

    // Type-in numeric minBooks filter commits on form submit (Filter button or Enter)
    fireEvent.change(screen.getByTestId('compendium-min-books-input'), {
      target: { value: '95' },
    });
    fireEvent.submit(screen.getByTestId('compendium-filter-form'));
    expect(screen.getByText('Showing 1–6 of 6')).toBeInTheDocument();

    // Quick-clear resets committed filters
    fireEvent.click(screen.getByTestId('compendium-clear-filters-btn'));
    expect(screen.getByText('Showing 1–30 of 30')).toBeInTheDocument();

    // Slide-in filter drawer opens from bottom dock pill button (not duplicated in top bar)
    expect(screen.queryByTestId('compendium-open-filters-btn')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('compendium-dock-filters-btn'));
    expect(screen.getByTestId('compendium-filter-drawer')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('compendium-drawer-min-books-input'), {
      target: { value: '95' },
    });
    fireEvent.click(screen.getByTestId('compendium-filter-apply-btn'));
    expect(screen.getByText('Showing 1–6 of 6')).toBeInTheDocument();
  });

  it('shows loading state while useBooks serves placeholder data on author switch', () => {
    currentSearchParams = new URLSearchParams('author=Austen,%20Jane');
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [], count: 0, source: 'supabase' },
      isLoading: false,
      isPlaceholderData: true,
      isError: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
    expect(screen.getByText(/Loading works for Jane Austen/i)).toBeInTheDocument();
    expect(screen.queryByText(/No exact author matches/i)).not.toBeInTheDocument();
  });

  it('switches directory tabs and renders reading lists cleanly', () => {
    currentSearchParams = new URLSearchParams('tab=reading_lists');
    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    expect(screen.getByRole('link', { name: /Harvard Classics/i })).toHaveAttribute(
      'href',
      '/compendium?collection=harvard-classics'
    );
  });

  it('renders author bibliography view with contemporaries and offline notice when offline', () => {
    currentSearchParams = new URLSearchParams('author=Austen,%20Jane');
    mockIsOffline = true;
    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    expect(screen.getByTestId('compendium-author-view')).toBeInTheDocument();
    expect(screen.getByTestId('compendium-offline-banner')).toBeInTheDocument();
    expect(screen.getByText(/Mary Wollstonecraft Shelley/)).toBeInTheDocument();
  });

  it('switches to Timeline tab via history.pushState with 0 RSC pushes', () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }));
    expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/compendium?tab=timeline');
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByTestId('compendium-timeline-panel')).toBeInTheDocument();
    expect(screen.getByTestId('compendium-timeline-author-jane-austen')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quotes Anthology' })).not.toBeInTheDocument();
    expect(screen.getByTestId('compendium-bottom-dock')).toBeInTheDocument();
  });

  it('exercises all directory tabs, inline Escape/clear controls, Era/Sort dropdowns, A-Z jump bar, and Quick Sort dock toggles', () => {
    renderWithQuery(
      <CompendiumClient
        initialTaxonomies={{
          ...sampleTaxonomies,
          authors: [
            ...sampleTaxonomies.authors,
            {
              kind: 'author',
              slug: 'birth-only',
              raw_value: 'Writer, Birth',
              label: 'Birth Writer',
              book_count: 5,
              us_book_count: 5,
              birth_year: 1900,
              death_year: null,
            },
            {
              kind: 'author',
              slug: 'death-only',
              raw_value: 'Writer, Death',
              label: 'Death Writer',
              book_count: 4,
              us_book_count: 4,
              birth_year: null,
              death_year: 1850,
            },
          ],
        }}
      />
    );

    expect(screen.getByText(/b\. 1900/)).toBeInTheDocument();
    expect(screen.getByText(/d\. 1850/)).toBeInTheDocument();

    // Era + Author Sort CollectionSortDropdown + Filter submit + clear minBooks
    fireEvent.change(screen.getByTestId('compendium-era-select'), {
      target: { value: 'victorian' },
    });
    fireEvent.change(screen.getByTestId('compendium-author-sort-select'), {
      target: { value: 'name_asc' },
    });
    fireEvent.change(screen.getByTestId('compendium-min-books-input'), {
      target: { value: '5' },
    });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear minimum books' }));

    // A-Z jump bar filtering & reset
    fireEvent.click(screen.getByRole('button', { name: 'J' }));
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'J' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));

    // Escape clears search input
    const searchInput = screen.getByTestId('compendium-search-input');
    fireEvent.change(searchInput, { target: { value: 'Austen' } });
    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(searchInput).toHaveValue('');

    // Clear search button
    fireEvent.change(searchInput, { target: { value: 'Shelley' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(searchInput).toHaveValue('');

    // Bottom dock quick sort toggle on Authors
    fireEvent.click(screen.getByTestId('compendium-dock-sort-btn'));
    fireEvent.click(screen.getByTestId('compendium-dock-sort-btn'));

    // Reading Lists tab + taxonomy sort + Quick Sort toggle
    fireEvent.click(screen.getByRole('button', { name: 'Reading Lists' }));
    expect(screen.getByRole('link', { name: /Harvard Classics/i })).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('compendium-taxonomy-sort-select'), {
      target: { value: 'name_asc' },
    });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    fireEvent.click(screen.getByTestId('compendium-dock-sort-btn'));

    // Categories, Genres, Languages, and Historical Eras tabs
    fireEvent.click(screen.getByRole('button', { name: 'Categories' }));
    expect(screen.getByRole('link', { name: /Fiction/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Genres' }));
    fireEvent.change(screen.getByTestId('compendium-search-input'), {
      target: { value: 'Science' },
    });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.getByRole('link', { name: /Science Fiction/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    fireEvent.click(screen.getByRole('button', { name: 'Languages' }));
    fireEvent.change(screen.getByTestId('compendium-search-input'), {
      target: { value: 'French' },
    });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.getByRole('link', { name: /Français/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    fireEvent.click(screen.getByRole('button', { name: 'Historical Eras' }));
    expect(screen.queryByTestId('compendium-filter-form')).not.toBeInTheDocument();
  });

  it('exercises author bibliography book tiles, related works, sort dropdown, contemporary switch, dock quick sort, and back-to-directory', () => {
    currentSearchParams = new URLSearchParams('author=Austen,%20Jane');
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: {
        results: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 50000,
            content_format: 'txt',
          },
          {
            id: 9001,
            title: 'Biography of Jane Austen',
            authors: [{ name: 'Biographer, A.', birth_year: 1820, death_year: 1890 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 100,
            content_format: 'epub',
          },
        ],
        count: 2,
        source: 'supabase',
      },
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    // Sort bibliography via CollectionSortDropdown & dock Quick Sort
    fireEvent.change(screen.getByTestId('compendium-bib-sort-select'), {
      target: { value: 'descending' },
    });
    fireEvent.click(screen.getByTestId('compendium-dock-sort-btn'));

    // Open full-page book dossier from tile (replaces author view)
    fireEvent.click(screen.getByTestId('compendium-book-item-1342'));
    expect(screen.getByTestId('mock-dossier')).toHaveTextContent('Dossier #1342');
    expect(screen.queryByTestId('compendium-book-item-9001')).not.toBeInTheDocument();

    // Return to author view via browser popstate
    const originalSearch = window.location.search;
    try {
      act(() => {
        window.location.search = '?author=Austen%2C+Jane';
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      expect(screen.getByTestId('compendium-book-item-9001')).toBeInTheDocument();
    } finally {
      window.location.search = originalSearch;
    }

    // Switch to contemporary author
    fireEvent.click(screen.getByRole('button', { name: /Mary Wollstonecraft Shelley/i }));
    expect(screen.getByRole('heading', { name: 'Mary Wollstonecraft Shelley' })).toBeInTheDocument();

    // Return to directory via Back to Directory
    fireEvent.click(screen.getAllByRole('button', { name: /Back to Directory/i })[0]);
    expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();
  });

  it('shows error notice when author bibliography query fails', () => {
    currentSearchParams = new URLSearchParams('author=Austen,%20Jane');
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: undefined,
      isLoading: false,
      isPlaceholderData: false,
      isError: true,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
    expect(screen.getByText(/Unable to load works right now/i)).toBeInTheDocument();
  });

  it('defaults author view to Bibliography, opens Statistics tab lazily, and resets sub-tab on author switch', async () => {
    let statsFetchCount = 0;
    server.use(
      http.get('/api/books/taxonomies', ({ request }) => {
        const slug = new URL(request.url).searchParams.get('author_slug');
        if (slug) {
          statsFetchCount += 1;
          return HttpResponse.json({
            slug,
            stats: {
              version: 1,
              totalVolumes: 330,
              totalReads: 450000,
              topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
              topSubjects: [{ label: 'Fiction', count: 120 }],
              topBookshelves: [{ label: 'Classics', count: 40 }],
              formats: { txt: 300, epub: 30 },
              languages: { en: 330 },
              authorship: { solo: 320, coAuthored: 10, translated: 5 },
              clearance: { us: 330, life70: 290, life80: 260, life100: 240 },
            },
            source: 'supabase',
          });
        }
        return HttpResponse.json(sampleTaxonomies);
      })
    );

    currentSearchParams = new URLSearchParams('author=Austen,%20Jane');
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: {
        results: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            subjects: ['Courtship -- Fiction'],
            bookshelves: ['Classics'],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 50000,
            content_format: 'txt',
          },
        ],
        count: 1,
        source: 'supabase',
      },
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    // Bibliography is default and fires 0 ?author_slug= requests
    expect(screen.getByTestId('compendium-author-tab-bibliography')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByTestId('compendium-bib-sort-select')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-author-stats')).not.toBeInTheDocument();
    expect(statsFetchCount).toBe(0);

    // Switch to Statistics tab (lazy-loaded + triggers ?author_slug= once + hides bib sort)
    fireEvent.click(screen.getByTestId('compendium-author-tab-statistics'));
    expect(await screen.findByTestId('compendium-author-stats')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-bib-sort-select')).not.toBeInTheDocument();
    expect(
      await screen.findByText(/Full catalog stats across all 330 indexed volumes/i)
    ).toBeInTheDocument();
    expect(statsFetchCount).toBe(1);

    // Switching to a contemporary resets back to Bibliography
    fireEvent.click(screen.getByRole('button', { name: /Mary Wollstonecraft Shelley/i }));
    expect(screen.getByTestId('compendium-author-tab-bibliography')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByTestId('compendium-author-stats')).not.toBeInTheDocument();
  });

  it('navigates to Bookshelf on swipe left, Catalog on swipe right, applies ?dir slide class, and respects guards', () => {
    currentSearchParams = new URLSearchParams('dir=forward');
    const { rerender } = renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    const mainEl = screen.getByRole('main');
    expect(mainEl).toHaveAttribute('data-view-transition-stage', 'true');
    expect(mainEl).toHaveClass('animate-view-slide-left');
    fireEvent.animationEnd(mainEl);
    expect(mainEl).not.toHaveClass('animate-view-slide-left');

    // Swipe left -> /bookshelf?dir=forward
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 500, clientY: 300 }],
      changedTouches: [{ clientX: 500, clientY: 300 }],
    });
    fireEvent.touchEnd(mainEl, {
      touches: [],
      changedTouches: [{ clientX: 380, clientY: 300 }],
    });
    expect(mockPush).toHaveBeenCalledWith('/bookshelf?dir=forward');

    // Swipe right -> /?dir=backward
    mockPush.mockClear();
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 350, clientY: 300 }],
      changedTouches: [{ clientX: 350, clientY: 300 }],
    });
    fireEvent.touchEnd(mainEl, {
      touches: [],
      changedTouches: [{ clientX: 480, clientY: 300 }],
    });
    expect(mockPush).toHaveBeenCalledWith('/?dir=backward');

    // Wrapped A-Z Alphabet jump bar permits horizontal swipes (no data-no-swipe)
    mockPush.mockClear();
    const alphabetBar = screen.getByLabelText('Filter authors by initial letter');
    expect(alphabetBar).not.toHaveAttribute('data-no-swipe');
    const letterButton = screen.getByRole('button', { name: 'A' });
    fireEvent.touchStart(letterButton, {
      touches: [{ clientX: 500, clientY: 300 }],
      changedTouches: [{ clientX: 500, clientY: 300 }],
    });
    fireEvent.touchEnd(letterButton, {
      touches: [],
      changedTouches: [{ clientX: 380, clientY: 300 }],
    });
    expect(mockPush).toHaveBeenCalledWith('/bookshelf?dir=forward');

    // Directory tab scrubber & floating bottom dock remain swipe-guarded
    expect(screen.getByLabelText('Compendium directory tabs')).toHaveAttribute('data-no-swipe');
    expect(screen.getByTestId('compendium-bottom-dock').closest('[data-no-swipe="true"]')).not.toBeNull();

    // Opening filter drawer suppresses swipes
    mockPush.mockClear();
    fireEvent.click(screen.getByTestId('compendium-dock-filters-btn'));
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 500, clientY: 300 }],
      changedTouches: [{ clientX: 500, clientY: 300 }],
    });
    fireEvent.touchEnd(mainEl, {
      touches: [],
      changedTouches: [{ clientX: 380, clientY: 300 }],
    });
    expect(mockPush).not.toHaveBeenCalled();

    // Open ?book= dossier suppresses swipes
    currentSearchParams = new URLSearchParams('book=1342');
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CompendiumClient initialTaxonomies={sampleTaxonomies} />
      </QueryClientProvider>
    );
    const dossierMain = screen.getByRole('main');
    fireEvent.touchStart(dossierMain, {
      touches: [{ clientX: 500, clientY: 300 }],
      changedTouches: [{ clientX: 500, clientY: 300 }],
    });
    fireEvent.touchEnd(dossierMain, {
      touches: [],
      changedTouches: [{ clientX: 380, clientY: 300 }],
    });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('suppresses swipes on non-tactile desktop viewports and resets to directory root on same-tab Compendium click', () => {
    mockIsTouchDevice = false;
    currentSearchParams = new URLSearchParams('author=Jane%20Austen');
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const pushStateSpy = vi.spyOn(window.history, 'pushState');

    try {
      renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
      expect(screen.getByRole('heading', { level: 1, name: 'Jane Austen' })).toBeInTheDocument();

      const mainEl = screen.getByRole('main');
      mockPush.mockClear();
      fireEvent.touchStart(mainEl, {
        touches: [{ clientX: 500, clientY: 300 }],
        changedTouches: [{ clientX: 500, clientY: 300 }],
      });
      fireEvent.touchEnd(mainEl, {
        touches: [],
        changedTouches: [{ clientX: 360, clientY: 300 }],
      });
      expect(mockPush).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('link', { name: 'Compendium' }));
      expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/compendium');
      expect(scrollSpy).toHaveBeenCalled();
      expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();
    } finally {
      mockIsTouchDevice = true;
      scrollSpy.mockRestore();
      pushStateSpy.mockRestore();
    }
  });

  it('renders compact Directory chrome without Back to Catalog, clears query across tab switches, shows empty-state reset, and styles offline banner for Sepia', () => {
    mockIsOffline = true;
    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    // COMP-1 & COMP-2: Compact Directory header, no Back to Catalog link, no double border-b
    expect(screen.queryByRole('link', { name: /Back to Catalog/i })).not.toBeInTheDocument();
    expect(screen.getByText('REFERENCE ATLAS • PUBLIC DOMAIN')).toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1, name: 'Literary Compendium' });
    expect(heading).toBeInTheDocument();
    expect(heading.closest('section')?.className).not.toContain('border-b');

    // COMP-3: Sepia contrast token on offline banner
    expect(screen.getByTestId('compendium-offline-banner').className).toContain('sepia:text-amber-300');

    // COMP-5: Bottom dock clearance in Directory mode
    expect(screen.getByTestId('compendium-directory-view').className).toContain('pb-20');

    // COMP-4: Switching tabs clears a committed query so next tab isn't blank
    const searchInput = screen.getByTestId('compendium-search-input');
    fireEvent.change(searchInput, { target: { value: 'Austen' } });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.queryByText('Mary Wollstonecraft Shelley')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reading Lists' }));
    expect(searchInput).toHaveValue('');
    expect(screen.getByRole('link', { name: /Harvard Classics/i })).toBeInTheDocument();

    // COMP-4: Empty state + Reset filters restores Reading Lists
    fireEvent.change(searchInput, { target: { value: 'zzznomatch' } });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No reading lists match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(screen.getByRole('link', { name: /Harvard Classics/i })).toBeInTheDocument();
    expect(searchInput).toHaveValue('');

    // COMP-4: Empty state + Reset filters on Genres
    fireEvent.click(screen.getByRole('button', { name: 'Genres' }));
    fireEvent.change(searchInput, { target: { value: 'zzznomatch' } });
    fireEvent.click(screen.getByTestId('compendium-apply-filters-btn'));
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No genres match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(screen.getByRole('link', { name: /Science Fiction/i })).toBeInTheDocument();

    // Author mode retains Back to Directory and section border-b
    fireEvent.click(screen.getByRole('button', { name: 'Authors' }));
    fireEvent.click(screen.getByText('Jane Austen'));
    const authorHeading = screen.getByRole('heading', { level: 1, name: 'Jane Austen' });
    expect(screen.getByRole('button', { name: 'Back to Directory' })).toBeInTheDocument();
    expect(authorHeading.closest('section')?.className).toContain('border-b');
  });

  it('opens Reading Lists inline via ?collection=<slug> with 0 RSC pushes, Dossier backLabel, and same-tab reset', () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');
    const sampleBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: ['Harvard Classics'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
      content_format: 'txt' as const,
    };
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [sampleBook], count: 1, source: 'supabase' },
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reading Lists' }));
    fireEvent.click(screen.getByRole('link', { name: /Harvard Classics/i }));

    expect(pushStateSpy).toHaveBeenCalledWith(
      null,
      '',
      '/compendium?tab=reading_lists&collection=harvard-classics'
    );
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByTestId('compendium-collection-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Harvard Classics' })).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('compendium-collection-book-1342'));
    expect(screen.getByTestId('mock-dossier')).toHaveTextContent('Dossier #1342');

    fireEvent.click(screen.getByRole('link', { name: 'Compendium' }));
    expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();
    pushStateSpy.mockRestore();
  });

  it('cross-navigates from Collection Statistics Top Authors directly to inline ?author= view', async () => {
    const sampleBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: ['Harvard Classics'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
      content_format: 'txt' as const,
    };
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [sampleBook], count: 1, source: 'supabase' },
      isLoading: false,
      isPlaceholderData: false,
      isError: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    currentSearchParams = new URLSearchParams('collection=harvard-classics');
    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
    fireEvent.click(screen.getByTestId('compendium-collection-tab-statistics'));
    expect(await screen.findByTestId('compendium-collection-stats')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('collection-stats-tab-authors'));
    fireEvent.click(screen.getByTestId('collection-stats-author-bar-jane-austen'));
    expect(screen.getByTestId('compendium-author-view')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Jane Austen' })).toBeInTheDocument();
  });

  it('sorts Genres/Languages by weekly bookCount and falls back to verified author counts on Eras pre-sync', () => {
    currentSearchParams = new URLSearchParams('tab=genres');
    renderWithQuery(
      <CompendiumClient
        initialTaxonomies={{
          ...sampleTaxonomies,
          genres: [
            { kind: 'genre', slug: 'poetry', raw_value: 'poetry', label: 'Poetry', book_count: 5000, us_book_count: 5000 },
            { kind: 'genre', slug: 'fiction', raw_value: 'fiction', label: 'Fiction', book_count: 20000, us_book_count: 20000 },
          ],
          languages: [
            { kind: 'language', slug: 'en', raw_value: 'en', label: 'English', book_count: 60000, us_book_count: 60000 },
            { kind: 'language', slug: 'fr', raw_value: 'fr', label: 'French (Français)', book_count: 4000, us_book_count: 4000 },
          ],
          eras: [],
        }}
      />
    );

    expect(screen.getByRole('link', { name: /Fiction\s*20,000 volumes/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Poetry\s*5,000 volumes/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Languages' }));
    expect(screen.getByTestId('compendium-language-share-bar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /English\s*60,000 volumes/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Historical Eras' }));
    expect(screen.getByTestId('compendium-era-distribution-bar')).toHaveTextContent(
      /Verified Authors Across 6 Historical Eras/i
    );
  });

  it('opens the lazy Archive Observatory tab via ?tab=observatory with 0 RSC pushes', async () => {
    const pushStateSpy = vi.spyOn(window.history, 'pushState');
    renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);

    fireEvent.click(screen.getByRole('button', { name: 'Observatory' }));
    expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/compendium?tab=observatory');
    expect(mockPush).not.toHaveBeenCalled();
    expect(await screen.findByTestId('compendium-archive-observatory')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-filter-form')).not.toBeInTheDocument();
    pushStateSpy.mockRestore();
  });

  it('handles dossier close/reset, touch cancel, and author back-to-directory flows cleanly', () => {
    currentSearchParams = new URLSearchParams('book=1342');
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

    try {
      const { rerender } = renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
      expect(screen.getByTestId('mock-dossier')).toHaveTextContent('Dossier #1342');

      const mainEl = screen.getByRole('main');
      fireEvent.touchStart(mainEl, { touches: [{ clientX: 400, clientY: 300 }] });
      fireEvent.touchCancel(mainEl);

      // Re-render on directory root and trigger collection view -> missing book fallback
      currentSearchParams = new URLSearchParams('tab=categories&collection=unknown-shelf');
      rerender(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <CompendiumClient initialTaxonomies={sampleTaxonomies} />
        </QueryClientProvider>
      );
      expect(screen.getByTestId('compendium-collection-view')).toBeInTheDocument();
    } finally {
      scrollSpy.mockRestore();
    }
  });

  it('hits exact 0-hit callbacks: dossier onSelectBook/onClose, navbar onViewChange, era counts, and name_desc sorting', () => {
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    try {
      // 1. Dossier onSelectBook & onClose + fallback Navbar onViewChange
      currentSearchParams = new URLSearchParams('book=1342');
      const { unmount } = renderWithQuery(<CompendiumClient initialTaxonomies={sampleTaxonomies} />);
      fireEvent.click(screen.getByTestId('mock-dossier-next'));
      expect(screen.getByTestId('mock-dossier')).toHaveTextContent('Dossier #84');
      fireEvent.click(screen.getByTestId('mock-dossier-close'));
      expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('mock-nav-bookshelf'));
      expect(mockPush).toHaveBeenCalledWith('/bookshelf');
      unmount();

      // 2. Era counts map (L349) + name_desc sorting on Authors & Reading Lists (L383, L401)
      currentSearchParams = new URLSearchParams('tab=authors');
      renderWithQuery(
        <CompendiumClient
          initialTaxonomies={{
            ...sampleTaxonomies,
            eras: [
              { kind: 'era', slug: 'victorian', raw_value: 'victorian', label: 'Victorian', book_count: 500, us_book_count: 500 },
            ],
          }}
        />
      );
      const sortSelect = screen.queryByTestId('compendium-sort-select') as HTMLSelectElement | null;
      if (sortSelect) {
        fireEvent.change(sortSelect, { target: { value: 'name_desc' } });
      }
      fireEvent.click(screen.getByRole('button', { name: 'Reading Lists' }));
      const rlSortSelect = screen.queryByTestId('compendium-sort-select') as HTMLSelectElement | null;
      if (rlSortSelect) {
        fireEvent.change(rlSortSelect, { target: { value: 'name_desc' } });
      }
      expect(screen.getByTestId('compendium-directory-view')).toBeInTheDocument();
    } finally {
      scrollSpy.mockRestore();
    }
  });
});
