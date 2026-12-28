/**
 * @module src/stores/useFellowshipStore
 * @scope Reader Circle 1-on-1 fellowship state, per-volume Literary Symposium dual-reading sessions, persisted milestone dismissals (`MAX_DISMISSED_SYMPOSIUM_MILESTONES`), delegated CRUD mutations (`fellowship-mutations.ts`), and delegated offline/debounced symposium progress sync (`fellowship-cloud-sync.ts`).
 * @invariant Delegate cloud reconciliation (`executeFetchFellowshipData`), debounced progress uploads (`executeSyncSymposiumProgress`), write-only pre-sign-out flushes (`flushPendingSymposiumProgress` -> `executeFlushPendingSymposiumProgress`) cleanly to `src/lib/fellowship-cloud-sync.ts`, and Circle/Symposium CRUD mutations (`createFellowshipMutations`) cleanly to `src/lib/fellowship-mutations.ts`, incrementing `fellowshipStateEpoch` and clearing `dismissedSymposiumMilestones` inside `clearFellowshipState()` so stale optimistic rollbacks never clobber post-teardown state.
 * @invariant Write strictly normalized relational participant IDs to `reader_circles` and `symposium_sessions` (zero duplicated username/display_name columns), validate all participant IDs via `isSafePostgrestFilterId()` before `.or()` filters, prefer `invite_scholar_by_username` / `get_public_profile_by_username` RPCs with trigger rate-limit and network error surfacing, return `{ error }` and apply surgical entity-scoped `fellowshipStateEpoch`-guarded functional rollbacks on DB write or transport failures, hydrate live scholar handles and `isPublic` visibility via `hydrateReaderCircleRow` / `hydrateSymposiumSessionRow` (`AcceptedFellowSummary.isPublic`), keep `getPendingInviteCount` strictly incoming-only for notification dots, persist monotonic 25%-bucket `dismissedSymposiumMilestones` FIFO-capped at `MAX_DISMISSED_SYMPOSIUM_MILESTONES` (`100`) inside `bookarium-fellowship-storage`, and derive consistent active/pending book companion labels via `resolveBookSymposiumState`.
 * @rationale Delegating coalesced RPC sync, debounced symposium uploads, and CRUD mutations keeps `useFellowshipStore.ts` lean and auditable around persisted state, selectors, and epoch ownership.
 * @adr ADR-055, ADR-069, ADR-080, ADR-086, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/stores/useAuthStore';
import { useHasMounted } from '@/hooks/useHasMounted';
import { safeLocalStorage } from '@/lib/safe-storage';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';
import {
  executeFetchFellowshipData,
  executeFlushPendingSymposiumProgress,
  executeSyncSymposiumProgress,
  formatFellowScholarLabel,
  isFellowshipSyncedForUser,
  isPlaceholderUsername,
  resetFellowshipSyncState,
  type PendingSymposiumProgressUpdate,
} from '@/lib/fellowship-cloud-sync';
import { createFellowshipMutations } from '@/lib/fellowship-mutations';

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

export const MAX_DISMISSED_SYMPOSIUM_MILESTONES = 100;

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
  dismissedSymposiumMilestones: Record<string, number>;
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
  dismissSymposiumMilestone: (sessionId: string, milestonePct: number) => void;

  getAcceptedFellows: (currentUserId?: string) => AcceptedFellowSummary[];
  getPendingInviteCount: (currentUserId?: string) => number;
  getActiveSymposiumForBook: (
    bookId: number,
    currentUserId?: string
  ) => SymposiumSessionRow | undefined;
  clearFellowshipState: () => void;
}

let fellowshipStateEpoch = 0;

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
      dismissedSymposiumMilestones: {},
      isLoading: false,
      error: null,

      syncWithCloud: async (explicitUserId, options) => {
        await get().fetchFellowshipData(explicitUserId, options);
      },

      fetchFellowshipData: (explicitUserId, options) =>
        executeFetchFellowshipData(explicitUserId, options, get, set),

      ...createFellowshipMutations(set, get, { getEpoch: () => fellowshipStateEpoch }),

      flushPendingSymposiumProgress: (explicitUserId) =>
        executeFlushPendingSymposiumProgress(explicitUserId, get, set),

      syncSymposiumProgress: (bookId, chapterIndex, progressPct, options) =>
        executeSyncSymposiumProgress(bookId, chapterIndex, progressPct, options, get, set),

      dismissSymposiumMilestone: (sessionId, milestonePct) => {
        const cleanId = typeof sessionId === 'string' ? sessionId.trim() : '';
        if (!cleanId || !Number.isFinite(milestonePct) || milestonePct <= 0) return;
        const normalizedBucket = Math.min(
          100,
          Math.floor(milestonePct / 25) * 25 || Math.round(milestonePct)
        );
        set((s) => {
          const prevBucket = s.dismissedSymposiumMilestones[cleanId] ?? 0;
          const nextBucket = Math.max(prevBucket, normalizedBucket);
          const nextMap: Record<string, number> = { ...s.dismissedSymposiumMilestones };
          delete nextMap[cleanId];
          nextMap[cleanId] = nextBucket;
          const keys = Object.keys(nextMap);
          while (keys.length > MAX_DISMISSED_SYMPOSIUM_MILESTONES) {
            const oldestKey = keys.shift();
            if (oldestKey) delete nextMap[oldestKey];
          }
          return { dismissedSymposiumMilestones: nextMap };
        });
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
        set({
          circles: [],
          symposiums: [],
          pendingSymposiumProgress: {},
          dismissedSymposiumMilestones: {},
          isLoading: false,
          error: null,
        });
      },
    }),
    {
      name: 'bookarium-fellowship-storage',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        circles: state.circles,
        symposiums: state.symposiums,
        pendingSymposiumProgress: state.pendingSymposiumProgress,
        dismissedSymposiumMilestones: state.dismissedSymposiumMilestones,
      }),
    }
  )
);

export function useHydratedFellowship() {
  const store = useFellowshipStore(
    useShallow((s) => ({
      circles: s.circles,
      symposiums: s.symposiums,
      dismissedSymposiumMilestones: s.dismissedSymposiumMilestones,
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
      dismissSymposiumMilestone: s.dismissSymposiumMilestone,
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

export function selectIncomingInviteCount(
  userId: string | null | undefined
): (state: Pick<FellowshipState, 'circles' | 'symposiums'>) => number {
  return (state) => {
    if (!userId) return 0;
    let count = 0;
    for (const c of state.circles) {
      if (c.status === 'pending' && c.recipient_id === userId) count += 1;
    }
    for (const s of state.symposiums) {
      if (s.status === 'pending' && s.fellow_id === userId) count += 1;
    }
    return count;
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


