/**
 * @module src/hooks/queries/useCatalogTaxonomies
 * @scope TanStack React Query hooks (`useCatalogTaxonomies`, `useAuthorStats`, `useCollectionStats`, `useCorpusStats`), shared query key (`CATALOG_TAXONOMIES_QUERY_KEY`), and hover/focus pre-warming helper (`prefetchCatalogTaxonomies`) fetching weekly pre-aggregated Project Gutenberg Main Categories, Reading Lists, Top Authors, fixed Genre/Language/Era hub counts, on-demand full-corpus author stats (`?author_slug=`), collection stats (`?collection_kind=&collection_slug=`), and global archive observatory stats (`?corpus_stats=1`) from `/api/books/taxonomies`.
 * @invariant Query `API_ENDPOINTS.INTERNAL_API_TAXONOMIES` cleanly while throwing on non-OK HTTP responses and malformed payloads (preventing outage error-cache poisoning while `useCatalogTaxonomies` keeps `placeholderData` / fallback resilience via `CURATED_CATEGORY_TAXONOMIES`, `CURATED_READING_LIST_TAXONOMIES`, `CURATED_AUTHOR_TAXONOMIES` even on error), accept optional SSR `initialData` to seed the shared `['catalog-taxonomies']` cache immediately as fresh for 1 hour (`staleTime`, aligned with `/api/books/taxonomies` HTTP `max-age=3600`, zero duplicate network fetches on mount), apply a `60s` `staleTime` (`STATS_PENDING_STALE_TIME_MS`) on pending `stats: null` `useAuthorStats` / `useCollectionStats` responses versus `1h` for populated snapshots, keep speculative hover/focus pre-warms (`prefetchCatalogTaxonomies`) non-retrying (`retry: 0`) with aligned `24h` `gcTime`, and apply non-blocking retry guards so `AdvancedFilterDrawer` and `/compendium` open instantaneously even offline or in Mode 0.
 * @rationale Hydrating catalog drawer facets and on-demand author/collection analytics from `/api/books/taxonomies` keeps UI options and charts 100% synchronized with live `public.books` rows at zero runtime `GROUP BY` cost.
 * @adr ADR-080, ADR-091, ADR-093
 */

import { useQuery, type QueryClient } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';
import type {
  AuthorStatsResponse,
  CatalogTaxonomiesResponse,
  CollectionStatsResponse,
  CorpusStatsResponse,
} from '@/types/catalog.types';

const FALLBACK_TAXONOMIES: CatalogTaxonomiesResponse = {
  categories: [...CURATED_CATEGORY_TAXONOMIES],
  readingLists: [...CURATED_READING_LIST_TAXONOMIES],
  authors: [...CURATED_AUTHOR_TAXONOMIES],
  genres: [],
  languages: [],
  eras: [],
  source: 'cache',
};

export async function fetchCatalogTaxonomiesClient(
  signal?: AbortSignal
): Promise<CatalogTaxonomiesResponse> {
  const response = await fetch(API_ENDPOINTS.INTERNAL_API_TAXONOMIES, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch catalog taxonomies (${response.statusText || response.status}).`);
  }
  const data = (await response.json()) as Partial<CatalogTaxonomiesResponse> | null;
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.readingLists)) {
    throw new Error('Received malformed catalog taxonomies payload.');
  }
  return {
    categories: data.categories.length > 0 ? data.categories : FALLBACK_TAXONOMIES.categories,
    readingLists:
      data.readingLists.length > 0 ? data.readingLists : FALLBACK_TAXONOMIES.readingLists,
    authors: Array.isArray(data.authors) && data.authors.length > 0
      ? data.authors
      : FALLBACK_TAXONOMIES.authors,
    genres: Array.isArray(data.genres) ? data.genres : [],
    languages: Array.isArray(data.languages) ? data.languages : [],
    eras: Array.isArray(data.eras) ? data.eras : [],
    source: data.source === 'supabase' ? 'supabase' : 'cache',
  };
}

export interface UseCatalogTaxonomiesOptions {
  enabled?: boolean;
  initialData?: CatalogTaxonomiesResponse | null;
}

export const CATALOG_TAXONOMIES_QUERY_KEY = ['catalog-taxonomies'] as const;

const CATALOG_TAXONOMIES_STALE_TIME_MS = 1000 * 60 * 60;
const CATALOG_TAXONOMIES_GC_TIME_MS = 1000 * 60 * 60 * 24;
const STATS_PENDING_STALE_TIME_MS = 1000 * 60;

export async function prefetchCatalogTaxonomies(queryClient: QueryClient): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await queryClient.prefetchQuery({
      queryKey: CATALOG_TAXONOMIES_QUERY_KEY,
      queryFn: ({ signal }) => fetchCatalogTaxonomiesClient(signal),
      staleTime: CATALOG_TAXONOMIES_STALE_TIME_MS,
      gcTime: CATALOG_TAXONOMIES_GC_TIME_MS,
      retry: 0,
    });
  } catch {
    // Non-blocking pre-warm: ignore offline or transient errors
  }
}

export function useCatalogTaxonomies(options: UseCatalogTaxonomiesOptions = {}) {
  const validInitialData =
    options.initialData && options.initialData.authors.length > 0
      ? options.initialData
      : undefined;

  const query = useQuery<CatalogTaxonomiesResponse>({
    queryKey: CATALOG_TAXONOMIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchCatalogTaxonomiesClient(signal),
    enabled: options.enabled ?? true,
    initialData: validInitialData,
    staleTime: CATALOG_TAXONOMIES_STALE_TIME_MS,
    gcTime: CATALOG_TAXONOMIES_GC_TIME_MS,
    retry: 1,
    placeholderData: FALLBACK_TAXONOMIES,
  });

  return {
    ...query,
    data: query.data ?? FALLBACK_TAXONOMIES,
  };
}

export async function fetchAuthorStatsClient(
  slug: string,
  signal?: AbortSignal
): Promise<AuthorStatsResponse> {
  const cleanSlug = slug.trim().toLowerCase();
  const response = await fetch(
    `${API_ENDPOINTS.INTERNAL_API_TAXONOMIES}?author_slug=${encodeURIComponent(cleanSlug)}`,
    {
      headers: { Accept: 'application/json' },
      signal,
    }
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch author stats (${response.statusText || response.status}).`);
  }
  const data = (await response.json()) as Partial<AuthorStatsResponse> | null;
  if (!data || typeof data !== 'object' || !data.stats || data.stats.version !== 1) {
    return { slug: cleanSlug, stats: null, source: data?.source === 'supabase' ? 'supabase' : 'cache' };
  }
  return {
    slug: cleanSlug,
    stats: data.stats,
    source: data.source === 'supabase' ? 'supabase' : 'cache',
  };
}

