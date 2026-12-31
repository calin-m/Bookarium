/**
 * @module src/lib/catalog/seo-hub-data
 * @scope Server-only SEO discovery data gateway (`fetchSsrHomeCatalogData`, `fetchGenreHubBooks`, `fetchLanguageHubBooks`, `fetchCatalogTaxonomiesByKind`, `resolveCollectionTaxonomyBySlug`, `fetchCollectionHubBooks`, `fetchAuthorHubBooks`, `fetchEraHubBooks`, `fetchPopularBooks`, `fetchRelatedBooksForReader`) backed by 24h cross-isolate Next.js Data Caching (`createOptionalDataCache`) and 78k-row `public.books` / `public.catalog_taxonomies` B-Tree / GIN indexes.
 * @invariant Strictly filter every PostgreSQL catalog query with `.eq('copyright', false).neq('content_format', 'none')` plus indexed `max_author_death_year <= cutoffYear` when `jurisdictionRule !== 'US_PUBLIC_DOMAIN'`, align queries with `idx_books_readable_id` (home `id DESC`), `idx_books_search_vector` (genre `websearch` OR tokens & author `plain` search + `download_count DESC`), `idx_books_bookshelves` (collection hubs routed via GIN-first `public.query_books_by_facet`), `idx_books_languages` (non-English language hubs routed via GIN-first `public.query_books_by_facet` with transparent `PGRST202` fallback), `idx_books_author_birth_year`/`death_year` (eras), `idx_books_readable_download_count` (popular & English hub), and `idx_catalog_taxonomies_kind_count` without ever chaining `.order('id')` in SQL, request `{ count: 'estimated' }` inside `fetchSsrHomeCatalogData` (`bookarium-ssr-home-catalog-v4`) and derive `next` from `rawRows.length >= SSR_HUB_BOOK_LIMIT` so Page 1 matches `/api/books` total counts, enforce `1 <= page <= MAX_HUB_PAGE` and allowlisted hubs ahead of cache/DB I/O, key 24h caches strictly by bounded `jurisdictionRule` buckets (`4` max), coalesce and memoize `fetchCatalogTaxonomiesByKind` inside `catalogTaxonomiesLruCache` (`__bookariumSsrTaxonomiesCache`, 24h TTL, non-empty results only, `clearSsrTaxonomyCache`), re-throw transient timeout/`57014` errors strictly during Next.js static export (`NEXT_IS_EXPORT_WORKER === 'true'` with Supabase configured) so `staticGenerationRetryCount: 2` retries cleanly, re-verify results via `isBookPublicDomainInJurisdiction`, and degrade gracefully to curated/null fallbacks at runtime whenever Supabase is unconfigured or unavailable.
 * @rationale Bounding SSR queries to 24-row, index-aligned slices and pre-aggregated taxonomy counts under 24h `unstable_cache` enables crawlable SSR HTML across `/`, `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, and `/read/[id]` without exceeding Supabase Free Tier egress or PostgreSQL planner limits.
 * @adr ADR-016, ADR-036, ADR-080, ADR-086, ADR-087, ADR-090, ADR-091
 */

import { cache } from 'react';
import type { CatalogBook, CatalogResponse } from '@/types/book.types';
import type { CatalogTaxonomyItem, TaxonomyKind } from '@/types/catalog.types';
import type { Database } from '@/types/database.types';
import { cookies, headers } from 'next/headers';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
  expandTopicTokens,
} from '@/config/catalog-filters';
import { featuredHeroToCatalogBook } from '@/lib/book-metadata';
import {
  GEO_COOKIE_NAME,
  resolveCountryFromHeaderAndCookieStore,
} from '@/lib/country-resolver';
import { buildR2BookFormats } from '@/lib/utils';
import {
  getJurisdictionRule,
  getJurisdictionTermYears,
  isBookPublicDomainInJurisdiction,
  normalizeCountryCode,
  type JurisdictionRule,
} from '@/lib/copyright-engine';
import {
  MAX_HUB_PAGE,
  buildAuthorSearchQuery,
  getEraHubBySlug,
  getGenreHubBySlug,
  getLanguageHubByCode,
  normalizeAuthorSlug,
  resolvePrimaryGenreHubForBook,
} from '@/lib/seo-hubs';
import { BoundedLruCache, coalesceInFlight } from '@/lib/bounded-lru';
import { createOptionalDataCache } from '@/lib/server-data-cache';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  CATALOG_METADATA_COLUMNS,
  mapDatabaseBookToCatalogBook,
  type CatalogMetadataRow,
} from './catalog-mappers';

