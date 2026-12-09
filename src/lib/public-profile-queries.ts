/**
 * @module src/lib/public-profile-queries
 * @scope Strictly isomorphic Supabase public scholar profile, reading habit RPC (`get_public_profile_by_username`, `get_public_reading_habits`), handle regex/normalization (`VALID_HANDLE_REGEX`, `normalizeScholarHandle`, `isValidScholarHandle`), and shelf visibility helpers (`PUBLIC_PROFILE_SUMMARY_COLUMNS`, `PUBLIC_PROFILE_FULL_COLUMNS`, `MAX_PUBLIC_PINNED_BOOKPLATES`, `resolveShelfVisibilityFlags`, `isPublicShelfEligible`, `fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`).
 * @invariant Keep zero `next/cache` or server-only LRU imports so browser and Edge/SSR callers share identical validation, use `get_public_profile_by_username` RPC-first with escaped `.ilike()` (`escapePostgrestIlikePattern`) and exact lowercase equality checks (`ADR-033` anti-enumeration), clamp public bookplate queries cleanly to `MAX_PUBLIC_PINNED_BOOKPLATES`, and enforce optional `timeoutMs` `AbortSignal` bounds across both profile and reading-habit (`get_public_reading_habits`) RPCs as well as table fallbacks.
 * @rationale Sharing one dependency-free query and handle-validation module prevents SSR vs. client drift on `/u/[username]` and `/api/profiles/card` without triggering client-to-server Next.js bundle violations.
 * @adr ADR-033, ADR-080, ADR-086, ADR-087
 */

import { escapePostgrestIlikePattern } from '@/lib/api-utils';
import type { HabitTelemetryRow } from '@/lib/reading-analytics';

export const VALID_HANDLE_REGEX = /^[a-z0-9_-]{1,40}$/;
export const MAX_PUBLIC_PINNED_BOOKPLATES = 3;

export const PUBLIC_PROFILE_SUMMARY_COLUMNS =
  'display_name, username, bio, bio_book_id, bio_book_title, bio_book_author, is_public' as const;

export const PUBLIC_PROFILE_FULL_COLUMNS =
  'id, display_name, username, bio, bio_book_id, bio_book_title, bio_book_author, is_public, show_streak, show_challenge, show_bookshelves, show_saved_books, show_custom_shelves, created_at' as const;

export interface PublicProfileQueryError {
  code?: string;
  message?: string;
}

interface MaybeSingleChain<T> {
  maybeSingle: () => Promise<{ data: T | null; error: PublicProfileQueryError | null }>;
}

interface AbortableMaybeSingleChain<T> extends MaybeSingleChain<T> {
  abortSignal?: (signal: AbortSignal) => MaybeSingleChain<T>;
}

interface ProfilesIlikeChain<T> {
  eq: (column: string, value: unknown) => AbortableMaybeSingleChain<T>;
}

interface HabitsEqChain<T> {
  eq: (column: string, value: unknown) => AbortableMaybeSingleChain<T>;
}

interface QueryClientLike {
  rpc?: (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: PublicProfileQueryError | null }> & {
    abortSignal?: (
      signal: AbortSignal
    ) => Promise<{ data: unknown; error: PublicProfileQueryError | null }>;
  };
  from: (table: string) => {
    select: (columns: string) => {
      ilike: (column: string, pattern: string) => ProfilesIlikeChain<unknown>;
      eq: (column: string, value: unknown) => AbortableMaybeSingleChain<unknown> & HabitsEqChain<unknown>;
    };
  };
}

export interface ShelfVisibilityFlags {
  showSavedBooks: boolean;
  showCustomShelves: boolean;
}

/**
 * Decodes and canonicalizes a route/query scholar handle cleanly without throwing on malformed `%` sequences.
 */
export function normalizeScholarHandle(rawUsername: string): string {
  try {
    return decodeURIComponent(rawUsername).toLowerCase().trim();
  } catch {
    return rawUsername.toLowerCase().trim();
  }
}

export function isValidScholarHandle(normalizedHandle: string): boolean {
  return Boolean(normalizedHandle && VALID_HANDLE_REGEX.test(normalizedHandle));
}

export function resolveShelfVisibilityFlags(profile: {
  show_bookshelves?: boolean | null;
  show_saved_books?: boolean | null;
  show_custom_shelves?: boolean | null;
}): ShelfVisibilityFlags {
  return {
    showSavedBooks: profile.show_saved_books ?? profile.show_bookshelves ?? true,
    showCustomShelves: profile.show_custom_shelves ?? profile.show_bookshelves ?? true,
  };
}

export function isPublicShelfEligible(
  shelf: { is_default: boolean; is_public?: boolean | null },
  flags: ShelfVisibilityFlags
): boolean {
  return (shelf.is_default ? flags.showSavedBooks : flags.showCustomShelves) && shelf.is_public !== false;
}

