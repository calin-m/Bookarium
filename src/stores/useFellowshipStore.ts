/**
 * @module src/stores/useFellowshipStore
 * @scope Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, and delegated offline/debounced symposium progress sync (`fellowship-cloud-sync.ts`).
 * @invariant Delegate cloud reconciliation (`executeFetchFellowshipData`), debounced progress uploads (`executeSyncSymposiumProgress`), and write-only pre-sign-out flushes (`flushPendingSymposiumProgress` -> `executeFlushPendingSymposiumProgress`) cleanly to `src/lib/fellowship-cloud-sync.ts`, clearing timers/cooldowns cleanly (`invalidateFellowshipAndAnnotationCooldowns`, `resetFellowshipSyncState`) across mutations and sign-out resets.
 * @invariant Write strictly normalized relational participant IDs to `reader_circles` and `symposium_sessions` (zero duplicated username/display_name columns), validate all participant IDs via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit and network error surfacing, return `{ error }` and apply surgical entity-scoped `fellowshipStateEpoch`-guarded functional rollbacks on DB write or transport failures (preserving concurrent slice mutations and tracking `circleDeleted` so partial `removeFellow` failures never resurrect an already-deleted circle while blocking stale rollbacks after `clearFellowshipState()`), hydrate live scholar handles and `isPublic` visibility via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow` (`AcceptedFellowSummary.isPublic`), keep `getPendingInviteCount` strictly incoming-only for notification dots, and derive consistent active/pending book companion labels via `resolveBookSymposiumState`.
 * @rationale Delegating coalesced RPC sync and debounced symposium uploads to `fellowship-cloud-sync.ts` eliminates profile cascade triggers and keeps companion reading progress synchronized offline-first.
 * @adr ADR-055, ADR-069, ADR-080, ADR-086, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { createClient } from '@/lib/supabase/client';
import { escapePostgrestIlikePattern } from '@/lib/api-utils';
import { useAuthStore } from '@/stores/useAuthStore';
import { useHasMounted } from '@/hooks/useHasMounted';
import { safeLocalStorage } from '@/lib/safe-storage';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';
import {
  executeFetchFellowshipData,
  executeFlushPendingSymposiumProgress,
  executeSyncSymposiumProgress,
  extractSupabaseWriteError,
  formatFellowScholarLabel,
  hydrateReaderCircleRow,
  hydrateSymposiumSessionRow,
  invalidateFellowshipAndAnnotationCooldowns,
  isFellowshipSyncedForUser,
  isPlaceholderUsername,
  isSafePostgrestFilterId,
  READER_CIRCLE_SELECT_COLUMNS,
  resetFellowshipSyncState,
  resolveSelfScholarIdentity,
  SYMPOSIUM_SESSION_SELECT_COLUMNS,
  type LegacyOrLeanReaderCircleRow,
  type LegacyOrLeanSymposiumSessionRow,
  type PendingSymposiumProgressUpdate,
  type ScholarProfileIdentity,
} from '@/lib/fellowship-cloud-sync';

export {
  isPlaceholderUsername,
  formatFellowScholarLabel,
};

export {
  fetchScholarProfilesMap,
  hasReadableSymposiums,
  SYMPOSIUM_PROGRESS_DEBOUNCE_MS,
  type PendingSymposiumProgressUpdate,
} from '@/lib/fellowship-cloud-sync';

export interface AcceptedFellowSummary {
  circleId: string;
  fellowId: string;
  username: string;
  displayName: string;
  isPublic?: boolean;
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
    isPublic?: boolean;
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

let fellowshipStateEpoch = 0;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fellow-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Returns true when `fetchFellowshipData` has completed at least one authoritative
 * remote sync for `userId` in the current session (cleared on sign-out/teardown).
 */
