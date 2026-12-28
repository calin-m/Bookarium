/**
 * @module src/lib/fellowship-cloud-sync
 * @scope Privacy-safe scholar identity resolution, `public.get_fellow_profiles()` hydration, coalesced `reader_circles` / `symposium_sessions` synchronization (`executeFetchFellowshipData`, `fellowshipSyncController` via `createUserSyncController`), debounced symposium progress uploads (`executeSyncSymposiumProgress`, `SYMPOSIUM_PROGRESS_DEBOUNCE_MS`), and write-only pre-sign-out flushing (`executeFlushPendingSymposiumProgress`).
 * @invariant Treat blank, `'scholar'`, and `'fellow_scholar'` strings as replaceable placeholders (`isPlaceholderUsername`), cache resolved non-placeholder fellow profile identities in a bounded 15-minute `BoundedLruCache` (`FELLOW_PROFILE_CACHE_TTL_MS`, `clearFellowProfileCache`), chunk `get_fellow_profiles(target_user_ids)` RPC lookups into `FELLOW_PROFILE_RPC_BATCH_SIZE` (`200`) batches matching SQL's slice cap, paginate `reader_circles` and `symposium_sessions` pulls via `fetchPaginatedUserRows` (`FELLOWSHIP_SYNC_MAX_ROWS = 5000`) with duck-typed secondary `.order('id', { ascending: true })` tie-breaking, select explicit slim column lists (no `select('*')`), hydrate lean DB rows via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow`, gate fellow marginalia queries via `hasReadableSymposiums` (`status IN ('active', 'completed')`), and validate all participant UUIDs via `isSafePostgrestFilterId()` before `.or()` filter assembly.
 * @invariant Guard `executeFetchFellowshipData` and `executeFlushPendingSymposiumProgress` behind `verifyActiveCloudSession` and `fellowshipSyncController` (`invalidateFellowshipAndAnnotationCooldowns`), reset timers cleanly on store resets (`clearSymposiumDebounceTimer`, `clearAllSymposiumDebounceTimers`, `resetFellowshipSyncState`, `isFellowshipSyncedForUser`), and debounce mid-book online `executeSyncSymposiumProgress` writes via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS` while flushing `>= 100%` completions, offline entries, and pending updates cleanly inside `executeFlushPendingSymposiumProgress` (re-queueing when offline or transiently failing, aborting without re-populating `pendingSymposiumProgress` if `verifyActiveCloudSession` triggers sign-out teardown / account switch, and duck-typing `.select(...).maybeSingle()` on `symposium_sessions` updates to merge server-promoted `'completed'` status and fresh companion progress immediately).
 * @rationale Keeping `public.profiles` as the single source of truth alongside coalesced RPC hydration and PostgREST filter validation eliminates profile cascade triggers while protecting companion progress across debounced page turns and voluntary sign-out.
 * @adr ADR-033, ADR-055, ADR-068, ADR-080, ADR-086, ADR-087
 */

import { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';
import {
  useAuthStore,
  hasVerifiedCloudSyncSession,
} from '@/stores/useAuthStore';
import { createUserSyncController, fetchPaginatedUserRows } from '@/lib/sync-primitives';
import { BoundedLruCache } from '@/lib/bounded-lru';
import type {
  Profile,
  ReaderCircleDbRow,
  ReaderCircleRow,
  SymposiumSessionDbRow,
  SymposiumSessionRow,
} from '@/types/database.types';

export const SYMPOSIUM_PROGRESS_DEBOUNCE_MS = 5_000;
export const FELLOW_PROFILE_RPC_BATCH_SIZE = 200;
export const FELLOWSHIP_SYNC_MAX_ROWS = 5000;
const SAFE_POSTGREST_FILTER_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Guards identifiers interpolated into PostgREST `.or(...)` filter expressions so
 * commas, parentheses, dots, wildcards, or whitespace can never alter filter grammar.
 */
export function isSafePostgrestFilterId(value: string | null | undefined): value is string {
  return typeof value === 'string' && SAFE_POSTGREST_FILTER_ID_REGEX.test(value);
}

export function extractSupabaseWriteError(
  result: unknown,
  fallbackMessage: string
): Error | null {
  if (!result || typeof result !== 'object' || !('error' in result)) {
    return null;
  }
  const err = (result as { error?: unknown }).error;
  if (!err) return null;
  if (err instanceof Error) return err;
  if (
    typeof err === 'object' &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    return new Error((err as { message: string }).message || fallbackMessage);
  }
  return new Error(fallbackMessage);
}

export interface PendingSymposiumProgressUpdate {
  chapterIndex: number;
  progressPct: number;
  status: SymposiumSessionRow['status'];
  isHost: boolean;
  updatedAt: string;
}

export interface FellowshipSyncSlice {
  circles: ReaderCircleRow[];
  symposiums: SymposiumSessionRow[];
  pendingSymposiumProgress: Record<string, PendingSymposiumProgressUpdate>;
  isLoading: boolean;
  error: string | null;
  flushPendingSymposiumProgress: (explicitUserId?: string) => Promise<void>;
}

export type FellowshipGetState = () => FellowshipSyncSlice;
export type FellowshipSetState = (
  partial:
    | Partial<FellowshipSyncSlice>
    | ((state: FellowshipSyncSlice) => Partial<FellowshipSyncSlice>)
) => void;

export const READER_CIRCLE_SELECT_COLUMNS =
  'id, requester_id, recipient_id, status, created_at, updated_at';
export const SYMPOSIUM_SESSION_SELECT_COLUMNS =
  'id, book_id, book_title, host_id, fellow_id, status, host_chapter, host_progress, fellow_chapter, fellow_progress, created_at, updated_at';

const fellowshipSyncController = createUserSyncController();

interface DebouncedSymposiumProgressEntry {
  userId: string;
  sessionId: string;
  chapterIndex: number;
  progressPct: number;
  status: SymposiumSessionRow['status'];
  isHost: boolean;
  updatedAt: string;
}

const symposiumDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingDebouncedSymposiumUpdates = new Map<string, DebouncedSymposiumProgressEntry>();
const activePrePullFlushUsers = new Set<string>();

export function clearSymposiumDebounceTimer(sessionId: string): void {
  const existing = symposiumDebounceTimers.get(sessionId);
  if (existing !== undefined) {
    clearTimeout(existing);
    symposiumDebounceTimers.delete(sessionId);
  }
}

export function clearAllSymposiumDebounceTimers(): void {
  symposiumDebounceTimers.forEach((timer) => clearTimeout(timer));
  symposiumDebounceTimers.clear();
  pendingDebouncedSymposiumUpdates.clear();
}

export function hasPendingDebouncedSymposiumProgressForUser(userId: string): boolean {
  for (const entry of pendingDebouncedSymposiumUpdates.values()) {
    if (entry.userId === userId) return true;
  }
  return false;
}

export function isFellowshipSyncedForUser(userId: string): boolean {
  return fellowshipSyncController.hasSynced(userId);
}

const FELLOW_PROFILE_CACHE_TTL_MS = 15 * 60 * 1000;
interface CachedFellowProfileEntry {
  identity: ScholarProfileIdentity;
  expiresAt: number;
}
const fellowProfileCache = new BoundedLruCache<string, CachedFellowProfileEntry>({
  maxEntries: 500,
  isExpired: (entry, now) => entry.expiresAt <= now,
});

export function clearFellowProfileCache(): void {
  fellowProfileCache.clear();
}

export function resetFellowshipSyncState(): void {
  clearAllSymposiumDebounceTimers();
  fellowshipSyncController.invalidateCooldown();
  fellowProfileCache.clear();
}

export async function invalidateFellowshipAndAnnotationCooldowns(userId?: string): Promise<void> {
  fellowshipSyncController.invalidateCooldown(userId);
  try {
    const { invalidateAnnotationSyncCooldown } = await import('@/stores/useAnnotationStore');
    invalidateAnnotationSyncCooldown(userId);
  } catch {
    // Non-blocking fallback
  }
}

export function buildSymposiumProgressPatch(entry: {
  isHost: boolean;
  chapterIndex: number;
  progressPct: number;
  status: SymposiumSessionRow['status'];
  updatedAt: string;
}) {
  return entry.isHost
    ? {
        host_chapter: entry.chapterIndex,
        host_progress: entry.progressPct,
        status: entry.status,
        updated_at: entry.updatedAt,
      }
    : {
        fellow_chapter: entry.chapterIndex,
        fellow_progress: entry.progressPct,
        status: entry.status,
        updated_at: entry.updatedAt,
      };
}

export interface ScholarProfileIdentity {
  username: string | null;
  display_name: string | null;
  is_public?: boolean | null;
}

export type LegacyOrLeanReaderCircleRow = ReaderCircleDbRow &
  Partial<
    Pick<
      ReaderCircleRow,
      | 'requester_username'
      | 'requester_display_name'
      | 'requester_is_public'
      | 'recipient_username'
      | 'recipient_display_name'
      | 'recipient_is_public'
    >
  >;

export type LegacyOrLeanSymposiumSessionRow = SymposiumSessionDbRow &
  Partial<
    Pick<
      SymposiumSessionRow,
      | 'host_username'
      | 'host_display_name'
      | 'host_is_public'
      | 'fellow_username'
      | 'fellow_display_name'
      | 'fellow_is_public'
    >
  >;

export function isPlaceholderUsername(username?: string | null): boolean {
  if (!username) return true;
  const clean = username.trim().toLowerCase();
  return clean === '' || clean === 'scholar' || clean === 'fellow_scholar';
}

export function formatFellowScholarLabel(
  displayName?: string | null,
  username?: string | null
): string {
  const cleanDisplayName = displayName?.trim();
  const cleanUsername = username?.trim();
  const isPlaceholder = isPlaceholderUsername(cleanUsername);

  if (
    cleanDisplayName &&
    !isPlaceholder &&
    cleanUsername &&
    cleanDisplayName !== cleanUsername
  ) {
    return `${cleanDisplayName} (@${cleanUsername})`;
  }
  if (!isPlaceholder && cleanUsername) {
    return `@${cleanUsername}`;
  }
  return cleanDisplayName && !isPlaceholderUsername(cleanDisplayName)
    ? cleanDisplayName
    : 'Fellow Scholar';
}

export function healProfileIdentity(
  profileMap: Map<string, ScholarProfileIdentity>,
  userId: string,
  currentUsername: string = '',
  currentDisplayName: string = ''
): [string, string] {
  const p = profileMap.get(userId);
  if (!p) {
    return [currentUsername || 'scholar', currentDisplayName || 'Scholar'];
  }
  const authoritativeUsername =
    p.username && !isPlaceholderUsername(p.username) ? p.username : null;
  const authoritativeDisplayName = p.display_name?.trim() || null;

  return [
    authoritativeUsername || currentUsername || 'scholar',
    authoritativeDisplayName || currentDisplayName || 'Scholar',
  ];
}

export function resolveProfileIsPublic(
  profileMap: Map<string, ScholarProfileIdentity>,
  userId: string,
  fallbackIsPublic?: boolean
): boolean {
  const p = profileMap.get(userId);
  if (p && typeof p.is_public === 'boolean') {
    return p.is_public;
  }
  return Boolean(fallbackIsPublic);
}

/**
 * Hydrates a normalized `public.reader_circles` row with authoritative scholar usernames,
 * display names, and public sanctuary flags resolved from `public.profiles`, falling back to
 * any legacy row fields or cached local identities when offline.
 */
export function hydrateReaderCircleRow(
  row: LegacyOrLeanReaderCircleRow,
  profileMap: Map<string, ScholarProfileIdentity>,
  fallbackIdentities?: Map<string, ScholarProfileIdentity>
): ReaderCircleRow {
  const reqFallback = fallbackIdentities?.get(row.requester_id);
  const recFallback = fallbackIdentities?.get(row.recipient_id);

  const [reqU, reqD] = healProfileIdentity(
    profileMap,
    row.requester_id,
    row.requester_username || reqFallback?.username || '',
    row.requester_display_name || reqFallback?.display_name || ''
  );
  const [recU, recD] = healProfileIdentity(
    profileMap,
    row.recipient_id,
    row.recipient_username || recFallback?.username || '',
    row.recipient_display_name || recFallback?.display_name || ''
  );
  const reqPublic = resolveProfileIsPublic(
    profileMap,
    row.requester_id,
    row.requester_is_public ?? Boolean(reqFallback?.is_public)
  );
  const recPublic = resolveProfileIsPublic(
    profileMap,
    row.recipient_id,
    row.recipient_is_public ?? Boolean(recFallback?.is_public)
  );

  return {
    ...row,
    requester_username: reqU,
    requester_display_name: reqD,
    requester_is_public: reqPublic,
    recipient_username: recU,
    recipient_display_name: recD,
    recipient_is_public: recPublic,
  };
}

/**
 * Hydrates a normalized `public.symposium_sessions` row with authoritative scholar usernames,
 * display names, and public sanctuary flags resolved from `public.profiles`, falling back to
 * any legacy row fields or cached local identities when offline.
 */
export function hydrateSymposiumSessionRow(
  row: LegacyOrLeanSymposiumSessionRow,
  profileMap: Map<string, ScholarProfileIdentity>,
  fallbackIdentities?: Map<string, ScholarProfileIdentity>
): SymposiumSessionRow {
  const hostFallback = fallbackIdentities?.get(row.host_id);
  const fellowFallback = fallbackIdentities?.get(row.fellow_id);

  const [hostU, hostD] = healProfileIdentity(
    profileMap,
    row.host_id,
    row.host_username || hostFallback?.username || '',
    row.host_display_name || hostFallback?.display_name || ''
  );
  const [fellowU, fellowD] = healProfileIdentity(
    profileMap,
    row.fellow_id,
    row.fellow_username || fellowFallback?.username || '',
    row.fellow_display_name || fellowFallback?.display_name || ''
  );
  const hostPublic = resolveProfileIsPublic(
    profileMap,
    row.host_id,
    row.host_is_public ?? Boolean(hostFallback?.is_public)
  );
  const fellowPublic = resolveProfileIsPublic(
    profileMap,
    row.fellow_id,
    row.fellow_is_public ?? Boolean(fellowFallback?.is_public)
  );

  return {
    ...row,
    host_username: hostU,
    host_display_name: hostD,
    host_is_public: hostPublic,
    fellow_username: fellowU,
    fellow_display_name: fellowD,
    fellow_is_public: fellowPublic,
  };
}

/**
 * Batch-fetches scholar identities (`id`, `username`, `display_name`, `is_public`) via the
 * privacy-scoped `public.get_fellow_profiles(target_user_ids)` RPC (falling back to a minimal
 * column query only when the RPC is unavailable in legacy/test environments) and returns a
 * lookup map keyed by `user_id`. Gracefully returns an empty map when offline or if the query fails.
 */
export async function fetchScholarProfilesMap(
  supabase: ReturnType<typeof createClient>,
  userIds: string[],
  options?: { bypassCache?: boolean }
): Promise<Map<string, ScholarProfileIdentity>> {
  const profileMap = new Map<string, ScholarProfileIdentity>();
  if (!supabase || !Array.isArray(userIds) || userIds.length === 0) {
    return profileMap;
  }

  const bypassCache = Boolean(options?.bypassCache);
  const missingIds: string[] = [];
  const seen = new Set<string>();
  for (const id of userIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!bypassCache) {
      const cached = fellowProfileCache.get(id);
      if (cached && !isPlaceholderUsername(cached.identity.username)) {
        profileMap.set(id, cached.identity);
        continue;
      }
    }
    missingIds.push(id);
  }

  if (missingIds.length === 0) {
    return profileMap;
  }

  const recordRows = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const p of rows as Array<{
      id: string;
      username: string | null;
      display_name: string | null;
      is_public?: boolean | null;
    }>) {
      if (p?.id) {
        const entry: ScholarProfileIdentity = {
          username: p.username,
          display_name: p.display_name,
          ...(typeof p.is_public === 'boolean' ? { is_public: p.is_public } : {}),
        };
        profileMap.set(p.id, entry);
        if (!isPlaceholderUsername(entry.username)) {
          fellowProfileCache.set(p.id, {
            identity: entry,
            expiresAt: Date.now() + FELLOW_PROFILE_CACHE_TTL_MS,
          });
        }
      }
    }
  };

  try {
    if (typeof supabase.rpc === 'function') {
      let rpcSucceeded = true;
      for (let i = 0; i < missingIds.length; i += FELLOW_PROFILE_RPC_BATCH_SIZE) {
        const chunk = missingIds.slice(i, i + FELLOW_PROFILE_RPC_BATCH_SIZE);
        const rpcRes = await supabase.rpc('get_fellow_profiles', {
          target_user_ids: chunk,
        });
        if (!rpcRes?.error && Array.isArray(rpcRes?.data)) {
          recordRows(rpcRes.data);
        } else {
          rpcSucceeded = false;
          break;
        }
      }
      if (rpcSucceeded) {
        return profileMap;
      }
    }
  } catch {
    // Fall through to legacy column-scoped lookup if RPC is unavailable
  }

  try {
    for (let i = 0; i < missingIds.length; i += FELLOW_PROFILE_RPC_BATCH_SIZE) {
      const chunk = missingIds.slice(i, i + FELLOW_PROFILE_RPC_BATCH_SIZE);
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('id, username, display_name, is_public')
        .in('id', chunk);
      recordRows(profilesData);
    }
  } catch {
    // Non-blocking fallback when profiles query is unavailable or offline
  }

  return profileMap;
}

