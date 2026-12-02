/**
 * @module src/app/og/books/[file]/route
 * @scope Crawler-accessible stateless `1200x630` OpenGraph reading card endpoint (`/og/books/<id>.png`) operating outside `/api/*` for social unfurlers and fallback `Book.image` structured data.
 * @invariant Validate `<id>.png` pattern strictly, allow exclusively signed share tokens (`?s=`) while redirecting malformed `?s=` probes (`307` Edge-cached `24h`) to the clean canonical `/og/books/<id>.png` URL ahead of DB/Satori I/O, enforce `bookCardRateLimiter`, apply unified US + non-US `HTTP 451` / `503` jurisdiction gatekeeping (`enforceBookAssetJurisdictionGate`), and emit `Cross-Origin-Resource-Policy: cross-origin` with `24h` CDN caching.
 * @rationale Exposing clean `.png` OpenGraph card URLs outside `/api/*` satisfies `robots.txt`, prevents `?s=` cache-busting Satori CPU amplification without breaking truncated links, and guarantees zero `404` schema/social images even for volumes without R2 cover art.
 * @adr ADR-016, ADR-036, ADR-080
 */

import { NextRequest, NextResponse } from 'next/server';
import { ROUTES } from '@/config/routes';
import {
  resolveCanonicalAuthOrigin,
  sanitizeRedirectPath,
} from '@/lib/redirect-sanitizer';
import { bookCardRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { decodeReadingCardShareToken } from '@/lib/reading-card-export';
import {
  enforceBookAssetJurisdictionGate,
  renderBookCardAssetResponse,
} from '@/app/api/books/content/asset-renders';

const ALLOWED_OG_CARD_QUERY_KEYS = new Set(['s']);
const DEV_ONLY_OG_CARD_QUERY_KEYS = new Set(['country']);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const clientIp = getRateLimitClientKey(request);
  const rateLimit = bookCardRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  const { searchParams } = new URL(request.url);
  if (
    hasUnexpectedQueryParams(
      searchParams,
      ALLOWED_OG_CARD_QUERY_KEYS,
      DEV_ONLY_OG_CARD_QUERY_KEYS
    )
  ) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  const { file } = await params;
  const match = file.match(/^(\d{1,8})\.png$/i);
  const bookId = match ? parseInt(match[1], 10) : NaN;
  if (!Number.isInteger(bookId) || bookId <= 0 || bookId > 10000000) {
    return createNoStoreErrorResponse('Missing or invalid Project Gutenberg book ID.', 400);
  }

  const rawShareToken = searchParams.get('s');
  if (searchParams.has('s') && decodeReadingCardShareToken(bookId, rawShareToken) === null) {
    const canonicalOrigin = resolveCanonicalAuthOrigin(new URL(request.url).origin);
    const canonicalPath = sanitizeRedirectPath(ROUTES.OG_BOOK_CARD(bookId));
    return NextResponse.redirect(new URL(canonicalPath, canonicalOrigin), {
      status: 307,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
        Vary: 'Accept-Encoding',
        ...buildApiSecurityHeaders('cross-origin'),
      },
    });
  }

  const gate = await enforceBookAssetJurisdictionGate(bookId, request, searchParams);
  if (!gate.allowed) {
    return gate.response;
  }

  return renderBookCardAssetResponse({
    bookId,
    metadata: gate.metadata,
    shareToken: searchParams.get('s'),
  });
}
