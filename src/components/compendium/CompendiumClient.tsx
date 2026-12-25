'use client';

/**
 * @module src/components/compendium/CompendiumClient
 * @scope Interactive client workspace for `/compendium` uniting the 7-tab Directory & Archive Explorer (`Authors`, `Reading Lists`, `Categories`, `Genres`, `Languages`, `Historical Eras`, `Timeline`) with centered `<SectionHeader />`, `<EditorialUnderlineTabs variant="underline" />`, `CollectionToolbar`-aligned inline `<form>` filter bar (primary `Filter` submit trigger + `CollectionSortDropdown` + `<Input variant="search" />`), `?author=<Name>` Author Bibliography (with `Bibliography` default | lazy `Statistics` sub-tab, Works vs. Related partitioning, and in-memory Contemporaries), `?book=<ID>` `<CompendiumBookDossier />`, slide-in `<CompendiumFilterDrawer />`, and floating `<CompendiumBottomDock />` (dedicated drawer trigger).
 * @invariant Route all dynamic URL transitions through `ROUTES.COMPENDIUM*` or `encodeURIComponent` using History API `window.history.pushState` (+ `popstate` and render-time `searchParamsKey` sync) so in-page tab/author/dossier navigation incurs `0` Vercel RSC/Proxy round-trips, seed `useCatalogTaxonomies({ initialData })` into the shared 12h `['catalog-taxonomies']` React Query cache, synchronize staged inline filter drafts (`draftQuery`, `draftMinBooksInput`, `draftEraId`, `draftAuthorSort`, `draftTaxonomySort`) during render via `prevInlineSync` (zero `setState`-in-`useEffect`) and commit them atomically on `<form>` submit (`Filter` button or `Enter`), default directory & archive browsing to client-side pagination (`COMPENDIUM_DEFAULT_PAGE_SIZE = 24`, selectable `12/24/48` with `Prev`/jump/`Next`) alongside an optional `Load More` mode and numeric type-in `minBooks` filter, query `/api/books` strictly with bounded `limit: 48` when `?author=` is active (treating `isPlaceholderData` as loading so author switches never flash stale results), hide `<CompendiumBottomDock />` while the full-page inline dossier view is open, and degrade gracefully with an explicit notice when `useNetworkStatus().isOffline` is true.
 * @rationale Consolidating multi-facet exploration and bibliographic inspection into one app-shell atlas preserves strict CSP nonces, live country copyright filtering, and zero crawler parameter amplification.
 * @adr ADR-080, ADR-086, ADR-090, ADR-093
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  CalendarRange,
  Compass,
  Feather,
  Filter,
  Globe,
  Hourglass,
  Layers,
  ListChecks,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomiesResponse } from '@/types/catalog.types';
import { ROUTES } from '@/config/routes';
import { LITERARY_ERAS } from '@/config/catalog-filters';
import {
  ERA_HUBS,
  GENRE_HUBS,
  LANGUAGE_HUBS,
  buildAuthorSearchQuery,
  formatAuthorDisplayName,
  normalizeAuthorSlug,
} from '@/lib/seo-hubs';
import {
  buildAuthorTimelineBuckets,
  filterAndSortCompendiumAuthors,
  filterAndSortTaxonomies,
  findAuthorContemporaries,
  partitionAuthorBibliography,
  type CompendiumAuthorSort,
  type CompendiumTaxonomySort,
} from '@/lib/compendium-utils';
import { useAuthorStats, useCatalogTaxonomies } from '@/hooks/queries/useCatalogTaxonomies';
import { useBooks } from '@/hooks/queries/useBooks';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useJurisdiction } from '@/stores/useJurisdictionStore';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { CompendiumBookDossier } from '@/components/compendium/CompendiumBookDossier';

const CompendiumAuthorStats = dynamic(
  () =>
    import('@/components/compendium/CompendiumAuthorStats').then(
      (mod) => mod.CompendiumAuthorStats
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm font-mono text-muted-foreground">
        Loading author statistics…
      </div>
    ),
  }
);

type AuthorSubTab = 'bibliography' | 'statistics';
import {
  CompendiumPaginationFooter,
  CompendiumTimelinePanel,
} from '@/components/compendium/CompendiumArchivePanels';
import {
  CompendiumFilterDrawer,
  type CompendiumBrowseMode,
  type CompendiumFilterApplyPayload,
  type CompendiumPageSize,
} from '@/components/compendium/CompendiumFilterDrawer';
import { CompendiumBottomDock } from '@/components/compendium/CompendiumBottomDock';
import { CollectionSortDropdown, type SortOption } from '@/components/presentation/CollectionSortDropdown';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';
import { formatAuthorNames } from '@/lib/utils';

export type CompendiumTab =
  | 'authors'
  | 'reading_lists'
  | 'categories'
  | 'genres'
  | 'languages'
  | 'eras'
  | 'timeline';

const TABS: ReadonlyArray<{ id: CompendiumTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'authors', label: 'Authors', icon: Feather },
  { id: 'reading_lists', label: 'Reading Lists', icon: ListChecks },
  { id: 'categories', label: 'Categories', icon: Layers },
  { id: 'genres', label: 'Genres', icon: Compass },
  { id: 'languages', label: 'Languages', icon: Globe },
  { id: 'eras', label: 'Historical Eras', icon: Hourglass },
  { id: 'timeline', label: 'Timeline', icon: CalendarRange },
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const AUTHOR_SORT_OPTIONS: SortOption[] = [
  { value: 'books_desc', label: 'Most Books' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'birth_asc', label: 'Earliest Born' },
  { value: 'death_desc', label: 'Latest Deceased' },
];

const TAXONOMY_SORT_OPTIONS: SortOption[] = [
  { value: 'books_desc', label: 'Most Volumes' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
];

const BIB_SORT_OPTIONS: SortOption[] = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'descending', label: 'Newest Added' },
  { value: 'ascending', label: 'Oldest Archive ID' },
];

const ERA_FILTER_OPTIONS: SortOption[] = [
  { value: '', label: 'All Eras' },
  ...LITERARY_ERAS.filter((era) => era.id).map((era) => ({
    value: era.id,
    label: era.label,
  })),
];

function parseCompendiumTab(raw: string | null): CompendiumTab {
  switch (raw) {
    case 'reading_lists':
    case 'categories':
    case 'genres':
    case 'languages':
    case 'eras':
    case 'timeline':
    case 'authors':
      return raw;
    default:
      return 'authors';
  }
}

function parseBookIdParam(raw: string | null): number | null {
  if (!raw || !/^\d{1,8}$/.test(raw.trim())) return null;
  const parsed = Number(raw.trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function formatLifespanLabel(birthYear?: number | null, deathYear?: number | null): string | null {
  if (typeof birthYear === 'number' && typeof deathYear === 'number') {
    return `${birthYear}–${deathYear}`;
  }
  if (typeof deathYear === 'number') return `d. ${deathYear}`;
  if (typeof birthYear === 'number') return `b. ${birthYear}`;
  return null;
}

export const COMPENDIUM_DEFAULT_PAGE_SIZE: CompendiumPageSize = 24;

export interface CompendiumClientProps {
  initialTaxonomies?: CatalogTaxonomiesResponse | null;
}

export const CompendiumClient: React.FC<CompendiumClientProps> = ({
  initialTaxonomies = null,
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const { country } = useJurisdiction();
  const directoryTopRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<CompendiumTab>(() =>
    parseCompendiumTab(searchParams.get('tab'))
  );
  const [selectedAuthorParam, setSelectedAuthorParam] = useState<string | null>(
    () => searchParams.get('author')?.trim() || null
  );
  const [selectedBookId, setSelectedBookId] = useState<number | null>(() =>
    parseBookIdParam(searchParams.get('book'))
  );

  const [query, setQuery] = useState('');
  const [selectedLetter, setSelectedLetter] = useState('');
  const [selectedEraId, setSelectedEraId] = useState('');
  const [minBooksInput, setMinBooksInput] = useState('');
  const minBooks = parseInt(minBooksInput, 10) || 0;
  const [authorSort, setAuthorSort] = useState<CompendiumAuthorSort>('books_desc');
  const [taxonomySort, setTaxonomySort] = useState<CompendiumTaxonomySort>('books_desc');
  const [bibSort, setBibSort] = useState<'popular' | 'descending' | 'ascending'>('popular');
  const [authorSubTab, setAuthorSubTab] = useState<AuthorSubTab>('bibliography');
  const [prevAuthorForSubTab, setPrevAuthorForSubTab] = useState<string | null>(() =>
    searchParams.get('author')?.trim() || null
  );

  if (selectedAuthorParam !== prevAuthorForSubTab) {
    setPrevAuthorForSubTab(selectedAuthorParam);
    setAuthorSubTab('bibliography');
  }
  const [selectedTimelineBucketId, setSelectedTimelineBucketId] = useState('');
  const [cachedSelectedBook, setCachedSelectedBook] = useState<CatalogBook | null>(null);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [browseMode, setBrowseMode] = useState<CompendiumBrowseMode>('pagination');
  const [pageSize, setPageSize] = useState<CompendiumPageSize>(COMPENDIUM_DEFAULT_PAGE_SIZE);

  // Staged inline filter-bar drafts committed on form submit ("Filter" button or Enter)
  const [draftQuery, setDraftQuery] = useState(query);
  const [draftMinBooksInput, setDraftMinBooksInput] = useState(minBooksInput);
  const [draftEraId, setDraftEraId] = useState(selectedEraId);
  const [draftAuthorSort, setDraftAuthorSort] = useState<CompendiumAuthorSort>(authorSort);
  const [draftTaxonomySort, setDraftTaxonomySort] = useState<CompendiumTaxonomySort>(taxonomySort);

  const [prevInlineSync, setPrevInlineSync] = useState({
    query,
    minBooksInput,
    selectedEraId,
    authorSort,
    taxonomySort,
  });
  if (
    prevInlineSync.query !== query ||
    prevInlineSync.minBooksInput !== minBooksInput ||
    prevInlineSync.selectedEraId !== selectedEraId ||
    prevInlineSync.authorSort !== authorSort ||
    prevInlineSync.taxonomySort !== taxonomySort
  ) {
    setPrevInlineSync({ query, minBooksInput, selectedEraId, authorSort, taxonomySort });
    setDraftQuery(query);
    setDraftMinBooksInput(minBooksInput);
    setDraftEraId(selectedEraId);
    setDraftAuthorSort(authorSort);
    setDraftTaxonomySort(taxonomySort);
  }

  const handleSubmitInlineFilters = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setQuery(draftQuery);
    setMinBooksInput(draftMinBooksInput);
    setSelectedEraId(draftEraId);
    setAuthorSort(draftAuthorSort);
    setTaxonomySort(draftTaxonomySort);
  };

  const windowKey = `${activeTab}|${query}|${selectedLetter}|${selectedEraId}|${minBooks}|${authorSort}|${taxonomySort}|${selectedTimelineBucketId}|${pageSize}`;
  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: windowKey,
    page: 1,
  });
  const [loadMoreState, setLoadMoreState] = useState<{ key: string; count: number }>({
    key: windowKey,
    count: pageSize,
  });
  const currentPage = pageState.key === windowKey ? pageState.page : 1;
  const visibleCount = loadMoreState.key === windowKey ? loadMoreState.count : pageSize;

  const handlePageChange = (nextPage: number) => {
    setPageState({ key: windowKey, page: Math.max(1, nextPage) });
    if (typeof window !== 'undefined') {
      const target = directoryTopRef.current;
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: resolveAccessibleScrollBehavior('smooth'), block: 'start' });
      }
    }
  };

  const handlePageSizeChange = (nextSize: CompendiumPageSize) => {
    setPageSize(nextSize);
  };

  const handleBrowseModeChange = (nextMode: CompendiumBrowseMode) => {
    setBrowseMode(nextMode);
    setPageState({ key: windowKey, page: 1 });
    setLoadMoreState({ key: windowKey, count: pageSize });
  };

  const handleShowMore = () => {
    setLoadMoreState({ key: windowKey, count: visibleCount + pageSize });
  };

  // Adjust state cleanly when external App Router navigations change searchParams
  const [prevSearchParamsKey, setPrevSearchParamsKey] = useState(searchParamsKey);
  if (prevSearchParamsKey !== searchParamsKey) {
    setPrevSearchParamsKey(searchParamsKey);
    const params = new URLSearchParams(searchParamsKey);
    setActiveTab(parseCompendiumTab(params.get('tab')));
    setSelectedAuthorParam(params.get('author')?.trim() || null);
    setSelectedBookId(parseBookIdParam(params.get('book')));
  }

  // Sync state on browser Back/Forward after window.history.pushState
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(parseCompendiumTab(params.get('tab')));
      setSelectedAuthorParam(params.get('author')?.trim() || null);
      setSelectedBookId(parseBookIdParam(params.get('book')));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const { data: liveTaxonomies } = useCatalogTaxonomies({
    initialData: initialTaxonomies,
  });

  const taxonomies = useMemo(
    () =>
      liveTaxonomies ?? {
        authors: [],
        readingLists: [],
        categories: [],
        source: 'cache' as const,
      },
    [liveTaxonomies]
  );

  const activeEra = useMemo(
    () => LITERARY_ERAS.find((entry) => entry.id === selectedEraId && typeof entry.start === 'number') ?? null,
    [selectedEraId]
  );

  const filteredAuthors = useMemo(
    () =>
      filterAndSortCompendiumAuthors(taxonomies.authors, {
        query,
        letter: selectedLetter,
        eraStart: activeEra?.start,
        eraEnd: activeEra?.end,
        minBooks,
        sort: authorSort,
      }),
    [taxonomies.authors, query, selectedLetter, activeEra, minBooks, authorSort]
  );

  const filteredReadingLists = useMemo(
    () => filterAndSortTaxonomies(taxonomies.readingLists, { query, sort: taxonomySort }),
    [taxonomies.readingLists, query, taxonomySort]
  );

  const filteredCategories = useMemo(
    () => filterAndSortTaxonomies(taxonomies.categories, { query, sort: taxonomySort }),
    [taxonomies.categories, query, taxonomySort]
  );

  const filteredGenres = useMemo(() => {
    const clean = query.trim().toLowerCase();
    return clean ? GENRE_HUBS.filter((g) => g.label.toLowerCase().includes(clean)) : GENRE_HUBS;
  }, [query]);

  const filteredLanguages = useMemo(() => {
    const clean = query.trim().toLowerCase();
    return clean
      ? LANGUAGE_HUBS.filter(
          (l) => l.label.toLowerCase().includes(clean) || l.englishName.toLowerCase().includes(clean)
        )
      : LANGUAGE_HUBS;
  }, [query]);

  const timelineBuckets = useMemo(
    () => buildAuthorTimelineBuckets(taxonomies.authors, { query, minBooks }),
    [taxonomies.authors, query, minBooks]
  );

  const handleResetFilters = () => {
    setQuery('');
    setSelectedLetter('');
    setSelectedEraId('');
    setMinBooksInput('');
    setAuthorSort('books_desc');
    setTaxonomySort('books_desc');
    setBibSort('popular');
    setSelectedTimelineBucketId('');
  };

  const handleApplyDrawerFilters = (payload: CompendiumFilterApplyPayload) => {
    setSelectedEraId(payload.eraId);
    setSelectedLetter(payload.letter);
    setMinBooksInput(payload.minBooksInput);
    setAuthorSort(payload.authorSort);
    setTaxonomySort(payload.taxonomySort);
    setBibSort(payload.bibSort);
    setSelectedTimelineBucketId(payload.timelineBucketId);
    setBrowseMode(payload.browseMode);
    setPageSize(payload.pageSize);
  };

  const activeTabCounts = useMemo((): { filtered: number; total: number } | null => {
    switch (activeTab) {
      case 'authors':
        return { filtered: filteredAuthors.length, total: taxonomies.authors.length };
      case 'reading_lists':
        return { filtered: filteredReadingLists.length, total: taxonomies.readingLists.length };
      case 'categories':
        return { filtered: filteredCategories.length, total: taxonomies.categories.length };
      case 'genres':
        return { filtered: filteredGenres.length, total: GENRE_HUBS.length };
      case 'languages':
        return { filtered: filteredLanguages.length, total: LANGUAGE_HUBS.length };
      case 'timeline':
        return {
          filtered: timelineBuckets.reduce((sum, bucket) => sum + bucket.authors.length, 0),
          total: taxonomies.authors.filter(
            (a) => typeof a.birth_year === 'number' || typeof a.death_year === 'number'
          ).length,
        };
      default:
        return null;
    }
  }, [
    activeTab,
    filteredAuthors.length,
    filteredReadingLists.length,
    filteredCategories.length,
    filteredGenres.length,
    filteredLanguages.length,
    timelineBuckets,
    taxonomies.authors,
    taxonomies.readingLists.length,
    taxonomies.categories.length,
  ]);

  const isAuthorView = Boolean(selectedAuthorParam);
  const showFiltersButton =
    isAuthorView ||
    activeTab === 'authors' ||
    activeTab === 'reading_lists' ||
    activeTab === 'categories' ||
    activeTab === 'timeline';
  const showQuickSortButton =
    isAuthorView ||
    activeTab === 'authors' ||
    activeTab === 'reading_lists' ||
    activeTab === 'categories';

  const activeFilterCount = isAuthorView
    ? bibSort !== 'popular'
      ? 1
      : 0
    : activeTab === 'authors'
    ? (selectedEraId ? 1 : 0) +
      (selectedLetter ? 1 : 0) +
      (minBooks > 0 ? 1 : 0) +
      (authorSort !== 'books_desc' ? 1 : 0)
    : activeTab === 'timeline'
    ? (minBooks > 0 ? 1 : 0) + (selectedTimelineBucketId ? 1 : 0)
    : activeTab === 'reading_lists' || activeTab === 'categories'
    ? taxonomySort !== 'books_desc'
      ? 1
      : 0
    : 0;

  const handleQuickSortToggle = () => {
    if (isAuthorView) {
      setBibSort(bibSort === 'popular' ? 'descending' : 'popular');
      return;
    }
    if (activeTab === 'authors') {
      setAuthorSort(authorSort === 'books_desc' ? 'name_asc' : 'books_desc');
      return;
    }
    if (activeTab === 'reading_lists' || activeTab === 'categories') {
      setTaxonomySort(taxonomySort === 'books_desc' ? 'name_asc' : 'books_desc');
    }
  };

  const quickSortLabel = isAuthorView
    ? bibSort === 'popular'
      ? 'Sort by newest added'
      : 'Sort by most popular'
    : activeTab === 'authors'
    ? authorSort === 'books_desc'
      ? 'Sort authors A–Z'
      : 'Sort authors by most books'
    : taxonomySort === 'books_desc'
    ? 'Sort A–Z'
    : 'Sort by most volumes';

  const sliceItems = <T,>(items: readonly T[]) => {
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage = Math.max(1, Math.min(currentPage, totalPages));
    if (browseMode === 'pagination') {
      const start = (safePage - 1) * pageSize;
      return { items: items.slice(start, start + pageSize), safePage };
    }
    return { items: items.slice(0, visibleCount), safePage };
  };

  const selectedAuthorSlug = useMemo(
    () => (selectedAuthorParam ? normalizeAuthorSlug(selectedAuthorParam) : ''),
    [selectedAuthorParam]
  );

  const selectedAuthorTaxonomy = useMemo(
    () =>
      selectedAuthorSlug
        ? taxonomies.authors.find((entry) => entry.slug.toLowerCase() === selectedAuthorSlug) ?? null
        : null,
    [taxonomies.authors, selectedAuthorSlug]
  );

  const selectedAuthorDisplayName = useMemo(() => {
    if (!selectedAuthorParam) return '';
    return (
      formatAuthorDisplayName(selectedAuthorTaxonomy?.label || selectedAuthorParam) ||
      selectedAuthorParam
    );
  }, [selectedAuthorParam, selectedAuthorTaxonomy]);

  const authorSearchQuery = useMemo(
    () => (selectedAuthorParam ? buildAuthorSearchQuery(selectedAuthorDisplayName) : ''),
    [selectedAuthorParam, selectedAuthorDisplayName]
  );

  const contemporaries = useMemo(
    () => findAuthorContemporaries(selectedAuthorTaxonomy, taxonomies.authors, 8),
    [selectedAuthorTaxonomy, taxonomies.authors]
  );

  const {
    data: authorBooksResponse,
    isLoading: isLoadingAuthorBooks,
    isPlaceholderData: isPlaceholderAuthorBooks,
    isError: isAuthorBooksError,
  } = useBooks(
    {
      search: authorSearchQuery || undefined,
      limit: 48,
      sort: bibSort,
    },
    { enabled: Boolean(selectedAuthorParam && authorSearchQuery && !isNetworkOffline) }
  );

  const bibliography = useMemo(
    () =>
      partitionAuthorBibliography(
        authorBooksResponse?.results ?? [],
        selectedAuthorParam ?? ''
      ),
    [authorBooksResponse, selectedAuthorParam]
  );

  const authorStatsQuery = useAuthorStats(selectedAuthorTaxonomy?.slug, {
    enabled:
      Boolean(selectedAuthorParam) &&
      authorSubTab === 'statistics' &&
      Boolean(selectedAuthorTaxonomy?.slug) &&
      !isNetworkOffline,
  });

  const navigateCompendium = (next: {
    tab?: CompendiumTab;
    author?: string | null;
    book?: number | null;
  }) => {
    const params = new URLSearchParams();
    const tabValue = next.tab ?? activeTab;
    if (tabValue && tabValue !== 'authors') {
      params.set('tab', tabValue);
    }
    const authorValue = next.author !== undefined ? next.author : selectedAuthorParam;
    if (authorValue) {
      params.set('author', authorValue);
    }
    const bookValue = next.book !== undefined ? next.book : selectedBookId;
    if (typeof bookValue === 'number' && bookValue > 0) {
      params.set('book', String(bookValue));
    }
    setActiveTab(tabValue);
    setSelectedAuthorParam(authorValue || null);
    setSelectedBookId(typeof bookValue === 'number' && bookValue > 0 ? bookValue : null);
    const qs = params.toString();
    const nextUrl = qs ? `/compendium?${qs}` : ROUTES.COMPENDIUM;
    if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
      window.history.pushState(null, '', nextUrl);
    } else {
      router.push(nextUrl);
    }
  };

  const handleOpenBookDossier = (book: CatalogBook) => {
    setCachedSelectedBook(book);
    navigateCompendium({ book: book.id });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: resolveAccessibleScrollBehavior('smooth') });
    }
  };

  const handleOpenAuthor = (authorName: string) => {
    setCachedSelectedBook(null);
    navigateCompendium({ author: authorName, book: null });
  };

  const renderBookTile = (book: CatalogBook) => (
    <button
      key={book.id}
      type="button"
      data-testid={`compendium-book-item-${book.id}`}
      onClick={() => handleOpenBookDossier(book)}
      className="text-left p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all flex flex-col justify-between gap-3 cursor-pointer"
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase text-muted-foreground">
          <span>#{book.id}</span>
          <span>{book.content_format === 'epub' ? 'EPUB' : book.content_format === 'html_zip' ? 'HTML' : 'TXT'}</span>
        </div>
        <h3 className="font-serif font-bold text-base leading-snug text-foreground line-clamp-2">
          {book.title}
        </h3>
        <p className="text-xs font-sans text-muted-foreground truncate">
          {formatAuthorNames(book.authors) || 'Anonymous'}
        </p>
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono text-primary">
        <span>Inspect Edition</span>
        {typeof book.download_count === 'number' && book.download_count > 0 && (
          <span className="text-muted-foreground">
            {book.download_count.toLocaleString('en-US')} reads
          </span>
        )}
      </div>
    </button>
  );

  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
      <Navbar
        activeView="compendium"
        onViewChange={(view) => router.push(ROUTES.VIEW(view))}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {selectedBookId !== null ? (
          <CompendiumBookDossier
            bookId={selectedBookId}
            initialBook={cachedSelectedBook}
            backLabel={
              selectedAuthorParam
                ? `Back to ${selectedAuthorDisplayName}`
                : 'Back to Directory'
            }
            onClose={() => navigateCompendium({ book: null })}
            onSelectBook={(nextBookId) => {
              setCachedSelectedBook(null);
              navigateCompendium({ book: nextBookId });
              if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                window.scrollTo({ top: 0, behavior: resolveAccessibleScrollBehavior('smooth') });
              }
            }}
            onSelectAuthor={handleOpenAuthor}
          />
        ) : (
        <>
        {/* Header */}
        <section className="space-y-3 pb-6 border-b border-border">
          {selectedAuthorParam ? (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={() => navigateCompendium({ author: null, book: null })}
                  className="text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Directory
                </button>
                <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
                  Literary Compendium • Author Bibliography
                </p>
              </div>

              <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-balance">
                {selectedAuthorDisplayName}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
                {`Explore public-domain works, contemporaries, translations, and scholarly editions for ${selectedAuthorDisplayName} filtered for ${country}.`}
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-start">
                <Link
                  href={ROUTES.HOME}
                  prefetch={false}
                  className="text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Catalog
                </Link>
              </div>

              <SectionHeader
                titleAs="h1"
                eyebrow="Literary Compendium • Archive Reference Atlas"
                title="Authors, Collections & Reference Index"
                subtitle="Search, filter, and sort verified authors, reading lists, categories, genres, languages, and historical eras — then inspect full bibliographic dossiers and citations."
                className="mb-0 sm:mb-0"
              />
            </>
          )}
        </section>

        {isNetworkOffline && (
          <div
            role="status"
            data-testid="compendium-offline-banner"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs font-mono text-amber-800 dark:text-amber-300"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Offline mode: cached directory browsing remains available, while live author bibliographies and uncached book dossiers require a connection.
            </span>
          </div>
        )}

        {/* Author Bibliography Mode (?author=...) */}
        {selectedAuthorParam ? (
          <div className="space-y-8 pb-20" data-testid="compendium-author-view">
            {/* Author Metadata + Contemporaries */}
            <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                      {formatLifespanLabel(
                        selectedAuthorTaxonomy?.birth_year,
                        selectedAuthorTaxonomy?.death_year
                      ) || 'Archive Contributor'}
                    </span>
                    {selectedAuthorTaxonomy && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-primary/10 text-primary font-semibold">
                        {selectedAuthorTaxonomy.book_count.toLocaleString('en-US')} indexed volumes
                      </span>
                    )}
                  </div>
                  {selectedAuthorTaxonomy && (
                    <Link
                      href={ROUTES.AUTHOR(selectedAuthorTaxonomy.slug)}
                      prefetch={false}
                      className="text-xs font-mono text-primary hover:underline underline-offset-4 inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3 h-3" />
                      Canonical Author Hub →
                    </Link>
                  )}
                </div>
              </div>

              {contemporaries.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-border">
                  <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    Literary Contemporaries (Overlapping Lifespans)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {contemporaries.map((peer) => {
                      const peerDisplay = formatAuthorDisplayName(peer.label) || peer.label;
                      const peerYears = formatLifespanLabel(peer.birth_year, peer.death_year);
                      return (
                        <button
                          key={peer.slug}
                          type="button"
                          onClick={() => handleOpenAuthor(peer.raw_value || peerDisplay)}
                          className="px-2.5 py-1 rounded-full border border-border bg-background hover:border-primary/50 hover:text-primary text-xs font-sans transition-colors cursor-pointer"
                        >
                          {peerDisplay}
                          {peerYears ? <span className="text-muted-foreground ml-1">({peerYears})</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Author View Sub-Tabs: Bibliography (default) | Statistics */}
            <EditorialUnderlineTabs<AuthorSubTab>
              variant="underline"
              ariaLabel="Author view sections"
              navRole={null}
              buttonRole={null}
              selectionAttr="aria-pressed"
              compactPadding
              activeTab={authorSubTab}
              onSelectTab={setAuthorSubTab}
              tabs={[
                {
                  id: 'bibliography',
                  label: 'Bibliography',
                  testId: 'compendium-author-tab-bibliography',
                  icon: <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
                },
                {
                  id: 'statistics',
                  label: 'Statistics',
                  testId: 'compendium-author-tab-statistics',
                  icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
                },
              ]}
            />

            {/* Works by Author / Statistics */}
            {isLoadingAuthorBooks || isPlaceholderAuthorBooks ? (
              <div className="py-12 text-center text-sm font-mono text-muted-foreground">
                Loading works for {selectedAuthorDisplayName}…
              </div>
            ) : isAuthorBooksError ? (
              <div className="py-12 text-center text-sm font-mono text-destructive">
                Unable to load works right now. Please try again.
              </div>
            ) : authorSubTab === 'statistics' ? (
              <CompendiumAuthorStats
                authorDisplayName={selectedAuthorDisplayName}
                country={country}
                worksByAuthor={bibliography.worksByAuthor}
                relatedWorksCount={bibliography.relatedWorks.length}
                authorTaxonomy={selectedAuthorTaxonomy}
                allAuthors={taxonomies.authors}
                contemporaries={contemporaries}
                fullStats={authorStatsQuery.data?.stats ?? null}
                isLoadingFullStats={authorStatsQuery.isFetching}
                onSelectBook={handleOpenBookDossier}
                onSelectBookId={(nextBookId) => {
                  setCachedSelectedBook(null);
                  navigateCompendium({ book: nextBookId });
                }}
                onSelectAuthor={handleOpenAuthor}
              />
            ) : (
              <>
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-serif font-bold flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-primary" />
                      Works by {selectedAuthorDisplayName} ({bibliography.worksByAuthor.length})
                    </h2>
                    <div className="flex flex-wrap items-center gap-3">
                      <CollectionSortDropdown
                        value={bibSort}
                        onChange={(val) =>
                          setBibSort(val as 'popular' | 'descending' | 'ascending')
                        }
                        options={BIB_SORT_OPTIONS}
                        ariaLabel="Sort author bibliography"
                        dataTestId="compendium-bib-sort-dropdown"
                        selectTestId="compendium-bib-sort-select"
                      />
                      <Link
                        href={`/?search=${encodeURIComponent(selectedAuthorDisplayName)}`}
                        prefetch={false}
                        className="text-xs font-mono text-primary hover:underline underline-offset-4 whitespace-nowrap"
                      >
                        Open in Catalog →
                      </Link>
                    </div>
                  </div>

                  {bibliography.worksByAuthor.length === 0 ? (
                    <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-card p-6">
                      No exact author matches were cleared for {country} in this search batch.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {bibliography.worksByAuthor.map(renderBookTile)}
                    </div>
                  )}
                </section>

                {bibliography.relatedWorks.length > 0 && (
                  <section className="space-y-4 pt-4 border-t border-border">
                    <h2 className="text-lg font-serif font-bold text-muted-foreground">
                      Mentioned & Related Works ({bibliography.relatedWorks.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {bibliography.relatedWorks.map(renderBookTile)}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        ) : (
          /* Directory Explorer Mode */
          <div ref={directoryTopRef} className="space-y-6 scroll-mt-20" data-testid="compendium-directory-view">
            {/* Tabs */}
            <EditorialUnderlineTabs<CompendiumTab>
              variant="underline"
              ariaLabel="Compendium directory tabs"
              navRole={null}
              buttonRole={null}
              selectionAttr="aria-pressed"
              compactPadding
              activeTab={activeTab}
              onSelectTab={(tabId: CompendiumTab) =>
                navigateCompendium({ tab: tabId, author: null, book: null })
              }
              tabs={TABS.map((tab) => {
                const Icon = tab.icon;
                return {
                  id: tab.id,
                  label: tab.label,
                  icon: <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
                };
              })}
            />

            {/* Inline Filter & Sort Form (CollectionToolbar-aligned; drawer opens from bottom dock) */}
            {activeTab !== 'eras' && (
              <form
                onSubmit={handleSubmitInlineFilters}
                data-testid="compendium-filter-form"
                className="relative z-10 flex flex-col md:flex-row md:items-center items-stretch justify-between gap-2 sm:gap-3 p-2.5 sm:p-3 bg-card border border-border rounded-xl shadow-booksaw"
              >
                <Input
                  variant="search"
                  type="text"
                  data-testid="compendium-search-input"
                  containerClassName="flex-1 min-w-0 md:min-w-[220px]"
                  icon={<Search className="w-4 h-4" aria-hidden="true" />}
                  iconWrapperClassName="left-3 top-1/2 -translate-y-1/2 justify-center"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setDraftQuery('');
                      setQuery('');
                    }
                  }}
                  onClear={() => {
                    setDraftQuery('');
                    setQuery('');
                  }}
                  showClear={Boolean(draftQuery.trim() || query.trim())}
                  clearAriaLabel="Clear search"
                  clearTitle="Clear search (Esc)"
                  clearButtonClassName="right-2.5 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  clearIcon={<X className="w-3.5 h-3.5" />}
                  rightAdornment={
                    (query.trim() || activeFilterCount > 0) && activeTabCounts ? (
                      <span
                        data-testid="compendium-filter-count-badge"
                        className="text-[10px] sm:text-[11px] font-mono font-medium px-1.5 py-0.5 rounded-md bg-muted text-muted-foreground border border-border select-none"
                        aria-live="polite"
                      >
                        {activeTabCounts.filtered} / {activeTabCounts.total}
                      </span>
                    ) : undefined
                  }
                  placeholder={`Filter ${activeTab.replace('_', ' ')}…`}
                  aria-label={`Filter ${activeTab.replace('_', ' ')}`}
                  className={`w-full h-9 pl-9 ${
                    (query.trim() || activeFilterCount > 0) && activeTabCounts
                      ? 'pr-24'
                      : 'pr-8'
                  } text-xs font-sans rounded-lg border border-border bg-background hover:border-primary/40 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-foreground placeholder:text-muted-foreground/70 placeholder:truncate transition-all shadow-2xs`}
                />

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(activeTab === 'authors' || activeTab === 'timeline') && (
                    <div className="relative w-28 sm:w-32 shrink-0">
                      <Input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={draftMinBooksInput}
                        onChange={(e) =>
                          setDraftMinBooksInput(e.target.value.replace(/\D/g, '').slice(0, 3))
                        }
                        onClear={() => {
                          setDraftMinBooksInput('');
                          setMinBooksInput('');
                        }}
                        showClear={Boolean(draftMinBooksInput || minBooksInput)}
                        clearAriaLabel="Clear minimum books"
                        clearButtonClassName="right-1.5 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                        clearIcon={<X className="w-3 h-3" />}
                        placeholder="Min books"
                        aria-label="Minimum books per author"
                        data-testid="compendium-min-books-input"
                        className="w-full h-9 pl-3 pr-7 text-xs font-mono rounded-lg border border-border bg-background hover:border-primary/40 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-foreground placeholder:text-muted-foreground/70 transition-all shadow-2xs"
                      />
                    </div>
                  )}

                  {activeTab === 'authors' && (
                    <>
                      <CollectionSortDropdown
                        value={draftEraId}
                        onChange={setDraftEraId}
                        options={ERA_FILTER_OPTIONS}
                        ariaLabel="Filter authors by historical era"
                        icon={<Hourglass className="w-3.5 h-3.5" aria-hidden="true" />}
                        dataTestId="compendium-era-dropdown"
                        selectTestId="compendium-era-select"
                        className="min-w-[130px] sm:min-w-[155px]"
                      />

                      <CollectionSortDropdown
                        value={draftAuthorSort}
                        onChange={(val) => setDraftAuthorSort(val as CompendiumAuthorSort)}
                        options={AUTHOR_SORT_OPTIONS}
                        ariaLabel="Sort authors"
                        dataTestId="compendium-author-sort-dropdown"
                        selectTestId="compendium-author-sort-select"
                        className="min-w-[135px] sm:min-w-[160px]"
                      />
                    </>
                  )}

                  {(activeTab === 'reading_lists' || activeTab === 'categories') && (
                    <CollectionSortDropdown
                      value={draftTaxonomySort}
                      onChange={(val) => setDraftTaxonomySort(val as CompendiumTaxonomySort)}
                      options={TAXONOMY_SORT_OPTIONS}
                      ariaLabel="Sort directory items"
                      dataTestId="compendium-taxonomy-sort-dropdown"
                      selectTestId="compendium-taxonomy-sort-select"
                      className="min-w-[140px] sm:min-w-[165px]"
                    />
                  )}

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      data-testid="compendium-apply-filters-btn"
                      className="h-9 px-3.5 text-xs font-mono uppercase tracking-wider font-bold gap-1.5 rounded-lg shrink-0"
                    >
                      <Filter className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Filter</span>
                    </Button>

                    {(activeFilterCount > 0 || Boolean(query.trim())) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleResetFilters}
                        data-testid="compendium-clear-filters-btn"
                        aria-label="Clear compendium filters"
                        title="Clear compendium filters"
                        className="h-9 px-2.5 rounded-lg shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </div>
              </form>
            )}

            {/* A-Z Alphabet Jump Bar (Authors) */}
            {activeTab === 'authors' && (
              <div className="flex flex-wrap items-center gap-1" aria-label="Filter authors by initial letter">
                <button
                  type="button"
                  onClick={() => setSelectedLetter('')}
                  className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                    selectedLetter === ''
                      ? 'border-primary bg-primary text-primary-foreground font-bold'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  }`}
                >
                  All
                </button>
                {ALPHABET.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setSelectedLetter(selectedLetter === letter ? '' : letter)}
                    className={`w-7 h-7 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      selectedLetter === letter
                        ? 'border-primary bg-primary text-primary-foreground font-bold'
                        : 'border-border bg-card text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {letter}
                  </button>
                ))}
              </div>
            )}

            {/* Tab Panels */}
            {activeTab === 'authors' && (() => {
              const sliced = sliceItems(filteredAuthors);
              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                    {sliced.items.map((author) => {
                      const displayName = formatAuthorDisplayName(author.label) || author.label;
                      const lifespan = formatLifespanLabel(author.birth_year, author.death_year);
                      return (
                        <button
                          key={author.slug}
                          type="button"
                          onClick={() => handleOpenAuthor(author.raw_value || displayName)}
                          className="text-left p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-1.5 group cursor-pointer"
                        >
                          <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                            {displayName}
                          </span>
                          <span className="text-xs text-muted-foreground font-mono block">
                            {lifespan ? `${lifespan} • ` : ''}
                            {author.book_count.toLocaleString('en-US')} volumes →
                          </span>
                        </button>
                      );
                    })}
                    {filteredAuthors.length === 0 && (
                      <p className="col-span-full text-sm text-muted-foreground py-8 text-center">
                        No authors match these filters.
                      </p>
                    )}
                  </div>
                  <CompendiumPaginationFooter
                    totalItems={filteredAuthors.length}
                    browseMode={browseMode}
                    currentPage={sliced.safePage}
                    pageSize={pageSize}
                    visibleCount={visibleCount}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                    onBrowseModeChange={handleBrowseModeChange}
                    onShowMore={handleShowMore}
                  />
                </div>
              );
            })()}

            {activeTab === 'reading_lists' && (() => {
              const sliced = sliceItems(filteredReadingLists);
              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {sliced.items.map((item) => (
                      <Link
                        key={item.slug}
                        href={ROUTES.COLLECTION(item.slug)}
                        prefetch={false}
                        className="p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-1 group"
                      >
                        <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                          {item.label}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono block">
                          {item.book_count.toLocaleString('en-US')} volumes →
                        </span>
                      </Link>
                    ))}
                  </div>
                  <CompendiumPaginationFooter
                    totalItems={filteredReadingLists.length}
                    browseMode={browseMode}
                    currentPage={sliced.safePage}
                    pageSize={pageSize}
                    visibleCount={visibleCount}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                    onBrowseModeChange={handleBrowseModeChange}
                    onShowMore={handleShowMore}
                  />
                </div>
              );
            })()}

            {activeTab === 'categories' && (() => {
              const sliced = sliceItems(filteredCategories);
              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {sliced.items.map((item) => (
                      <Link
                        key={item.slug}
                        href={ROUTES.COLLECTION(item.slug)}
                        prefetch={false}
                        className="p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-1 group"
                      >
                        <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                          {item.label}
                        </span>
                        <span className="text-xs text-muted-foreground font-mono block">
                          {item.book_count.toLocaleString('en-US')} volumes →
                        </span>
                      </Link>
                    ))}
                  </div>
                  <CompendiumPaginationFooter
                    totalItems={filteredCategories.length}
                    browseMode={browseMode}
                    currentPage={sliced.safePage}
                    pageSize={pageSize}
                    visibleCount={visibleCount}
                    onPageChange={handlePageChange}
                    onPageSizeChange={handlePageSizeChange}
                    onBrowseModeChange={handleBrowseModeChange}
                    onShowMore={handleShowMore}
                  />
                </div>
              );
            })()}

            {activeTab === 'genres' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {filteredGenres.map((genre) => (
                  <Link
                    key={genre.slug}
                    href={ROUTES.GENRE(genre.slug)}
                    prefetch={false}
                    className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1 group"
                  >
                    <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                      {genre.label}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono block">
                      Explore genre →
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {activeTab === 'languages' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {filteredLanguages.map((lang) => (
                  <Link
                    key={lang.code}
                    href={ROUTES.LANGUAGE(lang.code)}
                    prefetch={false}
                    className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1 group"
                  >
                    <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                      {lang.label}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono block">
                      Browse {lang.englishName} →
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {activeTab === 'eras' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ERA_HUBS.map((era) => (
                  <Link
                    key={era.slug}
                    href={ROUTES.ERA(era.slug)}
                    prefetch={false}
                    className="p-5 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-2 group"
                  >
                    <span className="text-[11px] font-mono uppercase tracking-wider text-primary block">
                      {era.startYear}–{era.endYear}
                    </span>
                    <span className="font-serif font-bold text-lg block group-hover:text-primary transition-colors">
                      {era.label}
                    </span>
                    <p className="text-xs text-muted-foreground font-sans line-clamp-2">
                      {era.introCopy}
                    </p>
                  </Link>
                ))}
              </div>
            )}

            {activeTab === 'timeline' && (
              <CompendiumTimelinePanel
                buckets={timelineBuckets}
                selectedBucketId={selectedTimelineBucketId}
                onSelectBucket={setSelectedTimelineBucketId}
                browseMode={browseMode}
                currentPage={currentPage}
                pageSize={pageSize}
                visibleCount={visibleCount}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                onBrowseModeChange={handleBrowseModeChange}
                onShowMore={handleShowMore}
                onOpenAuthor={handleOpenAuthor}
              />
            )}
          </div>
        )}
        </>
        )}
      </main>

      <Footer />

      <CompendiumBottomDock
        isDossierOpen={selectedBookId !== null}
        isAuthorView={isAuthorView}
        activeTab={activeTab}
        query={query}
        onQueryChange={setQuery}
        onBackToDirectory={() => navigateCompendium({ author: null, book: null })}
        isFiltersOpen={isFilterDrawerOpen}
        onOpenFilters={() => setIsFilterDrawerOpen(true)}
        activeFilterCount={activeFilterCount}
        showFiltersButton={showFiltersButton}
        showQuickSortButton={showQuickSortButton}
        quickSortLabel={quickSortLabel}
        onQuickSortToggle={handleQuickSortToggle}
      />

      <CompendiumFilterDrawer
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        isAuthorView={isAuthorView}
        activeTab={activeTab}
        selectedEraId={selectedEraId}
        selectedLetter={selectedLetter}
        minBooksInput={minBooksInput}
        authorSort={authorSort}
        taxonomySort={taxonomySort}
        bibSort={bibSort}
        selectedTimelineBucketId={selectedTimelineBucketId}
        timelineBuckets={timelineBuckets}
        browseMode={browseMode}
        pageSize={pageSize}
        onApply={handleApplyDrawerFilters}
        onResetAll={handleResetFilters}
      />
    </div>
  );
};
