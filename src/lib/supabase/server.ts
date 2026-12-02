/**
 * @module
 * @scope Request-scoped Next.js Server Component & Route Handler Supabase SSR client factory.
 * @invariant Bind per-request `cookies()` getters/setters while enforcing protocol-aware `secure` cookie flags, catching `cookieStore.set` read-only throws inside Server Components, and forwarding only sanitized User-Agent headers (`sanitizeForwardedUserAgent`).
 * @rationale Allows Server Components and `/auth/callback` route handlers to read authenticated Supabase sessions cleanly while preserving accurate multi-device session logs without crashing RSC renders.
 * @adr ADR-005, ADR-042
 */

import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import type { Database } from '@/types/database.types';
import { sanitizeSupabaseUrl, sanitizeForwardedUserAgent } from './client';

export interface ServerClientOptions {
  userAgent?: string | null;
  secure?: boolean;
}

async function resolveDefaultSecureCookie(explicitSecure?: boolean): Promise<boolean> {
  if (typeof explicitSecure === 'boolean') {
    return explicitSecure;
  }
  try {
    const headerStore = await headers();
    const forwardedProto = headerStore.get('x-forwarded-proto');
    if (forwardedProto) {
      const hops = forwardedProto
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean);
      if (hops.includes('https')) return true;
      if (hops.includes('http')) return false;
    }
    const host = (headerStore.get('host') || '').trim().toLowerCase();
    if (host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('[::1]')) {
      return false;
    }
  } catch {
    // Outside request scope (e.g. unit tests) — fall back safely below
  }
  return process.env.NODE_ENV === 'production';
}

export const createClient = async (options?: ServerClientOptions) => {
  const cookieStore = await cookies();
  const supabaseUrl = sanitizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
  const sanitizedUserAgent = sanitizeForwardedUserAgent(options?.userAgent);
  const secureCookie = await resolveDefaultSecureCookie(options?.secure);

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    ...(sanitizedUserAgent
      ? {
          global: {
            headers: {
              'user-agent': sanitizedUserAgent,
            },
          },
        }
      : {}),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options: cookieOptions }) => {
            cookieStore.set(name, value, {
              ...cookieOptions,
              secure: secureCookie || Boolean(cookieOptions?.secure),
            });
          });
        } catch {
          // Called from a Server Component. Ignored if middleware refreshes sessions.
        }
      },
    },
  });
};