/**
 * @module src/app/api/profiles/card/route
 * @scope Stateless Next.js GET route orchestrating rate limits, handle validation (`isValidScholarHandle`), canonical `?s=` redirects (`createCanonicalShareCardRedirect`), and delegated Satori profile card rendering (`profile-card-render.ts`) with strict ADR-033 anti-enumeration fallback and isolate-cached neutral fallback bytes.
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store` on disallowed scrapers), `profileCardRateLimiter` via `getRateLimitClientKey` (`maxDuration = 15`), reject disallowed query keys outside `ALLOWED_PROFILE_CARD_QUERY_KEYS` with `createNoStoreErrorResponse` (`400 no-store`) and unexpected runtime failures with `503 no-store`, validate `?s=<token>` synchronously via `decodeProfileCardShareToken` ahead of Supabase queries (returning Edge-cached `307` canonical redirects via `createCanonicalShareCardRedirect` on invalid tokens), validate handles via `isValidScholarHandle` (`public-profile-queries.ts`), collapse invalid/malformed handles onto `INVALID_HANDLE_NEUTRAL_CARD_HEADERS` (`s-maxage=86400`, untagged), valid-syntax missing/private profiles onto `max-age=300, s-maxage=300, stale-while-revalidate=3600` tagged `scholar-card,scholar-card:<handle>`, and transient Supabase outages onto `UNAVAILABLE_NEUTRAL_CARD_HEADERS` (`no-store`) via `renderNeutralScholarCardResponse` while rendering public profiles via `renderPublicScholarCardResponse` with `max-age=300, s-maxage=300, stale-while-revalidate=3600` and `Vercel-Cache-Tag: scholar-card,scholar-card:<handle>`, and emit `Cross-Origin-Resource-Policy: cross-origin`.
 * @rationale Separating Satori card rendering (`profile-card-render.ts`) and shared canonical redirect helpers (`og-card-renderer.ts`) keeps security headers and rate limits crystal-clear in `route.ts` while blocking Satori CPU amplification and profile enumeration.
 * @adr ADR-022, ADR-033, ADR-080, ADR-086
 */

import { NextRequest } from 'next/server';
import { ROUTES } from '@/config/routes';
import { profileCardRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardScraperBotRequest,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { createCanonicalShareCardRedirect } from '@/lib/og-card-renderer';
import { decodeProfileCardShareToken } from '@/lib/profile-card-export';
import { isValidScholarHandle } from '@/lib/public-profile-queries';
import { reportServerError } from '@/lib/server-error-reporter';
import {
  fetchPublicScholarCardPayload,
  normalizeScholarHandle,
} from '@/app/(app)/u/[username]/profile-layout-utils';
import {
  renderNeutralScholarCardResponse,
  renderPublicScholarCardResponse,
} from './profile-card-render';

export const maxDuration = 15;

const ALLOWED_PROFILE_CARD_QUERY_KEYS = new Set(['username', 's']);

const INVALID_HANDLE_NEUTRAL_CARD_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  Vary: 'Accept-Encoding',
  ...buildApiSecurityHeaders('cross-origin'),
};

const UNAVAILABLE_NEUTRAL_CARD_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'no-store, max-age=0',
  Vary: 'Accept-Encoding',
  ...buildApiSecurityHeaders('cross-origin'),
};

export async function GET(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = profileCardRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  try {
    const { searchParams } = new URL(request.url);
    if (hasUnexpectedQueryParams(searchParams, ALLOWED_PROFILE_CARD_QUERY_KEYS)) {
      return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
    }

    const rawUsername = (searchParams.get('username') || '').trim();
    const normalizedHandle = rawUsername ? normalizeScholarHandle(rawUsername) : '';
    const hasValidHandle = isValidScholarHandle(normalizedHandle);
    const sParam = searchParams.get('s');

    // Short-circuit invalid/malformed handles immediately without querying Supabase or re-rasterizing
    if (!hasValidHandle) {
      return await renderNeutralScholarCardResponse(INVALID_HANDLE_NEUTRAL_CARD_HEADERS);
    }

    // Canonicalize malformed ?s= tokens ahead of Supabase I/O so both public and private handles
    // return identical 307 redirects (preserving ADR-033 anti-enumeration with 0 DB/Satori cost).
    if (searchParams.has('s') && decodeProfileCardShareToken(normalizedHandle, sParam) === null) {
      return createCanonicalShareCardRedirect(
        request,
        `${ROUTES.API_PROFILE_CARD}?username=${encodeURIComponent(normalizedHandle)}`
      );
    }

    const resolution = await fetchPublicScholarCardPayload(normalizedHandle);

    // Strict ADR-033 anti-enumeration: private, missing, malformed, and unavailable handles collapse
    // uniformly to an identical cached neutral Bookarium card with zero account details leaked.
    // Valid-syntax handles stay capped at 300s + tagged so publishing a profile never locks for 24h.
    if (resolution.status !== 'public') {
      return await renderNeutralScholarCardResponse(
        resolution.status === 'unavailable'
          ? UNAVAILABLE_NEUTRAL_CARD_HEADERS
          : {
              'Content-Type': 'image/png',
              'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
              'Vercel-Cache-Tag': `scholar-card,scholar-card:${normalizedHandle}`,
              Vary: 'Accept-Encoding',
              ...buildApiSecurityHeaders('cross-origin'),
            }
      );
    }

    return await renderPublicScholarCardResponse({
      card: resolution.card,
      shareToken: sParam,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600',
        'Vercel-Cache-Tag': `scholar-card,scholar-card:${normalizedHandle}`,
        Vary: 'Accept-Encoding',
        ...buildApiSecurityHeaders('cross-origin'),
      },
    });
  } catch (err) {
    reportServerError({
      event: 'api.profile_card_error',
      route: '/api/profiles/card',
      method: 'GET',
      reason: 'unhandled',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Failed to render scholar sanctuary card.', 503);
  }
}
