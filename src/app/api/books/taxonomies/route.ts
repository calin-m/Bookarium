/**
 * @module src/app/api/books/taxonomies/route
 * @scope Read-only Edge/serverless gateway serving weekly pre-aggregated Main Categories, Curated Reading Lists, and Top Authors from `public.catalog_taxonomies`.
 * @invariant Enforce strict query allowlisting (`kind`: `'category' | 'reading_list' | 'author'`), `booksApiRateLimiter`, and `Cross-Origin-Resource-Policy: same-origin` across all responses; return `HTTP 503` with `Cache-Control: no-store, max-age=0` on live Supabase errors while returning curated fallbacks untagged with `no-store, max-age=0` only when Supabase is unconfigured.
 * @rationale Serving pre-aggregated taxonomies via a dedicated cookie-free endpoint keeps Catalog filter drawers synchronized 1:1 with `public.books` without runtime `GROUP BY` full-table scans on 78k+ rows.
 * @adr ADR-022, ADR-080, ADR-091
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
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import type {
  CatalogTaxonomiesResponse,
  CatalogTaxonomyItem,
  TaxonomyKind,
} from '@/types/catalog.types';

const ALLOWED_TAXONOMY_QUERY_KEYS = new Set(['kind']);
const VALID_KINDS = new Set<TaxonomyKind>(['category', 'reading_list', 'author']);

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

  try {
    const supabase = createClient();
    let query = supabase
      .from('catalog_taxonomies')
      .select('kind, slug, raw_value, label, book_count, us_book_count, birth_year, death_year')
      .order('book_count', { ascending: false })
      .order('label', { ascending: true });

    if (kindFilter) {
      query = query.eq('kind', kindFilter);
    }

    const { data, error } = await query.limit(1000).abortSignal(AbortSignal.timeout(4000));
    if (error) {
      throw new Error(error.message || 'Failed to load catalog taxonomies.');
    }

    const rows = Array.isArray(data) ? (data as unknown as CatalogTaxonomyItem[]) : [];
    if (rows.length === 0) {
      return NextResponse.json(buildFallbackPayload(kindFilter), {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
          ...buildApiSecurityHeaders('same-origin'),
        },
      });
    }

    const payload: CatalogTaxonomiesResponse = {
      categories: rows.filter((row) => row.kind === 'category'),
      readingLists: rows.filter((row) => row.kind === 'reading_list'),
      authors: rows.filter((row) => row.kind === 'author'),
      source: 'supabase',
    };

    return NextResponse.json(payload, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
        Vary: 'Accept-Encoding',
        'Vercel-Cache-Tag': 'catalog',
        ...buildApiSecurityHeaders('same-origin'),
      },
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
