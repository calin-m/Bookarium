/**
 * @module src/app/api/books/content/cover-asset
 * @scope Standalone server-side R2 cover image streamer (`fetchR2CoverAssetResponse`, `CONTENT_COVER_CACHE_CONTROL`, `CONTENT_COVER_NOT_FOUND_CACHE_CONTROL`, `DEFAULT_R2_COVER_HEADERS`, `clearCoverNotFoundCache`) shared across `/covers/[file]` and `/api/books/content?type=cover` without importing `next/og` / `sharp`.
 * @invariant Serve binary JPEG covers strictly from private Cloudflare R2, caching confirmed `not_found` `404` responses at the Edge (`CONTENT_COVER_NOT_FOUND_CACHE_CONTROL`: `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400`, `Vary: Accept-Encoding`, `Vercel-Cache-Tag: covers,cover:<bookId>`) with a 5-minute isolate negative LRU (`coverNotFoundLruCache`, `maxEntries: 2000`) and in-flight coalescing (`coalesceInFlight`), while keeping `unconfigured` (`404 no-store`) and R2 upstream errors (`502 no-store`) strictly uncached and untagged; emit `CONTENT_COVER_CACHE_CONTROL` (`public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000`), `Vary: Accept-Encoding`, surgical `Vercel-Cache-Tag: covers,cover:<bookId>` (`buildDefaultR2CoverHeaders`), and `Cross-Origin-Resource-Policy: same-origin` (`DEFAULT_R2_COVER_HEADERS`) on `200` hits.
 * @rationale Isolating R2 cover streaming away from `asset-renders.ts` keeps `next/og` (`@img/sharp` / `libvips` and `resvg.wasm`, ~22 MB) out of `/covers/[file]` serverless function traces while keeping CDN headers identical, and caching confirmed R2 misses eliminates repeat Fluid Compute and R2 Class B `GET` ops for coverless volumes.
 * @adr ADR-016, ADR-080, ADR-082, ADR-084
 */

import { NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
} from '@/lib/api-utils';
import { BoundedLruCache, coalesceInFlight } from '@/lib/bounded-lru';
import { fetchR2CoverBytes, type R2CoverFetchResult } from '@/lib/r2-client';
import { reportServerError } from '@/lib/server-error-reporter';

export const CONTENT_COVER_CACHE_CONTROL =
  'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000';

export const CONTENT_COVER_NOT_FOUND_CACHE_CONTROL =
  'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400';

export const COVER_NOT_FOUND_TTL_MS = 5 * 60 * 1000;
const MAX_COVER_NOT_FOUND_ENTRIES = 2000;

const coverNotFoundLruCache = new BoundedLruCache<number, number>({
  maxEntries: MAX_COVER_NOT_FOUND_ENTRIES,
  globalKey: '__bookariumCoverNotFoundCache',
  isExpired: (expiresAt, now) => now > expiresAt,
});

const inFlightCoverFetches = new Map<number, Promise<R2CoverFetchResult>>();

/**
 * Clears the isolate-level negative R2 cover LRU cache and pending fetch coalescer.
 */
export function clearCoverNotFoundCache(): void {
  coverNotFoundLruCache.clear();
  inFlightCoverFetches.clear();
}

export const DEFAULT_R2_COVER_HEADERS: Record<string, string> = {
  'Content-Type': 'image/jpeg',
  'Cache-Control': CONTENT_COVER_CACHE_CONTROL,
  Vary: 'Accept-Encoding',
  'Vercel-Cache-Tag': 'covers',
  'X-Bookarium-Source': 'r2',
  ...buildApiSecurityHeaders('same-origin'),
};

export function buildDefaultR2CoverHeaders(bookId: number): Record<string, string> {
  return {
    'Content-Type': 'image/jpeg',
    'Cache-Control': CONTENT_COVER_CACHE_CONTROL,
    Vary: 'Accept-Encoding',
    'Vercel-Cache-Tag': `covers,cover:${bookId}`,
    'X-Bookarium-Source': 'r2',
    ...buildApiSecurityHeaders('same-origin'),
  };
}

export function buildCoverNotFoundHeaders(bookId: number): Record<string, string> {
  return {
    'Cache-Control': CONTENT_COVER_NOT_FOUND_CACHE_CONTROL,
    Vary: 'Accept-Encoding',
    'Vercel-Cache-Tag': `covers,cover:${bookId}`,
    ...buildApiSecurityHeaders('same-origin'),
  };
}

/**
 * Fetches binary cover bytes strictly from private Cloudflare R2 and maps errors cleanly.
 */
export async function fetchR2CoverAssetResponse(
  bookId: number,
  buildSuccessHeaders: () => Record<string, string> = () => buildDefaultR2CoverHeaders(bookId)
): Promise<NextResponse> {
  if (coverNotFoundLruCache.get(bookId) !== undefined) {
    return NextResponse.json(
      { error: 'Cover artwork is not available in R2 asset storage.' },
      { status: 404, headers: buildCoverNotFoundHeaders(bookId) }
    );
  }

  try {
    const coverResult = await coalesceInFlight(inFlightCoverFetches, bookId, async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        return await fetchR2CoverBytes(bookId, controller.signal);
      } finally {
        clearTimeout(timeoutId);
      }
    });

    if (coverResult.status === 'ok') {
      coverNotFoundLruCache.delete(bookId);
      return new NextResponse(coverResult.bytes, {
        status: 200,
        headers: buildSuccessHeaders(),
      });
    }

    if (coverResult.status === 'not_found') {
      coverNotFoundLruCache.set(bookId, Date.now() + COVER_NOT_FOUND_TTL_MS);
      return NextResponse.json(
        { error: 'Cover artwork is not available in R2 asset storage.' },
        { status: 404, headers: buildCoverNotFoundHeaders(bookId) }
      );
    }

    if (coverResult.status === 'unconfigured') {
      return createNoStoreErrorResponse(
        'Cover artwork is not available in R2 asset storage.',
        404
      );
    }

    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  } catch (err) {
    reportServerError({
      event: 'api.cover_asset_error',
      route: '/covers/[file]',
      method: 'GET',
      reason: 'unhandled',
      status: 502,
      key: `covers/${bookId}.jpg`,
      error: err,
    });
    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  }
}
