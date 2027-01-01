/**
 * @module src/proxy
 * @scope Edge middleware proxy coordinating scanner-probe fast-404 short-circuiting, early bulk-scraper `403` denial (`isDisallowedScraperBotUserAgent`), scoped RFC 9110 `Accept: text/markdown` negotiation on `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown `404` paths (`404 no-store`, `Vary: Accept`) via `src/lib/markdown-negotiation.ts`, untrusted internal header scrubbing (`x-nonce`, `x-bookarium-*`), per-request cryptographic CSP nonce attachment on `(app)` HTML document routes, jurisdiction resolution (`x-vercel-ip-country` / `bookarium-geo-country`), share token forwarding (`?s=`), and conditional Supabase SSR session refresh while excluding stateless CDN-cached `/covers/*`, `/og/*`, `/llms.txt`, `/api/books`, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/api/client-errors`, and zero-auth `(public)` static/ISR routes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`) from proxy execution.
 * @invariant Fast-reject automated CMS/webshell/secret/repo scanner paths (`isScannerProbePathname`, excluding `/.well-known/*`) with a cacheable `404` (`s-maxage=86400`, `nosniff`, `CORP: same-origin`) and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`isDisallowedScraperBotUserAgent`) with a non-cacheable `403` (`private, no-store, max-age=0`) ahead of Markdown negotiation, `updateSession`, and SSR; serve explicit `Accept: text/markdown` `GET`/`HEAD` requests (skipping `rsc: 1` and prefetches) strictly on `/` (`200`, `s-maxage=86400`, `Vary: Accept`) and unknown non-app paths (`!isKnownAppPathname`, `404`, `no-store`, `Vary: Accept`) while appending `Accept` to `Vary` on normal `/` HTML responses without touching `(public)` `7d` ISR hubs; exclude stateless CDN routes (`/covers/*`, `/og/*`, `/llms.txt`, `/api/books` exact, `/api/books/content`, `/api/books/taxonomies`, `/api/books/translations`, `/api/profiles/*`, `/api/client-errors`), `/.well-known/*`, and read-only `(public)` static/ISR routes (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages*`, `/privacy*`, `/terms*`, `/copyright*`, `/about*`, `/contact*`) in `config.matcher` (while keeping `guardContentAssetRequest` enforced directly inside `/api/books/content/route.ts` and `/covers/[file]/route.ts`); scrub incoming client-supplied `x-nonce`, `content-security-policy`, `content-security-policy-report-only`, `x-bookarium-share-token`, and `x-bookarium-country` headers before resolving trusted values; generate a fresh 128-bit CSP nonce (`generateCspNonce`) and enforce `'nonce-...' 'strict-dynamic'`, `worker-src 'self' blob:`, and HTTPS-gated `upgrade-insecure-requests` (`buildContentSecurityPolicy`) strictly on matched `(app)` HTML document navigations (`shouldAttachDocumentCspNonce`, skipping `/auth/callback`) without exposing `x-nonce` on `response.headers` or mutating stateless `/api/*`/`/covers/*`/`/og/*` CDN responses, while enforcing `Cache-Control: no-store, max-age=0` and `Referrer-Policy: origin` on `/auth/verify`; skip `updateSession` on public `/api/books*`, `/api/profiles*`, `/covers/*`, and `/og/*` paths, `/auth/*` routes, service-worker precaches, and Next.js router prefetches while only emitting `bookarium-geo-country` cookies on human interactive requests when missing or changed (`!isPublicStatelessApi && !isSwPrecache && !isAuthCallback && !isPrefetchRequest && !isBotRequest`), and omit response `x-bookarium-country` stamps on stateless `/covers/*`, `/api/books/taxonomies`, and `/api/profiles/*` routes; configure browser-readable geo/override cookies with `sameSite: 'lax'` and protocol-aware `secure: isHttpsRequest(request)`.
 * @invariant Bypass SSR token rotation on all App Router RSC navigations (`rsc: 1`); only set `x-middleware-override-headers` when `validShareToken` or scrubbed spoofed internal headers are present on content asset routes.
 * @rationale Excluding `/api/books/content` and `(public)` ISR discovery hubs eliminates duplicate Fluid Compute invocations on Edge cache hits while retaining direct `guardContentAssetRequest` isolation inside content handlers and strict per-request CSP nonces across every authenticated/interactive `(app)` route.
 * @adr ADR-022, ADR-033, ADR-035, ADR-042, ADR-080, ADR-082, ADR-092
 */

import { NextResponse, type NextRequest } from 'next/server';
import {
  buildApiSecurityHeaders,
  guardContentAssetRequest,
  isDisallowedScraperBotUserAgent,
  isHttpsRequest,
  isScannerProbePathname,
} from '@/lib/api-utils';
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  generateCspNonce,
  shouldAttachDocumentCspNonce,
} from '@/lib/csp';
import { reportServerError } from '@/lib/server-error-reporter';
import {
  appendVaryToken,
  buildHomeMarkdownDocument,
  buildNotFoundMarkdownDocument,
  isKnownAppPathname,
  prefersMarkdownResponse,
} from '@/lib/markdown-negotiation';
import { updateSession } from '@/lib/supabase/middleware';

