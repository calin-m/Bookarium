/**
 * @module src/app/api/profiles/directory/route
 * @scope Cookie-free, read-only GET route serving the double-opt-in Public Scholar Directory (`get_public_scholar_directory` RPC) capped at 10 Edge-cached pages (`24` scholars/page) with zero free-text search and zero free-text bio on grid cards.
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store`), `ALLOWED_DIRECTORY_QUERY_KEYS = new Set(['page'])` (`400 no-store` on any unknown/search param), integer `page` strictly in `[1, 10]` (`400 no-store` out of range), `profileDirectoryRateLimiter` (`60 req/min/IP` -> `429`), bounded `12`-entry `5m` isolate `BoundedLruCache` (`globalThis.__bookariumScholarDirectoryCache`) + `coalesceInFlight`, Edge headers `s-maxage=600, stale-while-revalidate=3600`, `Vercel-Cache-Tag: scholar-directory`, `Vary: Accept-Encoding`, Mode 0 empty `200 no-store` when Supabase is unconfigured, and fail-closed `503 no-store` on RPC errors logged via `reportServerError`.
 * @rationale Bounding cardinality strictly to 10 global cache keys with zero free-text search prevents abusive query explosions and guarantees near-zero Supabase egress and Vercel invocation usage while honoring ADR-033 double-opt-in scholar privacy.
 * @adr ADR-022, ADR-033, ADR-080, ADR-097
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardScraperBotRequest,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { BoundedLruCache, coalesceInFlight, getAnchoredMap } from '@/lib/bounded-lru';
import { profileDirectoryRateLimiter } from '@/lib/rate-limiter';
import { reportServerError } from '@/lib/server-error-reporter';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export const maxDuration = 10;

const DIRECTORY_PAGE_SIZE = 24;
const DIRECTORY_MAX_PAGES = 10;

const ALLOWED_DIRECTORY_QUERY_KEYS = new Set(['page']);
const DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000;
const DIRECTORY_CACHE_MAX_ENTRIES = 12;

export interface ScholarDirectoryEntry {
  username: string;
  displayName: string;
  bioBookId: number | null;
  bioBookTitle: string | null;
  bioBookAuthor: string | null;
  pinnedAccoladeIds: string[];
  publicShelfCount: number;
  updatedAt: string;
}

export interface ScholarDirectoryResponse {
  scholars: ScholarDirectoryEntry[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
}

interface CachedDirectoryEntry {
  payload: ScholarDirectoryResponse;
  expiresAt: number;
}

const directoryCache = new BoundedLruCache<string, CachedDirectoryEntry>({
  maxEntries: DIRECTORY_CACHE_MAX_ENTRIES,
  globalKey: '__bookariumScholarDirectoryCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const inFlightDirectoryPages = getAnchoredMap<
  string,
  Promise<{ status: 'ok'; payload: ScholarDirectoryResponse } | { status: 'error'; message: string }>
>('__bookariumScholarDirectoryInFlight');

const DIRECTORY_CDN_HEADERS = {
  'Cache-Control': 'public, max-age=120, s-maxage=600, stale-while-revalidate=3600',
  'Vercel-CDN-Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600',
  'Vercel-Cache-Tag': 'scholar-directory',
  Vary: 'Accept-Encoding',
};

function parseDirectoryPage(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return 1;
  if (!/^\d+$/.test(raw.trim())) return null;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > DIRECTORY_MAX_PAGES) return null;
  return parsed;
}

function mapDirectoryRow(raw: Record<string, unknown>): ScholarDirectoryEntry | null {
  const username = typeof raw.username === 'string' ? raw.username.trim().toLowerCase() : '';
  if (!username) return null;

  const displayName =
    typeof raw.display_name === 'string' && raw.display_name.trim()
      ? raw.display_name.trim()
      : username;

  const bioBookId =
    typeof raw.bio_book_id === 'number' && Number.isInteger(raw.bio_book_id) && raw.bio_book_id > 0
      ? raw.bio_book_id
      : null;

  const pinnedAccoladeIds = Array.isArray(raw.pinned_accolade_ids)
    ? raw.pinned_accolade_ids.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 3)
    : [];

  return {
    username,
    displayName,
    bioBookId,
    bioBookTitle: bioBookId && typeof raw.bio_book_title === 'string' ? raw.bio_book_title : null,
    bioBookAuthor: bioBookId && typeof raw.bio_book_author === 'string' ? raw.bio_book_author : null,
    pinnedAccoladeIds,
    publicShelfCount:
      typeof raw.public_shelf_count === 'number' && Number.isFinite(raw.public_shelf_count)
        ? Math.max(0, Math.floor(raw.public_shelf_count))
        : 0,
    updatedAt: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

export async function GET(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = profileDirectoryRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many scholar directory requests. Please slow down and try again.'
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_DIRECTORY_QUERY_KEYS)) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  const page = parseDirectoryPage(searchParams.get('page'));
  if (page === null) {
    return createNoStoreErrorResponse(
      `Invalid page parameter. Expected an integer between 1 and ${DIRECTORY_MAX_PAGES}.`,
      400
    );
  }

  if (!isSupabaseConfigured()) {
    const emptyPayload: ScholarDirectoryResponse = {
      scholars: [],
      page,
      pageSize: DIRECTORY_PAGE_SIZE,
      totalCount: 0,
      totalPages: 0,
      hasNextPage: false,
    };
    return NextResponse.json(emptyPayload, {
      status: 200,
      headers: {
        ...buildApiSecurityHeaders(),
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  }

  const cacheKey = `page:${page}`;
  const cached = directoryCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached.payload, {
      status: 200,
      headers: {
        ...buildApiSecurityHeaders(),
        ...DIRECTORY_CDN_HEADERS,
      },
    });
  }

  try {
    const resolved = await coalesceInFlight(inFlightDirectoryPages, cacheKey, async () => {
      const supabase = createClient();
      const offset = (page - 1) * DIRECTORY_PAGE_SIZE;
      const { data, error } = await supabase.rpc('get_public_scholar_directory', {
        p_limit: DIRECTORY_PAGE_SIZE,
        p_offset: offset,
      });

      if (error) {
        return { status: 'error' as const, message: error.message || 'rpc_error' };
      }

      const rawRows = Array.isArray(data) ? data : [];
      const scholars: ScholarDirectoryEntry[] = [];
      let totalCount = 0;

      for (const row of rawRows) {
        if (!row || typeof row !== 'object') continue;
        const record = row as Record<string, unknown>;
        if (totalCount === 0 && typeof record.total_count === 'number' && Number.isFinite(record.total_count)) {
          totalCount = Math.max(0, Math.floor(record.total_count));
        } else if (totalCount === 0 && typeof record.total_count === 'string' && /^\d+$/.test(record.total_count)) {
          totalCount = Number(record.total_count);
        }
        const mapped = mapDirectoryRow(record);
        if (mapped) scholars.push(mapped);
      }

      const cappedTotalPages = Math.min(
        DIRECTORY_MAX_PAGES,
        totalCount > 0 ? Math.ceil(totalCount / DIRECTORY_PAGE_SIZE) : 0
      );

      const payload: ScholarDirectoryResponse = {
        scholars,
        page,
        pageSize: DIRECTORY_PAGE_SIZE,
        totalCount,
        totalPages: cappedTotalPages,
        hasNextPage: page < cappedTotalPages,
      };

      directoryCache.set(cacheKey, {
        payload,
        expiresAt: Date.now() + DIRECTORY_CACHE_TTL_MS,
      });

      return { status: 'ok' as const, payload };
    });

    if (resolved.status !== 'ok') {
      reportServerError({
        event: 'api.profile_directory_error',
        route: '/api/profiles/directory',
        method: 'GET',
        reason: resolved.message,
        status: 503,
        message: `Scholar directory RPC failed on page ${page}`,
      });
      return createNoStoreErrorResponse('Scholar directory is currently unavailable.', 503);
    }

    return NextResponse.json(resolved.payload, {
      status: 200,
      headers: {
        ...buildApiSecurityHeaders(),
        ...DIRECTORY_CDN_HEADERS,
      },
    });
  } catch (err) {
    reportServerError({
      event: 'api.profile_directory_error',
      route: '/api/profiles/directory',
      method: 'GET',
      reason: 'unhandled',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Scholar directory is currently unavailable.', 503);
  }
}
