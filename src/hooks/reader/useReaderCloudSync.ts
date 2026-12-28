'use client';

/**
 * @module src/hooks/reader/useReaderCloudSync
 * @scope Authenticated online Focus Reader cloud synchronization coordinator for `useAnnotationStore`, `useReaderStore`, `useFellowshipStore`, readable symposium marginalia (`hasReadableSymposiums`), visible-tab active Symposium polling (`ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS`), and `fellowAnnotationsCount` self-healing identity enrichment.
 * @invariant Pass `{ minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS, skipFellowAnnotations: true }` on mount and drawer open so passive reads honor the 2-minute view-navigation cooldown and avoid scanning `user_annotations` for fellow notes unless `hasReadableSymposiums` holds, run visible-tab `ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS` (`60_000 ms`) companion polling (with `visibilitychange` resume) strictly when authenticated, online, and viewing a book with an active/completed Symposium, and skip all cloud calls when offline or unauthenticated.
 * @rationale Isolating Focus Reader cloud orchestration into a dedicated hook prevents overlapping all-books and per-book marginalia queries inside `BookReaderClient.tsx`.
 * @adr ADR-055, ADR-080, ADR-086
 */

import { useEffect } from 'react';
import { PASSIVE_VIEW_SYNC_COOLDOWN_MS } from '@/lib/sync-primitives';
import { useReaderStore } from '@/stores/useReaderStore';
import { useFellowshipStore, hasReadableSymposiums } from '@/stores/useFellowshipStore';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';

export const ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS = 60_000;

export interface UseReaderCloudSyncParams {
  userId?: string;
  isOffline: boolean;
  numericId: number;
  isAnnotationsOpen: boolean;
  fellowAnnotationsCount: number;
  symposiums: SymposiumSessionRow[];
  circles: ReaderCircleRow[];
  syncWithCloud: (
    userId: string,
    options?: { minSyncIntervalMs?: number; skipFellowAnnotations?: boolean }
  ) => void | Promise<void>;
  fetchFellowshipData: (
    userId: string,
    options?: { force?: boolean; minSyncIntervalMs?: number }
  ) => void | Promise<void>;
  fetchFellowAnnotationsForBook: (
    bookId: number,
    currentUserId?: string,
    fellowScholarsMap?: Record<string, { username: string; display_name?: string | null }>,
    options?: { minSyncIntervalMs?: number }
  ) => void | Promise<unknown>;
  enrichFellowAnnotations: () => void;
}

/**
 * Coordinates Focus Reader cloud synchronization for personal annotations, reading positions,
 * symposium states, and fellow marginalia with passive `15,000ms` cooldowns and self-healing enrichment.
 */
export function useReaderCloudSync({
  userId,
  isOffline,
  numericId,
  isAnnotationsOpen,
  fellowAnnotationsCount,
  symposiums,
  circles,
  syncWithCloud,
  fetchFellowshipData,
  fetchFellowAnnotationsForBook,
  enrichFellowAnnotations,
}: UseReaderCloudSyncParams): void {
  // Sync annotations and fellowship symposium state on load if authenticated and online
  useEffect(() => {
    if (userId && !isOffline) {
      void syncWithCloud(userId, {
        minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS,
        skipFellowAnnotations: true,
      });
      void useReaderStore
        .getState()
        .syncWithCloud(userId, { minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS });
      const syncFellowshipAndMarginalia = async () => {
        await fetchFellowshipData(userId, { minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS });
        if (
          numericId > 0 &&
          hasReadableSymposiums(useFellowshipStore.getState().symposiums, userId, numericId)
        ) {
          await fetchFellowAnnotationsForBook(numericId, userId, undefined, {
            minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS,
          });
        }
        enrichFellowAnnotations();
      };
      void syncFellowshipAndMarginalia();
    }
  }, [
    userId,
    isOffline,
    numericId,
    syncWithCloud,
    fetchFellowshipData,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
  ]);

  // Self-heal any cached 'fellow_scholar' marginalia when fellowship records hydrate or update
  useEffect(() => {
    if (fellowAnnotationsCount > 0 && (symposiums.length > 0 || circles.length > 0)) {
      enrichFellowAnnotations();
    }
  }, [fellowAnnotationsCount, symposiums, circles, enrichFellowAnnotations]);

  // Re-fetch latest own annotations & fellow annotations when opening annotations drawer
  useEffect(() => {
    if (isAnnotationsOpen && userId && !isOffline) {
      void syncWithCloud(userId, {
        minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS,
        skipFellowAnnotations: true,
      });
      if (
        numericId > 0 &&
        hasReadableSymposiums(useFellowshipStore.getState().symposiums, userId, numericId)
      ) {
        void fetchFellowAnnotationsForBook(numericId, userId, undefined, {
          minSyncIntervalMs: PASSIVE_VIEW_SYNC_COOLDOWN_MS,
        });
      }
    }
  }, [isAnnotationsOpen, userId, numericId, isOffline, syncWithCloud, fetchFellowAnnotationsForBook]);

  // Visible-tab active Symposium polling keeps companion progress and marginalia fresh without Realtime WebSockets
  const hasActiveBookSymposium = Boolean(
    userId && !isOffline && numericId > 0 && hasReadableSymposiums(symposiums, userId, numericId)
  );
  useEffect(() => {
    if (!hasActiveBookSymposium || !userId) return;

    const pollCompanionState = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      await fetchFellowshipData(userId, { minSyncIntervalMs: ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS });
      if (hasReadableSymposiums(useFellowshipStore.getState().symposiums, userId, numericId)) {
        await fetchFellowAnnotationsForBook(numericId, userId, undefined, {
          minSyncIntervalMs: ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS,
        });
        enrichFellowAnnotations();
      }
    };

    const intervalId = window.setInterval(() => {
      void pollCompanionState();
    }, ACTIVE_SYMPOSIUM_POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void pollCompanionState();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      window.clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [
    hasActiveBookSymposium,
    userId,
    numericId,
    fetchFellowshipData,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
  ]);
}