export const SSR_HUB_BOOK_LIMIT = 24;
export const SSR_RELATED_READER_LIMIT = 4;
const SSR_TAXONOMY_CACHE_TTL_MS = 5 * 60 * 1000;

const catalogTaxonomiesLruCache = new BoundedLruCache<
  TaxonomyKind,
  { rows: CatalogTaxonomyItem[]; expiresAt: number }
>({
  maxEntries: 8,
  globalKey: '__bookariumSsrTaxonomiesCache',
  isExpired: (entry, now) => now > entry.expiresAt,
});

const inFlightTaxonomyQueries = new Map<TaxonomyKind, Promise<CatalogTaxonomyItem[]>>();

/**
 * Clears the isolate-level SSR taxonomy LRU cache and pending coalescer entries.
 */
export function clearSsrTaxonomyCache(): void {
  catalogTaxonomiesLruCache.clear();
  inFlightTaxonomyQueries.clear();
}

function isTransientBuildExportError(err: unknown): boolean {
  if (process.env.NEXT_IS_EXPORT_WORKER !== 'true' || !isSupabaseConfigured()) {
    return false;
  }
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : String(err ?? '');
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    /57014|statement timeout|timed out|aborted|fetch failed/i.test(message)
  );
}

/**
 * Resolves the caller's ISO jurisdiction code defensively inside Server Components (`headers()`/`cookies()`),
 * falling back to `'US'` when invoked outside active request scopes (e.g. unit tests).
 */
export const resolveSsrRequestCountry = cache(async (): Promise<string> => {
  try {
    const cookieStore = await cookies();
    const headerStore = await headers();
    const geoCookieCountry = cookieStore.get(GEO_COOKIE_NAME)?.value;
    return resolveCountryFromHeaderAndCookieStore(headerStore, geoCookieCountry);
  } catch {
    return 'US';
  }
});

function sortByPopularityAndId(books: CatalogBook[]): CatalogBook[] {
  return [...books].sort(
    (a, b) => (b.download_count || 0) - (a.download_count || 0) || a.id - b.id
  );
}

function getCuratedHeroCatalogBooks(countryCode: string): CatalogBook[] {
  return FEATURED_HERO_BOOKS.map((hero) =>
    featuredHeroToCatalogBook(hero, {
      formats: buildR2BookFormats(hero.id),
      downloadCount: 50_000,
    })
  ).filter((book) => isBookPublicDomainInJurisdiction(book, countryCode).isAllowed);
}

import type { CatalogFacetRpcParams } from './supabase-query-builder';

function applyNonUsJurisdictionFilter<T extends { lte: (col: string, val: number) => T }>(
  query: T,
  rule: JurisdictionRule,
  currentYear: number
): T {
  if (rule === 'US_PUBLIC_DOMAIN') {
    return query;
  }
  const termYears = getJurisdictionTermYears(rule);
  const cutoffYear = currentYear - termYears - 1;
  return query.lte('max_author_death_year', cutoffYear);
}

async function queryFacetHubBooksWithFallback(
  supabase: ReturnType<typeof createClient>,
  rpcParams: CatalogFacetRpcParams,
  runFallbackQuery: () => PromiseLike<{
    data: unknown;
    error: { message?: string } | null;
  }>,
  errorLabel: string
): Promise<CatalogMetadataRow[]> {
  if (typeof supabase.rpc === 'function') {
    const rpcBuilder = supabase.rpc('query_books_by_facet', rpcParams);
    const executable =
      rpcBuilder && typeof rpcBuilder.abortSignal === 'function'
        ? rpcBuilder.abortSignal(AbortSignal.timeout(4000))
        : rpcBuilder;
    const { data, error } = await executable;
    if (!error) {
      const rows = (Array.isArray(data)
        ? data
        : []) as Database['public']['Functions']['query_books_by_facet']['Returns'];
      return rows.map((row) => {
        const { total_count: _total, ...bookRow } = row;
        return bookRow;
      });
    }
    if (error.code !== 'PGRST202') {
      throw new Error(error.message || errorLabel);
    }
  }

  const { data, error } = await runFallbackQuery();
  if (error) {
    throw new Error(error.message || errorLabel);
  }
  return Array.isArray(data) ? (data as CatalogMetadataRow[]) : [];
}

