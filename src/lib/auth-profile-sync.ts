/**
 * @module src/lib/auth-profile-sync
 * @scope Cloud profile hydration, passive sync reconciliation, profile mutations, and write-only pre-sign-out profile queue flushing for `useAuthStore`.
 * @invariant Hydrate owner profiles via `get_own_profile()` RPC first (falling back to explicit non-sensitive column projection only when RPC is unavailable), validate/normalize usernames before DB writes and route every `username` mutation through rate-limited `update_scholar_username(TEXT)` RPC via `applyProfilePatch` (omitting `username` from `.from('profiles').update(...)` except on `PGRST202`/`42883` legacy fallback), enforce explicit writable-column allowlisting via `sanitizeProfileUpdatePayload`, pre-read remote profile state before flushing pending offline `preferences` patches so stale `preferences.updatedAt` values never clobber newer cloud settings, and scope every `pendingProfileUpdates` flush strictly to `{ userId, patch }` matching `user.id`.
 * @invariant `flushPendingProfileUpdates(userId)` performs a write-only `applyProfilePatch(...)` flush without triggering a redundant `get_own_profile()` read and short-circuits immediately when `pendingProfileUpdates` has no valid entry for `userId` or when offline; username/display-name edits skip `fetchFellowshipData` when fellowship is already synced with zero circles and zero symposiums; successful public profile or visibility mutations clear `clearPublicScholarProfileCache()` and trigger non-blocking same-origin `POST /api/profiles/revalidate` (`ROUTES.API_PROFILE_REVALIDATE`, passing optional `previousUsername`); transient online write errors for preferences-only payloads (`isPreferencesOnlyPayload`, ignoring auto-stamped `updated_at`) enqueue `pendingProfileUpdates`, merge optimistically into `profile`, and call `profileSyncController.invalidateCooldown(user.id)` so reconnect/visibility syncs recover cleanly.
 * @rationale Decoupling profile cloud RPC/reconciliation from `useAuthStore` shrinks store surface area while preserving injected `profileSyncController` cooldowns and dynamic circularity-safe preference reconciliation.
 * @adr ADR-005, ADR-072, ADR-080, ADR-086, ADR-087
 */

import { createClient } from '@/lib/supabase/client';
import { ROUTES } from '@/config/routes';
import type { Profile } from '@/types/database.types';
import { createUserSyncController } from '@/lib/sync-primitives';
import {
  extractPendingProfileEntry,
  extractSupabaseError,
  isRpcUnavailableError,
  sanitizeProfileUpdatePayload,
  validateUsername,
} from '@/lib/auth-payload-utils';
import type { AuthState } from '@/stores/useAuthStore';

type AuthStoreSet = (
  partial: AuthState | Partial<AuthState> | ((state: AuthState) => AuthState | Partial<AuthState>)
) => void;
type AuthStoreGet = () => AuthState;

export type AuthProfileActions = Pick<
  AuthState,
  'fetchProfile' | 'syncWithCloud' | 'updateProfile' | 'flushPendingProfileUpdates'
>;

const PUBLIC_PROFILE_MUTATION_KEYS = [
  'display_name',
  'username',
  'bio',
  'bio_book_id',
  'bio_book_title',
  'bio_book_author',
  'is_public',
  'show_in_directory',
  'show_streak',
  'show_challenge',
  'show_bookshelves',
  'show_saved_books',
  'show_custom_shelves',
] as const;

function isPreferencesOnlyPayload(payload: Record<string, unknown>): boolean {
  const keys = Object.keys(payload).filter((key) => key !== 'updated_at');
  return keys.length === 1 && keys[0] === 'preferences';
}

const OWN_PROFILE_SELECT_COLUMNS =
  'id, username, display_name, bio, bio_book_id, bio_book_title, bio_book_author, is_public, show_in_directory, show_streak, show_challenge, show_bookshelves, show_saved_books, show_custom_shelves, created_at, updated_at';