export function hasSyncedFellowshipForUser(userId: string): boolean {
  return isFellowshipSyncedForUser(userId);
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

      fetchFellowshipData: (explicitUserId, options) =>
        executeFetchFellowshipData(explicitUserId, options, get, set),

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
        let lookupFailed = false;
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
              const { data, error: lookupError } = await supabase
                .from('profiles')
                .select('id, username, display_name')
                .ilike('username', escapePostgrestIlikePattern(cleaned))
                .maybeSingle();
              if (lookupError) {
                lookupFailed = true;
              }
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
            lookupFailed = true;
          }
        }

        if (!targetScholar) {
          return {
            error: new Error(
              lookupFailed
                ? 'Unable to verify that scholar handle right now. Please try again.'
                : `No scholar sanctuary found with handle @${cleaned}.`
            ),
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
          requester_is_public: Boolean(currentProfile?.is_public),
          recipient_id: recipient.id,
          recipient_username: recipient.username,
          recipient_display_name: recipient.displayName,
          recipient_is_public: Boolean(recipient.isPublic),
          status: 'pending',
          created_at: now,
          updated_at: now,
        };

        if (supabase) {
          try {
            const res = await supabase
              .from('reader_circles')
              .insert({
                requester_id: optimisticCircle.requester_id,
                recipient_id: optimisticCircle.recipient_id,
                status: 'pending',
              })
              .select(READER_CIRCLE_SELECT_COLUMNS)
              .single();

            const { data, error } = res ?? {};
            if (error && (error.code === 'P0001' || String(error.message || '').toLowerCase().includes('too many reader circle invitations'))) {
              return {
                error: new Error(
                  'Too many Reader Circle invitations sent recently. Please wait a few minutes and try again.'
                ),
              };
            }

            if (error) {
              return {
                error:
                  extractSupabaseWriteError(res, 'Failed to send Reader Circle invitation.') ??
                  new Error('Failed to send Reader Circle invitation.'),
              };
            }

            if (data) {
              const inviteIdentities = new Map<string, ScholarProfileIdentity>([
                [
                  currentUser.id,
                  {
                    username: myUsername,
                    display_name: myDisplayName,
                    is_public: Boolean(currentProfile?.is_public),
                  },
                ],
                [
                  recipient.id,
                  {
                    username: recipient.username,
                    display_name: recipient.displayName,
                    ...(typeof recipient.isPublic === 'boolean'
                      ? { is_public: recipient.isPublic }
                      : {}),
                  },
                ],
              ]);
              const hydratedCircle = hydrateReaderCircleRow(
                data as LegacyOrLeanReaderCircleRow,
                inviteIdentities
              );
              set((s) => ({ circles: [hydratedCircle, ...s.circles] }));
              void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
              return { error: null, circle: hydratedCircle };
            }
          } catch (err) {
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to send Reader Circle invitation.'),
            };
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
        const mutationEpoch = fellowshipStateEpoch;
        const previousCircle = get().circles.find((c) => c.id === circleId);
        const rollbackCircleAccept = () => {
          if (fellowshipStateEpoch !== mutationEpoch || !previousCircle) return;
          set((s) => ({
            circles: s.circles.map((c) =>
              c.id === circleId
                ? { ...c, status: previousCircle.status, updated_at: previousCircle.updated_at }
                : c
            ),
          }));
        };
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
              rollbackCircleAccept();
              return { error: writeError };
            }
          } catch (err) {
            rollbackCircleAccept();
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to accept Reader Circle invitation.'),
            };
          }
        }
        return { error: null };
      },

      removeFellow: async (circleId) => {
        const mutationEpoch = fellowshipStateEpoch;
        const snapshot = get();
        const target = snapshot.circles.find((c) => c.id === circleId);
        const authUserId = useAuthStore.getState().user?.id;
        const fellowId =
          target && authUserId
            ? target.requester_id === authUserId
              ? target.recipient_id
              : target.requester_id
            : null;
        const removedSymposiums = fellowId
          ? snapshot.symposiums.filter(
              (sym) => sym.host_id === fellowId || sym.fellow_id === fellowId
            )
          : [];
        const removedSymIds = new Set(removedSymposiums.map((sym) => sym.id));
        const removedPendingEntries = Object.entries(snapshot.pendingSymposiumProgress).filter(
          ([id]) => removedSymIds.has(id)
        );
        let circleDeleted = false;

        const rollbackOptimisticRemoval = () => {
          if (fellowshipStateEpoch !== mutationEpoch) return;
          set((s) => {
            const existingSymIds = new Set(s.symposiums.map((sym) => sym.id));
            const restoredSymposiums = removedSymposiums.filter(
              (sym) => !existingSymIds.has(sym.id)
            );
            const nextPending = { ...s.pendingSymposiumProgress };
            for (const [id, entry] of removedPendingEntries) {
              if (!nextPending[id]) {
                nextPending[id] = entry;
              }
            }
            return {
              circles:
                !circleDeleted && target && !s.circles.some((c) => c.id === target.id)
                  ? [...s.circles, target]
                  : s.circles,
              symposiums:
                restoredSymposiums.length > 0
                  ? [...s.symposiums, ...restoredSymposiums]
                  : s.symposiums,
              pendingSymposiumProgress: nextPending,
            };
          });
        };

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
              rollbackOptimisticRemoval();
              return { error: circleErr };
            }
            circleDeleted = true;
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
                rollbackOptimisticRemoval();
                return { error: symErr };
              }
            }
          } catch (err) {
            rollbackOptimisticRemoval();
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to remove fellow from Reader Circle.'),
            };
          }
        }
        if (fellowId) {
          try {
            const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
            useAnnotationStore.getState().pruneFellowAnnotationsByFellow(fellowId);
          } catch {
            // Non-blocking cache prune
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

        const matchedCircle = get().circles.find(
          (c) =>
            (c.requester_id === currentUser.id && c.recipient_id === fellowId) ||
            (c.requester_id === fellowId && c.recipient_id === currentUser.id)
        );
        const fellowIsPublic = matchedCircle
          ? matchedCircle.requester_id === fellowId
            ? Boolean(matchedCircle.requester_is_public)
            : Boolean(matchedCircle.recipient_is_public)
          : false;

        const now = new Date().toISOString();
        const optimisticSession: SymposiumSessionRow = {
          id: generateId(),
          book_id: bookId,
          book_title: bookTitle,
          host_id: currentUser.id,
          host_username: myUsername,
          host_display_name: myDisplayName,
          host_is_public: Boolean(currentProfile?.is_public),
          fellow_id: fellowId,
          fellow_username: fellowUsername,
          fellow_display_name: fellowDisplayName,
          fellow_is_public: fellowIsPublic,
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
            const res = await supabase
              .from('symposium_sessions')
              .insert({
                book_id: optimisticSession.book_id,
                book_title: optimisticSession.book_title,
                host_id: optimisticSession.host_id,
                fellow_id: optimisticSession.fellow_id,
                status: 'pending',
              })
              .select(SYMPOSIUM_SESSION_SELECT_COLUMNS)
              .single();

            const { data, error } = res ?? {};
            if (error) {
              return {
                error:
                  extractSupabaseWriteError(res, 'Failed to create Literary Symposium invitation.') ??
                  new Error('Failed to create Literary Symposium invitation.'),
              };
            }

            if (data) {
              const symIdentities = new Map<string, ScholarProfileIdentity>([
                [
                  currentUser.id,
                  {
                    username: myUsername,
                    display_name: myDisplayName,
                    is_public: Boolean(currentProfile?.is_public),
                  },
                ],
                [
                  fellowId,
                  {
                    username: fellowUsername,
                    display_name: fellowDisplayName,
                    is_public: fellowIsPublic,
                  },
                ],
              ]);
              const hydratedSession = hydrateSymposiumSessionRow(
                data as LegacyOrLeanSymposiumSessionRow,
                symIdentities
              );
              set((s) => ({ symposiums: [hydratedSession, ...s.symposiums] }));
              void invalidateFellowshipAndAnnotationCooldowns(currentUser.id);
              return { error: null, session: hydratedSession };
            }
          } catch (err) {
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to create Literary Symposium invitation.'),
            };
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
        const mutationEpoch = fellowshipStateEpoch;
        const previousSymposium = get().symposiums.find((sym) => sym.id === sessionId);
        const rollbackSymposiumAccept = () => {
          if (fellowshipStateEpoch !== mutationEpoch || !previousSymposium) return;
          set((s) => ({
            symposiums: s.symposiums.map((sym) =>
              sym.id === sessionId
                ? {
                    ...sym,
                    status: previousSymposium.status,
                    updated_at: previousSymposium.updated_at,
                  }
                : sym
            ),
          }));
        };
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
              rollbackSymposiumAccept();
              return { error: writeError };
            }
          } catch (err) {
            rollbackSymposiumAccept();
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to accept symposium invitation.'),
            };
          }
        }
        return { error: null };
      },

      leaveSymposium: async (sessionId) => {
        const mutationEpoch = fellowshipStateEpoch;
        const snapshot = get();
        const target = snapshot.symposiums.find((sym) => sym.id === sessionId);
        const previousPending = snapshot.pendingSymposiumProgress[sessionId];
        const authUserId = useAuthStore.getState().user?.id;
        const fellowId =
          target && authUserId
            ? target.host_id === authUserId
              ? target.fellow_id
              : target.host_id
            : undefined;

        const rollbackLeave = () => {
          if (fellowshipStateEpoch !== mutationEpoch) return;
          set((s) => ({
            symposiums:
              target && !s.symposiums.some((sym) => sym.id === target.id)
                ? [...s.symposiums, target]
                : s.symposiums,
            pendingSymposiumProgress:
              previousPending && !s.pendingSymposiumProgress[sessionId]
                ? { ...s.pendingSymposiumProgress, [sessionId]: previousPending }
                : s.pendingSymposiumProgress,
          }));
        };

        set((s) => {
          const nextPending = { ...s.pendingSymposiumProgress };
          delete nextPending[sessionId];
          return {
            symposiums: s.symposiums.filter((sym) => sym.id !== sessionId),
            pendingSymposiumProgress: nextPending,
          };
        });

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
              rollbackLeave();
              return { error: writeError };
            }
          } catch (err) {
            rollbackLeave();
            return {
              error:
                err instanceof Error
                  ? err
                  : new Error('Failed to leave symposium session.'),
            };
          }
        }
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
        return { error: null };
      },

      flushPendingSymposiumProgress: (explicitUserId) =>
        executeFlushPendingSymposiumProgress(explicitUserId, get, set),

      syncSymposiumProgress: (bookId, chapterIndex, progressPct, options) =>
        executeSyncSymposiumProgress(bookId, chapterIndex, progressPct, options, get, set),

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
              isPublic: Boolean(isRequester ? c.recipient_is_public : c.requester_is_public),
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
        fellowshipStateEpoch += 1;
        resetFellowshipSyncState();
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