/**
 * Returns true when `userId` participates in at least one `active` or `completed`
 * Literary Symposium session (optionally narrowed to a specific `bookId`),
 * mirroring the PostgreSQL `user_annotations` Fellow RLS visibility predicate.
 */
export function hasReadableSymposiums(
  symposiums: ReadonlyArray<
    Pick<SymposiumSessionRow, 'book_id' | 'host_id' | 'fellow_id' | 'status'>
  >,
  userId?: string | null,
  bookId?: number
): boolean {
  if (!userId) return false;
  return symposiums.some(
    (s) =>
      (s.status === 'active' || s.status === 'completed') &&
      (s.host_id === userId || s.fellow_id === userId) &&
      (bookId === undefined || s.book_id === bookId)
  );
}

export async function resolveSelfScholarIdentity(
  currentUser: User,
  currentProfile: Profile | null,
  supabase: ReturnType<typeof createClient>
): Promise<{ myUsername: string; myDisplayName: string }> {
  let myUsername = currentProfile?.username || '';
  let myDisplayName =
    currentProfile?.display_name || currentUser.user_metadata?.display_name || '';

  if (isPlaceholderUsername(myUsername) && supabase) {
    try {
      const { data: selfProf } = await supabase
        .from('profiles')
        .select('username, display_name')
        .eq('id', currentUser.id)
        .maybeSingle();
      if (selfProf?.username) myUsername = selfProf.username;
      if (selfProf?.display_name) myDisplayName = selfProf.display_name;
    } catch {
      // Non-blocking fallback
    }
  }
  return {
    myUsername: myUsername || 'scholar',
    myDisplayName: myDisplayName || 'Scholar',
  };
}

