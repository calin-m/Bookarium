/**
 * @module src/app/(app)/u/[username]/profile-layout-utils
 * @scope Server-side public handle resolution and `BoundedLruCache`-backed metadata cache (`serverProfileCache`, `evictServerProfileCache`) powering `/u/[username]` layout metadata, `/api/profiles/card`, `/api/profiles/revalidate`, and privacy gates.
 * @invariant Anchor `serverProfileCache` on `globalThis` via `BoundedLruCache` bounded by `MAX_PROFILE_CACHE_ENTRIES` and `PROFILE_CACHE_TTL_MS` (`15s`, keeping cross-function `revalidateTag` lag bounded), expose surgical single-handle `evictServerProfileCache(rawUsername)` without flushing unrelated scholars, coalesce concurrent cold `fetchPublicScholarProfileSummary` lookups via `coalesceInFlight` backed by a per-handle 300s `createOptionalDataCache` (`['bookarium-public-scholar-summary-v1', normalized]`, tags `['scholar-profile', 'scholar-profile:<handle>']`, throwing `PrivateOrMissingScholarSentinel` on missing/private handles so negative and unavailable outcomes never persist in Data Cache), delegate handle normalization/validation (`isValidScholarHandle`, `normalizeScholarHandle`) and ADR-033 anti-enumeration profile/habit queries (`fetchPublicProfileRowByUsername`, `fetchPublicReadingHabitsRow`) to isomorphic `src/lib/public-profile-queries.ts`, never cache `'unavailable'` errors, and collapse private or missing accounts uniformly to `private_or_missing`.
 * @invariant Gate `fetchPublicScholarCardPayload` metric queries and pill formatting strictly behind `is_public = true` and `resolveShelfVisibilityFlags` (`show_streak`, `show_challenge`, `show_bookshelves`, `show_saved_books`, `show_custom_shelves`), scope its 300s `createOptionalDataCache` per handle (`['bookarium-public-scholar-card', normalized]`, tags `['scholar-card', 'scholar-card:<handle>']`), propagate `user_accolades` and `bookshelves` dependency errors inside `fetchPublicScholarCardPayloadUncached` so partial failures never enter `unstable_cache` / Edge CDN caches, throw `PrivateOrMissingScholarSentinel` on private/missing handles so `unstable_cache` never stores negative entries (catching it cleanly back to `{ status: 'private_or_missing' }`), and cap pinned bookplates at `MAX_PUBLIC_PINNED_BOOKPLATES`.
 * @rationale Reusing isomorphic `public-profile-queries.ts` behind a bounded server LRU cache guarantees client/server query parity and ADR-033 anti-enumeration across SSR metadata and OpenGraph card routes.
 * @adr ADR-033, ADR-055, ADR-080, ADR-086
 */

import { BoundedLruCache, coalesceInFlight } from '@/lib/bounded-lru';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  MAX_PUBLIC_PINNED_BOOKPLATES,
  PUBLIC_PROFILE_FULL_COLUMNS,
  PUBLIC_PROFILE_SUMMARY_COLUMNS,
  fetchPublicProfileRowByUsername,
  fetchPublicReadingHabitsRow,
  isPublicShelfEligible,
  isValidScholarHandle,
  normalizeScholarHandle,
  resolveShelfVisibilityFlags,
} from '@/lib/public-profile-queries';
import { resolvePublicReadingHabits } from '@/lib/reading-analytics';
import { buildProfileCardStatPills, resolveScholarInitials } from '@/lib/profile-card-export';
import { createOptionalDataCache } from '@/lib/server-data-cache';

export { normalizeScholarHandle };

export interface PublicScholarMetadataSummary {
  username: string;
  display_name: string | null;
  bio: string | null;
  bio_book_id?: number | null;
  bio_book_title?: string | null;
  bio_book_author?: string | null;
  is_public: boolean;
}

export type PublicScholarResolution =
  | { status: 'public'; profile: PublicScholarMetadataSummary }
  | { status: 'private_or_missing' }
  | { status: 'unavailable' };

export interface PublicScholarCardPayload {
  username: string;
  displayName: string;
  initials: string;
  memberSince: string;
  bio: string | null;
  bioBookTitle: string | null;
  bioBookAuthor: string | null;
  statsPills: string[];
}

export type PublicScholarCardResolution =
  | { status: 'public'; card: PublicScholarCardPayload }
  | { status: 'private_or_missing' }
  | { status: 'unavailable' };

interface ProfileCacheEntry {
  resolution: PublicScholarResolution;
  expiresAt: number;
}

export const MAX_PROFILE_CACHE_ENTRIES = 500;
export const PROFILE_CACHE_TTL_MS = 15 * 1000;