function mapAndFilterRowsForJurisdiction(
  rows: ReadonlyArray<CatalogMetadataRow>,
  countryCode: string
): CatalogBook[] {
  const mapped: CatalogBook[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const book = mapDatabaseBookToCatalogBook(raw);
    if (book.copyright === true || book.content_format === 'none') continue;
    if (isBookPublicDomainInJurisdiction(book, countryCode).isAllowed) {
      mapped.push(book);
    }
  }
  return mapped;
}

interface CachedHomeCatalogBatch {
  rows: CatalogMetadataRow[];
  totalCount: number | null;
  latencyMs: number;
}

async function querySsrHomeCatalogRaw(
  jurisdictionRule: JurisdictionRule
): Promise<CachedHomeCatalogBatch> {
  const queryStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const supabase = createClient();
  const baseQuery = supabase
    .from('books')
    .select(CATALOG_METADATA_COLUMNS, { count: 'estimated' })
    .eq('copyright', false)
    .neq('content_format', 'none');

  const filteredQuery = applyNonUsJurisdictionFilter(
    baseQuery,
    jurisdictionRule,
    new Date().getFullYear()
  );

  const { data, count, error } = await filteredQuery
    .order('id', { ascending: false })
    .limit(SSR_HUB_BOOK_LIMIT)
    .abortSignal(AbortSignal.timeout(4000));

  if (error) {
    throw new Error(error.message || 'Failed to load SSR home catalog batch.');
  }

  const elapsedMs =
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - queryStartMs;

  return {
    rows: (data || []) as CatalogMetadataRow[],
    totalCount: typeof count === 'number' ? count : null,
    latencyMs: Math.max(1, Math.round(elapsedMs)),
  };
}

const fetchCachedHomeCatalogRows = createOptionalDataCache(
  querySsrHomeCatalogRaw,
  ['bookarium-ssr-home-catalog-v4'],
  { revalidate: 86400, tags: ['catalog', 'seo-home'] }
);

/**
 * Fetches 24h-cached recent public-domain books aligned with `/` default catalog sort (`descending`).
 * Returns `null` when Supabase is unconfigured or unavailable so the client SPA hook can take over.
 */
export async function fetchSsrHomeCatalogData(
  countryCode: string = 'US'
): Promise<CatalogResponse | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  try {
    const cachedBatch = await fetchCachedHomeCatalogRows(rule);
    const rawRows = Array.isArray(cachedBatch) ? cachedBatch : cachedBatch.rows;
    const cachedTotalCount = Array.isArray(cachedBatch) ? null : (cachedBatch.totalCount ?? null);
    const cachedLatencyMs = Array.isArray(cachedBatch) ? undefined : cachedBatch.latencyMs;
    const filtered = mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry);
    if (filtered.length === 0) {
      return null;
    }
    return {
      count: cachedTotalCount !== null ? Math.max(filtered.length, cachedTotalCount) : filtered.length,
      next: rawRows.length >= SSR_HUB_BOOK_LIMIT ? '/api/books?page=2&sort=descending' : null,
      previous: null,
      results: filtered,
      source: 'supabase',
      latencyMs: cachedLatencyMs,
      clientCountry: normalizedCountry,
      jurisdictionRule: rule,
    };
  } catch {
    return null;
  }
}

