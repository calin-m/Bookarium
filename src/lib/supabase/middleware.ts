/**
 * @module
 * @scope Edge Proxy session refresh helper (`updateSession`) synchronizing Supabase Auth cookies
 *        across SSR navigations without triggering redundant hourly `CLIENT_IP_SYNC` refreshes.
 * @invariant Short-circuit immediately when Supabase env vars or `SUPABASE_AUTH_COOKIE_PATTERN` cookies are absent, and ignore `setAll` calls containing solely empty cookie values (`Max-Age=0` deletion protection) so raced server refreshes never wipe active sessions.
 * @invariant Propagate rotated auth cookies with protocol-aware `secure` flags (`isHttpsRequest(request)`) without stamping `CLIENT_IP_SYNC` (which is reserved strictly for initial sign-in exchanges in `/auth/callback`), and swallow transient `supabase.auth.getUser()` network errors without blocking navigation.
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

export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!rawUrl || !supabaseAnonKey) {
    return supabaseResponse;
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => SUPABASE_AUTH_COOKIE_PATTERN.test(cookie.name));
  if (!hasAuthCookie) {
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
    await supabase.auth.getUser();
  } catch {
    // Non-blocking fallback: never fail route transitions if auth sync fails
  }

  return supabaseResponse;
};