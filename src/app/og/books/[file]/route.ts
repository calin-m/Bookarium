/**
 * @module src/app/og/books/[file]/route
 * @scope Crawler-accessible stateless `1200x630` OpenGraph reading card endpoint (`/og/books/<id>.png`) operating outside `/api/*` for social unfurlers and fallback `Book.image` structured data.
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), validate `<id>.png` pattern strictly, allow exclusively signed share tokens (`?s=`) while redirecting malformed `?s=` probes (`307` Edge-cached `24h`) to the clean canonical `/og/books/<id>.png` URL ahead of DB/Satori I/O, enforce `bookCardRateLimiter`, fail closed via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, apply unified US + non-US `HTTP 451` / `503` jurisdiction gatekeeping (`enforceBookAssetJurisdictionGate` with `{ cacheTagScope: 'book-og' }` so cached `451` responses stay purgeable via `book-og`), and emit `Cross-Origin-Resource-Policy: cross-origin` with `24h` CDN caching.
 * @rationale Exposing clean `.png` OpenGraph card URLs outside `/api/*` satisfies `robots.txt`, prevents `?s=` cache-busting Satori CPU amplification without breaking truncated links, and guarantees zero `404` schema/social images even for volumes without R2 cover art.
 * @adr ADR-016, ADR-036, ADR-080
 */

import { NextRequest } from 'next/server';
import { ROUTES } from '@/config/routes';
import { bookCardRateLimiter } from '@/lib/rate-limiter';
import {
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardScraperBotRequest,
  hasUnexpectedQueryParams,
  parseBookAssetFileId,
} from '@/lib/api-utils';
import { createCanonicalShareCardRedirect } from '@/lib/og-card-renderer';
import { decodeReadingCardShareToken } from '@/lib/reading-card-export';
import {
  enforceBookAssetJurisdictionGate,
  renderBookCardAssetResponse,
} from '@/app/api/books/content/asset-renders';
import { reportServerError } from '@/lib/server-error-reporter';

const ALLOWED_OG_CARD_QUERY_KEYS = new Set(['s']);
const DEV_ONLY_OG_CARD_QUERY_KEYS = new Set(['country']);

export const maxDuration = 15;

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ file: string }> }
) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = bookCardRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  try {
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
    const bookId = parseBookAssetFileId(file, 'png');
    if (!bookId) {
      return createNoStoreErrorResponse('Missing or invalid Project Gutenberg book ID.', 400);
    }

    const rawShareToken = searchParams.get('s');
    if (searchParams.has('s') && decodeReadingCardShareToken(bookId, rawShareToken) === null) {
      return createCanonicalShareCardRedirect(request, ROUTES.OG_BOOK_CARD(bookId));
    }

    const gate = await enforceBookAssetJurisdictionGate(bookId, request, searchParams, {
      cacheTagScope: 'book-og',
    });
    if (!gate.allowed) {
      return gate.response;
    }

    return await renderBookCardAssetResponse({
      bookId,
      metadata: gate.metadata,
      shareToken: searchParams.get('s'),
    });
  } catch (err) {
    reportServerError({
      event: 'api.og_book_card_error',
      route: '/og/books/[file]',
      method: 'GET',
      reason: 'unhandled',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Failed to render book OpenGraph card.', 503);
  }
}
