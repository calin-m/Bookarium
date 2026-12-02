/**
 * @module src/stores/useFellowshipStore
 * @scope Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, and offline symposium progress outbox.
 * @invariant Guard `fetchFellowshipData` / `syncWithCloud` behind `verifyActiveCloudSession` and `coalesceInFlightByUser` (honoring caller-supplied `minSyncIntervalMs` / `PASSIVE_SYNC_COOLDOWN_MS` invalidated on membership or symposium mutations), and debounce mid-book online `syncSymposiumProgress` writes via `SYMPOSIUM_PROGRESS_DEBOUNCE_MS` while flushing `>= 100%` completions, offline outbox entries, `flushPendingSymposiumProgress`, and pre-pull `fetchFellowshipData` immediately.
 * @invariant Write strictly normalized relational participant IDs to `reader_circles` and `symposium_sessions` (zero duplicated username/display_name columns), validate all participant IDs via `isSafePostgrestFilterId()` ahead of PostgREST `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit error surfacing, and hydrate live scholar handles from `public.profiles` via `fetchScholarProfilesMap` / `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow` without leaking private profile PII.
 * @rationale Pre-sync session validation, per-user promise coalescing, and single-source-of-truth `public.profiles` hydration eliminate multi-row profile cascade triggers while keeping companion progress synchronized offline-first.
 * @adr ADR-055, ADR-069, ADR-080, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { createClient } from '@/lib/supabase/client';
import { escapePostgrestIlikePattern } from '@/lib/api-utils';
import {
  useAuthStore,
  coalesceInFlightByUser,
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from '@/stores/useAuthStore';
import { useHasMounted } from '@/hooks/useHasMounted';
import { safeLocalStorage } from '@/lib/safe-storage';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';
import {
  isPlaceholderUsername,
  hydrateReaderCircleRow,
  hydrateSymposiumSessionRow,
  fetchScholarProfilesMap,
  resolveSelfScholarIdentity,
  type ScholarProfileIdentity,
  type LegacyOrLeanReaderCircleRow,
  type LegacyOrLeanSymposiumSessionRow,
} from '@/lib/fellowship-cloud-sync';

const SAFE_POSTGREST_FILTER_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Guards identifiers interpolated into PostgREST `.or(...)` filter expressions so
 * commas, parentheses, dots, wildcards, or whitespace can never alter filter grammar.
 */
function isSafePostgrestFilterId(value: string | null | undefined): value is string {
  return typeof value === 'string' && SAFE_POSTGREST_FILTER_ID_REGEX.test(value);
}

function extractSupabaseWriteError(
  result: unknown,
  fallbackMessage: string
): Error | null {
  if (!result || typeof result !== 'object' || !('error' in result)) {
    return null;
  }
  const err = (result as { error?: unknown }).error;
  if (!err) return null;
  if (err instanceof Error) return err;
  if (typeof err === 'object' && 'message' in err && typeof (err as { message?: unknown }).message === 'string') {
    return new Error((err as { message: string }).message || fallbackMessage);
  }
  return new Error(fallbackMessage);
}

export {
  isPlaceholderUsername,
  formatFellowScholarLabel,
  fetchScholarProfilesMap,
  hasReadableSymposiums,
} from '@/lib/fellowship-cloud-sync';

export const SYMPOSIUM_PROGRESS_DEBOUNCE_MS = 5_000;

export interface AcceptedFellowSummary {
  circleId: string;
  fellowId: string;
  username: string;
  displayName: string;
}

export interface PendingSymposiumProgressUpdate {
  chapterIndex: number;
  progressPct: number;
  status: SymposiumSessionRow['status'];
  isHost: boolean;
  updatedAt: string;
}

export interface FellowshipState {
  circles: ReaderCircleRow[];
  symposiums: SymposiumSessionRow[];
  pendingSymposiumProgress: Record<string, PendingSymposiumProgressUpdate>;
  isLoading: boolean;
  error: string | null;

