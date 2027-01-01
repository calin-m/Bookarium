/**
 * @module
 * @scope Edge Proxy session refresh helper (`updateSession`) synchronizing Supabase Auth cookies
 *        across SSR navigations without triggering redundant hourly `CLIENT_IP_SYNC` refreshes.
 * @invariant Short-circuit immediately when Supabase env vars or `SUPABASE_AUTH_COOKIE_PATTERN` cookies are absent, or when the local session cookie's expiration (`Math.min(expires_at, jwt.exp)` via `extractSupabaseSessionExpiresAtMs` so an unsigned `expires_at` cannot outlive the JWT `exp`) still has more than `SESSION_REFRESH_MARGIN_MS` (`90_000ms`) remaining; when near expiry, expired, or unparseable, call `supabase.auth.getSession()` instead of `getUser()` to perform a single refresh without a trailing discarded `/auth/v1/user` call, and ignore `setAll` calls containing solely empty cookie values (`Max-Age=0` deletion protection) so raced server refreshes never wipe active sessions.
 * @invariant Propagate rotated auth cookies with protocol-aware `secure` flags (`isHttpsRequest(request)`) without stamping `CLIENT_IP_SYNC` (which is reserved strictly for initial sign-in exchanges in `/auth/callback`), and swallow transient `supabase.auth.getSession()` network errors without blocking navigation.
 * @rationale Concurrent SSR requests can race single-use Supabase refresh tokens; refusing empty cookie deletions preserves valid browser sessions while allowing explicit client sign-out to clear credentials deterministically.
 * @adr ADR-035, ADR-072, ADR-080
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { Database } from '@/types/database.types';
import { isHttpsRequest } from '@/lib/api-utils';
import {
  SUPABASE_AUTH_COOKIE_PATTERN,
  sanitizeSupabaseUrl,
  sanitizeForwardedUserAgent,
} from './client';

export { SUPABASE_AUTH_COOKIE_PATTERN };

export const SESSION_REFRESH_MARGIN_MS = 90_000;

function decodeBase64UrlToUtf8(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLength);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function safeUriDecode(value: string): string {
  if (!value.includes('%')) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function parseSessionCookieExpiresAtMs(rawCombinedValue: string): number | null {
  const decoded = safeUriDecode(rawCombinedValue.trim());
  if (!decoded) return null;

  let jsonText = decoded;
  if (decoded.startsWith('base64-')) {
    const fromBase64 = decodeBase64UrlToUtf8(decoded.slice('base64-'.length));
    if (!fromBase64) return null;
    jsonText = fromBase64;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  let recordExpiresAtMs: number | null = null;
  if (
    typeof record.expires_at === 'number' &&
    Number.isFinite(record.expires_at) &&
    record.expires_at > 0
  ) {
    recordExpiresAtMs = record.expires_at * 1000;
  }

  let jwtExpMs: number | null = null;
  if (typeof record.access_token === 'string') {
    const parts = record.access_token.split('.');
    if (parts.length === 3 && parts[1]) {
      const payloadText = decodeBase64UrlToUtf8(parts[1]);
      if (payloadText) {
        try {
          const payload = JSON.parse(payloadText) as Record<string, unknown>;
          if (typeof payload.exp === 'number' && Number.isFinite(payload.exp) && payload.exp > 0) {
            jwtExpMs = payload.exp * 1000;
          }
        } catch {
          jwtExpMs = null;
        }
      }
    }
  }

  if (recordExpiresAtMs !== null && jwtExpMs !== null) {
    return Math.min(recordExpiresAtMs, jwtExpMs);
  }
  return recordExpiresAtMs ?? jwtExpMs;
}

/**
 * Extracts the session expiration timestamp in milliseconds from unchunked or contiguous
 * chunked (`.0`, `.1`, ...) Supabase Auth cookies without issuing network requests.
 * Returns `null` if cookies are missing, non-contiguous, opaque, or malformed so callers
 * fail safe into Supabase session refresh.
 */
export function extractSupabaseSessionExpiresAtMs(
  cookies: ReadonlyArray<{ name: string; value: string }>
): number | null {
  const exactByBase = new Map<string, string>();
  const chunksByBase = new Map<string, Map<number, string>>();

  for (const cookie of cookies) {
    if (!SUPABASE_AUTH_COOKIE_PATTERN.test(cookie.name)) continue;
    const chunkMatch = cookie.name.match(/^(.*)\.(\d+)$/);
    if (chunkMatch) {
      const baseName = chunkMatch[1];
      const index = Number.parseInt(chunkMatch[2], 10);
      let chunkMap = chunksByBase.get(baseName);
      if (!chunkMap) {
        chunkMap = new Map<number, string>();
        chunksByBase.set(baseName, chunkMap);
      }
      chunkMap.set(index, cookie.value);
    } else {
      exactByBase.set(cookie.name, cookie.value);
    }
  }

  for (const rawValue of exactByBase.values()) {
    const expiresAtMs = parseSessionCookieExpiresAtMs(rawValue);
    if (expiresAtMs !== null) {
      return expiresAtMs;
    }
  }

  for (const chunkMap of chunksByBase.values()) {
    if (!chunkMap.has(0)) continue;
    let combined = '';
    let isContiguous = true;
    for (let i = 0; i < chunkMap.size; i += 1) {
      const part = chunkMap.get(i);
      if (part === undefined) {
        isContiguous = false;
        break;
      }
      combined += part;
    }
    if (!isContiguous) continue;
    const expiresAtMs = parseSessionCookieExpiresAtMs(combined);
    if (expiresAtMs !== null) {
      return expiresAtMs;
    }
  }

  return null;
}

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!rawUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const allCookies = request.cookies.getAll();
  const hasAuthCookie = allCookies.some((cookie) =>
    SUPABASE_AUTH_COOKIE_PATTERN.test(cookie.name)
  );
  if (!hasAuthCookie) {
    return supabaseResponse;
  }

  const expiresAtMs = extractSupabaseSessionExpiresAtMs(allCookies);
  if (expiresAtMs !== null && expiresAtMs - Date.now() > SESSION_REFRESH_MARGIN_MS) {
    return supabaseResponse;
  }

  const supabaseUrl = sanitizeSupabaseUrl(rawUrl);
  const forwardedUserAgent = sanitizeForwardedUserAgent(request.headers.get('user-agent'));
  const secureCookie = isHttpsRequest(request);

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    ...(forwardedUserAgent
      ? {
          global: {
            headers: {
              'user-agent': forwardedUserAgent,
            },
          },
        }
      : {}),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Prevent a failed/raced server-side token refresh from emitting Max-Age=0
        // cookie deletions that wipe a valid session rotated by a concurrent request.
        // Explicit sign-outs execute client-side via createBrowserClient.
        const hasNonEmptyCookieValue = cookiesToSet.some(({ value }) => Boolean(value));
        if (!hasNonEmptyCookieValue) {
          return;
        }
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, {
            ...options,
            secure: secureCookie || Boolean(options?.secure),
          })
        );
      },
    },
  });

  try {
    await supabase.auth.getSession();
  } catch {
    // Non-blocking fallback: never fail route transitions if auth sync fails
  }

  return supabaseResponse;
};