import {
  resolveClientCountry,
  GEO_COOKIE_NAME,
  DEV_OVERRIDE_COOKIE_NAME,
} from '@/lib/country-resolver';

export { GEO_COOKIE_NAME, DEV_OVERRIDE_COOKIE_NAME } from '@/lib/country-resolver';

const BOT_CRAWLER_UA_PATTERN =
  /\b(?:bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|slackbot|applebot|googlebot|bingbot|duckduckbot|yandex|baidu|chatgpt-user|oai-searchbot|perplexitybot)\b/i;

function isPrefetchHeaderRequest(request: NextRequest): boolean {
  const purpose = request.headers.get('purpose');
  const secPurpose = request.headers.get('sec-purpose');
  return (
    purpose === 'prefetch' ||
    Boolean(secPurpose && secPurpose.includes('prefetch')) ||
    request.headers.get('next-router-prefetch') !== null ||
    request.headers.get('x-middleware-prefetch') !== null
  );
}

/**
 * Determines whether a request should skip server-side Supabase session refresh.
 * Skipping background prefetches, Service Worker precache/warm requests, public APIs,
 * and OAuth callback routes prevents concurrent server requests from racing to rotate
 * single-use refresh tokens or splitting chunked OAuth cookies (sb-*-auth-token.0/.1).
 */
