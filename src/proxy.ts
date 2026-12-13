/**
 * @module src/proxy
 * @scope Edge middleware proxy coordinating scanner-probe fast-404 short-circuiting, Fetch Metadata & programmatic raw-text isolation on `/api/books/content*`, untrusted internal header scrubbing (`x-nonce`, `x-bookarium-*`), per-request cryptographic CSP nonce attachment on HTML document routes, jurisdiction resolution (`x-vercel-ip-country` / `bookarium-geo-country`), share token forwarding (`?s=`), and conditional Supabase SSR session refresh.
 * @invariant Fast-reject automated CMS/webshell/secret/repo scanner paths (`isScannerProbePathname`, excluding `/.well-known/*`) with a cacheable `404` (`s-maxage=86400`, `nosniff`, `CORP: same-origin`) ahead of `updateSession` and SSR; scrub incoming client-supplied `x-nonce`, `content-security-policy`, `content-security-policy-report-only`, `x-bookarium-share-token`, and `x-bookarium-country` headers before resolving trusted values; generate a fresh 128-bit CSP nonce (`generateCspNonce`) and enforce `'nonce-...' 'strict-dynamic'`, `worker-src 'self' blob:`, and HTTPS-gated `upgrade-insecure-requests` (`buildContentSecurityPolicy`) strictly on HTML document navigations (`shouldAttachDocumentCspNonce`) without exposing `x-nonce` on `response.headers` or mutating stateless `/api/*`/`/covers/*`/`/og/*` CDN responses, while enforcing `Cache-Control: no-store, max-age=0` and `Referrer-Policy: no-referrer` on `/auth/verify`; short-circuit direct browser deeplinks (`Sec-Fetch-Dest: document|iframe|frame|embed|object|fencedframe`, `Sec-Fetch-Mode: navigate`) and `cross-site` subresource hotlinks on `/api/books/content` and `/covers/*` plus disallowed raw-text destinations and explicit CLI/AI-training User-Agents strictly on plain-text `/api/books/content` (`guardContentAssetRequest` -> `403 no-store`, exempting `type=card` and headerless crawlers/Node probes without altering `Vary`); skip `updateSession` on public `/api/books*`, `/api/profiles*`, `/covers/*`, and `/og/*` paths, `/auth/*` routes, service-worker precaches, and Next.js router prefetches while skipping `bookarium-geo-country` cookies on stateless public API/asset paths and service-worker precaches (`!isPublicStatelessApi && !isSwPrecache`), and omit response `x-bookarium-country` stamps on stateless `/covers/*` and `/api/profiles/*` routes; configure browser-readable geo/override cookies with `sameSite: 'lax'` and protocol-aware `secure: isHttpsRequest(request)`.
 * @invariant Bypass SSR token rotation on App Router RSC navigations (`rsc: 1`) outside `/account` and `/account/*`; only set `x-middleware-override-headers` when `validShareToken` or scrubbed spoofed internal headers are present on content asset routes.
 * @rationale Rejecting scanner probes and browser deeplinks/cross-site hotlinks at the Edge shields Serverless SSR, Supabase Auth, and private Cloudflare R2 assets without altering `Vary` or fragmenting `s-maxage` CDN keys, while scoping per-request CSP nonces exclusively to HTML documents eliminates `'unsafe-inline'` script execution without breaking Edge caching or OAuth token refreshes.
 * @adr ADR-022, ADR-033, ADR-035, ADR-042, ADR-080, ADR-082
 */

import { NextResponse, type NextRequest } from 'next/server';
import {
  buildApiSecurityHeaders,
  guardContentAssetRequest,
  isHttpsRequest,
  isScannerProbePathname,
} from '@/lib/api-utils';
import {
  buildContentSecurityPolicy,
  CSP_NONCE_HEADER,
  generateCspNonce,
  shouldAttachDocumentCspNonce,
} from '@/lib/csp';
import { updateSession } from '@/lib/supabase/middleware';

import {
  resolveClientCountry,
  GEO_COOKIE_NAME,
  DEV_OVERRIDE_COOKIE_NAME,
} from '@/lib/country-resolver';

export { GEO_COOKIE_NAME, DEV_OVERRIDE_COOKIE_NAME } from '@/lib/country-resolver';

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

  const purpose = request.headers.get('purpose');
  const secPurpose = request.headers.get('sec-purpose');
  if (
    purpose === 'prefetch' ||
    Boolean(secPurpose && secPurpose.includes('prefetch')) ||
    request.headers.get('next-router-prefetch') !== null ||
    request.headers.get('x-middleware-prefetch') !== null ||
    request.headers.get('x-bookarium-sw-precache') === '1'
  ) {
    return true;
  }

  // Client-side App Router RSC navigations outside protected /account routes do not
  // need server-side session token rotation; browser hydration checks session once on mount.
  if (
    request.headers.get('rsc') === '1' &&
    pathname !== '/account' &&
    !pathname.startsWith('/account/')
  ) {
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
    } catch {
      response = NextResponse.next({ request });
    }
  }

  if (!isPublicStatelessApi && !isSwPrecache) {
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

    // Propagate to client-accessible cookie for synchronous UI evaluation
    response.cookies.set(GEO_COOKIE_NAME, detectedCountry, {
      path: '/',
      sameSite: 'lax',
      httpOnly: false, // Must be readable by client React hooks
      secure: secureCookie,
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });
  }

  if (documentCspHeader) {
    response.headers.set('Content-Security-Policy', documentCspHeader);
  }

  if (pathname === '/auth/verify') {
    response.headers.set('Cache-Control', 'no-store, max-age=0');
    response.headers.set('Referrer-Policy', 'no-referrer');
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
    '/((?!_next/static|_next/image|sw\\.js|manifest\\.webmanifest|favicon\\.ico|robots\\.txt|sitemap\\.xml|(?:icons|images)/[^/]+\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$|[^/]+\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};