export function executeFetchFellowshipData(
  explicitUserId: string | undefined,
  options: { minSyncIntervalMs?: number } | undefined,
  get: FellowshipGetState,
  set: FellowshipSetState
): Promise<void> {
  const authState = useAuthStore.getState();
  const userId = explicitUserId || authState.user?.id;
  if (!userId) return Promise.resolve();

  const hasPendingWork =
    Object.keys(get().pendingSymposiumProgress).length > 0 ||
    hasPendingDebouncedSymposiumProgressForUser(userId);

  return fellowshipSyncController.run(
    userId,
    {
      minSyncIntervalMs: options?.minSyncIntervalMs,
      hasPendingWork,
      checkOnline: true,
    },
    async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const supabase = createClient();
      if (!supabase) return;
      if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
        return;
      }

      // Flush both in-memory debounced updates and queued offline symposium updates before pulling
      if (
        hasPendingDebouncedSymposiumProgressForUser(userId) ||
        Object.keys(get().pendingSymposiumProgress).length > 0
      ) {
        activePrePullFlushUsers.add(userId);
        try {
          await get().flushPendingSymposiumProgress(userId);
        } finally {
          activePrePullFlushUsers.delete(userId);
        }
      }

      set({ isLoading: true, error: null });
      try {
        if (!isSafePostgrestFilterId(userId)) {
          set({ isLoading: false, error: 'Invalid user identifier.' });
          return;
        }
        const withSecondaryIdOrder = (query: unknown) => {
          const orderFn = (query as { order?: unknown })?.order;
          return typeof orderFn === 'function'
            ? (
                query as {
                  order: (col: string, opts: { ascending: boolean }) => unknown;
                }
              ).order('id', { ascending: true })
            : query;
        };
        const [circlesRes, symposiumsRes] = await Promise.all([
          fetchPaginatedUserRows<LegacyOrLeanReaderCircleRow>(
            () =>
              withSecondaryIdOrder(
                supabase
                  .from('reader_circles')
                  .select(READER_CIRCLE_SELECT_COLUMNS)
                  .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
                  .order('created_at', { ascending: false })
              ),
            { pageSize: 1000, maxRows: FELLOWSHIP_SYNC_MAX_ROWS }
          ),
          fetchPaginatedUserRows<LegacyOrLeanSymposiumSessionRow>(
            () =>
              withSecondaryIdOrder(
                supabase
                  .from('symposium_sessions')
                  .select(SYMPOSIUM_SESSION_SELECT_COLUMNS)
                  .or(`host_id.eq.${userId},fellow_id.eq.${userId}`)
                  .order('updated_at', { ascending: false })
              ),
            { pageSize: 1000, maxRows: FELLOWSHIP_SYNC_MAX_ROWS }
          ),
        ]);

        const rawCircles: LegacyOrLeanReaderCircleRow[] =
          !circlesRes.error && !circlesRes.nonArrayFirstPage
            ? circlesRes.data
            : get().circles;
        const rawSymposiums: LegacyOrLeanSymposiumSessionRow[] =
          !symposiumsRes.error && !symposiumsRes.nonArrayFirstPage
            ? symposiumsRes.data
            : get().symposiums;

        // Build offline-safe fallback identities from previously hydrated rows + current user auth state
        const fallbackIdentities = new Map<string, ScholarProfileIdentity>();
        const recordFallback = (
          id?: string,
          username?: string,
          displayName?: string,
          isPublic?: boolean
        ) => {
          if (!id) return;
          const existing = fallbackIdentities.get(id);
          const nextUsername =
            username && !isPlaceholderUsername(username)
              ? username
              : existing?.username || username || null;
          const nextDisplayName = displayName?.trim() || existing?.display_name || null;
          const nextIsPublic =
            typeof isPublic === 'boolean' ? isPublic : existing?.is_public;
          fallbackIdentities.set(id, {
            username: nextUsername,
            display_name: nextDisplayName,
            ...(typeof nextIsPublic === 'boolean' ? { is_public: nextIsPublic } : {}),
          });
        };
        for (const existingCircle of get().circles) {
          recordFallback(
            existingCircle.requester_id,
            existingCircle.requester_username,
            existingCircle.requester_display_name,
            existingCircle.requester_is_public
          );
          recordFallback(
            existingCircle.recipient_id,
            existingCircle.recipient_username,
            existingCircle.recipient_display_name,
            existingCircle.recipient_is_public
          );
        }
        for (const existingSym of get().symposiums) {
          recordFallback(
            existingSym.host_id,
            existingSym.host_username,
            existingSym.host_display_name,
            existingSym.host_is_public
          );
          recordFallback(
            existingSym.fellow_id,
            existingSym.fellow_username,
            existingSym.fellow_display_name,
            existingSym.fellow_is_public
          );
        }

        const liveAuthState = useAuthStore.getState();
        const selfProfile = liveAuthState.profile;
        const selfDisplayName =
          selfProfile?.display_name ||
          (typeof liveAuthState.user?.user_metadata?.display_name === 'string'
            ? liveAuthState.user.user_metadata.display_name
            : null);
        if (selfProfile?.username || selfDisplayName) {
          recordFallback(
            userId,
            selfProfile?.username || undefined,
            selfDisplayName || undefined,
            selfProfile?.is_public
          );
        }

        // Collect participant IDs across circles and symposiums for a single batched public.profiles lookup
        const participantIds = new Set<string>();
        const needsSelfProfileFetch = isPlaceholderUsername(selfProfile?.username);
        for (const c of rawCircles) {
          if (c.requester_id && (c.requester_id !== userId || needsSelfProfileFetch)) {
            participantIds.add(c.requester_id);
          }
          if (c.recipient_id && (c.recipient_id !== userId || needsSelfProfileFetch)) {
            participantIds.add(c.recipient_id);
          }
        }
        for (const s of rawSymposiums) {
          if (s.host_id && (s.host_id !== userId || needsSelfProfileFetch)) {
            participantIds.add(s.host_id);
          }
          if (s.fellow_id && (s.fellow_id !== userId || needsSelfProfileFetch)) {
            participantIds.add(s.fellow_id);
          }
        }

        const profileMap =
          participantIds.size > 0
            ? await fetchScholarProfilesMap(supabase, Array.from(participantIds))
            : new Map<string, ScholarProfileIdentity>();

        if (!profileMap.has(userId) && (selfProfile?.username || selfDisplayName)) {
          profileMap.set(userId, {
            username: selfProfile?.username || null,
            display_name: selfDisplayName || null,
            is_public: Boolean(selfProfile?.is_public),
          });
        }

        const healedCircles: ReaderCircleRow[] = rawCircles.map((c) =>
          hydrateReaderCircleRow(c, profileMap, fallbackIdentities)
        );
        const healedSymposiums: SymposiumSessionRow[] = rawSymposiums.map((s) =>
          hydrateSymposiumSessionRow(s, profileMap, fallbackIdentities)
        );

        set({
          circles: healedCircles,
          symposiums: healedSymposiums,
          isLoading: false,
        });

        if (!circlesRes.error && !symposiumsRes.error) {
          fellowshipSyncController.markSynced(userId);
        }

        if (!symposiumsRes.error && symposiumsRes.data) {
          try {
            const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
            useAnnotationStore
              .getState()
              .reconcileFellowAnnotationsWithSymposiums(healedSymposiums, userId);
          } catch {
            // Non-blocking cache reconciliation
          }
        }
      } catch (err: unknown) {
        set({
          error:
            err instanceof Error ? err.message : 'Unable to synchronize Reader Circle data.',
        });
      } finally {
        set({ isLoading: false });
      }
    }
  );
}