function readPreferencesUpdatedAtMs(rawPreferences: unknown, fallbackIso?: string | null): number {
  if (rawPreferences && typeof rawPreferences === 'object' && !Array.isArray(rawPreferences)) {
    const rawTs = (rawPreferences as Record<string, unknown>).updatedAt;
    if (typeof rawTs === 'string') {
      const parsed = Date.parse(rawTs);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return fallbackIso ? Date.parse(fallbackIso) : NaN;
}

async function readOwnProfileRow(
  supabase: ReturnType<typeof createClient>,
  userId: string
): Promise<{ profileData: Profile | null; profileFetchError: unknown }> {
  let profileData: Profile | null = null;
  let profileFetchError: unknown = null;

  if (typeof supabase.rpc === 'function') {
    try {
      const rpcRes = await supabase.rpc('get_own_profile');
      const rpcErr = extractSupabaseError(rpcRes);
      if (!rpcErr && rpcRes && 'data' in rpcRes) {
        const rawRow = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
        if (rawRow && typeof rawRow === 'object') {
          profileData = rawRow as Profile;
        }
      } else if (rpcErr) {
        profileFetchError = rpcErr;
      }
    } catch {
      // Fall back to direct profiles query when RPC is unavailable in mocks/legacy setups
    }
  }

  if (!profileData) {
    const { data, error } = await supabase
      .from('profiles')
      .select(OWN_PROFILE_SELECT_COLUMNS)
      .eq('id', userId)
      .single();
    if (!error && data) {
      profileData = data as Profile;
      profileFetchError = null;
    } else {
      profileFetchError = error;
    }
  }

  return { profileData, profileFetchError };
}

function hasPublicProfileMutation(payload: Record<string, unknown>): boolean {
  return PUBLIC_PROFILE_MUTATION_KEYS.some((key) => key in payload);
}

const USERNAME_RPC_ERROR_MESSAGES: Record<string, string> = {
  taken: 'This scholar handle is already taken. Please choose another.',
  rate_limited: 'Too many username change attempts. Please wait a few minutes and try again.',
  invalid_handle: 'Invalid username format.',
};

async function applyProfilePatch(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  patch: Partial<Profile>,
  currentUsername?: string | null
): Promise<{ error: { message: string } | null }> {
  const hasUsernameField = 'username' in patch;
  const restPatch: Partial<Profile> = { ...patch };
  delete restPatch.username;

  if (hasUsernameField) {
    const targetUsername = patch.username ?? null;
    const isUnchangedKnown =
      currentUsername !== undefined && (currentUsername ?? null) === targetUsername;

    if (!isUnchangedKnown) {
      if (typeof supabase.rpc !== 'function') {
        const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
        return { error: error ? { message: error.message } : null };
      }

      const rpcRes = await supabase.rpc('update_scholar_username', {
        new_username: targetUsername,
      });
      const rpcErr = extractSupabaseError(rpcRes);
      if (rpcErr) {
        if (isRpcUnavailableError(rpcErr, 'update_scholar_username')) {
          const { error } = await supabase.from('profiles').update(patch).eq('id', userId);
          return { error: error ? { message: error.message } : null };
        }
        return { error: { message: rpcErr.message || 'Failed to update username.' } };
      }

      const rawRow =
        rpcRes && 'data' in rpcRes
          ? Array.isArray(rpcRes.data)
            ? rpcRes.data[0]
            : rpcRes.data
          : null;
      const rpcStatus =
        rawRow && typeof rawRow === 'object' && 'status' in rawRow
          ? String((rawRow as { status?: unknown }).status ?? '')
          : '';
      if (rpcStatus in USERNAME_RPC_ERROR_MESSAGES) {
        return { error: { message: USERNAME_RPC_ERROR_MESSAGES[rpcStatus] } };
      }
    }
  }

  const remainingNonTimestampKeys = Object.keys(restPatch).filter((key) => key !== 'updated_at');
  if (remainingNonTimestampKeys.length === 0) {
    return { error: null };
  }

  const { error } = await supabase.from('profiles').update(restPatch).eq('id', userId);
  return { error: error ? { message: error.message } : null };
}

/**
 * Creates profile hydration, sync, mutation, and write-only pre-sign-out flush actions
 * bound to the shared `profileSyncController`.
 */
export function createAuthProfileActions(
  set: AuthStoreSet,
  get: AuthStoreGet,
  profileSyncController: ReturnType<typeof createUserSyncController>
): AuthProfileActions {
  return {
    fetchProfile: () => {
      const currentUser = get().user;
      if (!currentUser) return Promise.resolve();
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();

      const targetUserId = currentUser.id;
      const pendingBeforeJoin = extractPendingProfileEntry(get().pendingProfileUpdates, targetUserId);

      return profileSyncController.run(
        targetUserId,
        {
          hasPendingWork: Boolean(pendingBeforeJoin),
          checkOnline: true,
        },
        async () => {
          const { user, pendingProfileUpdates } = get();
          if (!user || user.id !== targetUserId) return;
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

          try {
            const supabase = createClient();

            let preReadProfile: { profileData: Profile | null; profileFetchError: unknown } | null =
              null;

            if (pendingProfileUpdates) {
              const validEntry = extractPendingProfileEntry(pendingProfileUpdates, user.id);
              if (!validEntry) {
                // Discard untagged legacy or cross-account pending profile updates immediately
                set((s) =>
                  s.pendingProfileUpdates === pendingProfileUpdates
                    ? { pendingProfileUpdates: null }
                    : {}
                );
              } else if ('preferences' in validEntry.patch) {
                // Read remote profile BEFORE flushing pending preferences so stale offline edits
                // never clobber newer cloud preferences.
                preReadProfile = await readOwnProfileRow(supabase, user.id);
                const patchToFlush: Partial<Profile> = { ...validEntry.patch };
                if (!preReadProfile.profileFetchError && preReadProfile.profileData) {
                  const remotePrefsMs = readPreferencesUpdatedAtMs(
                    preReadProfile.profileData.preferences,
                    preReadProfile.profileData.updated_at
                  );
                  const pendingPrefsMs = readPreferencesUpdatedAtMs(
                    validEntry.patch.preferences,
                    typeof validEntry.patch.updated_at === 'string'
                      ? validEntry.patch.updated_at
                      : null
                  );
                  if (
                    Number.isFinite(remotePrefsMs) &&
                    (!Number.isFinite(pendingPrefsMs) || remotePrefsMs > pendingPrefsMs)
                  ) {
                    delete patchToFlush.preferences;
                  }
                }

                const remainingNonTimestampKeys = Object.keys(patchToFlush).filter(
                  (key) => key !== 'updated_at'
                );
                if (remainingNonTimestampKeys.length === 0) {
                  set((s) =>
                    s.pendingProfileUpdates === pendingProfileUpdates
                      ? { pendingProfileUpdates: null }
                      : {}
                  );
                } else {
                  const { error: flushErr } = await applyProfilePatch(
                    supabase,
                    user.id,
                    patchToFlush,
                    preReadProfile.profileData?.username
                  );
                  if (!flushErr) {
                    set((s) =>
                      s.pendingProfileUpdates === pendingProfileUpdates
                        ? { pendingProfileUpdates: null }
                        : {}
                    );
                    if (preReadProfile.profileData) {
                      preReadProfile = {
                        profileData: {
                          ...preReadProfile.profileData,
                          ...patchToFlush,
                        } as Profile,
                        profileFetchError: null,
                      };
                    }
                  }
                }
              } else {
                const { error: flushErr } = await applyProfilePatch(
                  supabase,
                  user.id,
                  validEntry.patch,
                  get().profile?.username
                );
                if (!flushErr) {
                  set((s) =>
                    s.pendingProfileUpdates === pendingProfileUpdates
                      ? { pendingProfileUpdates: null }
                      : {}
                  );
                }
              }
            }

            const { profileData, profileFetchError } =
              preReadProfile ?? (await readOwnProfileRow(supabase, user.id));

            if (!profileFetchError && profileData) {
              profileSyncController.markSynced(user.id);
              set({ profile: profileData });
              try {
                const { reconcileCloudPreferencesWithLocal } = await import('@/lib/preferences-sync');
                reconcileCloudPreferencesWithLocal(profileData);
              } catch {
                // Non-blocking fallback
              }
            }
          } catch {
            // Non-blocking fallback
          }
        }
      );
    },

    syncWithCloud: async (userId?: string, options?: { minSyncIntervalMs?: number }) => {
      const targetUserId = userId || get().user?.id;
      if (!targetUserId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      try {
        const pending = get().pendingProfileUpdates;
        const validPending = extractPendingProfileEntry(pending, targetUserId);
        const hasPending = Boolean(validPending);
        const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;

        if (pending && !validPending) {
          set((s) => (s.pendingProfileUpdates === pending ? { pendingProfileUpdates: null } : {}));
        }

        if (profileSyncController.canSkipPassiveSync(targetUserId, minSyncIntervalMs, hasPending)) {
          return;
        }

        if (validPending && targetUserId !== get().user?.id) {
          profileSyncController.invalidateCooldown(targetUserId);
          const supabase = createClient();
          const { error } = await applyProfilePatch(supabase, targetUserId, validPending.patch);
          if (!error) {
            set((s) =>
              s.pendingProfileUpdates === pending ? { pendingProfileUpdates: null } : {}
            );
          }
        }
        if (hasPending) {
          profileSyncController.invalidateCooldown(targetUserId);
        }
        await get().fetchProfile();
      } catch {
        // Non-blocking fallback
      }
    },

    flushPendingProfileUpdates: async (userId: string) => {
      if (!userId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const pending = get().pendingProfileUpdates;
      const validPending = extractPendingProfileEntry(pending, userId);
      if (!validPending) return;

      profileSyncController.invalidateCooldown(userId);
      try {
        const supabase = createClient();
        const { error } = await applyProfilePatch(supabase, userId, validPending.patch);
        if (!error) {
          set((s) =>
            s.pendingProfileUpdates === pending ? { pendingProfileUpdates: null } : {}
          );
        }
      } catch {
        // Non-blocking fallback
      }
    },

    updateProfile: async (updates) => {
      const { user } = get();
      if (!user) return { error: new Error('User not logged in') };

      let normalizedUsername = updates.username;
      if (updates.username !== undefined) {
        if (updates.username === null || updates.username.trim() === '') {
          normalizedUsername = null;
        } else {
          const trimmed = updates.username.trim().toLowerCase();
          const validation = validateUsername(trimmed);
          if (!validation.isValid) {
            return { error: new Error(validation.error || 'Invalid username') };
          }
          normalizedUsername = trimmed;
        }
      }

      const rawPayload = {
        ...updates,
        ...(updates.username !== undefined ? { username: normalizedUsername } : {}),
        updated_at: new Date().toISOString(),
      };
      const payload =
        sanitizeProfileUpdatePayload(rawPayload as Record<string, unknown>) || {
          updated_at: rawPayload.updated_at,
        };

      const mergeProfile = (current: Profile | null): Profile =>
        ({ ...(current || { id: user.id }), ...payload }) as Profile;

      const queuePendingProfileUpdate = () => {
        set((state) => {
          const existingPatch =
            state.pendingProfileUpdates?.userId === user.id
              ? state.pendingProfileUpdates.patch
              : {};
          return {
            profile: mergeProfile(state.profile),
            pendingProfileUpdates: {
              userId: user.id,
              patch: {
                ...existingPatch,
                ...payload,
              },
            },
            error: null,
          };
        });
        profileSyncController.markDirtyIfInFlight(user.id);
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queuePendingProfileUpdate();
        return { error: null };
      }

      const previousUsername = get().profile?.username ?? null;
      const isPrefsOnly = isPreferencesOnlyPayload(payload as Record<string, unknown>);

      try {
        const supabase = createClient();
        const { error } = await applyProfilePatch(
          supabase,
          user.id,
          payload as Partial<Profile>,
          get().profile?.username
        );

        if (error) {
          if (isPrefsOnly) {
            queuePendingProfileUpdate();
            profileSyncController.invalidateCooldown(user.id);
          }
          set({ error: error.message });
          return { error: new Error(error.message) };
        }

        profileSyncController.invalidateCooldown(user.id);
        set((state) => ({
          profile: mergeProfile(state.profile),
        }));

        if (hasPublicProfileMutation(payload as Record<string, unknown>)) {
          try {
            const { clearPublicScholarProfileCache } = await import(
              '@/hooks/usePublicScholarProfile'
            );
            clearPublicScholarProfileCache();
          } catch {
            // Non-blocking cache cleanup
          }
          if (typeof fetch === 'function') {
            void fetch(ROUTES.API_PROFILE_REVALIDATE, {
              method: 'POST',
              credentials: 'same-origin',
              keepalive: true,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(previousUsername ? { previousUsername } : {}),
            }).catch(() => {});
          }
        }

        if (updates.username !== undefined || updates.display_name !== undefined) {
          try {
            const { useFellowshipStore, hasSyncedFellowshipForUser } = await import(
              '@/stores/useFellowshipStore'
            );
            const fellowshipState = useFellowshipStore.getState();
            const hasEmptySyncedFellowship =
              typeof hasSyncedFellowshipForUser === 'function' &&
              hasSyncedFellowshipForUser(user.id) &&
              fellowshipState.circles.length === 0 &&
              fellowshipState.symposiums.length === 0;
            if (!hasEmptySyncedFellowship) {
              await fellowshipState.fetchFellowshipData(user.id);
              const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
              useAnnotationStore.getState().enrichFellowAnnotations();
            }
          } catch {
            // Non-blocking sync
          }
        }

        return { error: null };
      } catch (err: unknown) {
        if (isPrefsOnly) {
          queuePendingProfileUpdate();
          profileSyncController.invalidateCooldown(user.id);
        }
        return { error: err instanceof Error ? err : new Error(String(err)) };
      }
    },
  };
}
