import { useState, useMemo, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * @module src/hooks/useCatalogFilters
 * @scope Hydration-safe catalog filter & pagination URL state binding (`parseFiltersFromUrl`), `pushState` virtual SPA Back history for view/page transitions (keeping `replaceState` for high-frequency search/filter edits), `!prevHasMounted && hasMounted` SSR-to-mobile page preservation, persisted cloud-synced `catalogViewMode`/`catalogPageSize` defaults (`usePreferencesStore`), default Recently Added (descending) sort, atomic filter staging (including `bookshelf` category/reading-list filters), pure `#ID` (`parseBookIdSearchQuery`) routing onto `queryParams.ids`, multi-era bounding calculation, and multi-filter query synchronization.
 */
import { useSearchParams, usePathname } from 'next/navigation';
import { LITERARY_ERAS, CATALOG_LANGUAGES, GENRE_FACETS, FORMAT_FILTERS } from '@/config/catalog-filters';
import { useHasMounted } from '@/hooks/useHasMounted';
import { parseBookIdSearchQuery } from '@/lib/smart-search';
import { FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import {
  DEFAULT_CATALOG_PAGE_SIZE,
  DEFAULT_CATALOG_VIEW_MODE,
  usePreferencesStore,
  type CatalogPageSizePref,
} from '@/stores/usePreferencesStore';
import { schedulePreferencesCloudSync } from '@/lib/preferences-sync';

function subscribeMobile(callback: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia('(max-width: 767px)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function getMobileSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(max-width: 767px)').matches;
}

function getServerMobileSnapshot() {
  return false;
}

export interface ActiveFilterChip {
  id: string;
  label: string;
  type: 'search' | 'topic' | 'bookshelf' | 'language' | 'era' | 'format';
}

export type CatalogView = 'catalog' | 'bookshelf' | 'notebook' | 'bookmarks';
export type CatalogViewMode = 'grid' | 'shelf';
export type CatalogSortOption = 'popular' | 'descending' | 'ascending' | '';

export interface CatalogQueryParams {
  ids?: string;
  search?: string;
  topic?: string;
  bookshelf?: string;
  languages?: string;
  authorYearStart?: number;
  authorYearEnd?: number;
  sort?: CatalogSortOption;
  mimeType?: string;
  page: number;
  copyright: false;
}

export function normalizeCatalogView(raw?: string | null): CatalogView {
  if (raw === 'likes' || raw === 'favorites') return 'bookshelf';
  if (raw && ['catalog', 'bookshelf', 'notebook', 'bookmarks'].includes(raw)) {
    return raw as CatalogView;
  }
  return 'catalog';
}

/**
 * Extracts numeric book ID if the pathname targets the in-browser reader route (/read/[id]).
 */
export function extractReaderBookIdFromPath(pathname?: string | null): string | null {
  if (!pathname) return null;
  const pathOnly = pathname.split('?')[0].split('#')[0].trim().replace(/\/+$/, '');
  const match = pathOnly.match(/^\/read\/(\d+)(?:\/|$)/);
  return match ? match[1] : null;
}

export function parseFiltersFromUrl(
  pathname?: string | null,
  searchParams?: { get: (name: string) => string | null } | null
) {
  let sp: { get: (name: string) => string | null } | null = searchParams || null;
  let p = pathname || '';

  if (typeof window !== 'undefined') {
    if (!sp) {
      try {
        sp = new URLSearchParams(window.location.search);
      } catch {
        sp = null;
      }
    }
    if (!p) {
      p = window.location.pathname || '';
    }
  }

  const pathSegment = p.replace(/^\/+|\/+$/g, '').toLowerCase();

  let pathView: CatalogView | undefined = undefined;
  if (pathSegment && ['catalog', 'bookshelf', 'favorites', 'notebook', 'bookmarks'].includes(pathSegment)) {
    pathView = normalizeCatalogView(pathSegment);
  }
  const rawQueryView = sp?.get('view')?.toLowerCase() ?? '';
  const queryView = rawQueryView ? normalizeCatalogView(rawQueryView) : undefined;

  const isLegacyFavoritesPath = pathSegment === 'favorites';
  const isLegacyFavoritesQuery =
    (!pathSegment || pathSegment === 'catalog') &&
    (rawQueryView === 'favorites' || rawQueryView === 'likes');
  const requestedShelfId: typeof FAVORITES_SHELF_ID | null =
    isLegacyFavoritesPath || isLegacyFavoritesQuery ? FAVORITES_SHELF_ID : null;

  const rawPage = sp?.get('page');
  const parsedPage = rawPage ? parseInt(rawPage, 10) : undefined;
  const validPage = parsedPage && parsedPage >= 1 ? parsedPage : undefined;

  const rawSize = sp?.get('size');
  let parsedSize: number | undefined = undefined;
  if (rawSize === '6' || rawSize === '12' || rawSize === '24') {
    parsedSize = parseInt(rawSize, 10);
  }

  return {
    search: (sp?.get('search') || '').trim().replace(/\s+/g, ' '),
    topic: sp?.get('topic') || '',
    bookshelf: sp?.get('bookshelf') || '',
    language: sp?.get('languages') || sp?.get('language') || '',
    era: sp?.get('era') || '',
    sort: (sp?.get('sort') as CatalogSortOption) || 'descending',
    format: sp?.get('format') || sp?.get('mime_type') || '',
    page: validPage || 1,
    size: parsedSize || 12,
    explicitSize: parsedSize,
    view: pathView || queryView || 'catalog',
    requestedShelfId,
  };
}

export function useCatalogFilters() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const hasMounted = useHasMounted();
  const isMobile = useSyncExternalStore(subscribeMobile, getMobileSnapshot, getServerMobileSnapshot);

  const initialParams = useMemo(() => {
    return parseFiltersFromUrl(pathname, searchParams);
  }, [pathname, searchParams]);

  const [activeView, setActiveView] = useState<CatalogView>(() => initialParams.view);
  const [favoritesShortcutSeq, setFavoritesShortcutSeq] = useState<number>(() =>
    initialParams.requestedShelfId === FAVORITES_SHELF_ID ? 1 : 0
  );

  // Synchronize state with Next.js router URL pathname or searchParams during render
  const cleanPath = (pathname || '').replace(/^\/+|\/+$/g, '').toLowerCase();
  const rawQueryView = searchParams?.get('view')?.toLowerCase() ?? '';
  const currentViewFromRoute: CatalogView | null = ['bookshelf', 'favorites', 'notebook', 'bookmarks'].includes(cleanPath)
    ? normalizeCatalogView(cleanPath)
    : rawQueryView
    ? normalizeCatalogView(rawQueryView)
    : cleanPath === 'catalog' || pathname === '/'
    ? 'catalog'
    : null;

  const routeSignature = `${cleanPath}|${rawQueryView}`;
  const [prevRouteSignature, setPrevRouteSignature] = useState<string>(routeSignature);

  if (routeSignature !== prevRouteSignature) {
    setPrevRouteSignature(routeSignature);
    if (currentViewFromRoute) {
      setActiveView(currentViewFromRoute);
    }
    const isFavoritesRoute =
      cleanPath === 'favorites' ||
      ((!cleanPath || cleanPath === 'catalog') &&
        (rawQueryView === 'favorites' || rawQueryView === 'likes'));
    if (isFavoritesRoute) {
      setFavoritesShortcutSeq((n) => n + 1);
    }
  }
  const [search, setSearch] = useState(() => initialParams.search);
  const [topic, setTopic] = useState(() => initialParams.topic);
  const [bookshelf, setBookshelf] = useState(() => initialParams.bookshelf);
  const [language, setLanguage] = useState(() => initialParams.language);
  const [era, setEra] = useState(() => initialParams.era);
  const [sort, setSort] = useState<CatalogSortOption>(() => initialParams.sort);
  const [format, setFormat] = useState(() => initialParams.format);
  const [page, setPage] = useState(() => initialParams.page);
  const [explicitPageSize, setExplicitPageSize] = useState<number | null>(() => initialParams.explicitSize ?? null);
  const storedCatalogViewMode = usePreferencesStore((s) => s.catalogViewMode);
  const setStoredCatalogViewMode = usePreferencesStore((s) => s.setCatalogViewMode);
  const storedCatalogPageSize = usePreferencesStore((s) => s.catalogPageSize);
  const setStoredCatalogPageSize = usePreferencesStore((s) => s.setCatalogPageSize);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);

  const viewMode: CatalogViewMode = hasMounted
    ? storedCatalogViewMode
    : DEFAULT_CATALOG_VIEW_MODE;
  const pageSize =
    explicitPageSize ?? (hasMounted ? storedCatalogPageSize : DEFAULT_CATALOG_PAGE_SIZE);
  const [prevPageSize, setPrevPageSize] = useState(pageSize);
  const [prevHasMounted, setPrevHasMounted] = useState(hasMounted);

  const setViewMode = useCallback(
    (nextMode: CatalogViewMode) => {
      setStoredCatalogViewMode(nextMode);
      schedulePreferencesCloudSync();
    },
    [setStoredCatalogViewMode]
  );

  // Translate page coordinates only when an implicit breakpoint transition alters pageSize
  // outside handlePageSizeChange/popstate (kept safe if explicit pageSize updates without prevPageSize).
  if (!prevHasMounted && hasMounted) {
    setPrevHasMounted(true);
    if (prevPageSize !== pageSize) {
      setPrevPageSize(pageSize);
    }
  } else if (prevPageSize !== pageSize) {
    setPrevPageSize(pageSize);
    if (hasMounted) {
      const currentFirstBookIndex = (page - 1) * prevPageSize;
      const newPage = Math.max(1, Math.floor(currentFirstBookIndex / pageSize) + 1);
      setPage(newPage);
    }
  }

  const hasSyncedInitialUrlRef = useRef(false);
  const prevActiveViewRef = useRef<CatalogView>(activeView);
  const prevPageRef = useRef<number>(page);
  const prevFilterSignatureRef = useRef<string>(
    `${search}|${topic}|${bookshelf}|${language}|${era}|${sort}|${format}|${explicitPageSize ?? ''}`
  );

  // Sync state to URL search parameters and clean path without page reload (after hydration)
  useEffect(() => {
    if (typeof window === 'undefined' || !hasMounted) return;
    try {
      // Never overwrite the URL if currently on an in-browser reader route (/read/[id])
      if (extractReaderBookIdFromPath(window.location.pathname)) {
        return;
      }

      const nextFilterSignature = `${search}|${topic}|${bookshelf}|${language}|${era}|${sort}|${format}|${explicitPageSize ?? ''}`;
      const viewChanged = hasSyncedInitialUrlRef.current && prevActiveViewRef.current !== activeView;
      const filtersChanged =
        hasSyncedInitialUrlRef.current && prevFilterSignatureRef.current !== nextFilterSignature;
      const pageChanged = hasSyncedInitialUrlRef.current && prevPageRef.current !== page;
      const shouldPushHistory =
        hasSyncedInitialUrlRef.current &&
        (viewChanged || (activeView === 'catalog' && pageChanged && !filtersChanged));

      hasSyncedInitialUrlRef.current = true;
      prevActiveViewRef.current = activeView;
      prevPageRef.current = page;
      prevFilterSignatureRef.current = nextFilterSignature;

      if (activeView !== 'catalog') {
        // View-scoped: non-catalog views (bookshelf, notebook, bookmarks)
        // are personal collections and do not carry catalog pagination or search queries.
        const targetPath = `/${activeView}`;
        const currentRelativeUrl = `${window.location.pathname}${window.location.search}`;
        if (currentRelativeUrl !== targetPath) {
          if (shouldPushHistory) {
            window.history.pushState(null, '', targetPath);
          } else {
            window.history.replaceState(null, '', targetPath);
          }
        }
        return;
      }

      // Catalog view: sync search, topic, bookshelf, language, era, sort, format, page, size
      const searchParams = new URLSearchParams();
      if (search) searchParams.set('search', search);
      if (topic) searchParams.set('topic', topic);
      if (bookshelf) searchParams.set('bookshelf', bookshelf);
      if (language) searchParams.set('language', language);
      if (era) searchParams.set('era', era);
      if (sort && sort !== 'descending') searchParams.set('sort', sort);
      if (format) searchParams.set('format', format);
      if (page > 1) searchParams.set('page', String(page));

      const defaultSize = 12;
      if (explicitPageSize && explicitPageSize !== defaultSize) {
        searchParams.set('size', String(explicitPageSize));
      }

      const searchStr = searchParams.toString();
      const newRelativeUrl = searchStr ? `/?${searchStr}` : '/';

      const currentRelativeUrl = `${window.location.pathname}${window.location.search}`;
      if (currentRelativeUrl !== newRelativeUrl) {
        if (shouldPushHistory) {
          window.history.pushState(null, '', newRelativeUrl);
        } else {
          window.history.replaceState(null, '', newRelativeUrl);
        }
      }
    } catch {
      // Safe fallback in test or sandboxed environments
    }
  }, [search, topic, bookshelf, language, era, sort, format, page, explicitPageSize, activeView, hasMounted]);

  // Support browser Back/Forward navigation popstate
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      // Ignore popstate events if navigating to/from reader paths
      if (extractReaderBookIdFromPath(window.location.pathname)) {
        return;
      }
      const sp = new URLSearchParams(window.location.search);
      const parsed = parseFiltersFromUrl(window.location.pathname, sp);
      setSearch(parsed.search);
      setTopic(parsed.topic);
      setBookshelf(parsed.bookshelf);
      setLanguage(parsed.language);
      setEra(parsed.era);
      setSort(parsed.sort);
      setFormat(parsed.format);
      setPage(parsed.page);
      setExplicitPageSize(parsed.explicitSize ?? null);
      setPrevPageSize(
        parsed.explicitSize ?? usePreferencesStore.getState().catalogPageSize
      );
      setActiveView(parsed.view);
      prevActiveViewRef.current = parsed.view;
      prevPageRef.current = parsed.page;
      prevFilterSignatureRef.current = `${parsed.search}|${parsed.topic}|${parsed.bookshelf}|${parsed.language}|${parsed.era}|${parsed.sort}|${parsed.format}|${parsed.explicitSize ?? ''}`;
      if (parsed.requestedShelfId === FAVORITES_SHELF_ID) {
        setFavoritesShortcutSeq((n) => n + 1);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const selectedEraObjs = useMemo(() => {
    if (!era) return [];
    const eraIds = era.split(',').map((e) => e.trim()).filter(Boolean);
    return LITERARY_ERAS.filter((e) => eraIds.includes(e.id));
  }, [era]);

  const authorYearStart = useMemo(() => {
    if (selectedEraObjs.length === 0) return undefined;
    const starts = selectedEraObjs.map((e) => e.start).filter((s): s is number => s !== undefined);
    return starts.length > 0 ? Math.min(...starts) : undefined;
  }, [selectedEraObjs]);

  const authorYearEnd = useMemo(() => {
    if (selectedEraObjs.length === 0) return undefined;
    const ends = selectedEraObjs.map((e) => e.end).filter((e): e is number => e !== undefined);
    return ends.length > 0 ? Math.max(...ends) : undefined;
  }, [selectedEraObjs]);

  const queryParams = useMemo<CatalogQueryParams>(() => {
    const subPagesPerBatch = Math.max(1, Math.floor(24 / pageSize));
    const apiPage = Math.floor((page - 1) / subPagesPerBatch) + 1;
    const parsedIds = parseBookIdSearchQuery(search);

    return {
      ids: parsedIds.isPureIdQuery ? parsedIds.ids.join(',') : undefined,
      search: parsedIds.isPureIdQuery ? undefined : search || undefined,
      topic: topic || undefined,
      bookshelf: bookshelf || undefined,
      languages: language || undefined,
      authorYearStart,
      authorYearEnd,
      sort: sort || undefined,
      mimeType: format || undefined,
      page: apiPage,
      copyright: false as const,
    };
  }, [search, topic, bookshelf, language, authorYearStart, authorYearEnd, sort, format, page, pageSize]);

  const activeFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];

    if (search) {
      chips.push({ id: 'search', label: `Search: "${search}"`, type: 'search' });
    }

    const pushMultiChip = (
      raw: string,
      id: ActiveFilterChip['type'],
      resolveSingleLabel: (val: string) => string,
      pluralSuffix: string
    ) => {
      if (!raw) return;
      const list = raw.split(',').map((v) => v.trim()).filter(Boolean);
      if (list.length === 0) return;
      const label =
        list.length === 1 ? resolveSingleLabel(list[0]) : `${list.length} ${pluralSuffix}`;
      chips.push({ id, label, type: id });
    };

    pushMultiChip(
      topic,
      'topic',
      (val) => GENRE_FACETS.find((f) => f.id === val)?.label || val,
      'Categories'
    );
    pushMultiChip(
      bookshelf,
      'bookshelf',
      (val) => val.replace(/^(?:category|categories):\s*/i, ''),
      'Reading Lists'
    );
    pushMultiChip(
      language,
      'language',
      (val) => CATALOG_LANGUAGES.find((l) => l.value === val)?.label || val.toUpperCase(),
      'Languages'
    );
    pushMultiChip(
      era,
      'era',
      (val) => LITERARY_ERAS.find((e) => e.id === val)?.label || val,
      'Historical Eras'
    );
    pushMultiChip(
      format,
      'format',
      (val) => FORMAT_FILTERS.find((f) => f.value === val)?.label || 'Format Filter',
      'Formats'
    );

    return chips;
  }, [search, topic, bookshelf, language, era, format]);

  const handleSearchChange = useCallback((val: string) => {
    const cleanVal = val.trim().replace(/\s+/g, ' ');
    setSearch(cleanVal);
    setPage(1);
  }, []);

  const handleTopicChange = useCallback((val: string) => {
    setTopic(val);
    setPage(1);
  }, []);

  const handleBookshelfChange = useCallback((val: string) => {
    setBookshelf(val);
    setPage(1);
  }, []);

  const handleLanguageChange = useCallback((val: string) => {
    setLanguage(val);
    setPage(1);
  }, []);

  const handleEraChange = useCallback((val: string) => {
    setEra(val);
    setPage(1);
  }, []);

  const handleSortChange = useCallback((val: CatalogSortOption) => {
    setSort(val);
    setPage(1);
  }, []);

  const handleFormatChange = useCallback((val: string) => {
    setFormat(val);
    setPage(1);
  }, []);

  const handleResetAllFilters = useCallback(() => {
    setSearch('');
    setTopic('');
    setBookshelf('');
    setLanguage('');
    setEra('');
    setFormat('');
    setSort('descending');
    setPage(1);
  }, []);

  const removeFilterChip = useCallback((chipId: string) => {
    switch (chipId) {
      case 'search':
        setSearch('');
        break;
      case 'topic':
        setTopic('');
        break;
      case 'bookshelf':
        setBookshelf('');
        break;
      case 'language':
        setLanguage('');
        break;
      case 'era':
        setEra('');
        break;
      case 'format':
        setFormat('');
        break;
    }
    setPage(1);
  }, []);

  const handlePageSizeChange = useCallback((newSize: number) => {
    if (newSize === pageSize) return;
    const currentFirstBookIndex = (page - 1) * pageSize;
    const newPage = Math.max(1, Math.floor(currentFirstBookIndex / newSize) + 1);
    setExplicitPageSize(newSize);
    setPrevPageSize(newSize);
    setPage(newPage);
    if (newSize === 6 || newSize === 12 || newSize === 24) {
      setStoredCatalogPageSize(newSize as CatalogPageSizePref);
      schedulePreferencesCloudSync();
    }
  }, [page, pageSize, setStoredCatalogPageSize]);

  const handleApplyFilters = useCallback((filters: {
    era?: string;
    sort?: CatalogSortOption;
    topic?: string;
    bookshelf?: string;
    language?: string;
    format?: string;
  }) => {
    if (filters.era !== undefined) setEra(filters.era);
    if (filters.sort !== undefined) setSort(filters.sort);
    if (filters.topic !== undefined) setTopic(filters.topic);
    if (filters.bookshelf !== undefined) setBookshelf(filters.bookshelf);
    if (filters.language !== undefined) setLanguage(filters.language);
    if (filters.format !== undefined) setFormat(filters.format);
    setPage(1);
  }, []);

  return {
    // State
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
    selectedEraObjs,
    selectedEraObj: selectedEraObjs[0] || null,
    queryParams,
    activeFilterChips,
    isMobile,

    // Actions & Setters
    setActiveView,
    setPage,
    setPageSize: handlePageSizeChange,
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
  };
}