const serverProfileCache = new BoundedLruCache<string, ProfileCacheEntry>({
  maxEntries: MAX_PROFILE_CACHE_ENTRIES,
  globalKey: '__bookariumServerProfileCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

export function hasCachedScholarProfile(rawUsername: string): boolean {
  const key = normalizeScholarHandle(rawUsername);
  return serverProfileCache.has(key);
}

export function setServerProfileCache(
  rawUsername: string,
  resolution: PublicScholarResolution,
  ttlMs = PROFILE_CACHE_TTL_MS
): void {
  if (resolution.status === 'unavailable') return;
  const key = normalizeScholarHandle(rawUsername);
  serverProfileCache.set(key, {
    resolution,
    expiresAt: Date.now() + ttlMs,
  });
}

const inFlightProfileSummaries = new Map<string, Promise<PublicScholarResolution>>();

export function evictServerProfileCache(rawUsername: string): void {
  const key = normalizeScholarHandle(rawUsername);
  if (!key) return;
  serverProfileCache.delete(key);
  inFlightProfileSummaries.delete(key);
}

export function clearServerProfileCache(): void {
  serverProfileCache.clear();
  inFlightProfileSummaries.clear();
}

type CacheableScholarSummaryResolution = Exclude<
  PublicScholarResolution,
  { status: 'unavailable' | 'private_or_missing' }
>;

async function fetchPublicScholarSummaryUncached(
  normalized: string
): Promise<CacheableScholarSummaryResolution> {
  const supabase = createClient();
  const { data, error } = await fetchPublicProfileRowByUsername<PublicScholarMetadataSummary>(
    supabase,
    normalized,
    {
      selectColumns: PUBLIC_PROFILE_SUMMARY_COLUMNS,
      timeoutMs: 1500,
    }
  );

  if (error) {
    throw new Error('Scholar profile summary lookup unavailable');
  }

  if (!data) {
    throw new PrivateOrMissingScholarSentinel(normalized);
  }

  return {
    status: 'public',
    profile: {
      username: data.username,
      display_name: data.display_name,
      bio: data.bio,
      bio_book_id: data.bio_book_id ?? null,
      bio_book_title: data.bio_book_title ?? null,
      bio_book_author: data.bio_book_author ?? null,
      is_public: data.is_public,
    },
  };
}

const getCachedPublicScholarSummary = (normalized: string) =>
  createOptionalDataCache(
    fetchPublicScholarSummaryUncached,
    ['bookarium-public-scholar-summary-v1', normalized],
    { revalidate: 300, tags: ['scholar-profile', `scholar-profile:${normalized}`] }
  )(normalized);

/**
 * Resolves public-only scholar metadata by handle without leaking private or nonexistent
 * accounts (both collapse uniformly to `private_or_missing`, honoring ADR-033 anti-enumeration).
 */
export async function fetchPublicScholarProfileSummary(
  rawUsername: string
): Promise<PublicScholarResolution> {
  const normalized = normalizeScholarHandle(rawUsername);
  if (!isValidScholarHandle(normalized)) {
    return { status: 'private_or_missing' };
  }

  const cached = serverProfileCache.get(normalized);
  if (cached) {
    return cached.resolution;
  }

  if (!isSupabaseConfigured()) {
    return { status: 'unavailable' };
  }

  return coalesceInFlight(inFlightProfileSummaries, normalized, async () => {
    try {
      const publicResult = await getCachedPublicScholarSummary(normalized);
      setServerProfileCache(normalized, publicResult);
      return publicResult;
    } catch (err) {
      if (isPrivateOrMissingScholarError(err)) {
        const hidden: PublicScholarResolution = { status: 'private_or_missing' };
        setServerProfileCache(normalized, hidden);
        return hidden;
      }
      return { status: 'unavailable' };
    }
  });
}

interface ProfileCardDbRow {
  id: string;
  username: string | null;
  display_name: string | null;
  bio: string | null;
  bio_book_id?: number | null;
  bio_book_title?: string | null;
  bio_book_author?: string | null;
  is_public: boolean;
  show_streak: boolean;
  show_challenge: boolean;
  show_bookshelves: boolean;
  show_saved_books?: boolean;
  show_custom_shelves?: boolean;
  created_at: string;
}

class PrivateOrMissingScholarSentinel extends Error {
  constructor(username: string) {
    super(`SCHOLAR_PRIVATE_OR_MISSING:${username}`);
    this.name = 'PrivateOrMissingScholarSentinel';
  }
}

function isPrivateOrMissingScholarError(err: unknown): boolean {
  if (err instanceof PrivateOrMissingScholarSentinel) return true;
  return err instanceof Error && err.message.startsWith('SCHOLAR_PRIVATE_OR_MISSING:');
}

type CacheableScholarCardResolution = Exclude<
  PublicScholarCardResolution,
  { status: 'unavailable' | 'private_or_missing' }
>;

async function fetchPublicScholarCardPayloadUncached(
  normalized: string
): Promise<CacheableScholarCardResolution> {
  const supabase = createClient();
  const { data: row, error } = await fetchPublicProfileRowByUsername<ProfileCardDbRow>(
    supabase,
    normalized,
    {
      selectColumns: PUBLIC_PROFILE_FULL_COLUMNS,
      timeoutMs: 1500,
    }
  );

  if (error) {
    throw new Error('Scholar card profile lookup unavailable');
  }

  if (!row || !row.username) {
    throw new PrivateOrMissingScholarSentinel(normalized);
  }

  const shelfFlags = resolveShelfVisibilityFlags(row);
  const shouldFetchHabits = Boolean(row.show_streak || row.show_challenge);
  const shouldFetchShelves = Boolean(
    row.show_bookshelves && (shelfFlags.showSavedBooks || shelfFlags.showCustomShelves)
  );

  const [accoladesRes, habitsRow, shelvesRes] = await Promise.all([
    supabase
      .from('user_accolades')
      .select('accolade_id')
      .eq('user_id', row.id)
      .eq('is_pinned', true)
      .abortSignal(AbortSignal.timeout(1500)),
    shouldFetchHabits
      ? fetchPublicReadingHabitsRow(supabase, row.id, { timeoutMs: 1500 })
      : Promise.resolve(null),
    shouldFetchShelves
      ? supabase
          .from('bookshelves')
          .select('id, is_default, is_public')
          .eq('user_id', row.id)
          .abortSignal(AbortSignal.timeout(1500))
      : Promise.resolve({ data: null }),
  ]);

  if (accoladesRes?.error) {
    throw new Error(accoladesRes.error.message || 'Failed to load pinned accolades for scholar card.');
  }
  const shelvesError =
    shelvesRes && 'error' in shelvesRes ? (shelvesRes as { error?: { message?: string } | null }).error : null;
  if (shelvesError) {
    throw new Error(shelvesError.message || 'Failed to load bookshelves for scholar card.');
  }

  const pinnedAccoladesCount = Array.isArray(accoladesRes?.data)
    ? Math.min(MAX_PUBLIC_PINNED_BOOKPLATES, accoladesRes.data.length)
    : 0;
  const habits = shouldFetchHabits ? resolvePublicReadingHabits(habitsRow) : null;

  let publicShelvesCount = 0;
  if (shouldFetchShelves && Array.isArray(shelvesRes?.data)) {
    publicShelvesCount = shelvesRes.data.filter((s: { is_default: boolean; is_public?: boolean | null }) =>
      isPublicShelfEligible(s, shelfFlags)
    ).length;
  }

  const memberSince = (() => {
    try {
      const parsed = new Date(row.created_at);
      if (Number.isNaN(parsed.getTime())) return 'Ancient Scholar';
      return parsed.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    } catch {
      return 'Ancient Scholar';
    }
  })();

  const cleanHandle = row.username.trim();
  const displayName = row.display_name?.trim() || `@${cleanHandle}`;
  const hasBioBook =
    typeof row.bio_book_id === 'number' &&
    Number.isInteger(row.bio_book_id) &&
    row.bio_book_id > 0 &&
    Boolean(row.bio_book_title?.trim());

  const statsPills = buildProfileCardStatPills({
    showStreak: Boolean(row.show_streak),
    showChallenge: Boolean(row.show_challenge),
    showBookshelves: Boolean(row.show_bookshelves),
    currentStreak: habits?.current_streak ?? null,
    annualGoal: habits?.annual_goal ?? null,
    completedBooksCount: habits?.completed_books_count ?? null,
    pinnedAccoladesCount,
    publicShelvesCount,
  });

  return {
    status: 'public',
    card: {
      username: cleanHandle,
      displayName,
      initials: resolveScholarInitials(row.display_name, cleanHandle),
      memberSince,
      bio: row.bio?.trim() || null,
      bioBookTitle: hasBioBook ? row.bio_book_title!.trim() : null,
      bioBookAuthor: hasBioBook ? row.bio_book_author?.trim() || null : null,
      statsPills,
    },
  };
}

const getCachedPublicScholarCardPayload = (normalized: string) =>
  createOptionalDataCache(
    fetchPublicScholarCardPayloadUncached,
    ['bookarium-public-scholar-card', normalized],
    { revalidate: 300, tags: ['scholar-card', `scholar-card:${normalized}`] }
  )(normalized);

/**
 * Resolves full server-verified card payload (identity, motto + attribution, join date, and
 * privacy-gated summary stats) for `/api/profiles/card`, honoring ADR-033 anti-enumeration
 * and backed by Next.js cross-isolate Data Cache (`revalidate: 300s`, never caching outages).
 */
export async function fetchPublicScholarCardPayload(
  rawUsername: string
): Promise<PublicScholarCardResolution> {
  const normalized = normalizeScholarHandle(rawUsername);
  if (!isValidScholarHandle(normalized)) {
    return { status: 'private_or_missing' };
  }

  if (!isSupabaseConfigured()) {
    return { status: 'unavailable' };
  }

  try {
    return await getCachedPublicScholarCardPayload(normalized);
  } catch (err) {
    if (isPrivateOrMissingScholarError(err)) {
      return { status: 'private_or_missing' };
    }
    return { status: 'unavailable' };
  }
}