async function queryGenreHubBooksRaw(
  slug: string,
  jurisdictionRule: JurisdictionRule,
  page: number = 1
): Promise<CatalogMetadataRow[]> {
  const hub = getGenreHubBySlug(slug);
  if (!hub) return [];

  const topicOrQuery = expandTopicTokens(hub.topicId).join(' or ');
  const supabase = createClient();
  const baseQuery = supabase
    .from('books')
    .select(CATALOG_METADATA_COLUMNS)
    .eq('copyright', false)
    .neq('content_format', 'none')
    .textSearch('search_vector', topicOrQuery, {
      type: 'websearch',
      config: 'english',
    });

  const filteredQuery = applyNonUsJurisdictionFilter(
    baseQuery,
    jurisdictionRule,
    new Date().getFullYear()
  );

  const ordered = filteredQuery.order('download_count', { ascending: false });
  const paged =
    page > 1
      ? ordered.range((page - 1) * SSR_HUB_BOOK_LIMIT, page * SSR_HUB_BOOK_LIMIT - 1)
      : ordered.limit(SSR_HUB_BOOK_LIMIT);

  const { data, error } = await paged.abortSignal(AbortSignal.timeout(4000));

  if (error) {
    throw new Error(error.message || `Failed to load genre hub books for ${slug}.`);
  }

  return (data || []) as CatalogMetadataRow[];
}

const fetchCachedGenreHubRows = createOptionalDataCache(
  queryGenreHubBooksRaw,
  ['bookarium-ssr-genre-hub-v2'],
  { revalidate: 86400, tags: ['catalog', 'seo-genres'] }
);

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked public-domain volumes per bounded page (`1..MAX_HUB_PAGE`)
 * for a canonical genre slug (`/genres/[slug]` & `/genres/[slug]/page/[page]`).
 */
export async function fetchGenreHubBooks(
  slug: string,
  countryCode: string = 'US',
  page: number = 1
): Promise<CatalogBook[]> {
  const hub = getGenreHubBySlug(slug);
  if (!hub) return [];
  if (!Number.isInteger(page) || page < 1 || page > MAX_HUB_PAGE) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedGenreHubRows(hub.slug, rule, page);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry)
      );
      if (filtered.length > 0 || page > 1) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      if (page > 1) return [];
      // Fall through cleanly to curated public-domain matches on page 1
    }
  }

  if (page > 1) return [];
  const curated = getCuratedHeroCatalogBooks(normalizedCountry);
  const expandedTokens = expandTopicTokens(hub.topicId).map((token) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const topicPattern = new RegExp(`\\b(?:${expandedTokens.join('|')})`, 'i');
  const directMatches = curated.filter(
    (book) =>
      resolvePrimaryGenreHubForBook(book.subjects, book.bookshelves)?.slug === hub.slug ||
      [...book.subjects, ...book.bookshelves].some((entry) => topicPattern.test(entry))
  );
  return sortByPopularityAndId(directMatches);
}

async function queryLanguageHubBooksRaw(
  code: string,
  jurisdictionRule: JurisdictionRule
): Promise<CatalogMetadataRow[]> {
  const hub = getLanguageHubByCode(code);
  if (!hub) return [];

  const supabase = createClient();
  const currentYear = new Date().getFullYear();
  const runFallbackQuery = () => {
    const baseQuery = supabase
      .from('books')
      .select(CATALOG_METADATA_COLUMNS)
      .eq('copyright', false)
      .neq('content_format', 'none')
      .overlaps('languages', [hub.code]);

    const filteredQuery = applyNonUsJurisdictionFilter(baseQuery, jurisdictionRule, currentYear);

    return filteredQuery
      .order('download_count', { ascending: false })
      .limit(SSR_HUB_BOOK_LIMIT)
      .abortSignal(AbortSignal.timeout(4000));
  };

  if (hub.code !== 'en') {
    const pMaxDeathYear =
      jurisdictionRule !== 'US_PUBLIC_DOMAIN'
        ? currentYear - getJurisdictionTermYears(jurisdictionRule) - 1
        : null;
    return queryFacetHubBooksWithFallback(
      supabase,
      {
        p_languages: [hub.code],
        p_bookshelves: null,
        p_max_death_year: pMaxDeathYear,
        p_min_death_year: null,
        p_max_birth_year: null,
        p_content_formats: null,
        p_sort: 'popular',
        p_limit: SSR_HUB_BOOK_LIMIT,
        p_offset: 0,
        p_include_total: false,
      },
      runFallbackQuery,
      `Failed to load language hub books for ${code}.`
    );
  }

  const { data, error } = await runFallbackQuery();

  if (error) {
    throw new Error(error.message || `Failed to load language hub books for ${code}.`);
  }

  return (data || []) as CatalogMetadataRow[];
}

