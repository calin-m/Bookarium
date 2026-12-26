/**
 * @module src/lib/sync-utils
 * @scope Cross-store Supabase cloud synchronization coordinator (`syncAllStoresWithCloud`), pre-sign-out write flush coordinator (`flushAllPendingWritesBeforeSignOut`), and session-validity re-export hub.
 * @invariant Reject empty `userId` and coalesce overlapping pull/reconcile calls per `userId` via `coalesceInFlightByUser` so concurrent mount/focus events share one Promise identity (`p1 === p2`), and execute `flushAllPendingWritesBeforeSignOut(userId)` across all 7 synced stores (`useBookshelfStore.flushOutbox`, `useAnnotationStore.flushOutbox`, `useReaderStore.flushPendingPositions`, `useHabitsStore.flushPendingSync`, `useFellowshipStore.flushPendingSymposiumProgress`, `useAccoladesStore.flushPendingPinUpdates`, and `flushPendingPreferencesCloudSync` -> `useAuthStore.flushPendingProfileUpdates`) under `Promise.allSettled` while short-circuiting cleanly when clean or offline.
 * @invariant Verify an active authenticated cookie/session via `verifyActiveCloudSession` after awaiting `waitForActiveLocalStoreCleanup()` before dispatching PostgREST queries across the 7 syncable stores, gating post-settlement `fetchAllFellowAnnotations` on `hasReadableSymposiums` (`skipFellowAnnotations: true` during the parallel wave), and forwarding optional `PASSIVE_SYNC_COOLDOWN_MS` (`authMinSyncIntervalMs` / `minSyncIntervalMs`) cleanly when supplied.
 * @rationale Without pre-sync token verification, stale tabs whose `sb-*-auth-token` cookies were cleared emit bursts of PostgreSQL `42501` RLS write violations and overwrite state with false empty `SELECT` arrays, while flushing debounced/queued writes strictly before voluntary `signOut()` prevents cross-device data loss without slowing clean logouts.
 * @adr ADR-005, ADR-035, ADR-069, ADR-080, ADR-086
 */

import { createClient } from '@/lib/supabase/client';
import {
  useAuthStore,
  coalesceInFlightByUser,
  hasSupabaseAuthCookie,
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
  waitForActiveLocalStoreCleanup,
  type SessionVerifiableClient,
} from '@/stores/useAuthStore';
import { PASSIVE_VIEW_SYNC_COOLDOWN_MS } from '@/lib/sync-primitives';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useHabitsStore } from '@/stores/useHabitsStore';
import { useAccoladesStore } from '@/stores/useAccoladesStore';
import { buildFellowMarginaliaScope } from '@/lib/fellow-marginalia-sync';
import {
  useFellowshipStore,
  hasReadableSymposiums,
  hasSyncedFellowshipForUser,
} from '@/stores/useFellowshipStore';
import { flushPendingPreferencesCloudSync } from '@/lib/preferences-sync';

export {
  coalesceInFlightByUser,
  hasSupabaseAuthCookie,
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
  type SessionVerifiableClient,
};

export const PASSIVE_SYNC_COOLDOWN_MS = 15_000;
export { PASSIVE_VIEW_SYNC_COOLDOWN_MS };

export interface CloudSyncOptions {
  minSyncIntervalMs?: number;
  authMinSyncIntervalMs?: number;
}

const inFlightSyncByUser = new Map<string, Promise<void>>();

/**
 * Common syncable store contract.
 */
export interface CloudSyncable {
  syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
}

/**
 * Concurrently triggers cloud synchronization across all user data stores,
 * coalescing overlapping calls per `userId` into a single active flight.
 * Verifies an active authenticated session token first to prevent unauthenticated
 * `SELECT` (`data: []`) or `42501` RLS errors after browser cookie clearance.
 * Uses Promise.allSettled to guarantee that failure or network error in one store
 * does not block or abort synchronization in other stores.
 *
 * @scope Fans out unified 7-store cloud synchronization for a verified `userId`.
 * @invariant Must execute `waitForActiveLocalStoreCleanup()` and `verifyActiveCloudSession` inside the coalesced per-user flight before calling `syncWithCloud` / `fetchFellowshipData`.
 */