/**
 * Flushes both in-memory debounced symposium progress updates and persisted offline
 * `pendingSymposiumProgress` entries to `public.symposium_sessions`, short-circuiting with
 * zero DB calls when both queues are empty.
 */
export async function executeFlushPendingSymposiumProgress(
  explicitUserId: string | undefined,
  get: FellowshipGetState,
  set: FellowshipSetState
): Promise<void> {
  const targetUserId = explicitUserId || useAuthStore.getState().user?.id;
  const entriesToFlush: DebouncedSymposiumProgressEntry[] = [];
  const debouncedSessionIds = new Set<string>();

  pendingDebouncedSymposiumUpdates.forEach((entry, sessionId) => {
    if (!targetUserId || entry.userId === targetUserId) {
      clearSymposiumDebounceTimer(sessionId);
      pendingDebouncedSymposiumUpdates.delete(sessionId);
      entriesToFlush.push(entry);
      debouncedSessionIds.add(sessionId);
    }
  });

  const persistedToFlush = Object.entries(get().pendingSymposiumProgress)
    .filter(([sessionId]) => !debouncedSessionIds.has(sessionId))
    .map(([sessionId, pending]) => ({
      sessionId,
      userId: targetUserId || '',
      ...pending,
    }));

  if (entriesToFlush.length === 0 && persistedToFlush.length === 0) return;

  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  const supabase = !isOfflineNow ? createClient() : null;
  const hasVerifiedCloudSession =
    !supabase ||
    !targetUserId ||
    (await hasVerifiedCloudSyncSession(supabase, targetUserId));

  // If verifyActiveCloudSession detected an expired session and tore down local auth state,
  // do not re-populate cleared localStorage stores with the signed-out user's pending writes.
  if (targetUserId && useAuthStore.getState().user?.id !== targetUserId) {
    return;
  }

  const allEntries = [...entriesToFlush, ...persistedToFlush];
  for (const entry of allEntries) {
    const queuePendingSymposiumUpdate = () => {
      set((s) => ({
        pendingSymposiumProgress: {
          ...s.pendingSymposiumProgress,
          [entry.sessionId]: {
            chapterIndex: entry.chapterIndex,
            progressPct: entry.progressPct,
            status: entry.status,
            isHost: entry.isHost,
            updatedAt: entry.updatedAt,
          },
        },
      }));
      if (
        entry.userId &&
        fellowshipSyncController.isInFlight(entry.userId) &&
        !activePrePullFlushUsers.has(entry.userId)
      ) {
        fellowshipSyncController.markDirty(entry.userId);
      }
    };

    if (isOfflineNow || !supabase || !hasVerifiedCloudSession) {
      queuePendingSymposiumUpdate();
      continue;
    }

    try {
      const baseUpdateQuery = supabase
        .from('symposium_sessions')
        .update(buildSymposiumProgressPatch(entry))
        .eq('id', entry.sessionId) as unknown as {
        select?: (columns: string) => {
          maybeSingle?: () => Promise<{ data?: unknown; error?: unknown }>;
        };
      } & PromiseLike<{ data?: unknown; error?: unknown }>;

      let updateRes: { data?: unknown; error?: unknown } | undefined;
      if (typeof baseUpdateQuery.select === 'function') {
        const selected = baseUpdateQuery.select(
          'status, host_chapter, host_progress, fellow_chapter, fellow_progress, updated_at'
        );
        if (selected && typeof selected.maybeSingle === 'function') {
          updateRes = await selected.maybeSingle();
        } else {
          updateRes = await (selected as unknown as PromiseLike<{
            data?: unknown;
            error?: unknown;
          }>);
        }
      } else {
        updateRes = await baseUpdateQuery;
      }

      const updateErr = updateRes?.error;
      if (updateErr) throw updateErr;

      const returnedRow =
        updateRes?.data && typeof updateRes.data === 'object' && !Array.isArray(updateRes.data)
          ? (updateRes.data as Partial<
              Pick<
                SymposiumSessionDbRow,
                | 'status'
                | 'host_chapter'
                | 'host_progress'
                | 'fellow_chapter'
                | 'fellow_progress'
                | 'updated_at'
              >
            >)
          : null;

      if (returnedRow) {
        set((s) => ({
          symposiums: s.symposiums.map((sym) => {
            if (sym.id !== entry.sessionId) return sym;
            const nextStatus =
              returnedRow.status === 'pending' ||
              returnedRow.status === 'active' ||
              returnedRow.status === 'completed'
                ? returnedRow.status
                : sym.status;
            return {
              ...sym,
              status: nextStatus,
              host_chapter:
                typeof returnedRow.host_chapter === 'number'
                  ? returnedRow.host_chapter
                  : sym.host_chapter,
              host_progress:
                typeof returnedRow.host_progress === 'number'
                  ? returnedRow.host_progress
                  : sym.host_progress,
              fellow_chapter:
                typeof returnedRow.fellow_chapter === 'number'
                  ? returnedRow.fellow_chapter
                  : sym.fellow_chapter,
              fellow_progress:
                typeof returnedRow.fellow_progress === 'number'
                  ? returnedRow.fellow_progress
                  : sym.fellow_progress,
              updated_at:
                typeof returnedRow.updated_at === 'string'
                  ? returnedRow.updated_at
                  : sym.updated_at,
            };
          }),
        }));
      }

      if (get().pendingSymposiumProgress[entry.sessionId]) {
        set((s) => {
          const nextPending = { ...s.pendingSymposiumProgress };
          const existingPending = nextPending[entry.sessionId];
          if (
            existingPending &&
            (!existingPending.updatedAt || existingPending.updatedAt <= entry.updatedAt)
          ) {
            delete nextPending[entry.sessionId];
          }
          return { pendingSymposiumProgress: nextPending };
        });
      }
    } catch {
      if (targetUserId && useAuthStore.getState().user?.id !== targetUserId) {
        return;
      }
      queuePendingSymposiumUpdate();
    }
  }
}