  fetchFellowshipData: (userId?: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  syncWithCloud: (userId?: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  inviteFellowByUsername: (
    username: string
  ) => Promise<{ error: Error | null; circle?: ReaderCircleRow }>;
  inviteFellowByProfile: (recipient: {
    id: string;
    username: string;
    displayName: string;
  }) => Promise<{ error: Error | null; circle?: ReaderCircleRow }>;
  respondToCircleInvite: (
    circleId: string,
    action: 'accept' | 'decline'
  ) => Promise<{ error: Error | null }>;
  removeFellow: (circleId: string) => Promise<{ error: Error | null }>;

  createSymposiumInvite: (params: {
    bookId: number;
    bookTitle: string;
    fellowId: string;
    fellowUsername: string;
    fellowDisplayName: string;
  }) => Promise<{ error: Error | null; session?: SymposiumSessionRow }>;
  respondToSymposiumInvite: (
    sessionId: string,
    action: 'accept' | 'decline'
  ) => Promise<{ error: Error | null }>;
  leaveSymposium: (sessionId: string) => Promise<{ error: Error | null }>;
  syncSymposiumProgress: (
    bookId: number,
    chapterIndex: number,
    progressPct: number,
    options?: { immediate?: boolean }
  ) => Promise<void>;
  flushPendingSymposiumProgress: (explicitUserId?: string) => Promise<void>;

  getAcceptedFellows: (currentUserId?: string) => AcceptedFellowSummary[];
  getPendingInviteCount: (currentUserId?: string) => number;
  getActiveSymposiumForBook: (
    bookId: number,
    currentUserId?: string
  ) => SymposiumSessionRow | undefined;
  clearFellowshipState: () => void;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fellow-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const inFlightFellowshipSyncs = new Map<string, Promise<void>>();
const dirtyFellowshipSyncUsers = new Set<string>();
const lastFellowshipSyncByUser = new Map<string, number>();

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

function clearSymposiumDebounceTimer(sessionId: string): void {
  const existing = symposiumDebounceTimers.get(sessionId);
  if (existing !== undefined) {
    clearTimeout(existing);
    symposiumDebounceTimers.delete(sessionId);
  }
}

function clearAllSymposiumDebounceTimers(): void {
  symposiumDebounceTimers.forEach((timer) => clearTimeout(timer));
  symposiumDebounceTimers.clear();
  pendingDebouncedSymposiumUpdates.clear();
}

function hasPendingDebouncedSymposiumProgressForUser(userId: string): boolean {
  for (const entry of pendingDebouncedSymposiumUpdates.values()) {
    if (entry.userId === userId) return true;
  }
  return false;
}

/**
 * Returns true when `fetchFellowshipData` has completed at least one authoritative
 * remote sync for `userId` in the current session (cleared on sign-out/teardown).
 */
export function hasSyncedFellowshipForUser(userId: string): boolean {
  return Boolean(userId) && lastFellowshipSyncByUser.has(userId);
}

async function invalidateFellowshipAndAnnotationCooldowns(userId?: string): Promise<void> {
  if (userId) {
    lastFellowshipSyncByUser.delete(userId);
  } else {
    lastFellowshipSyncByUser.clear();
  }
  try {
    const { invalidateAnnotationSyncCooldown } = await import('@/stores/useAnnotationStore');
    invalidateAnnotationSyncCooldown(userId);
  } catch {
    // Non-blocking fallback
  }
}

export const useFellowshipStore = create<FellowshipState>()(
  persist(
    (set, get) => ({
      circles: [],
      symposiums: [],
      pendingSymposiumProgress: {},
      isLoading: false,
      error: null,

      syncWithCloud: async (explicitUserId, options) => {
        await get().fetchFellowshipData(explicitUserId, options);
      },

      fetchFellowshipData: (explicitUserId, options) => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();

        const authState = useAuthStore.getState();
        const userId = explicitUserId || authState.user?.id;
        if (!userId) return Promise.resolve();

        const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;
        if (
          minSyncIntervalMs > 0 &&
          !inFlightFellowshipSyncs.has(userId) &&
          !dirtyFellowshipSyncUsers.has(userId) &&
          Object.keys(get().pendingSymposiumProgress).length === 0 &&
          !hasPendingDebouncedSymposiumProgressForUser(userId)
        ) {
          const lastSyncAt = lastFellowshipSyncByUser.get(userId);
          if (lastSyncAt !== undefined && Date.now() - lastSyncAt < minSyncIntervalMs) {
            return Promise.resolve();
          }
        }

        if (
          inFlightFellowshipSyncs.has(userId) &&
          (Object.keys(get().pendingSymposiumProgress).length > 0 ||
            hasPendingDebouncedSymposiumProgressForUser(userId))
        ) {
          dirtyFellowshipSyncUsers.add(userId);
        }

        return coalesceInFlightByUser(
          inFlightFellowshipSyncs,
          userId,
          async () => {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

            const supabase = createClient();
            if (!supabase) return;
            if (
              shouldVerifyCloudSession(supabase) &&
              !(await verifyActiveCloudSession(supabase, userId))
            ) {
              return;
            }

            // Flush any pending debounced symposium progress timers before pulling remote rows
            if (hasPendingDebouncedSymposiumProgressForUser(userId)) {
              await get().flushPendingSymposiumProgress(userId);
            }

            // Flush any queued offline symposium progress updates before pulling remote rows
            const pendingEntries = Object.entries(get().pendingSymposiumProgress);
            if (pendingEntries.length > 0) {
              const flushedUpdatedAtMap = new Map<string, string>();
              for (const [sessionId, pending] of pendingEntries) {
                try {
                  const { error: flushErr } = await supabase
                    .from('symposium_sessions')
                    .update(
                      pending.isHost
                        ? {
                            host_chapter: pending.chapterIndex,
                            host_progress: pending.progressPct,
                            status: pending.status,
                            updated_at: pending.updatedAt,
                          }
                        : {
                            fellow_chapter: pending.chapterIndex,
                            fellow_progress: pending.progressPct,
                            status: pending.status,
                            updated_at: pending.updatedAt,
                          }
                    )
                    .eq('id', sessionId);
                  if (!flushErr) {
                    flushedUpdatedAtMap.set(sessionId, pending.updatedAt);
                  }
                } catch {
                  // Keep in pendingSymposiumProgress for next retry
                }
              }
              if (flushedUpdatedAtMap.size > 0) {
                set((state) => {
                  const nextPending = { ...state.pendingSymposiumProgress };
                  flushedUpdatedAtMap.forEach((flushedAt, sessionId) => {
                    if (nextPending[sessionId]?.updatedAt === flushedAt) {
                      delete nextPending[sessionId];
                    }
                  });
                  return { pendingSymposiumProgress: nextPending };
                });
              }
            }

            set({ isLoading: true, error: null });
            try {
              if (!isSafePostgrestFilterId(userId)) {
                set({ isLoading: false, error: 'Invalid user identifier.' });
                return;
              }
              const [circlesRes, symposiumsRes] = await Promise.all([
                supabase
                  .from('reader_circles')
                  .select('*')
                  .or(`requester_id.eq.${userId},recipient_id.eq.${userId}`)
                  .order('created_at', { ascending: false }),
                supabase
                  .from('symposium_sessions')
                  .select('*')
                  .or(`host_id.eq.${userId},fellow_id.eq.${userId}`)
                  .order('updated_at', { ascending: false }),
              ]);

              const rawCircles: LegacyOrLeanReaderCircleRow[] =
                !circlesRes.error && circlesRes.data ? circlesRes.data : get().circles;
              const rawSymposiums: LegacyOrLeanSymposiumSessionRow[] =
                !symposiumsRes.error && symposiumsRes.data ? symposiumsRes.data : get().symposiums;

              // Build offline-safe fallback identities from previously hydrated rows + current user auth state
              const fallbackIdentities = new Map<string, ScholarProfileIdentity>();
              const recordFallback = (id?: string, username?: string, displayName?: string) => {
                if (!id) return;
                const existing = fallbackIdentities.get(id);
                const nextUsername =
                  username && !isPlaceholderUsername(username)
                    ? username
                    : existing?.username || username || null;
                const nextDisplayName = displayName?.trim() || existing?.display_name || null;
                fallbackIdentities.set(id, {
                  username: nextUsername,
                  display_name: nextDisplayName,
                });
              };
              for (const existingCircle of get().circles) {
                recordFallback(
                  existingCircle.requester_id,
                  existingCircle.requester_username,
                  existingCircle.requester_display_name
                );
                recordFallback(
                  existingCircle.recipient_id,
                  existingCircle.recipient_username,
                  existingCircle.recipient_display_name
                );
              }
              for (const existingSym of get().symposiums) {
                recordFallback(
                  existingSym.host_id,
                  existingSym.host_username,
                  existingSym.host_display_name
                );
                recordFallback(
                  existingSym.fellow_id,
                  existingSym.fellow_username,
                  existingSym.fellow_display_name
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
                recordFallback(userId, selfProfile?.username || undefined, selfDisplayName || undefined);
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
                lastFellowshipSyncByUser.set(userId, Date.now());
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
          },
          dirtyFellowshipSyncUsers
        );
      },

      inviteFellowByUsername: async (rawUsername) => {
        const cleaned = rawUsername.trim().replace(/^@/, '').toLowerCase();
        if (!cleaned || !/^[a-z0-9_-]{1,40}$/.test(cleaned)) {
          return { error: new Error('Please enter a valid @username.') };
        }

        const authState = useAuthStore.getState();
        const currentUser = authState.user;
        const currentProfile = authState.profile;
        if (!currentUser) {
          return { error: new Error('Sign in required to invite a Fellow Scholar.') };
        }

        if (currentProfile?.username && currentProfile.username.toLowerCase() === cleaned) {
          return { error: new Error('You cannot invite yourself to your Reader Circle.') };
        }

        const supabase = createClient();

        if (supabase && typeof supabase.rpc === 'function') {
          try {
            const { data, error } = await supabase.rpc('invite_scholar_by_username', {
              target_username: cleaned,
            });
            const row = Array.isArray(data) ? data[0] : data;
            if (!error && row && typeof row === 'object' && 'status' in row) {
              const result = row as {
                status: string;
                circle_id?: string | null;
                recipient_id?: string | null;
                username?: string | null;
                display_name?: string | null;
              };
              if (result.status === 'invited' && result.circle_id && result.recipient_id) {
                const { myUsername, myDisplayName } = await resolveSelfScholarIdentity(
                  currentUser,
                  currentProfile,
                  supabase
                );
                const now = new Date().toISOString();
                const resolvedHandle = result.username || cleaned;
                const hydratedCircle: ReaderCircleRow = {
                  id: result.circle_id,
                  requester_id: currentUser.id,
                  requester_username: myUsername,
                  requester_display_name: myDisplayName,
                  recipient_id: result.recipient_id,
                  recipient_username: resolvedHandle,
                  recipient_display_name: result.display_name || resolvedHandle,
                  status: 'pending',
                  created_at: now,
                  updated_at: now,
                };
                set((s) => ({
                  circles: [
                    hydratedCircle,
                    ...s.circles.filter((c) => c.id !== hydratedCircle.id),
                  ],
                }));
                void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
                return { error: null, circle: hydratedCircle };
              }
              if (result.status === 'already_connected') {
                return {
                  error: new Error(`@${cleaned} is already in your Reader Circle.`),
                };
              }
              if (result.status === 'already_pending') {
                return {
                  error: new Error(`An invitation with @${cleaned} is already pending.`),
                };
              }
              if (result.status === 'rate_limited') {
                return {
                  error: new Error(
                    'Too many Reader Circle invitations sent recently. Please wait a few minutes and try again.'
                  ),
                };
              }
              if (result.status === 'self_invite') {
                return {
                  error: new Error('You cannot invite yourself to your Reader Circle.'),
                };
              }
              if (result.status === 'invalid_handle') {
                return { error: new Error('Please enter a valid @username.') };
              }
              return {
                error: new Error(`No scholar sanctuary found with handle @${cleaned}.`),
              };
            }
          } catch {
            // Fall through to public profile lookup when invite RPC is unavailable in legacy/test environments
          }
        }

        let targetScholar: { id: string; username: string; displayName: string } | null = null;
        if (supabase) {
          try {
            let resolvedData: { id: string; username: string | null; display_name: string | null } | null = null;
            let usedPublicRpc = false;
            if (typeof supabase.rpc === 'function') {
              const rpcRes = await supabase.rpc('get_public_profile_by_username', {
                target_username: cleaned,
              });
              if (!rpcRes?.error && Array.isArray(rpcRes?.data)) {
                usedPublicRpc = true;
                resolvedData =
                  (rpcRes.data[0] as { id: string; username: string | null; display_name: string | null } | undefined) ??
                  null;
              }
            }
            if (!usedPublicRpc) {
              const { data } = await supabase
                .from('profiles')
                .select('id, username, display_name')
                .ilike('username', escapePostgrestIlikePattern(cleaned))
                .maybeSingle();
              resolvedData = data;
            }

            if (resolvedData && resolvedData.username?.toLowerCase() === cleaned) {
              targetScholar = {
                id: resolvedData.id,
                username: resolvedData.username || cleaned,
                displayName: resolvedData.display_name || cleaned,
              };
            }
          } catch {
            // Ignore network error
          }
        }

        if (!targetScholar) {
          return {
            error: new Error(`No scholar sanctuary found with handle @${cleaned}.`),
          };
        }

        return get().inviteFellowByProfile(targetScholar);
      },

      inviteFellowByProfile: async (recipient) => {
        const authState = useAuthStore.getState();
        const currentUser = authState.user;
        const currentProfile = authState.profile;
        if (!currentUser) {
          return { error: new Error('Sign in required to invite a Fellow Scholar.') };
        }

        if (recipient.id === currentUser.id) {
          return { error: new Error('You cannot invite yourself to your Reader Circle.') };
        }

        const existing = get().circles.find(
          (c) =>
            (c.requester_id === currentUser.id && c.recipient_id === recipient.id) ||
            (c.requester_id === recipient.id && c.recipient_id === currentUser.id)
        );
        if (existing) {
          return {
            error: new Error(
              existing.status === 'accepted'
                ? `@${recipient.username} is already in your Reader Circle.`
                : `An invitation with @${recipient.username} is already pending.`
            ),
          };
        }

        const supabase = createClient();
        const { myUsername, myDisplayName } = await resolveSelfScholarIdentity(
          currentUser,
          currentProfile,
          supabase
        );

        const now = new Date().toISOString();
        const optimisticCircle: ReaderCircleRow = {
          id: generateId(),
          requester_id: currentUser.id,
          requester_username: myUsername,
          requester_display_name: myDisplayName,
          recipient_id: recipient.id,
          recipient_username: recipient.username,
          recipient_display_name: recipient.displayName,
          status: 'pending',
          created_at: now,
          updated_at: now,
        };

        if (supabase) {
          try {
            const { data, error } = await supabase
              .from('reader_circles')
              .insert({
                requester_id: optimisticCircle.requester_id,
                recipient_id: optimisticCircle.recipient_id,
                status: 'pending',
              })
              .select('*')
              .single();

            if (error && (error.code === 'P0001' || String(error.message || '').toLowerCase().includes('too many reader circle invitations'))) {
              return {
                error: new Error(
                  'Too many Reader Circle invitations sent recently. Please wait a few minutes and try again.'
                ),
              };
            }

            if (!error && data) {
              const inviteIdentities = new Map<string, ScholarProfileIdentity>([
                [currentUser.id, { username: myUsername, display_name: myDisplayName }],
                [recipient.id, { username: recipient.username, display_name: recipient.displayName }],
              ]);
              const hydratedCircle = hydrateReaderCircleRow(
                data as LegacyOrLeanReaderCircleRow,
                inviteIdentities
              );
              set((s) => ({ circles: [hydratedCircle, ...s.circles] }));
              void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
              return { error: null, circle: hydratedCircle };
            }
          } catch {
            // Fall through to local optimistic state
          }
        }

        set((s) => ({ circles: [optimisticCircle, ...s.circles] }));
        void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
        return { error: null, circle: optimisticCircle };
      },

      respondToCircleInvite: async (circleId, action) => {
        if (action === 'decline') {
          return get().removeFellow(circleId);
        }

        const authUserId = useAuthStore.getState().user?.id;
        const now = new Date().toISOString();
        set((s) => ({
          circles: s.circles.map((c) =>
            c.id === circleId ? { ...c, status: 'accepted', updated_at: now } : c
          ),
        }));
        void invalidateFellowshipAndAnnotationCooldowns(authUserId);

        const supabase = createClient();
        if (supabase) {
          try {
            const res = await supabase
              .from('reader_circles')
              .update({ status: 'accepted', updated_at: now })
              .eq('id', circleId);
            const writeError = extractSupabaseWriteError(
              res,
              'Failed to accept Reader Circle invitation.'
            );
            if (writeError) {
              return { error: writeError };
            }
          } catch {
            // Local state preserved
          }
        }
        return { error: null };
      },

      removeFellow: async (circleId) => {
        const target = get().circles.find((c) => c.id === circleId);
        const authUserId = useAuthStore.getState().user?.id;
        const fellowId =
          target && authUserId
            ? target.requester_id === authUserId
              ? target.recipient_id
              : target.requester_id
            : null;

        set((s) => {
          const remainingSymposiums = fellowId
            ? s.symposiums.filter(
                (sym) => sym.host_id !== fellowId && sym.fellow_id !== fellowId
              )
            : s.symposiums;
          const remainingIds = new Set(remainingSymposiums.map((sym) => sym.id));
          const nextPending = Object.fromEntries(
            Object.entries(s.pendingSymposiumProgress).filter(([id]) => remainingIds.has(id))
          );

          return {
            circles: s.circles.filter((c) => c.id !== circleId),
            symposiums: remainingSymposiums,
            pendingSymposiumProgress: nextPending,
          };
        });

        if (fellowId) {
          try {
            const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
            useAnnotationStore.getState().pruneFellowAnnotationsByFellow(fellowId);
          } catch {
            // Non-blocking cache prune
          }
        }
        await invalidateFellowshipAndAnnotationCooldowns(authUserId);

        const supabase = createClient();
        if (supabase) {
          try {
            const circleRes = await supabase.from('reader_circles').delete().eq('id', circleId);
            const circleErr = extractSupabaseWriteError(
              circleRes,
              'Failed to remove fellow from Reader Circle.'
            );
            if (circleErr) {
              return { error: circleErr };
            }
            if (isSafePostgrestFilterId(authUserId) && isSafePostgrestFilterId(fellowId)) {
              const symRes = await supabase
                .from('symposium_sessions')
                .delete()
                .or(
                  `and(host_id.eq.${authUserId},fellow_id.eq.${fellowId}),and(host_id.eq.${fellowId},fellow_id.eq.${authUserId})`
                );
              const symErr = extractSupabaseWriteError(
                symRes,
                'Failed to clean up shared symposiums.'
              );
              if (symErr) {
                return { error: symErr };
              }
            }
          } catch {
            // Local state preserved
          }
        }
        return { error: null };
      },

      createSymposiumInvite: async ({
        bookId,
        bookTitle,
        fellowId,
        fellowUsername,
        fellowDisplayName,
      }) => {
        const authState = useAuthStore.getState();
        const currentUser = authState.user;
        const currentProfile = authState.profile;
        if (!currentUser) {
          return { error: new Error('Sign in required to start a Literary Symposium.') };
        }

        const existing = get().symposiums.find(
          (s) =>
            s.book_id === bookId &&
            ((s.host_id === currentUser.id && s.fellow_id === fellowId) ||
              (s.host_id === fellowId && s.fellow_id === currentUser.id))
        );
        if (existing) {
          return {
            error: new Error(
              `A Literary Symposium for "${bookTitle}" with @${fellowUsername} already exists.`
            ),
          };
        }

        const supabase = createClient();
        const { myUsername, myDisplayName } = await resolveSelfScholarIdentity(
          currentUser,
          currentProfile,
          supabase
        );

        const now = new Date().toISOString();
        const optimisticSession: SymposiumSessionRow = {
          id: generateId(),
          book_id: bookId,
          book_title: bookTitle,
          host_id: currentUser.id,
          host_username: myUsername,
          host_display_name: myDisplayName,
          fellow_id: fellowId,
          fellow_username: fellowUsername,
          fellow_display_name: fellowDisplayName,
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: now,
          updated_at: now,
        };

        if (supabase) {
          try {
            const { data, error } = await supabase
              .from('symposium_sessions')
              .insert({
                book_id: optimisticSession.book_id,
                book_title: optimisticSession.book_title,
                host_id: optimisticSession.host_id,
                fellow_id: optimisticSession.fellow_id,
                status: 'pending',
              })
              .select('*')
              .single();

            if (!error && data) {
              const symIdentities = new Map<string, ScholarProfileIdentity>([
                [currentUser.id, { username: myUsername, display_name: myDisplayName }],
                [fellowId, { username: fellowUsername, display_name: fellowDisplayName }],
              ]);
              const hydratedSession = hydrateSymposiumSessionRow(
                data as LegacyOrLeanSymposiumSessionRow,
                symIdentities
              );
              set((s) => ({ symposiums: [hydratedSession, ...s.symposiums] }));
              void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
              return { error: null, session: hydratedSession };
            }
          } catch {
            // Fall through to local state
          }
        }

        set((s) => ({ symposiums: [optimisticSession, ...s.symposiums] }));
        void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
        return { error: null, session: optimisticSession };
      },

      respondToSymposiumInvite: async (sessionId, action) => {
        if (action === 'decline') {
          return get().leaveSymposium(sessionId);
        }

        const authUserId = useAuthStore.getState().user?.id;
        const now = new Date().toISOString();
        set((s) => ({
          symposiums: s.symposiums.map((sym) =>
            sym.id === sessionId ? { ...sym, status: 'active', updated_at: now } : sym
          ),
        }));
        void invalidateFellowshipAndAnnotationCooldowns(authUserId);

        const supabase = createClient();
        if (supabase) {
          try {
            const res = await supabase
              .from('symposium_sessions')
              .update({ status: 'active', updated_at: now })
              .eq('id', sessionId);
            const writeError = extractSupabaseWriteError(
              res,
              'Failed to accept symposium invitation.'
            );
            if (writeError) {
              return { error: writeError };
            }
          } catch {
            // Local state preserved
          }
        }
        return { error: null };
      },

      leaveSymposium: async (sessionId) => {
        const target = get().symposiums.find((sym) => sym.id === sessionId);
        const authUserId = useAuthStore.getState().user?.id;
        const fellowId =
          target && authUserId
            ? target.host_id === authUserId
              ? target.fellow_id
              : target.host_id
            : undefined;

        set((s) => {
          const nextPending = { ...s.pendingSymposiumProgress };
          delete nextPending[sessionId];
          return {
            symposiums: s.symposiums.filter((sym) => sym.id !== sessionId),
            pendingSymposiumProgress: nextPending,
          };
        });

        if (target?.book_id) {
          try {
            const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
            useAnnotationStore
              .getState()
              .pruneFellowAnnotationsForSymposium(target.book_id, fellowId);
          } catch {
            // Non-blocking cache prune
          }
        }
        await invalidateFellowshipAndAnnotationCooldowns(authUserId);

        const supabase = createClient();
        if (supabase) {
          try {
            const res = await supabase.from('symposium_sessions').delete().eq('id', sessionId);
            const writeError = extractSupabaseWriteError(
              res,
              'Failed to leave symposium session.'
            );
            if (writeError) {
              return { error: writeError };
            }
          } catch {
            // Local state preserved
          }
        }
        return { error: null };
      },

      flushPendingSymposiumProgress: async (explicitUserId) => {
        const targetUserId = explicitUserId || useAuthStore.getState().user?.id;
        const entriesToFlush: DebouncedSymposiumProgressEntry[] = [];
        pendingDebouncedSymposiumUpdates.forEach((entry, sessionId) => {
          if (!targetUserId || entry.userId === targetUserId) {
            clearSymposiumDebounceTimer(sessionId);
            pendingDebouncedSymposiumUpdates.delete(sessionId);
            entriesToFlush.push(entry);
          }
        });
        if (entriesToFlush.length === 0) return;

        const supabase = createClient();
        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

        for (const entry of entriesToFlush) {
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
            if (inFlightFellowshipSyncs.has(entry.userId)) {
              dirtyFellowshipSyncUsers.add(entry.userId);
            }
          };

          if (isOfflineNow || !supabase) {
            queuePendingSymposiumUpdate();
            continue;
          }

          try {
            const { error: updateErr } = await supabase
              .from('symposium_sessions')
              .update(
                entry.isHost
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
                    }
              )
              .eq('id', entry.sessionId);
            if (updateErr) throw updateErr;
            if (get().pendingSymposiumProgress[entry.sessionId]) {
              set((s) => {
                const nextPending = { ...s.pendingSymposiumProgress };
                delete nextPending[entry.sessionId];
                return { pendingSymposiumProgress: nextPending };
              });
            }
          } catch {
            queuePendingSymposiumUpdate();
          }
        }
      },

      syncSymposiumProgress: async (bookId, chapterIndex, progressPct, options) => {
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
            if (inFlightFellowshipSyncs.has(currentUserId)) {
              dirtyFellowshipSyncUsers.add(currentUserId);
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
      },

      getAcceptedFellows: (explicitUserId) => {
        const userId = explicitUserId || useAuthStore.getState().user?.id;
        if (!userId) return [];

        return get()
          .circles.filter((c) => c.status === 'accepted')
          .map((c) => {
            const isRequester = c.requester_id === userId;
            return {
              circleId: c.id,
              fellowId: isRequester ? c.recipient_id : c.requester_id,
              username: isRequester ? c.recipient_username : c.requester_username,
              displayName: isRequester ? c.recipient_display_name : c.requester_display_name,
            };
          });
      },

      getPendingInviteCount: (explicitUserId) => {
        const userId = explicitUserId || useAuthStore.getState().user?.id;
        if (!userId) return 0;

        const incomingCircles = get().circles.filter(
          (c) => c.status === 'pending' && c.recipient_id === userId
        ).length;
        const incomingSymposiums = get().symposiums.filter(
          (s) => s.status === 'pending' && s.fellow_id === userId
        ).length;

        return incomingCircles + incomingSymposiums;
      },

      getActiveSymposiumForBook: (bookId, explicitUserId) => {
        const userId = explicitUserId || useAuthStore.getState().user?.id;
        if (!userId) return undefined;

        return get().symposiums.find(
          (s) =>
            s.book_id === bookId &&
            (s.status === 'active' || s.status === 'completed') &&
            (s.host_id === userId || s.fellow_id === userId)
        );
      },

      clearFellowshipState: () => {
        clearAllSymposiumDebounceTimers();
        lastFellowshipSyncByUser.clear();
        set({ circles: [], symposiums: [], pendingSymposiumProgress: {}, isLoading: false, error: null });
      },
    }),
    {
      name: 'bookarium-fellowship-storage',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        circles: state.circles,
        symposiums: state.symposiums,
        pendingSymposiumProgress: state.pendingSymposiumProgress,
      }),
    }
  )
);

export function useHydratedFellowship() {
  const store = useFellowshipStore(
    useShallow((s) => ({
      circles: s.circles,
      symposiums: s.symposiums,
      isLoading: s.isLoading,
      error: s.error,
      fetchFellowshipData: s.fetchFellowshipData,
      syncWithCloud: s.syncWithCloud,
      inviteFellowByUsername: s.inviteFellowByUsername,
      inviteFellowByProfile: s.inviteFellowByProfile,
      respondToCircleInvite: s.respondToCircleInvite,
      removeFellow: s.removeFellow,
      createSymposiumInvite: s.createSymposiumInvite,
      respondToSymposiumInvite: s.respondToSymposiumInvite,
      leaveSymposium: s.leaveSymposium,
      syncSymposiumProgress: s.syncSymposiumProgress,
      flushPendingSymposiumProgress: s.flushPendingSymposiumProgress,
      getAcceptedFellows: s.getAcceptedFellows,
      getPendingInviteCount: s.getPendingInviteCount,
      getActiveSymposiumForBook: s.getActiveSymposiumForBook,
      clearFellowshipState: s.clearFellowshipState,
    }))
  );
  const isHydrated = useHasMounted();
  const hydratedData = isHydrated
    ? { circles: store.circles, symposiums: store.symposiums }
    : { circles: [] as ReaderCircleRow[], symposiums: [] as SymposiumSessionRow[] };

  return {
    ...store,
    ...hydratedData,
    isHydrated,
  };
}


