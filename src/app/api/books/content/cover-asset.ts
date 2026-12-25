/**
 * @module src/app/api/books/content/cover-asset
 * @scope Standalone server-side R2 cover image streamer (`fetchR2CoverAssetResponse`, `CONTENT_COVER_CACHE_CONTROL`, `DEFAULT_R2_COVER_HEADERS`) shared across `/covers/[file]` and `/api/books/content?type=cover` without importing `next/og` / `sharp`.
 * @invariant Serve binary JPEG covers strictly from private Cloudflare R2 (`404 no-store` on miss/unconfigured, `502 no-store` on R2 upstream error), emit `CONTENT_COVER_CACHE_CONTROL` (`public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000`), `Vary: Accept-Encoding`, surgical `Vercel-Cache-Tag: covers,cover:<bookId>` (`buildDefaultR2CoverHeaders`), and `Cross-Origin-Resource-Policy: same-origin` (`DEFAULT_R2_COVER_HEADERS`), and never cache error responses.
 * @rationale Isolating R2 cover streaming away from `asset-renders.ts` keeps `next/og` (`@img/sharp` / `libvips` and `resvg.wasm`, ~22 MB) out of `/covers/[file]` serverless function traces while keeping CDN headers identical.
 * @adr ADR-016, ADR-080, ADR-082, ADR-084
 */

import { NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
} from '@/lib/api-utils';
import { fetchR2CoverBytes } from '@/lib/r2-client';

export const CONTENT_COVER_CACHE_CONTROL =
  'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000';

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

/**
 * Fetches binary cover bytes strictly from private Cloudflare R2 and maps errors cleanly.
 */
export async function fetchR2CoverAssetResponse(
  bookId: number,
  buildSuccessHeaders: () => Record<string, string> = () => buildDefaultR2CoverHeaders(bookId)
): Promise<NextResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const coverResult = await fetchR2CoverBytes(bookId, controller.signal);
    clearTimeout(timeoutId);

    if (coverResult.status === 'ok') {
      return new NextResponse(coverResult.bytes, {
        status: 200,
        headers: buildSuccessHeaders(),
      });
    }

    if (coverResult.status === 'not_found' || coverResult.status === 'unconfigured') {
      return createNoStoreErrorResponse(
        'Cover artwork is not available in R2 asset storage.',
        404
      );
    }

    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  } catch {
    clearTimeout(timeoutId);
    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  }
}
