/**
 * @module src/app/api/books/taxonomies/route
 * @scope Read-only Edge/serverless gateway serving weekly pre-aggregated Main Categories, Curated Reading Lists, Top Authors, and fixed Genre/Language/Era hub counts from `public.catalog_taxonomies`, plus on-demand single-row full-corpus author stats (`?author_slug=<slug>`), collection stats (`?collection_kind=<category|reading_list>&collection_slug=<slug>`), and global archive observatory stats (`?corpus_stats=1`).
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), strict query allowlisting and mutual exclusivity (`kind`: `'category' | 'reading_list' | 'author' | 'genre' | 'language' | 'era' | 'corpus'`, `author_slug` matching `/^[a-z0-9-]{1,80}$/`, paired `collection_kind` `'category' | 'reading_list'` + `collection_slug` matching `/^[a-z0-9-]{1,80}$/`, or `corpus_stats=1`), `catalogTaxonomiesRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses; keep standard directory projections excluding `stats` so payloads stay `< 150 KB`; shield `public.catalog_taxonomies` with separate 5-minute L4 `BoundedLruCache` instances (`__bookariumTaxonomiesCache` max `8`, `__bookariumAuthorStatsCache` max `64`, `__bookariumCollectionStatsCache` max `64`, and `__bookariumCorpusStatsCache` max `1`, isolating nonexistent slugs in `60s` `256`-entry negative-hit caches `__bookariumAuthorStatsNegativeCache` / `__bookariumCollectionStatsNegativeCache` so misses never evict hot entries) and `coalesceInFlightWithLeader` cold-miss coalescing (caching strictly non-empty live Supabase responses); serve populated live responses with `Cache-Control: public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000`, `Vercel-CDN-Cache-Control: public, s-maxage=604800, stale-while-revalidate=2592000`, `Vary: Accept-Encoding`, and `Vercel-Cache-Tag: catalog,taxonomies` (while pending `rowExists && stats === null` rows stay `max-age=60, s-maxage=300`); return `HTTP 503` with `Cache-Control: no-store, max-age=0` on live Supabase errors while returning curated/null fallbacks untagged with `no-store, max-age=0` only when Supabase is unconfigured or empty.
 * @rationale Serving pre-aggregated taxonomies and single-row statistics via a dedicated cookie-free endpoint keeps Catalog filter drawers and `/compendium` views synchronized 1:1 with `public.books` without runtime `GROUP BY` full-table scans on 78k+ rows.
 * @adr ADR-022, ADR-080, ADR-091, ADR-093
 */

import { NextRequest, NextResponse } from 'next/server';
import { catalogTaxonomiesRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardScraperBotRequest,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';
import { BoundedLruCache, coalesceInFlightWithLeader } from '@/lib/bounded-lru';
import { reportServerError } from '@/lib/server-error-reporter';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  AuthorFullStats,
  AuthorStatsResponse,
  CatalogTaxonomiesResponse,
  CatalogTaxonomyItem,
  CollectionFullStats,
  CollectionStatsResponse,
  CorpusFullStats,
  CorpusStatsResponse,
  TaxonomyKind,
} from '@/types/catalog.types';

const ALLOWED_TAXONOMY_QUERY_KEYS = new Set([
  'kind',
  'author_slug',
  'collection_kind',
  'collection_slug',
  'corpus_stats',
]);
const VALID_KINDS = new Set<TaxonomyKind>([
  'category',
  'reading_list',
  'author',
  'genre',
  'language',
  'era',
  'corpus',
]);
const VALID_COLLECTION_KINDS = new Set<'category' | 'reading_list'>(['category', 'reading_list']);
const AUTHOR_SLUG_PATTERN = /^[a-z0-9-]{1,80}$/;
const TAXONOMIES_CACHE_TTL_MS = 5 * 60 * 1000;
const NEGATIVE_STATS_CACHE_TTL_MS = 60_000;
const MAX_TAXONOMIES_CACHE_ENTRIES = 8;
const MAX_AUTHOR_STATS_CACHE_ENTRIES = 64;
const MAX_COLLECTION_STATS_CACHE_ENTRIES = 64;
const MAX_NEGATIVE_STATS_CACHE_ENTRIES = 256;
const MAX_CORPUS_STATS_CACHE_ENTRIES = 1;

const POPULATED_CACHE_HEADERS = {
  'Cache-Control': 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000',
  'Vercel-CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=2592000',
  Vary: 'Accept-Encoding',
  'Vercel-Cache-Tag': 'catalog,taxonomies',
} as const;

const PENDING_STATS_CACHE_CONTROL =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=3600';