const fetchCachedLanguageHubRows = createOptionalDataCache(
  queryLanguageHubBooksRaw,
  ['bookarium-ssr-language-hub-v1'],
  { revalidate: 86400, tags: ['catalog', 'seo-languages'] }
);

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked public-domain volumes for a canonical language code (`/languages/[code]`).
 */
export async function fetchLanguageHubBooks(
  code: string,
  countryCode: string = 'US'
): Promise<CatalogBook[]> {
  const hub = getLanguageHubByCode(code);
  if (!hub) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedLanguageHubRows(hub.code, rule);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry)
      );
      if (filtered.length > 0) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      // Fall through cleanly to curated matches
    }
  }

  return sortByPopularityAndId(
    getCuratedHeroCatalogBooks(normalizedCountry).filter((book) =>
      book.languages.some((lang) => lang.toLowerCase() === hub.code)
    )
  );
}

/**
 * Reuses cached genre hub data to surface up to `SSR_RELATED_READER_LIMIT` related public-domain
 * links on `/read/[id]` without executing additional Supabase queries.
 */
export async function fetchRelatedBooksForReader(
  bookId: number,
  primaryGenreSlug: string | null | undefined,
  countryCode: string = 'US'
): Promise<Array<{ id: number; title: string; author: string }>> {
  const resolvedSlug = primaryGenreSlug && getGenreHubBySlug(primaryGenreSlug)
    ? primaryGenreSlug
    : 'classics';
  const candidates = await fetchGenreHubBooks(resolvedSlug, countryCode);
  return candidates
    .filter((book) => book.id !== bookId)
    .slice(0, SSR_RELATED_READER_LIMIT)
    .map((book) => ({
      id: book.id,
      title: book.title,
      author: book.authors?.[0]?.name || 'Public Domain Classic',
    }));
}

function getCuratedTaxonomyFallback(kind: TaxonomyKind): CatalogTaxonomyItem[] {
  if (kind === 'category') return [...CURATED_CATEGORY_TAXONOMIES];
  if (kind === 'reading_list') return [...CURATED_READING_LIST_TAXONOMIES];
  if (kind === 'author') return [...CURATED_AUTHOR_TAXONOMIES];
  return [];
}

async function queryCatalogTaxonomiesByKindRaw(
  kind: TaxonomyKind
): Promise<CatalogTaxonomyItem[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('catalog_taxonomies')
    .select('kind, slug, raw_value, label, book_count, us_book_count, birth_year, death_year')
    .eq('kind', kind)
    .order('book_count', { ascending: false })
    .order('label', { ascending: true })
    .limit(500)
    .abortSignal(AbortSignal.timeout(4000));

  if (error) {
    throw new Error(error.message || `Failed to load catalog taxonomies (${kind}).`);
  }

  return Array.isArray(data) ? data : [];
}

const fetchCachedCatalogTaxonomiesByKind = createOptionalDataCache(
  queryCatalogTaxonomiesByKindRaw,
  ['bookarium-ssr-taxonomies-v1'],
  { revalidate: 86400, tags: ['catalog', 'taxonomies'] }
);

/**
 * Fetches pre-aggregated taxonomy rows (`category`, `reading_list`, `author`, `genre`, `language`, `era`, `corpus`) from `public.catalog_taxonomies`
 * via 24h Data Cache (`tags: ['catalog', 'taxonomies']`) and `5m` isolate LRU, falling back cleanly to static curated constants in Mode 0 or empty databases.
 */
export const fetchCatalogTaxonomiesByKind = cache(
  async (kind: TaxonomyKind): Promise<CatalogTaxonomyItem[]> => {
    if (isSupabaseConfigured()) {
      const cached = catalogTaxonomiesLruCache.get(kind);
      if (cached && cached.rows.length > 0) {
        return cached.rows;
      }
      try {
        const rows = await coalesceInFlight(inFlightTaxonomyQueries, kind, async () => {
          const fetched = await fetchCachedCatalogTaxonomiesByKind(kind);
          if (fetched.length > 0) {
            catalogTaxonomiesLruCache.set(kind, {
              rows: fetched,
              expiresAt: Date.now() + SSR_TAXONOMY_CACHE_TTL_MS,
            });
          }
          return fetched;
        });
        if (rows.length > 0) {
          return rows;
        }
      } catch (err) {
        if (isTransientBuildExportError(err)) throw err;
        // Fall back to deterministic Mode-0 curated allowlist below
      }
    }
    return getCuratedTaxonomyFallback(kind);
  }
);

