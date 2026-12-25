/**
 * @module src/app/api/books/taxonomies/route
 * @scope Read-only Edge/serverless gateway serving weekly pre-aggregated Main Categories, Curated Reading Lists, and Top Authors from `public.catalog_taxonomies`.
 * @invariant Enforce strict query allowlisting (`kind`: `'category' | 'reading_list' | 'author'`), `booksApiRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses; shield `public.catalog_taxonomies` with a 5-minute L4 `BoundedLruCache` (`__bookariumTaxonomiesCache`, max `8` entries) and `coalesceInFlightWithLeader` cold-miss coalescing (caching strictly non-empty live Supabase responses); return `HTTP 503` with `Cache-Control: no-store, max-age=0` on live Supabase errors while returning curated fallbacks untagged with `no-store, max-age=0` only when Supabase is unconfigured or empty.
 * @rationale Serving pre-aggregated taxonomies via a dedicated cookie-free endpoint keeps Catalog filter drawers synchronized 1:1 with `public.books` without runtime `GROUP BY` full-table scans on 78k+ rows.
 * @adr ADR-022, ADR-080, ADR-091, ADR-093
 */

import { NextRequest, NextResponse } from 'next/server';
import { booksApiRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';
import { BoundedLruCache, coalesceInFlightWithLeader } from '@/lib/bounded-lru';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  CatalogTaxonomiesResponse,
  CatalogTaxonomyItem,
  TaxonomyKind,
} from '@/types/catalog.types';

const ALLOWED_TAXONOMY_QUERY_KEYS = new Set(['kind']);
const VALID_KINDS = new Set<TaxonomyKind>(['category', 'reading_list', 'author']);
const TAXONOMIES_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_TAXONOMIES_CACHE_ENTRIES = 8;

interface TaxonomiesCacheEntry {
  payload: CatalogTaxonomiesResponse;
  expiresAt: number;
}

const taxonomiesCache = new BoundedLruCache<string, TaxonomiesCacheEntry>({
  maxEntries: MAX_TAXONOMIES_CACHE_ENTRIES,
  globalKey: '__bookariumTaxonomiesCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const inFlightTaxonomiesQueries = new Map<string, Promise<CatalogTaxonomiesResponse | null>>();

export const maxDuration = 15;

function buildFallbackPayload(kindFilter: TaxonomyKind | null): CatalogTaxonomiesResponse {
  return {
    categories:
      !kindFilter || kindFilter === 'category' ? [...CURATED_CATEGORY_TAXONOMIES] : [],
    readingLists:
      !kindFilter || kindFilter === 'reading_list' ? [...CURATED_READING_LIST_TAXONOMIES] : [],
    authors: !kindFilter || kindFilter === 'author' ? [...CURATED_AUTHOR_TAXONOMIES] : [],
    source: 'cache',
  };
}

export async function GET(request: NextRequest) {
  const clientIp = getRateLimitClientKey(request);
  const rateLimit = booksApiRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many requests. Please slow down and try again.',
      {
        categories: [],
        readingLists: [],
        authors: [],
        source: 'supabase',
      }
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_TAXONOMY_QUERY_KEYS)) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400, {
      categories: [],
      readingLists: [],
      authors: [],
      source: 'supabase',
    });
  }

  const rawKind = searchParams.get('kind')?.trim().toLowerCase() || '';
  if (rawKind && !VALID_KINDS.has(rawKind as TaxonomyKind)) {
    return createNoStoreErrorResponse('Invalid taxonomy kind filter.', 400, {
      categories: [],
      readingLists: [],
      authors: [],
      source: 'supabase',
    });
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
    'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
    Vary: 'Accept-Encoding',
    'Vercel-Cache-Tag': 'catalog',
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

          const page = Array.isArray(data) ? (data as unknown as CatalogTaxonomyItem[]) : [];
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
  } catch {
    return createNoStoreErrorResponse(
      'Taxonomy catalog database temporarily unavailable.',
      503,
      {
        categories: [],
        readingLists: [],
        authors: [],
        source: 'supabase',
      }
    );
  }
}
