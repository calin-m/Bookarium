/**
 * @module src/lib/fellowship-mutations
 * @scope Reader Circle & Literary Symposium CRUD mutation factory (`createFellowshipMutations`) composed into `useFellowshipStore`: handle/profile invitations, circle accept/decline/removal, symposium creation/response/leave, and epoch-guarded optimistic rollbacks.
 * @invariant Validate every participant ID via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit, 24h post-decline cooldown (`P0001`), and network error surfacing across both Reader Circle and Symposium invitations, guard every optimistic rollback strictly behind `getEpoch() === mutationEpoch`, track `circleDeleted` so partial `removeFellow` failures never resurrect an already-deleted circle, and invalidate fellowship/annotation cooldowns cleanly on mutations.
 * @rationale Extracting ~700 lines of CRUD mutation logic keeps `useFellowshipStore.ts` focused on persisted state, selectors, and epoch ownership while maintaining zero circular runtime imports (`import type` only).
 * @adr ADR-055, ADR-069, ADR-080, ADR-086, ADR-087
 */

import { createClient } from '@/lib/supabase/client';
import { escapePostgrestIlikePattern } from '@/lib/api-utils';
import { useAuthStore } from '@/stores/useAuthStore';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';
import {
  extractSupabaseWriteError,
  hydrateReaderCircleRow,
  hydrateSymposiumSessionRow,
  invalidateFellowshipAndAnnotationCooldowns,
  isSafePostgrestFilterId,
  READER_CIRCLE_SELECT_COLUMNS,
  resolveSelfScholarIdentity,
  SYMPOSIUM_SESSION_SELECT_COLUMNS,
  type LegacyOrLeanReaderCircleRow,
  type LegacyOrLeanSymposiumSessionRow,
  type ScholarProfileIdentity,
} from '@/lib/fellowship-cloud-sync';
import type { FellowshipState } from '@/stores/useFellowshipStore';

type FellowshipStoreSet = (
  partial:
    | FellowshipState
    | Partial<FellowshipState>
    | ((state: FellowshipState) => FellowshipState | Partial<FellowshipState>)
) => void;
type FellowshipStoreGet = () => FellowshipState;

export type FellowshipMutationActions = Pick<
  FellowshipState,
  | 'inviteFellowByUsername'
  | 'inviteFellowByProfile'
  | 'respondToCircleInvite'
  | 'removeFellow'
  | 'createSymposiumInvite'
  | 'respondToSymposiumInvite'
  | 'leaveSymposium'
>;

export interface FellowshipMutationsDependencies {
  getEpoch: () => number;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fellow-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Creates Reader Circle and Literary Symposium CRUD mutation actions
 * for composition inside `useFellowshipStore`.
 */
export function createFellowshipMutations(
  set: FellowshipStoreSet,
  get: FellowshipStoreGet,
  { getEpoch }: FellowshipMutationsDependencies
): FellowshipMutationActions {
  return {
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
      const mutationEpoch = getEpoch();
      const previousCircle = get().circles.find((c) => c.id === circleId);
      const rollbackCircleAccept = () => {
        if (getEpoch() !== mutationEpoch || !previousCircle) return;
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
      const mutationEpoch = getEpoch();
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
        if (getEpoch() !== mutationEpoch) return;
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
          if (
            error &&
            (error.code === 'P0001' ||
              /too many symposium invitations|wait before inviting/i.test(
                String(error.message || '')
              ))
          ) {
            return {
              error: new Error(
                'Too many Symposium invitations sent recently. Please wait before inviting this scholar again.'
              ),
            };
          }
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
      const mutationEpoch = getEpoch();
      const previousSymposium = get().symposiums.find((sym) => sym.id === sessionId);
      const rollbackSymposiumAccept = () => {
        if (getEpoch() !== mutationEpoch || !previousSymposium) return;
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
      const mutationEpoch = getEpoch();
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
        if (getEpoch() !== mutationEpoch) return;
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
  };
}