/**
 * Resolves a `/collections/[slug]` hub item against pre-aggregated Reading Lists & Categories
 * (`null` when nonexistent so invalid slugs emit `404` before DB book queries).
 */
export const resolveCollectionTaxonomyBySlug = cache(
  async (slug?: string | null): Promise<CatalogTaxonomyItem | null> => {
    if (!slug || typeof slug !== 'string') return null;
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;

    const [readingLists, categories] = await Promise.all([
      fetchCatalogTaxonomiesByKind('reading_list'),
      fetchCatalogTaxonomiesByKind('category'),
    ]);
    return (
      readingLists.find((item) => item.slug.toLowerCase() === normalized) ??
      categories.find((item) => item.slug.toLowerCase() === normalized) ??
      null
    );
  }
);

/**
 * Resolves a verified `/authors/[slug]` taxonomy item (`>= 3` readable books).
 */
export const resolveAuthorTaxonomyBySlug = cache(
  async (slug?: string | null): Promise<CatalogTaxonomyItem | null> => {
    if (!slug || typeof slug !== 'string') return null;
    const normalized = slug.trim().toLowerCase();
    if (!normalized) return null;

    const authors = await fetchCatalogTaxonomiesByKind('author');
    return authors.find((item) => item.slug.toLowerCase() === normalized) ?? null;
  }
);

async function queryCollectionHubBooksRaw(
  rawValue: string,
  jurisdictionRule: JurisdictionRule,
  page: number = 1
): Promise<CatalogMetadataRow[]> {
  if (!rawValue) return [];
  const supabase = createClient();
  const currentYear = new Date().getFullYear();
  const pMaxDeathYear =
    jurisdictionRule !== 'US_PUBLIC_DOMAIN'
      ? currentYear - getJurisdictionTermYears(jurisdictionRule) - 1
      : null;
  const runFallbackQuery = () => {
    const baseQuery = supabase
      .from('books')
      .select(CATALOG_METADATA_COLUMNS)
      .eq('copyright', false)
      .neq('content_format', 'none')
      .overlaps('bookshelves', [rawValue]);

    const filteredQuery = applyNonUsJurisdictionFilter(baseQuery, jurisdictionRule, currentYear);

    const ordered = filteredQuery.order('download_count', { ascending: false });
    const paged =
      page > 1
        ? ordered.range((page - 1) * SSR_HUB_BOOK_LIMIT, page * SSR_HUB_BOOK_LIMIT - 1)
        : ordered.limit(SSR_HUB_BOOK_LIMIT);

    return paged.abortSignal(AbortSignal.timeout(4000));
  };

  return queryFacetHubBooksWithFallback(
    supabase,
    {
      p_languages: null,
      p_bookshelves: [rawValue],
      p_max_death_year: pMaxDeathYear,
      p_min_death_year: null,
      p_max_birth_year: null,
      p_content_formats: null,
      p_sort: 'popular',
      p_limit: SSR_HUB_BOOK_LIMIT,
      p_offset: Math.max(0, (page - 1) * SSR_HUB_BOOK_LIMIT),
      p_include_total: false,
    },
    runFallbackQuery,
    `Failed to load collection hub books (${rawValue}).`
  );
}

const fetchCachedCollectionHubRows = createOptionalDataCache(
  queryCollectionHubBooksRaw,
  ['bookarium-ssr-collection-hub-v1'],
  { revalidate: 86400, tags: ['catalog', 'seo-collections'] }
);

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked public-domain titles matching an exact PG Reading List or Category (`/collections/[slug]`).
 */
