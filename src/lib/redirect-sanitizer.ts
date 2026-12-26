/**
 * @module src/lib/redirect-sanitizer
 * @scope Open-redirect validator, canonical auth/share origin resolver, recovery/deletion callback classifiers, recovery query scrubber, and `/read/<id>` book share URL builder.
 * @invariant Force relative redirects through `sanitizeRedirectPath` (single leading `/`, rejecting control chars `[\u0000-\u001f\u007f]`, backslashes `\`, protocol-relative `//`, and WHATWG URL origin escapes), detect `recovery` / `confirm-deletion` routes cleanly via `isRecoveryRedirectPath` / `isConfirmDeletionRedirectPath`, and strip `recovery` params after consumption.
 * @invariant Normalize ephemeral Vercel preview hosts (`bookarium-*.vercel.app`) to canonical `SITE_CONFIG.SITE_URL` inside `resolveCanonicalAuthOrigin` / `resolveCanonicalShareOrigin` while allowing `localhost` / `127.0.0.1` only outside Vercel when running in non-production environments or with an unconfigured/local site URL.
 * @rationale Prevents Open Redirect (`CWE-601`) including WHATWG tab/CR/LF stripping (`/%09/evil.com`) and stops Vercel Deployment Protection URLs from leaking into OAuth confirmation emails or public OpenGraph share links.
 * @adr ADR-022, ADR-035, ADR-072, ADR-080
 */

import { SITE_CONFIG } from '@/config/site-config';

const SAFE_REDIRECT_ORIGIN = 'https://bookarium.local';

/**
 * Sanitizes and validates internal redirect paths to prevent Open Redirect vulnerabilities.
 * Ensures the destination starts with a single leading slash, contains no ASCII control
 * characters (blocking WHATWG URL tab/CR/LF stripping like `/%09/evil.com`) or backslashes,
 * and resolves strictly to the local same-origin base.
 */
export function sanitizeRedirectPath(path: string | null): string {
  if (!path) return '/';
  const trimmed = path.trim();
  // Reject control characters (C0/DEL, including \t, \r, \n) and backslashes anywhere
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return '/';
  }
  // Must start with a single slash and not protocol-relative double slashes (//)
  if (!(/^\/[^/]/.test(trimmed) || trimmed === '/')) {
    return '/';
  }
  try {
    const parsed = new URL(trimmed, SAFE_REDIRECT_ORIGIN);
    if (parsed.origin !== SAFE_REDIRECT_ORIGIN || !parsed.pathname.startsWith('/')) {
      return '/';
    }
    if (parsed.pathname.startsWith('//')) {
      return '/';
    }
    return trimmed;
  } catch {
    return '/';
  }
}

/**
 * Returns true only when a sanitized relative redirect path points to `/account`
 * with the `recovery=true` query flag.
 */
export function isRecoveryRedirectPath(path: string | null): boolean {
  const safePath = sanitizeRedirectPath(path);
  try {
    const parsed = new URL(safePath, 'https://bookarium.local');
    return parsed.pathname === '/account' && parsed.searchParams.get('recovery') === 'true';
  } catch {
    return false;
  }
}

/**
 * Returns true only when a sanitized relative redirect path points to `/auth/confirm-deletion`.
 */
export function isConfirmDeletionRedirectPath(path: string | null): boolean {
  const safePath = sanitizeRedirectPath(path);
  try {
    const parsed = new URL(safePath, 'https://bookarium.local');
    return parsed.pathname === '/auth/confirm-deletion';
  } catch {
    return false;
  }
}

/**
 * Strips the `recovery` query parameter from a sanitized internal redirect path
 * while preserving all other query parameters and hash fragments.
 */
export function stripRecoveryFromRedirectPath(path: string | null): string {
  const safePath = sanitizeRedirectPath(path);
  try {
    const parsed = new URL(safePath, 'https://bookarium.local');
    if (!parsed.searchParams.has('recovery')) {
      return safePath;
    }
    parsed.searchParams.delete('recovery');
    const query = parsed.searchParams.toString();
    return sanitizeRedirectPath(`${parsed.pathname}${query ? `?${query}` : ''}${parsed.hash}`);
  } catch {
    return '/';
  }
}