function isMissingProfileRpcError(error: PublicProfileQueryError | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    String(error.message || '').toLowerCase().includes('get_public_profile_by_username')
  );
}

/**
 * Resolves a public scholar profile row via index-aligned `get_public_profile_by_username` RPC
 * with fallback to escaped `.ilike()` + exact normalized lowercase handle comparison (`ADR-033`).
 * Strictly isomorphic: zero server-only (`next/cache`, `next/headers`) imports.
 */
export async function fetchPublicProfileRowByUsername<
  TRow extends { username?: string | null; is_public?: boolean }
>(
  supabase: unknown,
  normalizedUsername: string,
  options: {
    selectColumns: string;
    timeoutMs?: number;
    fallbackOnAnyRpcError?: boolean;
  }
): Promise<{ data: TRow | null; error: PublicProfileQueryError | null }> {
  const client = supabase as QueryClientLike;
  const { selectColumns, timeoutMs, fallbackOnAnyRpcError = false } = options;

  let data: TRow | null = null;
  let error: PublicProfileQueryError | null = null;
  let usedRpc = false;

  if (typeof client.rpc === 'function') {
    if (fallbackOnAnyRpcError) {
      try {
        const rpcQuery = client.rpc('get_public_profile_by_username', {
          target_username: normalizedUsername,
        });
        const rpcRes =
          timeoutMs !== undefined && rpcQuery && typeof rpcQuery.abortSignal === 'function'
            ? await rpcQuery.abortSignal(AbortSignal.timeout(timeoutMs))
            : await rpcQuery;
        if (!rpcRes?.error && Array.isArray(rpcRes?.data)) {
          usedRpc = true;
          data = (rpcRes.data[0] as TRow | undefined) ?? null;
        }
      } catch {
        // Fall through to legacy table query when RPC is unavailable in mock/legacy environments
      }
    } else {
      const rpcQuery = client.rpc('get_public_profile_by_username', {
        target_username: normalizedUsername,
      });
      const rpcRes =
        timeoutMs !== undefined && rpcQuery && typeof rpcQuery.abortSignal === 'function'
          ? await rpcQuery.abortSignal(AbortSignal.timeout(timeoutMs))
          : await rpcQuery;
      const rpcErr = rpcRes?.error ?? null;
      if (rpcErr && !isMissingProfileRpcError(rpcErr)) {
        usedRpc = true;
        error = rpcErr;
      } else if (!rpcErr && Array.isArray(rpcRes?.data)) {
        usedRpc = true;
        data = (rpcRes.data[0] as TRow | undefined) ?? null;
      }
    }
  }

  if (!usedRpc) {
    const baseQuery = client
      .from('profiles')
      .select(selectColumns)
      .ilike('username', escapePostgrestIlikePattern(normalizedUsername))
      .eq('is_public', true);
    const fallbackRes =
      timeoutMs !== undefined && typeof baseQuery.abortSignal === 'function'
        ? await baseQuery.abortSignal(AbortSignal.timeout(timeoutMs)).maybeSingle()
        : await baseQuery.maybeSingle();
    data = (fallbackRes?.data as TRow | null) ?? null;
    error = fallbackRes?.error ?? null;
  }

  if (error) {
    return { data: null, error };
  }

  if (
    !data ||
    !data.is_public ||
    !data.username ||
    data.username.toLowerCase() !== normalizedUsername
  ) {
    return { data: null, error: null };
  }

  return { data, error: null };
}

/**
 * Resolves public scholar habit telemetry via `get_public_reading_habits` RPC
 * with fallback to direct `user_reading_habits` table read.
 */
export async function fetchPublicReadingHabitsRow(
  supabase: unknown,
  targetUserId: string,
  options?: { timeoutMs?: number }
): Promise<HabitTelemetryRow | null> {
  const client = supabase as QueryClientLike;
  const timeoutMs = options?.timeoutMs;

  if (typeof client.rpc === 'function') {
    try {
      const rpcQuery = client.rpc('get_public_reading_habits', {
        target_user_id: targetUserId,
      });
      const rpcRes =
        timeoutMs !== undefined && rpcQuery && typeof rpcQuery.abortSignal === 'function'
          ? await rpcQuery.abortSignal(AbortSignal.timeout(timeoutMs))
          : await rpcQuery;
      if (!rpcRes?.error) {
        const first = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
        return (first as HabitTelemetryRow | null) ?? null;
      }
    } catch {
      // Fall through to legacy table query when RPC is unavailable in mock/legacy environments
    }
  }

  const baseQuery = client
    .from('user_reading_habits')
    .select('annual_goal, active_dates, completed_books_count')
    .eq('user_id', targetUserId);
  const legacyRes =
    timeoutMs !== undefined && typeof baseQuery.abortSignal === 'function'
      ? await baseQuery.abortSignal(AbortSignal.timeout(timeoutMs)).maybeSingle()
      : await baseQuery.maybeSingle();
  return (legacyRes?.data as HabitTelemetryRow | null) ?? null;
}