export async function fetchCollectionHubBooks(
  rawValue: string,
  countryCode: string = 'US',
  page: number = 1
): Promise<CatalogBook[]> {
  const cleanedRaw = rawValue.trim();
  if (!cleanedRaw || !Number.isInteger(page) || page < 1 || page > MAX_HUB_PAGE) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedCollectionHubRows(cleanedRaw, rule, page);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry)
      );
      if (filtered.length > 0 || page > 1) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      if (page > 1) return [];
    }
  }

  if (page > 1) return [];
  const lowerRaw = cleanedRaw.toLowerCase();
  const normalizedTarget = lowerRaw.replace(/^category:\s*/i, '');
  const curated = getCuratedHeroCatalogBooks(normalizedCountry).filter((book) =>
    [...(book.bookshelves || []), ...(book.subjects || [])].some((shelf) => {
      const s = shelf.trim().toLowerCase();
      const clean = s.replace(/^category:\s*/i, '');
      return (
        s === lowerRaw ||
        clean === normalizedTarget ||
        (normalizedTarget.length >= 4 && clean.includes(normalizedTarget))
      );
    })
  );
  return sortByPopularityAndId(curated);
}

async function queryAuthorHubBooksRaw(
  authorSlug: string,
  authorSearchTerms: string,
  jurisdictionRule: JurisdictionRule
): Promise<CatalogMetadataRow[]> {
  if (!authorSlug || !authorSearchTerms) return [];
  const supabase = createClient();
  const baseQuery = supabase
    .from('books')
    .select(CATALOG_METADATA_COLUMNS)
    .eq('copyright', false)
    .neq('content_format', 'none')
    .textSearch('search_vector', authorSearchTerms, {
      type: 'plain',
      config: 'english',
    });

  const filteredQuery = applyNonUsJurisdictionFilter(
    baseQuery,
    jurisdictionRule,
    new Date().getFullYear()
  );

  const { data, error } = await filteredQuery
    .order('download_count', { ascending: false })
    .limit(SSR_HUB_BOOK_LIMIT * 2)
    .abortSignal(AbortSignal.timeout(4000));

  if (error) {
    throw new Error(error.message || `Failed to load author hub books (${authorSlug}).`);
  }
  return (data || []) as CatalogMetadataRow[];
}

const fetchCachedAuthorHubRows = createOptionalDataCache(
  queryAuthorHubBooksRaw,
  ['bookarium-ssr-author-hub-v1'],
  { revalidate: 86400, tags: ['catalog', 'seo-authors'] }
);

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked works authored by a verified contributor (`/authors/[slug]`),
 * hitting `idx_books_search_vector` (`authors` tokens) followed by exact JS author-slug matching.
 */
export async function fetchAuthorHubBooks(
  authorSlug: string,
  authorDisplayName: string,
  countryCode: string = 'US'
): Promise<CatalogBook[]> {
  const cleanedSlug = authorSlug.trim().toLowerCase();
  const searchQuery = buildAuthorSearchQuery(authorDisplayName);
  if (!cleanedSlug || !searchQuery) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedAuthorHubRows(cleanedSlug, searchQuery, rule);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry).filter((book) =>
          book.authors.some((author) => normalizeAuthorSlug(author.name) === cleanedSlug)
        )
      ).slice(0, SSR_HUB_BOOK_LIMIT);

      if (filtered.length > 0) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      // Fall through safely to curated public-domain works below
    }
  }

  return sortByPopularityAndId(
    getCuratedHeroCatalogBooks(normalizedCountry).filter((book) =>
      book.authors.some((author) => normalizeAuthorSlug(author.name) === cleanedSlug)
    )
  ).slice(0, SSR_HUB_BOOK_LIMIT);
}

async function queryEraHubBooksRaw(
  slug: string,
  jurisdictionRule: JurisdictionRule
): Promise<CatalogMetadataRow[]> {
  const hub = getEraHubBySlug(slug);
  if (!hub) return [];
  const supabase = createClient();
  const baseQuery = supabase
    .from('books')
    .select(CATALOG_METADATA_COLUMNS)
    .eq('copyright', false)
    .neq('content_format', 'none')
    .lte('min_author_birth_year', hub.endYear)
    .gte('max_author_death_year', hub.startYear);

  const filteredQuery = applyNonUsJurisdictionFilter(
    baseQuery,
    jurisdictionRule,
    new Date().getFullYear()
  );

  const { data, error } = await filteredQuery
    .order('download_count', { ascending: false })
    .limit(SSR_HUB_BOOK_LIMIT)
    .abortSignal(AbortSignal.timeout(4000));

  if (error) {
    throw new Error(error.message || `Failed to load era hub books (${slug}).`);
  }
  return (data || []) as CatalogMetadataRow[];
}