export interface BookSymposiumState {
  matchingSymposium: SymposiumSessionRow | null;
  hasActiveSymposium: boolean;
  hasPendingSymposium: boolean;
  companionLabel: string | null;
}

/**
 * Resolves the highest-precedence active/completed (or pending) Symposium state
 * and formatted fellow companion label for a given book.
 */
export function resolveBookSymposiumState(
  symposiums: readonly SymposiumSessionRow[],
  bookId: number,
  authUserId?: string | null
): BookSymposiumState {
  const active = symposiums.find(
    (sym) => sym.book_id === bookId && (sym.status === 'active' || sym.status === 'completed')
  );
  const matchingSymposium =
    active ?? symposiums.find((sym) => sym.book_id === bookId && sym.status === 'pending') ?? null;

  if (!matchingSymposium) {
    return {
      matchingSymposium: null,
      hasActiveSymposium: false,
      hasPendingSymposium: false,
      companionLabel: null,
    };
  }

  const isHost = authUserId ? matchingSymposium.host_id === authUserId : true;
  const handle = isHost ? matchingSymposium.fellow_username : matchingSymposium.host_username;
  const name = isHost ? matchingSymposium.fellow_display_name : matchingSymposium.host_display_name;
  const companionLabel =
    name?.trim() && !isPlaceholderUsername(name)
      ? formatFellowScholarLabel(name, handle)
      : !isPlaceholderUsername(handle)
        ? `@${handle}`
        : 'Fellow Scholar';

  const hasActiveSymposium =
    matchingSymposium.status === 'active' || matchingSymposium.status === 'completed';
  const hasPendingSymposium = matchingSymposium.status === 'pending';

  return {
    matchingSymposium,
    hasActiveSymposium,
    hasPendingSymposium,
    companionLabel,
  };
}


