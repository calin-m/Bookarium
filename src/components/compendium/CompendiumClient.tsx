'use client';

/**
 * @module src/components/compendium/CompendiumClient
 * @scope Interactive client workspace for `/compendium` uniting the 8-tab Directory & Archive Explorer (`Authors`, `Reading Lists`, `Categories`, `Genres`, `Languages`, `Historical Eras`, `Timeline`, and lazy `Observatory`) with centered `<SectionHeader />`, `<EditorialUnderlineTabs variant="underline" />`, delegated inline `<CompendiumDirectoryFilterBar />` filter bar (primary `Filter` submit trigger + `CollectionSortDropdown` + `<Input variant="search" />`), `?author=<Name>` Author Bibliography (with `Bibliography` default | lazy `Statistics` sub-tab, Works vs. Related partitioning, and in-memory Contemporaries), `?collection=<slug>` inline `<CompendiumCollectionView />` (Reading Lists / Categories with sibling pills and live jurisdiction filtering), `?book=<ID>` `<CompendiumBookDossier />`, slide-in `<CompendiumFilterDrawer />`, and floating `<CompendiumBottomDock />` (dedicated drawer trigger).
 * @invariant Route all dynamic URL transitions through `ROUTES.COMPENDIUM*` or `encodeURIComponent` using History API `window.history.pushState` (+ `popstate` and render-time `searchParamsKey` sync) so in-page tab/author/collection/dossier navigation incurs `0` Vercel RSC/Proxy round-trips, keep `?author=` and `?collection=` mutually exclusive, seed `useCatalogTaxonomies({ initialData })` into the shared 1h `['catalog-taxonomies']` React Query cache (aligned with `/api/books/taxonomies` `max-age=3600`), honor `stickyScrollEnabled` via `useScrollDirection` and register chrome state with `useRegisterAppShellChrome` (rendering fallback `<Navbar />` only outside `<AppShellChromeProvider>`), support same-tab `Compendium` click reset back to directory root + smooth scroll-to-top, gate mobile horizontal view-swipe navigation (`useMobileViewSwipe` + `useViewSwipeTransition`) behind `useTouchDevice()` and mobile viewport checks (`data-view-transition-stage="true"` on `<main>`, disabled while the filter drawer or `?book=` dossier is open, with `data-no-swipe="true"` on `CompendiumBottomDock` and `EditorialUnderlineTabs`), delegate staged inline filter drafts (`<CompendiumDirectoryFilterBar />` via `onCommitFilters`, zero `setState`-in-`useEffect`), clear `query` when switching directory tabs so cross-tab filters do not leave subsequent tabs empty, persist directory `browseMode` (`pagination`/`load_more`) and `pageSize` (`12`/`24`/`48`, default `DEFAULT_COMPENDIUM_PAGE_SIZE = 24`) via `usePreferencesStore` gated by `useHasMounted()` + `schedulePreferencesCloudSync()`, query `/api/books` strictly with bounded `limit: 48` when `?author=` or `?collection=` is active (treating `isPlaceholderData` as loading so switches never flash stale results), hide `<CompendiumBottomDock />` while the full-page inline dossier view is open, and degrade gracefully with an explicit notice when `useNetworkStatus().isOffline` is true.
 * @rationale Consolidating multi-facet exploration and bibliographic inspection into one app-shell atlas preserves strict CSP nonces, live country copyright filtering, and zero crawler parameter amplification.
 * @adr ADR-080, ADR-086, ADR-090, ADR-093
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  BarChart3,
  CalendarRange,
  Compass,
  Feather,
  Globe,
  Hourglass,
  Layers,
  ListChecks,
  WifiOff,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomiesResponse } from '@/types/catalog.types';
import { ROUTES } from '@/config/routes';
import type { NavViewId } from '@/config/views.config';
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
import { useCatalogTaxonomies, useCorpusStats } from '@/hooks/queries/useCatalogTaxonomies';
import { useBooks } from '@/hooks/queries/useBooks';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useMobileViewSwipe } from '@/hooks/useMobileViewSwipe';
import { useViewSwipeTransition } from '@/hooks/useViewSwipeTransition';
import { useTouchDevice } from '@/hooks/useTouchDevice';
import { useScrollDirection } from '@/hooks/useScrollDirection';
import { useHasMounted } from '@/hooks/useHasMounted';
import {
  DEFAULT_COMPENDIUM_BROWSE_MODE,
  DEFAULT_COMPENDIUM_PAGE_SIZE,
  usePreferencesStore,
} from '@/stores/usePreferencesStore';
import { schedulePreferencesCloudSync } from '@/lib/preferences-sync';
import { useJurisdiction } from '@/stores/useJurisdictionStore';
import { Navbar } from '@/components/presentation/Navbar';
import {
  useAppShellChrome,
  useRegisterAppShellChrome,
} from '@/components/presentation/AppShellChromeProvider';
import { Footer } from '@/components/presentation/Footer';
import { CompendiumBookDossier } from '@/components/compendium/CompendiumBookDossier';
import { CompendiumAuthorBibliographyView } from '@/components/compendium/CompendiumAuthorBibliographyView';
import { CompendiumCollectionView } from '@/components/compendium/CompendiumCollectionView';
import { CompendiumDirectoryFilterBar } from '@/components/compendium/CompendiumDirectoryFilterBar';
import {
  CompendiumAuthorsGridPanel,
  CompendiumHubDirectoryGrid,
  CompendiumTaxonomyGridPanel,
  CompendiumTimelinePanel,
} from '@/components/compendium/CompendiumArchivePanels';
import {
  CompendiumFilterDrawer,
  type CompendiumBrowseMode,
  type CompendiumFilterApplyPayload,
  type CompendiumPageSize,
} from '@/components/compendium/CompendiumFilterDrawer';
import { CompendiumBottomDock } from '@/components/compendium/CompendiumBottomDock';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';

export type CompendiumTab =
  | 'authors'
  | 'reading_lists'
  | 'categories'
  | 'genres'
  | 'languages'
  | 'eras'
  | 'timeline'
  | 'observatory';

import { useRouter, useSearchParams } from 'next/navigation';

const CompendiumArchiveObservatory = dynamic(
  () =>
    import('@/components/compendium/CompendiumArchiveObservatory').then(
      (mod) => mod.CompendiumArchiveObservatory
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm font-mono text-muted-foreground">
        Loading archive observatory…
      </div>
    ),
  }
);

const TABS: ReadonlyArray<{ id: CompendiumTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'authors', label: 'Authors', icon: Feather },
  { id: 'reading_lists', label: 'Reading Lists', icon: ListChecks },
  { id: 'categories', label: 'Categories', icon: Layers },
  { id: 'genres', label: 'Genres', icon: Compass },
  { id: 'languages', label: 'Languages', icon: Globe },
  { id: 'eras', label: 'Historical Eras', icon: Hourglass },
  { id: 'timeline', label: 'Timeline', icon: CalendarRange },
  { id: 'observatory', label: 'Observatory', icon: BarChart3 },
];

function parseCompendiumTab(raw: string | null): CompendiumTab {
  switch (raw) {
    case 'reading_lists':
    case 'categories':
    case 'genres':
    case 'languages':
    case 'eras':
    case 'timeline':
    case 'observatory':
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

export interface CompendiumClientProps {
  initialTaxonomies?: CatalogTaxonomiesResponse | null;
}

export const CompendiumClient: React.FC<CompendiumClientProps> = ({
  initialTaxonomies = null,
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const { hasPersistentShell, consumePendingNavigationDirection } = useAppShellChrome();
  const dirParam = searchParams.get('dir');
  const [initialSwipeDir] = useState<'forward' | 'backward' | null>(() => {
    if (dirParam === 'forward' || dirParam === 'backward') return dirParam;
    return consumePendingNavigationDirection();
  });
  const { setSwipeDirection, transitionClassName, handleTransitionAnimationEnd } =
    useViewSwipeTransition({
      initialDirection: initialSwipeDir,
      dirParam,
      initialTransitioning: Boolean(initialSwipeDir),
      idleTransitionClassName: '',
    });
  const hasMounted = useHasMounted();
  const stickyScrollEnabled = usePreferencesStore((s) => s.stickyScrollEnabled);
  const storedBrowseMode = usePreferencesStore((s) => s.compendiumBrowseMode);
  const setStoredBrowseMode = usePreferencesStore((s) => s.setCompendiumBrowseMode);
  const storedPageSize = usePreferencesStore((s) => s.compendiumPageSize);
  const setStoredPageSize = usePreferencesStore((s) => s.setCompendiumPageSize);
  const { isHeaderVisible } = useScrollDirection({ enabled: stickyScrollEnabled });
  const isTouchDevice = useTouchDevice();
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const { country } = useJurisdiction();
  const directoryTopRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<CompendiumTab>(() =>
    parseCompendiumTab(searchParams.get('tab'))
  );
  const [selectedAuthorParam, setSelectedAuthorParam] = useState<string | null>(
    () => searchParams.get('author')?.trim() || null
  );
  const [selectedCollectionParam, setSelectedCollectionParam] = useState<string | null>(
    () => searchParams.get('collection')?.trim().toLowerCase() || null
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
  const [selectedTimelineBucketId, setSelectedTimelineBucketId] = useState('');
  const [cachedSelectedBook, setCachedSelectedBook] = useState<CatalogBook | null>(null);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const browseMode: CompendiumBrowseMode = hasMounted
    ? storedBrowseMode
    : DEFAULT_COMPENDIUM_BROWSE_MODE;
  const pageSize: CompendiumPageSize = hasMounted
    ? storedPageSize
    : DEFAULT_COMPENDIUM_PAGE_SIZE;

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
    setStoredPageSize(nextSize);
    schedulePreferencesCloudSync();
  };

  const handleBrowseModeChange = (nextMode: CompendiumBrowseMode) => {
    setStoredBrowseMode(nextMode);
    schedulePreferencesCloudSync();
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
    setSelectedCollectionParam(params.get('collection')?.trim().toLowerCase() || null);
    setSelectedBookId(parseBookIdParam(params.get('book')));
  }

  // Sync state on browser Back/Forward after window.history.pushState
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      setActiveTab(parseCompendiumTab(params.get('tab')));
      setSelectedAuthorParam(params.get('author')?.trim() || null);
      setSelectedCollectionParam(params.get('collection')?.trim().toLowerCase() || null);
      setSelectedBookId(parseBookIdParam(params.get('book')));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const { data: liveTaxonomies } = useCatalogTaxonomies({
    initialData: initialTaxonomies,
  });

  const corpusStatsQuery = useCorpusStats({
    enabled:
      activeTab === 'observatory' &&
      !selectedAuthorParam &&
      !selectedCollectionParam &&
      selectedBookId === null &&
      !isNetworkOffline,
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

  const genreCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of taxonomies.genres ?? []) {
      map.set(row.slug.toLowerCase(), row.book_count);
    }
    return map;
  }, [taxonomies.genres]);

  const languageCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of taxonomies.languages ?? []) {
      map.set(row.slug.toLowerCase(), row.book_count);
    }
    return map;
  }, [taxonomies.languages]);

  const eraCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of taxonomies.eras ?? []) {
      map.set(row.slug.toLowerCase(), row.book_count);
    }
    return map;
  }, [taxonomies.eras]);

  const enrichedGenres = useMemo(
    () =>
      GENRE_HUBS.map((g) => ({
        slug: g.slug,
        label: g.label,
        bookCount: genreCountMap.has(g.slug) ? genreCountMap.get(g.slug)! : null,
      })),
    [genreCountMap]
  );

  const enrichedLanguages = useMemo(
    () =>
      LANGUAGE_HUBS.map((l) => ({
        code: l.code,
        label: l.label,
        englishName: l.englishName,
        bookCount: languageCountMap.has(l.code) ? languageCountMap.get(l.code)! : null,
      })),
    [languageCountMap]
  );

  const filteredGenres = useMemo(() => {
    const clean = query.trim().toLowerCase();
    const matched = clean
      ? enrichedGenres.filter((g) => g.label.toLowerCase().includes(clean))
      : [...enrichedGenres];
    const hasCounts = matched.some((g) => typeof g.bookCount === 'number' && g.bookCount > 0);
    return matched.sort((a, b) => {
      if (taxonomySort === 'name_asc') return a.label.localeCompare(b.label);
      if (taxonomySort === 'name_desc') return b.label.localeCompare(a.label);
      if (hasCounts) {
        return (b.bookCount ?? -1) - (a.bookCount ?? -1) || a.label.localeCompare(b.label);
      }
      return a.label.localeCompare(b.label);
    });
  }, [enrichedGenres, query, taxonomySort]);

  const filteredLanguages = useMemo(() => {
    const clean = query.trim().toLowerCase();
    const matched = clean
      ? enrichedLanguages.filter(
          (l) => l.label.toLowerCase().includes(clean) || l.englishName.toLowerCase().includes(clean)
        )
      : [...enrichedLanguages];
    const hasCounts = matched.some((l) => typeof l.bookCount === 'number' && l.bookCount > 0);
    return matched.sort((a, b) => {
      if (taxonomySort === 'name_asc') return a.label.localeCompare(b.label);
      if (taxonomySort === 'name_desc') return b.label.localeCompare(a.label);
      if (hasCounts) {
        return (b.bookCount ?? -1) - (a.bookCount ?? -1) || a.label.localeCompare(b.label);
      }
      return a.label.localeCompare(b.label);
    });
  }, [enrichedLanguages, query, taxonomySort]);

  const eraEntries = useMemo(
    () =>
      ERA_HUBS.map((era) => {
        const weeklyCount = eraCountMap.has(era.slug) ? eraCountMap.get(era.slug)! : null;
        let authorCount = 0;
        for (const author of taxonomies.authors) {
          const birth = typeof author.birth_year === 'number' ? author.birth_year : null;
          const death = typeof author.death_year === 'number' ? author.death_year : null;
          if (birth === null && death === null) continue;
          const spanStart = birth ?? death!;
          const spanEnd = death ?? birth!;
          if (spanStart <= era.endYear && spanEnd >= era.startYear) {
            authorCount += 1;
          }
        }
        return {
          slug: era.slug,
          label: era.label,
          startYear: era.startYear,
          endYear: era.endYear,
          introCopy: era.introCopy,
          bookCount: weeklyCount,
          authorCount,
        };
      }),
    [eraCountMap, taxonomies.authors]
  );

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
    setStoredBrowseMode(payload.browseMode);
    setStoredPageSize(payload.pageSize);
    schedulePreferencesCloudSync();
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
  const isCollectionView = !isAuthorView && Boolean(selectedCollectionParam);
  const isDetailView = isAuthorView || isCollectionView;
  const showFiltersButton =
    isDetailView ||
    activeTab === 'authors' ||
    activeTab === 'reading_lists' ||
    activeTab === 'categories' ||
    activeTab === 'genres' ||
    activeTab === 'languages' ||
    activeTab === 'timeline';
  const showQuickSortButton =
    isDetailView ||
    activeTab === 'authors' ||
    activeTab === 'reading_lists' ||
    activeTab === 'categories' ||
    activeTab === 'genres' ||
    activeTab === 'languages';

  const activeFilterCount = isDetailView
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
    : activeTab === 'reading_lists' ||
      activeTab === 'categories' ||
      activeTab === 'genres' ||
      activeTab === 'languages'
    ? taxonomySort !== 'books_desc'
      ? 1
      : 0
    : 0;

  const hasDirectoryFilter = Boolean(query.trim()) || activeFilterCount > 0;

  const handleQuickSortToggle = () => {
    if (isDetailView) {
      setBibSort(bibSort === 'popular' ? 'descending' : 'popular');
      return;
    }
    if (activeTab === 'authors') {
      setAuthorSort(authorSort === 'books_desc' ? 'name_asc' : 'books_desc');
      return;
    }
    if (
      activeTab === 'reading_lists' ||
      activeTab === 'categories' ||
      activeTab === 'genres' ||
      activeTab === 'languages'
    ) {
      setTaxonomySort(taxonomySort === 'books_desc' ? 'name_asc' : 'books_desc');
    }
  };

  const quickSortLabel = isDetailView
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

  const selectedCollectionTaxonomy = useMemo(() => {
    if (!selectedCollectionParam) return null;
    const target = selectedCollectionParam.trim().toLowerCase();
    return (
      [...taxonomies.readingLists, ...taxonomies.categories].find(
        (entry) => entry.slug.toLowerCase() === target
      ) ?? null
    );
  }, [taxonomies.readingLists, taxonomies.categories, selectedCollectionParam]);

  const siblingCollections = useMemo(() => {
    if (!selectedCollectionTaxonomy) return [];
    return selectedCollectionTaxonomy.kind === 'reading_list'
      ? taxonomies.readingLists
      : taxonomies.categories;
  }, [selectedCollectionTaxonomy, taxonomies.readingLists, taxonomies.categories]);

  const selectedCollectionDisplayName =
    selectedCollectionTaxonomy?.label || selectedCollectionParam || '';

  const {
    data: collectionBooksResponse,
    isLoading: isLoadingCollectionBooks,
    isPlaceholderData: isPlaceholderCollectionBooks,
    isError: isCollectionBooksError,
  } = useBooks(
    {
      bookshelf: selectedCollectionTaxonomy?.raw_value || undefined,
      limit: 48,
      sort: bibSort,
    },
    {
      enabled: Boolean(
        isCollectionView && selectedCollectionTaxonomy?.raw_value && !isNetworkOffline
      ),
    }
  );

  const navigateCompendium = (next: {
    tab?: CompendiumTab;
    author?: string | null;
    collection?: string | null;
    book?: number | null;
  }) => {
    const params = new URLSearchParams();
    const tabValue = next.tab ?? activeTab;
    if (tabValue && tabValue !== 'authors') {
      params.set('tab', tabValue);
    }
    let authorValue = next.author !== undefined ? next.author : selectedAuthorParam;
    let collectionValue =
      next.collection !== undefined ? next.collection : selectedCollectionParam;
    if (next.author) {
      collectionValue = null;
    } else if (next.collection) {
      authorValue = null;
    }
    if (authorValue) {
      params.set('author', authorValue);
    } else if (collectionValue) {
      params.set('collection', collectionValue.trim().toLowerCase());
    }
    const bookValue = next.book !== undefined ? next.book : selectedBookId;
    if (typeof bookValue === 'number' && bookValue > 0) {
      params.set('book', String(bookValue));
    }
    if (next.tab !== undefined && next.tab !== activeTab) {
      setQuery('');
    }
    setActiveTab(tabValue);
    setSelectedAuthorParam(authorValue || null);
    setSelectedCollectionParam(collectionValue ? collectionValue.trim().toLowerCase() : null);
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
    navigateCompendium({ author: authorName, collection: null, book: null });
  };

  const handleOpenCollection = (slug: string) => {
    setCachedSelectedBook(null);
    navigateCompendium({ collection: slug, author: null, book: null });
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: resolveAccessibleScrollBehavior('smooth') });
    }
  };

  const handleSameTabReset = () => {
    setCachedSelectedBook(null);
    setSelectedAuthorParam(null);
    setSelectedCollectionParam(null);
    setSelectedBookId(null);
    setPageState({ key: windowKey, page: 1 });
    if (typeof window !== 'undefined') {
      const currentRelative = `${window.location.pathname}${window.location.search}`;
      if (currentRelative !== ROUTES.COMPENDIUM && typeof window.history?.pushState === 'function') {
        window.history.pushState(null, '', ROUTES.COMPENDIUM);
      }
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: resolveAccessibleScrollBehavior('smooth') });
      }
    }
  };

  useRegisterAppShellChrome({
    activeView: 'compendium',
    isVisible: isHeaderVisible,
    hasShadow: true,
    onCompendiumSameTabReset: handleSameTabReset,
  });

  const { handleTouchStart, handleTouchEnd, handleTouchCancel } = useMobileViewSwipe({
    activeView: 'compendium',
    onViewChange: (view) => {
      if (view === 'catalog') {
        router.push(`${ROUTES.HOME}?dir=backward`);
      } else if (view === 'bookshelf') {
        router.push(`${ROUTES.VIEW('bookshelf')}?dir=forward`);
      } else if (view === 'account') {
        router.push(ROUTES.ACCOUNT);
      } else if (view !== 'compendium') {
        router.push(ROUTES.VIEW(view as NavViewId));
      }
    },
    onSwipeDirection: setSwipeDirection,
    enabled: isTouchDevice && !isFilterDrawerOpen && selectedBookId === null,
  });

  return (
    <div
      className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme touch-pan-y overflow-x-clip"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      {!hasPersistentShell && (
        <Navbar
          activeView="compendium"
          isVisible={isHeaderVisible}
          onViewChange={(view) => router.push(ROUTES.VIEW(view))}
          onCompendiumClick={(e) => {
            e.preventDefault();
            handleSameTabReset();
          }}
        />
      )}

      <main
        id="main-content"
        tabIndex={-1}
        data-view-transition-stage="true"
        className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-8 touch-pan-y overflow-x-clip focus:outline-hidden ${transitionClassName}`}
        onAnimationEnd={handleTransitionAnimationEnd}
      >
        {selectedBookId !== null ? (
          <CompendiumBookDossier
            bookId={selectedBookId}
            initialBook={cachedSelectedBook}
            backLabel={
              selectedAuthorParam
                ? `Back to ${selectedAuthorDisplayName}`
                : isCollectionView
                  ? `Back to ${selectedCollectionDisplayName}`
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
        <section
          className={
            isDetailView
              ? 'space-y-3 pb-6 border-b border-border'
              : 'space-y-2'
          }
        >
          {selectedAuthorParam ? (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    navigateCompendium({ author: null, collection: null, book: null })
                  }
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
                {`Browse public-domain works, contemporaries, and edition details for ${selectedAuthorDisplayName} (${country}).`}
              </p>
            </>
          ) : isCollectionView ? (
            <>
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    navigateCompendium({ collection: null, author: null, book: null })
                  }
                  className="text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Directory
                </button>
                <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
                  {selectedCollectionTaxonomy?.kind === 'reading_list'
                    ? 'Literary Compendium • Curated Reading List'
                    : 'Literary Compendium • Archive Category'}
                </p>
              </div>

              <h1 className="text-3xl sm:text-4xl font-serif font-bold tracking-tight text-balance">
                {selectedCollectionDisplayName}
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
                {`Browse public-domain volumes in ${selectedCollectionDisplayName} filtered for ${country}.`}
              </p>
            </>
          ) : (
            <SectionHeader
              titleAs="h1"
              eyebrow="REFERENCE ATLAS • PUBLIC DOMAIN"
              title="Literary Compendium"
              subtitle="Browse verified authors, reading lists, genres, languages, and eras."
              className="mb-0 sm:mb-0"
            />
          )}
        </section>

        {isNetworkOffline && (
          <div
            role="status"
            data-testid="compendium-offline-banner"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs font-mono text-amber-800 dark:text-amber-300 sepia:text-amber-300"
          >
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Offline mode: cached directory browsing remains available, while live author bibliographies and uncached book dossiers require a connection.
            </span>
          </div>
        )}

        {/* Author Bibliography Mode (?author=...) */}
        {selectedAuthorParam ? (
          <CompendiumAuthorBibliographyView
            selectedAuthorParam={selectedAuthorParam}
            selectedAuthorDisplayName={selectedAuthorDisplayName}
            selectedAuthorTaxonomy={selectedAuthorTaxonomy}
            allAuthors={taxonomies.authors}
            allCollections={[...taxonomies.readingLists, ...taxonomies.categories]}
            contemporaries={contemporaries}
            country={country}
            isNetworkOffline={isNetworkOffline}
            bibSort={bibSort}
            onBibSortChange={setBibSort}
            bibliography={bibliography}
            isLoadingAuthorBooks={isLoadingAuthorBooks}
            isPlaceholderAuthorBooks={isPlaceholderAuthorBooks}
            isAuthorBooksError={isAuthorBooksError}
            onOpenAuthor={handleOpenAuthor}
            onOpenCollection={handleOpenCollection}
            onOpenBookDossier={handleOpenBookDossier}
            onOpenBookById={(nextBookId) => {
              setCachedSelectedBook(null);
              navigateCompendium({ book: nextBookId });
            }}
          />
        ) : isCollectionView ? (
          <CompendiumCollectionView
            selectedCollectionParam={selectedCollectionParam ?? ''}
            selectedCollectionTaxonomy={selectedCollectionTaxonomy}
            siblingCollections={siblingCollections}
            allAuthors={taxonomies.authors}
            country={country}
            isNetworkOffline={isNetworkOffline}
            collectionSort={bibSort}
            onCollectionSortChange={setBibSort}
            books={collectionBooksResponse?.results ?? []}
            isLoadingBooks={isLoadingCollectionBooks}
            isPlaceholderBooks={isPlaceholderCollectionBooks}
            isBooksError={isCollectionBooksError}
            onOpenCollection={handleOpenCollection}
            onOpenAuthor={handleOpenAuthor}
            onOpenBookDossier={handleOpenBookDossier}
            onOpenBookById={(nextBookId) => {
              setCachedSelectedBook(null);
              navigateCompendium({ book: nextBookId });
            }}
          />
        ) : (
          /* Directory Explorer Mode */
          <div ref={directoryTopRef} className="space-y-6 pb-20 scroll-mt-20" data-testid="compendium-directory-view">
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
                navigateCompendium({ tab: tabId, author: null, collection: null, book: null })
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

            <CompendiumDirectoryFilterBar
              activeTab={activeTab}
              query={query}
              minBooksInput={minBooksInput}
              selectedEraId={selectedEraId}
              selectedLetter={selectedLetter}
              authorSort={authorSort}
              taxonomySort={taxonomySort}
              activeFilterCount={activeFilterCount}
              activeTabCounts={activeTabCounts}
              onCommitFilters={(next) => {
                setQuery(next.query);
                setMinBooksInput(next.minBooksInput);
                setSelectedEraId(next.eraId);
                setAuthorSort(next.authorSort);
                setTaxonomySort(next.taxonomySort);
              }}
              onClearQuery={() => setQuery('')}
              onClearMinBooks={() => setMinBooksInput('')}
              onResetFilters={handleResetFilters}
              onSelectLetter={setSelectedLetter}
            />

            {/* Tab Panels */}
            {activeTab === 'authors' && (
              <CompendiumAuthorsGridPanel
                authors={filteredAuthors}
                browseMode={browseMode}
                currentPage={currentPage}
                pageSize={pageSize}
                visibleCount={visibleCount}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                onBrowseModeChange={handleBrowseModeChange}
                onShowMore={handleShowMore}
                onOpenAuthor={handleOpenAuthor}
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
              />
            )}

            {activeTab === 'reading_lists' && (
              <CompendiumTaxonomyGridPanel
                items={filteredReadingLists}
                browseMode={browseMode}
                currentPage={currentPage}
                pageSize={pageSize}
                visibleCount={visibleCount}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                onBrowseModeChange={handleBrowseModeChange}
                onShowMore={handleShowMore}
                emptyMessage="No reading lists match these filters."
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
                onOpenCollection={handleOpenCollection}
              />
            )}

            {activeTab === 'categories' && (
              <CompendiumTaxonomyGridPanel
                items={filteredCategories}
                browseMode={browseMode}
                currentPage={currentPage}
                pageSize={pageSize}
                visibleCount={visibleCount}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                onBrowseModeChange={handleBrowseModeChange}
                onShowMore={handleShowMore}
                emptyMessage="No categories match these filters."
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
                onOpenCollection={handleOpenCollection}
              />
            )}

            {activeTab === 'genres' && (
              <CompendiumHubDirectoryGrid
                kind="genres"
                genres={filteredGenres}
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
              />
            )}

            {activeTab === 'languages' && (
              <CompendiumHubDirectoryGrid
                kind="languages"
                languages={filteredLanguages}
                allLanguages={enrichedLanguages}
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
              />
            )}

            {activeTab === 'eras' && (
              <CompendiumHubDirectoryGrid kind="eras" eras={eraEntries} />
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
                onResetFilters={hasDirectoryFilter ? handleResetFilters : undefined}
              />
            )}

            {activeTab === 'observatory' && (
              <CompendiumArchiveObservatory
                fullStats={corpusStatsQuery.data?.stats ?? null}
                isLoadingFullStats={corpusStatsQuery.isFetching}
                authors={taxonomies.authors}
                readingLists={taxonomies.readingLists}
                categories={taxonomies.categories}
                languages={taxonomies.languages ?? []}
                eras={taxonomies.eras ?? []}
                onSelectBookId={(nextBookId) => {
                  setCachedSelectedBook(null);
                  navigateCompendium({ book: nextBookId });
                }}
                onSelectAuthor={handleOpenAuthor}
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
        isCollectionView={isCollectionView}
        activeTab={activeTab}
        query={query}
        onQueryChange={setQuery}
        onBackToDirectory={() =>
          navigateCompendium({ author: null, collection: null, book: null })
        }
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
        isCollectionView={isCollectionView}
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