/**
 * Resolves the canonical public authentication origin so preview deployment domains
 * (e.g. `https://bookarium-git-*.vercel.app` or `https://bookarium-<hash>.vercel.app`,
 * which are gated behind Vercel Deployment Protection) never leak into Supabase
 * confirmation or magic-link emails.
 *
 * - Preserves `http://localhost:*` and `http://127.0.0.1:*` for local development.
 * - Normalizes any non-local origin to `configuredSiteUrl` (defaults to `SITE_CONFIG.SITE_URL`).
 */
function isLoopbackOriginUrl(parsed: URL): boolean {
  return (
    (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  );
}

function shouldAllowLoopbackOrigin(canonicalFallback: string): boolean {
  let fallbackIsLoopback = false;
  try {
    fallbackIsLoopback = isLoopbackOriginUrl(new URL(canonicalFallback));
  } catch {
    fallbackIsLoopback = false;
  }

  return (
    process.env.VERCEL !== '1' &&
    (process.env.NODE_ENV !== 'production' ||
      fallbackIsLoopback ||
      !process.env.NEXT_PUBLIC_SITE_URL?.trim())
  );
}

export function resolveCanonicalAuthOrigin(
  currentOrigin?: string,
  configuredSiteUrl: string = SITE_CONFIG.SITE_URL
): string {
  const canonicalFallback = configuredSiteUrl.replace(/\/+$/, '');
  if (!currentOrigin) {
    return canonicalFallback;
  }

  const allowLoopbackOrigin = shouldAllowLoopbackOrigin(canonicalFallback);

  try {
    const parsed = new URL(currentOrigin);
    if (allowLoopbackOrigin && isLoopbackOriginUrl(parsed)) {
      return parsed.origin;
    }
  } catch {
    return canonicalFallback;
  }

  return canonicalFallback;
}

/**
 * Builds a complete, origin-safe redirect URL for Supabase authentication emails and OAuth callbacks.
 */
export function buildAuthRedirectUrl(
  path: string = '/auth/callback',
  currentOrigin?: string,
  configuredSiteUrl: string = SITE_CONFIG.SITE_URL
): string {
  const origin =
    currentOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  const canonicalOrigin = resolveCanonicalAuthOrigin(origin, configuredSiteUrl);
  const safePath = sanitizeRedirectPath(path);
  return `${canonicalOrigin}${safePath}`;
}

/**
 * Resolves the active deployment origin for shareable links while blocking untrusted protocols
 * and normalizing ephemeral Vercel preview URLs (`*-git-*.vercel.app`) to the production domain.
 */
export function resolveCanonicalShareOrigin(
  currentOrigin?: string,
  configuredSiteUrl: string = SITE_CONFIG.SITE_URL
): string {
  const canonicalFallback = configuredSiteUrl.replace(/\/+$/, '');
  if (!currentOrigin) {
    return canonicalFallback;
  }

  const allowLoopbackOrigin = shouldAllowLoopbackOrigin(canonicalFallback);

  try {
    const parsed = new URL(currentOrigin);
    if (allowLoopbackOrigin && isLoopbackOriginUrl(parsed)) {
      return parsed.origin;
    }

    if (parsed.protocol === 'https:') {
      const fallbackHost = new URL(canonicalFallback).hostname;
      if (parsed.hostname.endsWith('.vercel.app') && parsed.hostname !== fallbackHost) {
        return canonicalFallback;
      }
      return parsed.origin;
    }
  } catch {
    return canonicalFallback;
  }

  return canonicalFallback;
}

/**
 * Builds a dynamic, origin-validated share URL for a specific book volume (`/read/:id`).
 */
export function buildBookShareUrl(
  bookId: number | string,
  currentOrigin?: string,
  configuredSiteUrl: string = SITE_CONFIG.SITE_URL
): string {
  const origin =
    currentOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  const canonicalOrigin = resolveCanonicalShareOrigin(origin, configuredSiteUrl);
  const normalizedId = String(bookId ?? '').trim();
  if (!/^\d{1,8}$/.test(normalizedId)) {
    return `${canonicalOrigin}/`;
  }
  const safePath = sanitizeRedirectPath(`/read/${normalizedId}`);
  return `${canonicalOrigin}${safePath}`;
}



