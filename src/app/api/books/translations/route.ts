/**
 * @module
 * @scope Stateless API route handler (`GET /api/books/translations`) serving FRBR-linked alternate language
 *        editions filtered by resolved client copyright jurisdiction.
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), IP rate limiting (`booksApiRateLimiter`), reject unknown query keys outside `id` (plus dev-only `country`), and validate numeric `bookId` within `1..MAX_BOOK_ID` (`10_000_000`).
 * @invariant Emit `Cache-Control` with `Vary: isGloballyPublicDomain ? 'Accept-Encoding' : resolveVaryCountryHeader()` (`Accept-Encoding` when every readable non-copyrighted edition in the pre-country work cluster clears both `US` and `MX` `Life+100`, otherwise `x-vercel-ip-country, Accept-Encoding` default adding `cf-ipcountry` when `TRUST_CLOUDFLARE_HEADERS=true`) and `Vercel-Cache-Tag: translations` on `200` responses (disabling cookie-based jurisdiction fallback so cookies never poison Edge caches), and fail closed with `Cache-Control: no-store` (`createNoStoreErrorResponse`) on `400`/`503`/`504` outage or timeout errors (never poisoning Edge caches with `HTTP 200 []`).
 * @rationale Varying Edge caches strictly by Geo-IP country prevents cross-jurisdiction public-domain leakage while pinning error responses to `no-store` prevents Edge caching transient failures.
 * @adr ADR-010, ADR-016, ADR-022
 */

import { NextRequest, NextResponse } from 'next/server';
import { booksApiRateLimiter } from '@/lib/rate-limiter';
import {
  MAX_BOOK_ID,
  getRateLimitClientKey,
  createRateLimitErrorResponse,
  buildApiSecurityHeaders,
  hasUnexpectedQueryParams,
  createNoStoreErrorResponse,
  guardScraperBotRequest,
  parsePositiveBookId,
} from '@/lib/api-utils';
import { supabaseCatalogProvider } from '@/lib/catalog/supabase-provider';
import { reportServerError } from '@/lib/server-error-reporter';
import { CatalogProviderError } from '@/types/catalog.types';
import {
  resolveClientCountryWithSource,
  resolveVaryCountryHeader,
} from '@/lib/country-resolver';

const ALLOWED_TRANSLATIONS_QUERY_KEYS = new Set(['id']);
const DEV_ONLY_TRANSLATIONS_QUERY_KEYS = new Set(['country']);

export const maxDuration = 15; // seconds

export async function GET(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = booksApiRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many requests. Please slow down and try again.',
      { results: [] }
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  if (
    hasUnexpectedQueryParams(
      searchParams,
      ALLOWED_TRANSLATIONS_QUERY_KEYS,
      DEV_ONLY_TRANSLATIONS_QUERY_KEYS
    )
  ) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400, {
      results: [],
    });
  }

  const bookId = parsePositiveBookId(searchParams.get('id'), MAX_BOOK_ID, {
    allowWhitespace: false,
  });

  if (!bookId) {
    return createNoStoreErrorResponse('Valid positive numeric book id is required', 400, {
      results: [],
    });
  }

  try {
    const { country: clientCountry, source: countrySource } = resolveClientCountryWithSource(
      request,
      undefined,
      { allowCookieFallback: false }
    );
    const { translations, isGloballyPublicDomain } =
      await supabaseCatalogProvider.getBookTranslationsWithClearance(bookId, clientCountry);

    return NextResponse.json(
      { results: translations },
      {
        status: 200,
        headers: {
          'Cache-Control':
            countrySource === 'geo-cookie'
              ? 'private, no-store'
              : 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
          'Vary': isGloballyPublicDomain ? 'Accept-Encoding' : resolveVaryCountryHeader(),
          'Vercel-Cache-Tag': 'translations',
          ...buildApiSecurityHeaders('same-origin'),
        },
      }
    );
  } catch (err: unknown) {
    // Gracefully degrade to empty results with no-store to prevent edge caching error states
    const status = err instanceof CatalogProviderError && err.statusCode === 504 ? 504 : 503;
    reportServerError({
      event: 'api.translations_error',
      route: '/api/books/translations',
      method: 'GET',
      reason: status === 504 ? 'supabase_timeout' : 'supabase_query_failed',
      status,
      error: err,
    });
    return createNoStoreErrorResponse(
      'Failed to fetch translations',
      status,
      { results: [] }
    );
  }
}

