/**
 * @module src/hooks/queries/useCatalogTaxonomies
 * @scope TanStack React Query hooks (`useCatalogTaxonomies`, `useAuthorStats`) fetching weekly pre-aggregated Project Gutenberg Main Categories, Reading Lists, Top Authors, and on-demand full-corpus author stats (`?author_slug=`) from `/api/books/taxonomies`.
 * @invariant Query `API_ENDPOINTS.INTERNAL_API_TAXONOMIES` cleanly with `placeholderData` / fallback resilience (`CURATED_CATEGORY_TAXONOMIES`, `CURATED_READING_LIST_TAXONOMIES`, `CURATED_AUTHOR_TAXONOMIES`), accept optional SSR `initialData` to seed the shared `['catalog-taxonomies']` cache immediately as fresh for 12 hours (`staleTime`, zero duplicate network fetches on mount), and apply non-blocking retry guards so `AdvancedFilterDrawer` and `/compendium` open instantaneously even offline or in Mode 0.
 * @rationale Hydrating catalog drawer facets from `/api/books/taxonomies` keeps UI category and reading-list options 100% synchronized with live `public.books` rows at zero runtime `GROUP BY` cost.
 * @adr ADR-080, ADR-091, ADR-093
 */

import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';
import type {
  AuthorStatsResponse,
  CatalogTaxonomiesResponse,
} from '@/types/catalog.types';

const FALLBACK_TAXONOMIES: CatalogTaxonomiesResponse = {
  categories: [...CURATED_CATEGORY_TAXONOMIES],
  readingLists: [...CURATED_READING_LIST_TAXONOMIES],
  authors: [...CURATED_AUTHOR_TAXONOMIES],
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
    return FALLBACK_TAXONOMIES;
  }
  const data = (await response.json()) as Partial<CatalogTaxonomiesResponse> | null;
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.readingLists)) {
    return FALLBACK_TAXONOMIES;
  }
  return {
    categories: data.categories.length > 0 ? data.categories : FALLBACK_TAXONOMIES.categories,
    readingLists:
      data.readingLists.length > 0 ? data.readingLists : FALLBACK_TAXONOMIES.readingLists,
    authors: Array.isArray(data.authors) && data.authors.length > 0
      ? data.authors
      : FALLBACK_TAXONOMIES.authors,
    source: data.source === 'supabase' ? 'supabase' : 'cache',
  };
}

export interface UseCatalogTaxonomiesOptions {
  enabled?: boolean;
  initialData?: CatalogTaxonomiesResponse | null;
}

export function useCatalogTaxonomies(options: UseCatalogTaxonomiesOptions = {}) {
  const validInitialData =
    options.initialData && options.initialData.authors.length > 0
      ? options.initialData
      : undefined;

  return useQuery<CatalogTaxonomiesResponse>({
    queryKey: ['catalog-taxonomies'],
    queryFn: ({ signal }) => fetchCatalogTaxonomiesClient(signal),
    enabled: options.enabled ?? true,
    initialData: validInitialData,
    staleTime: 1000 * 60 * 60 * 12,
    gcTime: 1000 * 60 * 60 * 24,
    retry: 1,
    placeholderData: FALLBACK_TAXONOMIES,
  });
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
    return { slug: cleanSlug, stats: null, source: 'cache' };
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
    staleTime: 1000 * 60 * 60 * 12,
    gcTime: 1000 * 60 * 60 * 24,
    retry: 1,
  });
}