const fetchCachedEraHubRows = createOptionalDataCache(
  queryEraHubBooksRaw,
  ['bookarium-ssr-era-hub-v1'],
  { revalidate: 86400, tags: ['catalog', 'seo-eras'] }
);

function doesAuthorMatchEra(
  author: { birth_year?: number | null; death_year?: number | null },
  startYear: number,
  endYear: number
): boolean {
  const birth = author.birth_year;
  const death = author.death_year;
  if (typeof birth === 'number' && typeof death === 'number') {
    return birth <= endYear && death >= startYear;
  }
  if (typeof death === 'number') {
    return death >= startYear && death <= endYear;
  }
  if (typeof birth === 'number') {
    return birth >= startYear && birth <= endYear;
  }
  return false;
}

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked public-domain works matching one of the 6 curated literary eras (`/eras/[slug]`).
 */
export async function fetchEraHubBooks(
  slug: string,
  countryCode: string = 'US'
): Promise<CatalogBook[]> {
  const hub = getEraHubBySlug(slug);
  if (!hub) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedEraHubRows(hub.slug, rule);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry)
      );
      if (filtered.length > 0) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      // Fall through safely to curated matches below
    }
  }

  return sortByPopularityAndId(
    getCuratedHeroCatalogBooks(normalizedCountry).filter((book) =>
      book.authors.some((author) => doesAuthorMatchEra(author, hub.startYear, hub.endYear))
    )
  ).slice(0, SSR_HUB_BOOK_LIMIT);
}

async function queryPopularBooksRaw(
  jurisdictionRule: JurisdictionRule,
  page: number = 1
): Promise<CatalogMetadataRow[]> {
  const supabase = createClient();
  const baseQuery = supabase
    .from('books')
    .select(CATALOG_METADATA_COLUMNS)
    .eq('copyright', false)
    .neq('content_format', 'none');

  const filteredQuery = applyNonUsJurisdictionFilter(
    baseQuery,
    jurisdictionRule,
    new Date().getFullYear()
  );

  const ordered = filteredQuery.order('download_count', { ascending: false });
  const paged =
    page > 1
      ? ordered.range((page - 1) * SSR_HUB_BOOK_LIMIT, page * SSR_HUB_BOOK_LIMIT - 1)
      : ordered.limit(SSR_HUB_BOOK_LIMIT);

  const { data, error } = await paged.abortSignal(AbortSignal.timeout(4000));
  if (error) {
    throw new Error(error.message || 'Failed to load popular public-domain books.');
  }
  return (data || []) as CatalogMetadataRow[];
}

const fetchCachedPopularBooksRows = createOptionalDataCache(
  queryPopularBooksRaw,
  ['bookarium-ssr-popular-hub-v1'],
  { revalidate: 86400, tags: ['catalog', 'seo-popular'] }
);

/**
 * Loads up to `SSR_HUB_BOOK_LIMIT` (`24`) popularity-ranked public-domain titles per bounded page (`1..MAX_HUB_PAGE`)
 * for `/popular` and `/popular/page/[page]` hitting `idx_books_readable_download_count`.
 */
export async function fetchPopularBooks(
  countryCode: string = 'US',
  page: number = 1
): Promise<CatalogBook[]> {
  if (!Number.isInteger(page) || page < 1 || page > MAX_HUB_PAGE) return [];

  const normalizedCountry = normalizeCountryCode(countryCode);
  const rule = getJurisdictionRule(normalizedCountry);

  if (isSupabaseConfigured()) {
    try {
      const rawRows = await fetchCachedPopularBooksRows(rule, page);
      const filtered = sortByPopularityAndId(
        mapAndFilterRowsForJurisdiction(rawRows, normalizedCountry)
      );
      if (filtered.length > 0 || page > 1) {
        return filtered;
      }
    } catch (err) {
      if (isTransientBuildExportError(err)) throw err;
      if (page > 1) return [];
    }
  }

  if (page > 1) return [];
  return sortByPopularityAndId(getCuratedHeroCatalogBooks(normalizedCountry)).slice(
    0,
    SSR_HUB_BOOK_LIMIT
  );
}