export async function executeSyncSymposiumProgress(
  bookId: number,
  chapterIndex: number,
  progressPct: number,
  options: { immediate?: boolean } | undefined,
  get: FellowshipGetState,
  set: FellowshipSetState
): Promise<void> {
  const currentUserId = useAuthStore.getState().user?.id;
  if (!currentUserId) return;

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progressPct)));
  const activeSessions = get().symposiums.filter(
    (s) =>
      s.book_id === bookId &&
      (s.status === 'active' || s.status === 'completed') &&
      (s.host_id === currentUserId || s.fellow_id === currentUserId)
  );
  if (activeSessions.length === 0) return;

  // Prevent redundant store mutations and render cycles if chapter and progress have not changed
  const sessionsNeedingUpdate = activeSessions.filter((sym) => {
    const isHost = sym.host_id === currentUserId;
    const currentProgress = isHost ? sym.host_progress : sym.fellow_progress;
    const currentChapter = isHost ? sym.host_chapter : sym.fellow_chapter;
    return currentProgress !== clampedProgress || currentChapter !== chapterIndex;
  });
  if (sessionsNeedingUpdate.length === 0) return;

  const now = new Date().toISOString();
  set((s) => ({
    symposiums: s.symposiums.map((sym) => {
      if (
        sym.book_id !== bookId ||
        (sym.status !== 'active' && sym.status !== 'completed')
      ) {
        return sym;
      }
      const isHost = sym.host_id === currentUserId;
      const updatedHostProgress = isHost ? clampedProgress : sym.host_progress;
      const updatedFellowProgress = isHost ? sym.fellow_progress : clampedProgress;
      const nextStatus =
        updatedHostProgress >= 100 && updatedFellowProgress >= 100
          ? 'completed'
          : sym.status;

      return {
        ...sym,
        host_chapter: isHost ? chapterIndex : sym.host_chapter,
        host_progress: updatedHostProgress,
        fellow_chapter: isHost ? sym.fellow_chapter : chapterIndex,
        fellow_progress: updatedFellowProgress,
        status: nextStatus,
        updated_at: now,
      };
    }),
  }));

  const supabase = createClient();
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  const shouldFlushImmediately = Boolean(options?.immediate) || clampedProgress >= 100;

  for (const sym of sessionsNeedingUpdate) {
    const isHost = sym.host_id === currentUserId;
    const updatedHostProgress = isHost ? clampedProgress : sym.host_progress;
    const updatedFellowProgress = isHost ? sym.fellow_progress : clampedProgress;
    const nextStatus =
      updatedHostProgress >= 100 && updatedFellowProgress >= 100
        ? 'completed'
        : sym.status;

    const entry: DebouncedSymposiumProgressEntry = {
      userId: currentUserId,
      sessionId: sym.id,
      chapterIndex,
      progressPct: clampedProgress,
      status: nextStatus,
      isHost,
      updatedAt: now,
    };

    const queuePendingSymposiumUpdate = () => {
      set((s) => ({
        pendingSymposiumProgress: {
          ...s.pendingSymposiumProgress,
          [sym.id]: {
            chapterIndex,
            progressPct: clampedProgress,
            status: nextStatus,
            isHost,
            updatedAt: now,
          },
        },
      }));
      if (fellowshipSyncController.isInFlight(currentUserId)) {
        fellowshipSyncController.markDirty(currentUserId);
      }
    };

    if (isOfflineNow || !supabase) {
      clearSymposiumDebounceTimer(sym.id);
      pendingDebouncedSymposiumUpdates.delete(sym.id);
      queuePendingSymposiumUpdate();
      continue;
    }

    if (shouldFlushImmediately) {
      clearSymposiumDebounceTimer(sym.id);
      pendingDebouncedSymposiumUpdates.set(sym.id, entry);
      await get().flushPendingSymposiumProgress(currentUserId);
      continue;
    }

    // Debounce mid-book (< 100%) online progress ticks to coalesce rapid page turns
    clearSymposiumDebounceTimer(sym.id);
    pendingDebouncedSymposiumUpdates.set(sym.id, entry);
    const timer = setTimeout(() => {
      symposiumDebounceTimers.delete(sym.id);
      const latestEntry = pendingDebouncedSymposiumUpdates.get(sym.id);
      if (!latestEntry) return;
      void get().flushPendingSymposiumProgress(latestEntry.userId);
    }, SYMPOSIUM_PROGRESS_DEBOUNCE_MS);
    symposiumDebounceTimers.set(sym.id, timer);
  }
}