export function shouldSkipSessionRefresh(request: NextRequest): boolean {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith('/api/books') ||
    pathname.startsWith('/api/profiles') ||
    pathname.startsWith('/covers/') ||
    pathname.startsWith('/og/') ||
    pathname.startsWith('/auth/') ||
    pathname === '/sw.js' ||
    pathname === '/manifest.webmanifest'
  ) {
    return true;
  }

  if (
    isPrefetchHeaderRequest(request) ||
    request.headers.get('x-bookarium-sw-precache') === '1'
  ) {
    return true;
  }

  // Client-side App Router RSC navigations do not need server-side session token rotation;
  // browser hydration and focus/visibility heartbeats verify session validity directly.
  if (request.headers.get('rsc') === '1') {
    return true;
  }

  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isScannerProbePathname(pathname)) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: {
        'Cache-Control': 'public, s-maxage=86400',
        ...buildApiSecurityHeaders('same-origin'),
      },
    });
  }

  const userAgent = request.headers.get('user-agent') || '';
  if (isDisallowedScraperBotUserAgent(userAgent)) {
    return new NextResponse('Forbidden', {
      status: 403,
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
        ...buildApiSecurityHeaders('same-origin'),
      },
    });
  }

  const isGetOrHead = request.method === 'GET' || request.method === 'HEAD';
  const isRscOrPrefetch =
    request.headers.get('rsc') === '1' || isPrefetchHeaderRequest(request);
  if (
    isGetOrHead &&
    !isRscOrPrefetch &&
    prefersMarkdownResponse(request.headers.get('accept'))
  ) {
    if (pathname === '/') {
      return new NextResponse(
        request.method === 'HEAD' ? null : buildHomeMarkdownDocument(),
        {
          status: 200,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            Vary: 'Accept',
            'Cache-Control':
              'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }
    if (!isKnownAppPathname(pathname)) {
      return new NextResponse(
        request.method === 'HEAD' ? null : buildNotFoundMarkdownDocument(),
        {
          status: 404,
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            Vary: 'Accept',
            'Cache-Control': 'no-store, max-age=0',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }
  }

  const isPublicBookApi = pathname.startsWith('/api/books');
  const isTaxonomiesApi = pathname === '/api/books/taxonomies' || pathname.startsWith('/api/books/taxonomies/');
  const isCoverRoute = pathname.startsWith('/covers/');
  const isOgRoute = pathname.startsWith('/og/');
  const isPublicStatelessApi =
    isPublicBookApi || pathname.startsWith('/api/profiles') || isCoverRoute || isOgRoute;
  const isContentAssetApi = (isPublicBookApi && pathname.includes('/content')) || isCoverRoute;
  if (isContentAssetApi) {
    const blockedAssetResponse = guardContentAssetRequest(request);
    if (blockedAssetResponse) {
      return blockedAssetResponse;
    }
  }

  // Always scrub client-supplied internal Bookarium and incoming CSP headers so callers cannot
  // spoof CSP nonces, downstream SSR metadata tags, or territorial copyright resolution.
  const hadUntrustedInternalHeader =
    request.headers.has(CSP_NONCE_HEADER) ||
    request.headers.has('content-security-policy') ||
    request.headers.has('content-security-policy-report-only') ||
    request.headers.has('x-bookarium-share-token') ||
    request.headers.has('x-bookarium-country');
  request.headers.delete(CSP_NONCE_HEADER);
  request.headers.delete('content-security-policy');
  request.headers.delete('content-security-policy-report-only');
  request.headers.delete('x-bookarium-share-token');
  request.headers.delete('x-bookarium-country');

  const isDev = process.env.NODE_ENV !== 'production';
  const requestIsHttps = isHttpsRequest(request);
  const attachDocumentNonce = shouldAttachDocumentCspNonce(pathname, request.headers);
  let documentCspHeader: string | null = null;
  if (attachDocumentNonce) {
    const cspNonce = generateCspNonce();
    documentCspHeader = buildContentSecurityPolicy({
      isDev,
      nonce: cspNonce,
      isHttps: requestIsHttps,
    });
    request.headers.set(CSP_NONCE_HEADER, cspNonce);
    request.headers.set('Content-Security-Policy', documentCspHeader);
  }

  const isSwPrecache = request.headers.get('x-bookarium-sw-precache') === '1';
  const rawShareToken = request.nextUrl.searchParams.get('s');
  const validShareToken =
    rawShareToken && /^[A-Za-z0-9_-]{8,64}$/.test(rawShareToken)
      ? rawShareToken
      : null;

  const detectedCountry = resolveClientCountry(request, undefined, {
    allowCookieFallback: !isPublicStatelessApi,
  });
  if (validShareToken || (!isContentAssetApi && !isOgRoute && !isTaxonomiesApi)) {
    request.headers.set('x-bookarium-country', detectedCountry);
  }

  if (validShareToken) {
    request.headers.set('x-bookarium-share-token', validShareToken);
  }

  let response: NextResponse;

  if (shouldSkipSessionRefresh(request)) {
    response =
      attachDocumentNonce ||
      validShareToken ||
      hadUntrustedInternalHeader ||
      (!isContentAssetApi && !isOgRoute && !isTaxonomiesApi)
        ? NextResponse.next({ request })
        : NextResponse.next();
  } else {
    try {
      response = await updateSession(request);
    } catch (err) {
      reportServerError({
        event: 'proxy.update_session_error',
        route: pathname,
        method: request.method,
        reason: 'update_session_failed',
        error: err,
        notifyWebhook: false,
      });
      response = NextResponse.next({ request });
    }
  }

  const isPrefetch = isPrefetchHeaderRequest(request);
  const isCrawlerBot = Boolean(userAgent && BOT_CRAWLER_UA_PATTERN.test(userAgent));
  const isAuthCallback = pathname === '/auth/callback' || pathname.startsWith('/auth/callback/');
  if (!isPublicStatelessApi && !isSwPrecache && !isAuthCallback) {
    const secureCookie = requestIsHttps;
    // If in development and the user passed ?country=XX, persist it to dev override cookie
    const queryOverride = isDev ? request.nextUrl.searchParams.get('country') : null;
    if (isDev && queryOverride && queryOverride.trim()) {
      const cleanOverride = queryOverride.trim().toUpperCase().slice(0, 2);
      if (/^[A-Z]{2}$/.test(cleanOverride)) {
        response.cookies.set(DEV_OVERRIDE_COOKIE_NAME, cleanOverride, {
          path: '/',
          sameSite: 'lax',
          httpOnly: false,
          secure: secureCookie,
          maxAge: 60 * 60 * 24 * 7,
        });
      }
    }

    // Propagate to client-accessible cookie only when missing/changed on human interactive loads
    const existingGeoCookie = request.cookies.get(GEO_COOKIE_NAME)?.value;
    if (!isPrefetch && !isCrawlerBot && existingGeoCookie !== detectedCountry) {
      response.cookies.set(GEO_COOKIE_NAME, detectedCountry, {
        path: '/',
        sameSite: 'lax',
        httpOnly: false, // Must be readable by client React hooks
        secure: secureCookie,
        maxAge: 60 * 60 * 24 * 7, // 7 days
      });
    }
  }

  if (documentCspHeader) {
    response.headers.set('Content-Security-Policy', documentCspHeader);
  }

  if (pathname === '/auth/verify') {
    response.headers.set('Cache-Control', 'no-store, max-age=0');
    response.headers.set('Referrer-Policy', 'origin');
  }

  if (pathname === '/') {
    // Next.js 16 app-page-runtime overwrites Vary via setHeader on SSR HTML, while dynamic `no-store` prevents cache poisoning.
    appendVaryToken(response.headers, 'Accept');
  }

  // Stamp jurisdiction header only on routes whose responses vary by or consume caller geography
  if (!isCoverRoute && !isTaxonomiesApi && !pathname.startsWith('/api/profiles')) {
    response.headers.set('x-bookarium-country', detectedCountry);
  }
  if (validShareToken) {
    response.headers.set('x-bookarium-share-token', validShareToken);
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|sw\\.js|manifest\\.webmanifest|favicon\\.ico|robots\\.txt|sitemap\\.xml|llms\\.txt|\\.well-known/|covers/|og/|api/profiles/|api/client-errors(?:/|$)|api/dictionary(?:/|$)|api/books/content(?:/|$)|api/books/taxonomies|api/books/translations|api/books/?$|(?:genres|collections|authors|eras|popular|languages|privacy|terms|copyright|about|contact)(?:/|$)|(?:icons|images)/[^/]+\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$|[^/]+\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};