export interface UseAuthorStatsOptions {
  enabled?: boolean;
}

export function useAuthorStats(
  slug: string | null | undefined,
  options: UseAuthorStatsOptions = {}
) {
  const cleanSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  return useQuery<AuthorStatsResponse>({
    queryKey: ['author-stats', cleanSlug],
    queryFn: ({ signal }) => fetchAuthorStatsClient(cleanSlug, signal),
    enabled: Boolean(cleanSlug) && (options.enabled ?? true),
    staleTime: (query) =>
      query.state.data?.stats
        ? CATALOG_TAXONOMIES_STALE_TIME_MS
        : STATS_PENDING_STALE_TIME_MS,
    gcTime: CATALOG_TAXONOMIES_GC_TIME_MS,
    retry: 1,
  });
}

export async function fetchCollectionStatsClient(
  kind: 'category' | 'reading_list',
  slug: string,
  signal?: AbortSignal
): Promise<CollectionStatsResponse> {
  const cleanSlug = slug.trim().toLowerCase();
  const response = await fetch(
    `${API_ENDPOINTS.INTERNAL_API_TAXONOMIES}?collection_kind=${encodeURIComponent(kind)}&collection_slug=${encodeURIComponent(cleanSlug)}`,
    {
      headers: { Accept: 'application/json' },
      signal,
    }
  );
  if (!response.ok) {
    throw new Error(`Failed to fetch collection stats (${response.statusText || response.status}).`);
  }
  const data = (await response.json()) as Partial<CollectionStatsResponse> | null;
  if (!data || typeof data !== 'object' || !data.stats || data.stats.version !== 1) {
    return {
      kind,
      slug: cleanSlug,
      stats: null,
      source: data?.source === 'supabase' ? 'supabase' : 'cache',
    };
  }
  return {
    kind,
    slug: cleanSlug,
    stats: data.stats,
    source: data.source === 'supabase' ? 'supabase' : 'cache',
  };
}

export interface UseCollectionStatsOptions {
  enabled?: boolean;
}

export function useCollectionStats(
  kind: 'category' | 'reading_list' | null | undefined,
  slug: string | null | undefined,
  options: UseCollectionStatsOptions = {}
) {
  const cleanKind = kind === 'category' || kind === 'reading_list' ? kind : null;
  const cleanSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
  return useQuery<CollectionStatsResponse>({
    queryKey: ['catalog-collection-stats', cleanKind, cleanSlug],
    queryFn: ({ signal }) => fetchCollectionStatsClient(cleanKind!, cleanSlug, signal),
    enabled: Boolean(cleanKind && cleanSlug) && (options.enabled ?? true),
    staleTime: (query) =>
      query.state.data?.stats
        ? CATALOG_TAXONOMIES_STALE_TIME_MS
        : STATS_PENDING_STALE_TIME_MS,
    gcTime: CATALOG_TAXONOMIES_GC_TIME_MS,
    retry: 1,
  });
}

export async function fetchCorpusStatsClient(
  signal?: AbortSignal
): Promise<CorpusStatsResponse> {
  const response = await fetch(`${API_ENDPOINTS.INTERNAL_API_TAXONOMIES}?corpus_stats=1`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch corpus stats (${response.statusText || response.status}).`);
  }
  const data = (await response.json()) as Partial<CorpusStatsResponse> | null;
  if (!data || typeof data !== 'object' || !data.stats || data.stats.version !== 1) {
    return {
      stats: null,
      source: data?.source === 'supabase' ? 'supabase' : 'cache',
    };
  }
  return {
    stats: data.stats,
    source: data.source === 'supabase' ? 'supabase' : 'cache',
  };
}

export interface UseCorpusStatsOptions {
  enabled?: boolean;
}

export function useCorpusStats(options: UseCorpusStatsOptions = {}) {
  return useQuery<CorpusStatsResponse>({
    queryKey: ['catalog-corpus-stats'],
    queryFn: ({ signal }) => fetchCorpusStatsClient(signal),
    enabled: options.enabled ?? true,
    staleTime: (query) =>
      query.state.data?.stats
        ? CATALOG_TAXONOMIES_STALE_TIME_MS
        : STATS_PENDING_STALE_TIME_MS,
    gcTime: CATALOG_TAXONOMIES_GC_TIME_MS,
    retry: 1,
  });
}
