/**
 * @module src/app/covers/[file]/route
 * @scope Crawler-accessible, same-origin JPEG cover route (`/covers/<id>.jpg`) streaming R2 artwork outside `/api/*` while enforcing browser anti-deeplink & hotlink Fetch Metadata isolation.
 * @invariant Enforce `guardContentAssetRequest(request)` (`403 no-store` on browser tab `navigate`/`document` deeplinks and `cross-site` subresource hotlinks while permitting headerless SEO crawlers and same-origin `<img>` requests), validate strict `<id>.jpg` digits, enforce `bookCoverRateLimiter`, reject unexpected query params, and serve `30d` CDN-cached JPEGs strictly from private R2 (`24h` tagged Edge cache on confirmed `not_found` `404`s; `404 no-store` on unconfigured; `502`/`503 no-store` on upstream failures).
 * @rationale Separating clean `.jpg` URLs from `/api/*` enables Googlebot-Image & social crawlers to fetch verified book covers under `robots.ts` while keeping raw plain-text books and third-party browser hotlinking blocked.
 * @adr ADR-016, ADR-080, ADR-082
 */

import { NextRequest } from 'next/server';
import { bookCoverRateLimiter } from '@/lib/rate-limiter';
import {
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardContentAssetRequest,
  hasUnexpectedQueryParams,
  parseBookAssetFileId,
} from '@/lib/api-utils';
import { fetchR2CoverAssetResponse } from '@/app/api/books/content/cover-asset';
import { reportServerError } from '@/lib/server-error-reporter';

const ALLOWED_COVER_QUERY_KEYS = new Set<string>();
const DEV_ONLY_COVER_QUERY_KEYS = new Set(['country']);

export const maxDuration = 15;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  try {
    const blockedAssetResponse = guardContentAssetRequest(request);
    if (blockedAssetResponse) {
      return blockedAssetResponse;
    }

    const clientIp = getRateLimitClientKey(request);
    const rateLimit = bookCoverRateLimiter.check(clientIp);
    if (!rateLimit.success) {
      return createRateLimitErrorResponse(rateLimit);
    }

    const { searchParams } = new URL(request.url);
    if (
      hasUnexpectedQueryParams(
        searchParams,
        ALLOWED_COVER_QUERY_KEYS,
        DEV_ONLY_COVER_QUERY_KEYS
      )
    ) {
      return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
    }

    const { file } = await params;
    const bookId = parseBookAssetFileId(file, 'jpg');
    if (!bookId) {
      return createNoStoreErrorResponse('Missing or invalid Project Gutenberg book ID.', 400);
    }

    return await fetchR2CoverAssetResponse(bookId);
  } catch (err) {
    reportServerError({
      event: 'api.covers_route_error',
      route: '/covers/[file]',
      method: 'GET',
      reason: 'unhandled',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Cover asset temporarily unavailable.', 503);
  }
}
