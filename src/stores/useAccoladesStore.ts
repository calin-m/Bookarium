/**
 * @module src/stores/useAccoladesStore
 * @scope Literary accolades unlock ledger, pending celebration queue, personal Ex-Libris showcase pinning (`MAX_PINNED_ACCOLADES = 3`), offline pin outbox sync, and write-only pre-sign-out flushing (`flushPendingPinUpdates`).
 * @invariant Cap showcased bookplates strictly at `MAX_PINNED_ACCOLADES` (`3`), attach non-blocking error handlers to background `evaluateAndUnlock` upserts, select explicit slim `user_accolades` columns (`accolade_id, unlocked_at, is_pinned` — omitting unused `id` and `metadata JSONB`), gate `accoladesSyncController.markSynced()` strictly on zero-error cloud upserts while preserving pending offline pin mutations (`pendingPinUpdates`) until flush succeeds (`flushPendingPinUpdates(userId)`), and coalesce sync via `accoladesSyncController` (`createUserSyncController`).
 * @invariant Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `accoladesSyncController` on explicit unlocks/pins (`invalidateAccoladesSyncCooldown`).
 * @rationale Coalescing sync flights via `accoladesSyncController` and flushing `pendingPinUpdates` before sign-out prevents celebration loops or un-pinned showcase regressions when switching devices after offline milestones.
 * @adr ADR-027, ADR-030, ADR-080, ADR-086
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { STORAGE_KEYS } from '@/config/site-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import { createClient } from '@/lib/supabase/client';
import {
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from './useAuthStore';
import { createUserSyncController } from '@/lib/sync-primitives';
import { useHasMounted } from '@/hooks/useHasMounted';
import {
  AccoladeId,
  AccoladeDefinition,
  UnlockedAccolade,
  AccoladeEvaluationContext,
  AccoladeProgress,
} from '@/types/accolades.types';
import { ACCOLADES_CATALOG } from '@/config/accolades-config';
import { evaluateAccolades } from '@/lib/accolades-engine';
import type { Json } from '@/types/database.types';

export const MAX_PINNED_ACCOLADES = 3;

const accoladesSyncController = createUserSyncController();

function invalidateAccoladesSyncCooldown(userId?: string): void {
  accoladesSyncController.invalidateCooldown(userId);
}

export interface AccoladesState {
  unlockedAccolades: Record<AccoladeId, UnlockedAccolade>;
  pinnedAccoladeIds: AccoladeId[];
  pendingPinUpdates: Record<string, boolean>;
  pendingCelebrations: AccoladeDefinition[];
  activeCelebration: AccoladeDefinition | null;
  isSyncing: boolean;
  lastSyncAt: string | null;

  // Actions
  evaluateAndUnlock: (
    context: AccoladeEvaluationContext,
    userId?: string
  ) => { newlyUnlocked: AccoladeDefinition[]; progressMap: Record<AccoladeId, AccoladeProgress> };
  dismissCelebration: () => void;
  togglePin: (id: AccoladeId, userId?: string) => Promise<boolean>;
  syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  flushPendingPinUpdates: (userId: string) => Promise<void>;
  resetAccolades: () => void;

  // Selectors
  isPinned: (id: AccoladeId) => boolean;
  isUnlocked: (id: AccoladeId) => boolean;
  getPinnedAccolades: () => AccoladeDefinition[];
}

async function flushPendingAccoladePinEntries(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  get: () => AccoladesState,
  set: (partial: Partial<AccoladesState> | ((state: AccoladesState) => Partial<AccoladesState>)) => void
): Promise<Record<string, boolean>> {
  const pendingPins = { ...get().pendingPinUpdates };
  const pendingEntries = Object.entries(pendingPins);
  if (pendingEntries.length === 0) return pendingPins;

  const flushedPins = new Map<string, boolean>();
  for (const [accId, isPinnedVal] of pendingEntries) {
    const res = await supabase
      .from('user_accolades')
      .update({ is_pinned: isPinnedVal, updated_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('accolade_id', accId);
    if (!res?.error) {
      flushedPins.set(accId, isPinnedVal);
    }
  }
  if (flushedPins.size > 0) {
    set((state) => {
      const nextPending = { ...state.pendingPinUpdates };
      flushedPins.forEach((val, accId) => {
        if (nextPending[accId] === val) {
          delete nextPending[accId];
        }
      });
      return { pendingPinUpdates: nextPending };
    });
  }
  return pendingPins;
}

export const useAccoladesStore = create<AccoladesState>()(
  persist(
    (set, get) => ({
      unlockedAccolades: {} as Record<AccoladeId, UnlockedAccolade>,
      pinnedAccoladeIds: [],
      pendingPinUpdates: {},
      pendingCelebrations: [],
      activeCelebration: null,
      isSyncing: false,
      lastSyncAt: null,

      evaluateAndUnlock: (context: AccoladeEvaluationContext, userId?: string) => {
        const state = get();
        const result = evaluateAccolades(context, ACCOLADES_CATALOG, state.unlockedAccolades);

        if (result.newlyUnlocked.length > 0) {
          const updatedUnlocked = { ...result.unlockedAccolades };
          const updatedPending = [...state.pendingCelebrations, ...result.newlyUnlocked];
          const nextActive = state.activeCelebration || result.newlyUnlocked[0];

          set({
            unlockedAccolades: updatedUnlocked,
            pendingCelebrations: updatedPending,
            activeCelebration: nextActive,
          });

          // If authenticated, asynchronously push newly unlocked accolades to Supabase
          if (userId) {
            invalidateAccoladesSyncCooldown(userId);
            const supabase = createClient();
            const inserts = result.newlyUnlocked.map((def) => ({
              user_id: userId,
              accolade_id: def.id,
              unlocked_at: updatedUnlocked[def.id]?.unlockedAt || new Date().toISOString(),
              is_pinned: false,
              metadata: {},
            }));

            void Promise.resolve(
              supabase.from('user_accolades').upsert(inserts, { onConflict: 'user_id,accolade_id' })
            ).catch(() => {
              // Non-blocking background unlock sync failure
            });
          }
        }

        return {
          newlyUnlocked: result.newlyUnlocked,
          progressMap: result.progressMap,
        };
      },

      dismissCelebration: () => {
        const { pendingCelebrations, activeCelebration } = get();
        if (!activeCelebration) return;

        // Filter out the current celebration from pending
        const remaining = pendingCelebrations.filter((acc) => acc.id !== activeCelebration.id);
        const nextActive = remaining.length > 0 ? remaining[0] : null;

        set({
          pendingCelebrations: remaining,
          activeCelebration: nextActive,
        });
      },

      togglePin: async (id: AccoladeId, userId?: string) => {
        const state = get();
        const accolade = state.unlockedAccolades[id];
        if (!accolade) {
          // Cannot pin locked accolades
          return false;
        }

        const isCurrentlyPinned = state.pinnedAccoladeIds.includes(id);

        const persistPinPreference = async (isPinnedValue: boolean) => {
          if (!userId) return;
          invalidateAccoladesSyncCooldown(userId);
          const recordPendingPin = () => {
            set((s) => ({
              pendingPinUpdates: { ...s.pendingPinUpdates, [id]: isPinnedValue },
            }));
            if (accoladesSyncController.isInFlight(userId)) {
              accoladesSyncController.markDirty(userId);
            }
          };

          if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            recordPendingPin();
            return;
          }
          try {
            const supabase = createClient();
            const { error } = await supabase
              .from('user_accolades')
              .update({ is_pinned: isPinnedValue, updated_at: new Date().toISOString() })
              .eq('user_id', userId)
              .eq('accolade_id', id);
            if (error) {
              recordPendingPin();
            }
          } catch {
            recordPendingPin();
          }
        };

        if (isCurrentlyPinned) {
          // Unpin
          const nextPinned = state.pinnedAccoladeIds.filter((pinnedId) => pinnedId !== id);
          const nextUnlocked = {
            ...state.unlockedAccolades,
            [id]: { ...accolade, isPinned: false },
          };

          set({
            pinnedAccoladeIds: nextPinned,
            unlockedAccolades: nextUnlocked,
          });

          await persistPinPreference(false);
          return true;
        } else {
          // Pin
          if (state.pinnedAccoladeIds.length >= MAX_PINNED_ACCOLADES) {
            // Cannot pin more than MAX_PINNED_ACCOLADES
            return false;
          }

          const nextPinned = [...state.pinnedAccoladeIds, id];
          const nextUnlocked = {
            ...state.unlockedAccolades,
            [id]: { ...accolade, isPinned: true },
          };

          set({
            pinnedAccoladeIds: nextPinned,
            unlockedAccolades: nextUnlocked,
          });

          await persistPinPreference(true);
          return true;
        }
      },

      syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => {
        const hasPendingWork = Object.keys(get().pendingPinUpdates).length > 0;

        return accoladesSyncController.run(
          userId,
          {
            minSyncIntervalMs: options?.minSyncIntervalMs,
            hasPendingWork,
            checkOnline: true,
          },
          async () => {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

            set({ isSyncing: true });
            try {
              const supabase = createClient();
              if (
                shouldVerifyCloudSession(supabase) &&
                !(await verifyActiveCloudSession(supabase, userId))
              ) {
                return;
              }

              const pendingPins = await flushPendingAccoladePinEntries(supabase, userId, get, set);

              const { data, error } = await supabase
                .from('user_accolades')
                .select('accolade_id, unlocked_at, is_pinned')
                .eq('user_id', userId);

              if (error) {
                return;
              }

              const currentUnlocked = get().unlockedAccolades;
              const remoteRows = data || [];
              const remoteMap = new Map<string, (typeof remoteRows)[number]>();
              for (const row of remoteRows) {
                remoteMap.set(row.accolade_id, row);
              }

              // 1. Identify local accolades that are not in cloud and push them
              const localOnly = Object.values(currentUnlocked).filter(
                (local) => !remoteMap.has(local.id)
              );

              let uploadFailed = false;
              if (localOnly.length > 0) {
                const inserts = localOnly.map((acc) => ({
                  user_id: userId,
                  accolade_id: acc.id,
                  unlocked_at: acc.unlockedAt,
                  is_pinned: acc.isPinned,
                  metadata: (acc.metadata || {}) as Json,
                }));

                const upsertRes = await supabase
                  .from('user_accolades')
                  .upsert(inserts, { onConflict: 'user_id,accolade_id' });
                if (upsertRes?.error) {
                  uploadFailed = true;
                }
              }

              // 2. Merge remote records into local state functionally so concurrent unlocks/pins are preserved
              set((state) => {
                const mergedUnlocked: Record<AccoladeId, UnlockedAccolade> = {
                  ...state.unlockedAccolades,
                };
                const latestPendingPins = {
                  ...pendingPins,
                  ...state.pendingPinUpdates,
                };
                for (const row of remoteRows) {
                  const accId = row.accolade_id as AccoladeId;
                  const hasPendingPin = Object.prototype.hasOwnProperty.call(
                    latestPendingPins,
                    accId
                  );
                  mergedUnlocked[accId] = {
                    id: accId,
                    unlockedAt: row.unlocked_at,
                    isPinned: hasPendingPin ? latestPendingPins[accId] : (row.is_pinned ?? false),
                    metadata: mergedUnlocked[accId]?.metadata,
                  };
                }

                // 3. Derive pinned accolade IDs from merged record
                const derivedPinned = Object.values(mergedUnlocked)
                  .filter((acc) => acc.isPinned)
                  .map((acc) => acc.id)
                  .slice(0, MAX_PINNED_ACCOLADES);

                return {
                  unlockedAccolades: mergedUnlocked,
                  pinnedAccoladeIds: derivedPinned,
                  lastSyncAt: new Date().toISOString(),
                };
              });
              if (!uploadFailed) {
                accoladesSyncController.markSynced(userId);
              }
            } catch {
              // Non-blocking fallback
            } finally {
              set({ isSyncing: false });
            }
          }
        );
      },

      flushPendingPinUpdates: async (userId: string) => {
        if (!userId) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (Object.keys(get().pendingPinUpdates).length === 0) return;

        try {
          const supabase = createClient();
          await flushPendingAccoladePinEntries(supabase, userId, get, set);
        } catch {
          // Non-blocking fallback
        }
      },

      resetAccolades: () => {
        invalidateAccoladesSyncCooldown();
        set({
          unlockedAccolades: {} as Record<AccoladeId, UnlockedAccolade>,
          pinnedAccoladeIds: [],
          pendingPinUpdates: {},
          pendingCelebrations: [],
          activeCelebration: null,
          isSyncing: false,
          lastSyncAt: null,
        });
      },

      isPinned: (id: AccoladeId) => get().pinnedAccoladeIds.includes(id),

      isUnlocked: (id: AccoladeId) => Boolean(get().unlockedAccolades[id]),

      getPinnedAccolades: () => {
        const { pinnedAccoladeIds } = get();
        return pinnedAccoladeIds
          .map((id) => ACCOLADES_CATALOG.find((def) => def.id === id))
          .filter((def): def is AccoladeDefinition => Boolean(def));
      },
    }),
    {
      name: STORAGE_KEYS.ACCOLADES,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        unlockedAccolades: state.unlockedAccolades,
        pinnedAccoladeIds: state.pinnedAccoladeIds,
        pendingPinUpdates: state.pendingPinUpdates,
        lastSyncAt: state.lastSyncAt,
      }),
    }
  )
);

/**
 * Hydration-safe React hook for accessing accolades store in components.
 */
export function useHydratedAccolades() {
  const hasMounted = useHasMounted();
  const store = useAccoladesStore(
    useShallow((s) => ({
      unlockedAccolades: s.unlockedAccolades,
      pinnedAccoladeIds: s.pinnedAccoladeIds,
      pendingCelebrations: s.pendingCelebrations,
      activeCelebration: s.activeCelebration,
      evaluateAndUnlock: s.evaluateAndUnlock,
      dismissCelebration: s.dismissCelebration,
      togglePin: s.togglePin,
      syncWithCloud: s.syncWithCloud,
      resetAccolades: s.resetAccolades,
      isPinned: s.isPinned,
      isUnlocked: s.isUnlocked,
      getPinnedAccolades: s.getPinnedAccolades,
    }))
  );

  return {
    ...store,
    isHydrated: hasMounted,
  };
}