export function syncAllStoresWithCloud(
  userId: string,
  options?: CloudSyncOptions
): Promise<void> {
  if (!userId) return Promise.resolve();

  return coalesceInFlightByUser(inFlightSyncByUser, userId, async () => {
    if (typeof waitForActiveLocalStoreCleanup === 'function') {
      await waitForActiveLocalStoreCleanup();
    }
    if (!(await verifyActiveCloudSession(createClient(), userId))) return;

    const authCooldownMs = options?.authMinSyncIntervalMs ?? options?.minSyncIntervalMs;
    const authOptions =
      authCooldownMs !== undefined ? { minSyncIntervalMs: authCooldownMs } : undefined;
    const storeOptions =
      options?.minSyncIntervalMs !== undefined
        ? { minSyncIntervalMs: options.minSyncIntervalMs }
        : undefined;

    const annotationSyncOptions = storeOptions
      ? { ...storeOptions, skipFellowAnnotations: true }
      : { skipFellowAnnotations: true };

    await Promise.allSettled([
      authOptions
        ? useAuthStore.getState().syncWithCloud(userId, authOptions)
        : useAuthStore.getState().syncWithCloud(userId),
      storeOptions
        ? useBookshelfStore.getState().syncWithCloud(userId, storeOptions)
        : useBookshelfStore.getState().syncWithCloud(userId),
      useAnnotationStore.getState().syncWithCloud(userId, annotationSyncOptions),
      storeOptions
        ? useReaderStore.getState().syncWithCloud(userId, storeOptions)
        : useReaderStore.getState().syncWithCloud(userId),
      storeOptions
        ? useHabitsStore.getState().syncWithCloud(userId, storeOptions)
        : useHabitsStore.getState().syncWithCloud(userId),
      storeOptions
        ? useAccoladesStore.getState().syncWithCloud(userId, storeOptions)
        : useAccoladesStore.getState().syncWithCloud(userId),
      storeOptions
        ? useFellowshipStore.getState().fetchFellowshipData(userId, storeOptions)
        : useFellowshipStore.getState().fetchFellowshipData(userId),
    ]);

    const settledSymposiums = useFellowshipStore.getState().symposiums;
    if (hasReadableSymposiums(settledSymposiums, userId)) {
      try {
        const scope = buildFellowMarginaliaScope(settledSymposiums, userId);
        await useAnnotationStore
          .getState()
          .fetchAllFellowAnnotations(userId, undefined, { ...storeOptions, scope });
      } catch {
        // Non-blocking partial-failure isolation
      }
    } else if (
      hasSyncedFellowshipForUser(userId) &&
      useAnnotationStore.getState().fellowAnnotations.length > 0
    ) {
      useAnnotationStore.setState({ fellowAnnotations: [] });
    }
  });
}

/**
 * Flushes pending outbox queues, debounced writes, and dirty offline buffers across
 * all 7 cloud-synced stores before Supabase session teardown on sign-out.
 * Each store flush short-circuits with zero network calls when clean or offline.
 */
export async function flushAllPendingWritesBeforeSignOut(userId: string): Promise<void> {
  if (!userId) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  await Promise.allSettled([
    Promise.resolve().then(() => useBookshelfStore.getState().flushOutbox?.(userId)),
    Promise.resolve().then(() => useAnnotationStore.getState().flushOutbox?.(userId)),
    Promise.resolve().then(() => useReaderStore.getState().flushPendingPositions?.(userId)),
    Promise.resolve().then(() => useHabitsStore.getState().flushPendingSync?.(userId)),
    Promise.resolve().then(() =>
      useFellowshipStore.getState().flushPendingSymposiumProgress?.(userId)
    ),
    Promise.resolve().then(() => useAccoladesStore.getState().flushPendingPinUpdates?.(userId)),
    Promise.resolve()
      .then(() => flushPendingPreferencesCloudSync())
      .then(() => useAuthStore.getState().flushPendingProfileUpdates?.(userId)),
  ]);
}