interface TaxonomiesCacheEntry {
  payload: CatalogTaxonomiesResponse;
  expiresAt: number;
}

interface AuthorStatsCacheEntry {
  payload: AuthorStatsResponse;
  rowExists: boolean;
  expiresAt: number;
}

interface CollectionStatsCacheEntry {
  payload: CollectionStatsResponse;
  rowExists: boolean;
  expiresAt: number;
}

interface CorpusStatsCacheEntry {
  payload: CorpusStatsResponse;
  rowExists: boolean;
  expiresAt: number;
}

const taxonomiesCache = new BoundedLruCache<string, TaxonomiesCacheEntry>({
  maxEntries: MAX_TAXONOMIES_CACHE_ENTRIES,
  globalKey: '__bookariumTaxonomiesCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const authorStatsCache = new BoundedLruCache<string, AuthorStatsCacheEntry>({
  maxEntries: MAX_AUTHOR_STATS_CACHE_ENTRIES,
  globalKey: '__bookariumAuthorStatsCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const collectionStatsCache = new BoundedLruCache<string, CollectionStatsCacheEntry>({
  maxEntries: MAX_COLLECTION_STATS_CACHE_ENTRIES,
  globalKey: '__bookariumCollectionStatsCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const corpusStatsCache = new BoundedLruCache<string, CorpusStatsCacheEntry>({
  maxEntries: MAX_CORPUS_STATS_CACHE_ENTRIES,
  globalKey: '__bookariumCorpusStatsCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const authorStatsNegativeCache = new BoundedLruCache<string, { expiresAt: number }>({
  maxEntries: MAX_NEGATIVE_STATS_CACHE_ENTRIES,
  globalKey: '__bookariumAuthorStatsNegativeCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const collectionStatsNegativeCache = new BoundedLruCache<string, { expiresAt: number }>({
  maxEntries: MAX_NEGATIVE_STATS_CACHE_ENTRIES,
  globalKey: '__bookariumCollectionStatsNegativeCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const inFlightTaxonomiesQueries = new Map<string, Promise<CatalogTaxonomiesResponse | null>>();
const inFlightAuthorStatsQueries = new Map<
  string,
  Promise<{ payload: AuthorStatsResponse; rowExists: boolean }>
>();
const inFlightCollectionStatsQueries = new Map<
  string,
  Promise<{ payload: CollectionStatsResponse; rowExists: boolean }>
>();
const inFlightCorpusStatsQueries = new Map<
  string,
  Promise<{ payload: CorpusStatsResponse; rowExists: boolean }>
>();

function buildStatsResponseHeaders(isPendingRollup: boolean) {
  if (isPendingRollup) {
    return {
      'Cache-Control': PENDING_STATS_CACHE_CONTROL,
      Vary: 'Accept-Encoding',
      'Vercel-Cache-Tag': 'catalog,taxonomies',
      ...buildApiSecurityHeaders('same-origin'),
    };
  }
  return {
    ...POPULATED_CACHE_HEADERS,
    ...buildApiSecurityHeaders('same-origin'),
  };
}

export const maxDuration = 15;

function buildEmptyTaxonomiesPayload(source: 'supabase' | 'cache' = 'supabase') {
  return {
    categories: [] as CatalogTaxonomyItem[],
    readingLists: [] as CatalogTaxonomyItem[],
    authors: [] as CatalogTaxonomyItem[],
    genres: [] as CatalogTaxonomyItem[],
    languages: [] as CatalogTaxonomyItem[],
    eras: [] as CatalogTaxonomyItem[],
    source,
  };
}

function buildFallbackPayload(kindFilter: TaxonomyKind | null): CatalogTaxonomiesResponse {
  return {
    categories:
      !kindFilter || kindFilter === 'category' ? [...CURATED_CATEGORY_TAXONOMIES] : [],
    readingLists:
      !kindFilter || kindFilter === 'reading_list' ? [...CURATED_READING_LIST_TAXONOMIES] : [],
    authors: !kindFilter || kindFilter === 'author' ? [...CURATED_AUTHOR_TAXONOMIES] : [],
    genres: [],
    languages: [],
    eras: [],
    source: 'cache',
  };
}

export async function GET(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = catalogTaxonomiesRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many requests. Please slow down and try again.',
      buildEmptyTaxonomiesPayload('supabase')
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_TAXONOMY_QUERY_KEYS)) {
    return createNoStoreErrorResponse(
      'Unsupported or disallowed query parameter.',
      400,
      buildEmptyTaxonomiesPayload('supabase')
    );
  }

  const rawKind = searchParams.get('kind')?.trim().toLowerCase() || '';
  const rawAuthorSlug = searchParams.get('author_slug')?.trim().toLowerCase() || '';
  const rawCollectionKind = searchParams.get('collection_kind')?.trim().toLowerCase() || '';
  const rawCollectionSlug = searchParams.get('collection_slug')?.trim().toLowerCase() || '';
  const rawCorpusStats = searchParams.get('corpus_stats')?.trim() || '';
  const hasCollectionParams = Boolean(rawCollectionKind || rawCollectionSlug);
  const hasCorpusStatsParam = searchParams.has('corpus_stats');

  const activeModes =
    (rawKind ? 1 : 0) +
    (rawAuthorSlug ? 1 : 0) +
    (hasCollectionParams ? 1 : 0) +
    (hasCorpusStatsParam ? 1 : 0);

  if (activeModes > 1) {
    return createNoStoreErrorResponse(
      'Cannot combine kind, author_slug, collection, and corpus_stats parameters.',
      400,
      buildEmptyTaxonomiesPayload('supabase')
    );
  }

  if (hasCorpusStatsParam) {
    if (rawCorpusStats !== '1') {
      return createNoStoreErrorResponse('Invalid corpus_stats parameter.', 400, {
        stats: null,
        source: 'supabase',
      });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json<CorpusStatsResponse>(
        { stats: null, source: 'cache' },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }

    const cachedCorpus = corpusStatsCache.get('global');
    if (cachedCorpus) {
      return NextResponse.json(cachedCorpus.payload, {
        status: 200,
        headers: buildStatsResponseHeaders(
          cachedCorpus.rowExists && cachedCorpus.payload.stats === null
        ),
      });
    }

    try {
      const { promise } = coalesceInFlightWithLeader(
        inFlightCorpusStatsQueries,
        'global',
        async (): Promise<{ payload: CorpusStatsResponse; rowExists: boolean }> => {
          const supabase = createClient();
          const { data, error } = await supabase
            .from('catalog_taxonomies')
            .select('slug, stats')
            .eq('kind', 'corpus')
            .eq('slug', 'global')
            .abortSignal(AbortSignal.timeout(3000))
            .maybeSingle();

          if (error) {
            throw new Error(error.message || 'Failed to load corpus statistics.');
          }

          const rowExists = data !== null && data !== undefined;
          const rawStats = (data as { slug?: string; stats?: unknown } | null)?.stats;
          const stats =
            rawStats &&
            typeof rawStats === 'object' &&
            (rawStats as { version?: unknown }).version === 1
              ? (rawStats as CorpusFullStats)
              : null;

          const payload: CorpusStatsResponse = {
            stats,
            source: 'supabase',
          };

          corpusStatsCache.set('global', {
            payload,
            rowExists,
            expiresAt: Date.now() + TAXONOMIES_CACHE_TTL_MS,
          });
          return { payload, rowExists };
        }
      );

      const { payload, rowExists } = await promise;
      return NextResponse.json(payload, {
        status: 200,
        headers: buildStatsResponseHeaders(rowExists && payload.stats === null),
      });
    } catch (err) {
      reportServerError({
        event: 'api.taxonomies_error',
        route: '/api/books/taxonomies',
        method: 'GET',
        reason: 'corpus_stats_failed',
        status: 503,
        error: err,
      });
      return createNoStoreErrorResponse('Corpus statistics temporarily unavailable.', 503, {
        stats: null,
        source: 'supabase',
      });
    }
  }

  if (hasCollectionParams) {
    if (!VALID_COLLECTION_KINDS.has(rawCollectionKind as 'category' | 'reading_list')) {
      return createNoStoreErrorResponse('Invalid collection_kind parameter.', 400, {
        kind: 'category',
        slug: '',
        stats: null,
        source: 'supabase',
      });
    }
    if (!AUTHOR_SLUG_PATTERN.test(rawCollectionSlug)) {
      return createNoStoreErrorResponse('Invalid collection_slug parameter.', 400, {
        kind: rawCollectionKind as 'category' | 'reading_list',
        slug: '',
        stats: null,
        source: 'supabase',
      });
    }
    const collectionKind = rawCollectionKind as 'category' | 'reading_list';

    if (!isSupabaseConfigured()) {
      return NextResponse.json<CollectionStatsResponse>(
        { kind: collectionKind, slug: rawCollectionSlug, stats: null, source: 'cache' },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }

    const colCacheKey = `${collectionKind}:${rawCollectionSlug}`;
    const cachedColStats = collectionStatsCache.get(colCacheKey);
    if (cachedColStats) {
      return NextResponse.json(cachedColStats.payload, {
        status: 200,
        headers: buildStatsResponseHeaders(
          cachedColStats.rowExists && cachedColStats.payload.stats === null
        ),
      });
    }

    if (collectionStatsNegativeCache.get(colCacheKey)) {
      return NextResponse.json<CollectionStatsResponse>(
        { kind: collectionKind, slug: rawCollectionSlug, stats: null, source: 'supabase' },
        { status: 200, headers: buildStatsResponseHeaders(false) }
      );
    }

    try {
      const { promise } = coalesceInFlightWithLeader(
        inFlightCollectionStatsQueries,
        colCacheKey,
        async (): Promise<{ payload: CollectionStatsResponse; rowExists: boolean }> => {
          const supabase = createClient();
          const { data, error } = await supabase
            .from('catalog_taxonomies')
            .select('slug, stats')
            .eq('kind', collectionKind)
            .eq('slug', rawCollectionSlug)
            .abortSignal(AbortSignal.timeout(3000))
            .maybeSingle();

          if (error) {
            throw new Error(error.message || 'Failed to load collection statistics.');
          }

          const rowExists = data !== null && data !== undefined;
          const rawStats = (data as { slug?: string; stats?: unknown } | null)?.stats;
          const stats =
            rawStats &&
            typeof rawStats === 'object' &&
            (rawStats as { version?: unknown }).version === 1
              ? (rawStats as CollectionFullStats)
              : null;

          const payload: CollectionStatsResponse = {
            kind: collectionKind,
            slug: rawCollectionSlug,
            stats,
            source: 'supabase',
          };

          if (rowExists) {
            collectionStatsCache.set(colCacheKey, {
              payload,
              rowExists,
              expiresAt: Date.now() + TAXONOMIES_CACHE_TTL_MS,
            });
          } else {
            collectionStatsNegativeCache.set(colCacheKey, {
              expiresAt: Date.now() + NEGATIVE_STATS_CACHE_TTL_MS,
            });
          }
          return { payload, rowExists };
        }
      );

      const { payload, rowExists } = await promise;
      return NextResponse.json(payload, {
        status: 200,
        headers: buildStatsResponseHeaders(rowExists && payload.stats === null),
      });
    } catch (err) {
      reportServerError({
        event: 'api.taxonomies_error',
        route: '/api/books/taxonomies',
        method: 'GET',
        reason: 'collection_stats_failed',
        status: 503,
        error: err,
      });
      return createNoStoreErrorResponse('Collection statistics temporarily unavailable.', 503, {
        kind: collectionKind,
        slug: rawCollectionSlug,
        stats: null,
        source: 'supabase',
      });
    }
  }

  if (rawAuthorSlug) {
    if (!AUTHOR_SLUG_PATTERN.test(rawAuthorSlug)) {
      return createNoStoreErrorResponse('Invalid author_slug parameter.', 400, {
        slug: '',
        stats: null,
        source: 'supabase',
      });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json<AuthorStatsResponse>(
        { slug: rawAuthorSlug, stats: null, source: 'cache' },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, max-age=0',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }

    const cachedStats = authorStatsCache.get(rawAuthorSlug);
    if (cachedStats) {
      return NextResponse.json(cachedStats.payload, {
        status: 200,
        headers: buildStatsResponseHeaders(cachedStats.rowExists && cachedStats.payload.stats === null),
      });
    }

    if (authorStatsNegativeCache.get(rawAuthorSlug)) {
      return NextResponse.json<AuthorStatsResponse>(
        { slug: rawAuthorSlug, stats: null, source: 'supabase' },
        { status: 200, headers: buildStatsResponseHeaders(false) }
      );
    }

    try {
      const { promise } = coalesceInFlightWithLeader(
        inFlightAuthorStatsQueries,
        rawAuthorSlug,
        async (): Promise<{ payload: AuthorStatsResponse; rowExists: boolean }> => {
          const supabase = createClient();
          const { data, error } = await supabase
            .from('catalog_taxonomies')
            .select('slug, stats')
            .eq('kind', 'author')
            .eq('slug', rawAuthorSlug)
            .abortSignal(AbortSignal.timeout(3000))
            .maybeSingle();

          if (error) {
            throw new Error(error.message || 'Failed to load author statistics.');
          }

          const rowExists = data !== null && data !== undefined;
          const rawStats = (data as { slug?: string; stats?: unknown } | null)?.stats;
          const stats =
            rawStats && typeof rawStats === 'object' && (rawStats as { version?: unknown }).version === 1
              ? (rawStats as AuthorFullStats)
              : null;

          const payload: AuthorStatsResponse = {
            slug: rawAuthorSlug,
            stats,
            source: 'supabase',
          };

          if (rowExists) {
            authorStatsCache.set(rawAuthorSlug, {
              payload,
              rowExists,
              expiresAt: Date.now() + TAXONOMIES_CACHE_TTL_MS,
            });
          } else {
            authorStatsNegativeCache.set(rawAuthorSlug, {
              expiresAt: Date.now() + NEGATIVE_STATS_CACHE_TTL_MS,
            });
          }
          return { payload, rowExists };
        }
      );

      const { payload, rowExists } = await promise;
      return NextResponse.json(payload, {
        status: 200,
        headers: buildStatsResponseHeaders(rowExists && payload.stats === null),
      });
    } catch (err) {
      reportServerError({
        event: 'api.taxonomies_error',
        route: '/api/books/taxonomies',
        method: 'GET',
        reason: 'author_stats_failed',
        status: 503,
        error: err,
      });
      return createNoStoreErrorResponse('Author statistics temporarily unavailable.', 503, {
        slug: rawAuthorSlug,
        stats: null,
        source: 'supabase',
      });
    }
  }

  if (rawKind && !VALID_KINDS.has(rawKind as TaxonomyKind)) {
    return createNoStoreErrorResponse(
      'Invalid taxonomy kind filter.',
      400,
      buildEmptyTaxonomiesPayload('supabase')
    );
  }
  const kindFilter = (rawKind || null) as TaxonomyKind | null;

  if (!isSupabaseConfigured()) {
    return NextResponse.json(buildFallbackPayload(kindFilter), {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        ...buildApiSecurityHeaders('same-origin'),
      },
    });
  }

  const cacheKey = kindFilter ?? 'all';
  const liveResponseHeaders = {
    ...POPULATED_CACHE_HEADERS,
    ...buildApiSecurityHeaders('same-origin'),
  };

  const cachedEntry = taxonomiesCache.get(cacheKey);
  if (cachedEntry) {
    return NextResponse.json(cachedEntry.payload, {
      status: 200,
      headers: liveResponseHeaders,
    });
  }

  try {
    const { promise } = coalesceInFlightWithLeader(
      inFlightTaxonomiesQueries,
      cacheKey,
      async (): Promise<CatalogTaxonomiesResponse | null> => {
        const supabase = createClient();
        const PAGE_SIZE = 1000;
        const MAX_ROWS = 2000;
        const timeoutSignal = AbortSignal.timeout(4000);
        const rows: CatalogTaxonomyItem[] = [];

        for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
          let query = supabase
            .from('catalog_taxonomies')
            .select('kind, slug, raw_value, label, book_count, us_book_count, birth_year, death_year')
            .order('book_count', { ascending: false })
            .order('label', { ascending: true });

          if (kindFilter) {
            query = query.eq('kind', kindFilter);
          }

          const isPaginated = typeof (query as { range?: unknown }).range === 'function';
          const scopedQuery = isPaginated
            ? query.range(offset, offset + PAGE_SIZE - 1)
            : query.limit(MAX_ROWS);

          const { data, error } = await scopedQuery.abortSignal(timeoutSignal);
          if (error) {
            throw new Error(error.message || 'Failed to load catalog taxonomies.');
          }

          const page = Array.isArray(data) ? data : [];
          rows.push(...page);
          if (!isPaginated || page.length < PAGE_SIZE) {
            break;
          }
        }
        if (rows.length === 0) {
          return null;
        }

        const nextPayload: CatalogTaxonomiesResponse = {
          categories: rows.filter((row) => row.kind === 'category'),
          readingLists: rows.filter((row) => row.kind === 'reading_list'),
          authors: rows.filter((row) => row.kind === 'author'),
          genres: rows.filter((row) => row.kind === 'genre'),
          languages: rows.filter((row) => row.kind === 'language'),
          eras: rows.filter((row) => row.kind === 'era'),
          source: 'supabase',
        };

        taxonomiesCache.set(cacheKey, {
          payload: nextPayload,
          expiresAt: Date.now() + TAXONOMIES_CACHE_TTL_MS,
        });

        return nextPayload;
      }
    );

    const payload = await promise;
    if (!payload) {
      return NextResponse.json(buildFallbackPayload(kindFilter), {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
          ...buildApiSecurityHeaders('same-origin'),
        },
      });
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: liveResponseHeaders,
    });
  } catch (err) {
    reportServerError({
      event: 'api.taxonomies_error',
      route: '/api/books/taxonomies',
      method: 'GET',
      reason: 'directory_failed',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse(
      'Taxonomy catalog database temporarily unavailable.',
      503,
      buildEmptyTaxonomiesPayload('supabase')
    );
  }
}
