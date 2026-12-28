/**
 * @module src/stores/useHabitsStore
 * @scope Reading streak telemetry (`MIN_STREAK_DURATION_SECONDS = 300`), daily activity calendar, annual reading goal tracking, unified immersion counters (`recordImmersionDuration`), and write-only pre-sign-out sync flushing (`flushPendingSync`).
 * @invariant Require `>= 300` active daily immersion seconds to unlock a streak day, validate and clamp calendar entries as strict `YYYY-MM-DD` strings bounded to `MAX_ACTIVE_STREAK_DATES` (`5000`, matching `chk_habits_active_dates_bounds`) via `filterValidIsoDates` before native PostgreSQL `DATE[]` upserts, track un-synced `pendingReadingSeconds` / `pendingListeningSeconds` deltas and `lastHabitsSyncAt` so initial guest syncs use `Math.max(local, remote)` while post-sync multi-device immersion totals merge additively without double-counting, reconcile `(annualGoal, annualGoalYear)` together via LWW (`goalUpdatedAt`) clamped to `[MIN_ANNUAL_GOAL_YEAR, MAX_ANNUAL_GOAL_YEAR]` (`1970..2100`), coalesce syncs via `habitsSyncController` (`createUserSyncController`), and skip redundant `user_reading_habits` upserts when `isRemoteAlreadyConverged` or `isPassiveDefaultRow` holds.
 * @invariant Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown via `habitsSyncController` whenever debounce timers or dirty updates are pending, batch routine immersion duration cloud flushes on a leading `HABITS_CLOUD_SYNC_DEBOUNCE_MS` (`300_000ms`) window while flushing streak-day unlocks quickly (`HABITS_STREAK_UNLOCK_DEBOUNCE_MS = 2_000ms`), select explicit slim `user_reading_habits` columns (no `select('*')`), flush pending edits cleanly on voluntary sign-out or exit via `flushPendingSync(userId)`, and reset timers cleanly on factory resets.
 * @rationale Skipping converged no-op upserts cuts redundant Postgres writes across navigation/account mounts while `habitsSyncController` coalescing, pre-sign-out flushing, and strict ISO date filtering protect native `DATE[]` storage against malformed or lost telemetry.
 * @adr ADR-027, ADR-080, ADR-086, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { STORAGE_KEYS } from '@/config/site-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import { createClient } from '@/lib/supabase/client';
import { hasVerifiedCloudSyncSession } from './useAuthStore';
import { createUserSyncController } from '@/lib/sync-primitives';
import { useHasMounted } from '@/hooks/useHasMounted';
import {
  calculateStreak,
  calculateAnnualGoalProgress,
  calculateCompletedBooksCount,
  formatReadingDuration,
  formatLocalDate,
  type StreakStats,
  type AnnualGoalProgress,
} from '@/lib/reading-analytics';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';

export const MIN_STREAK_DURATION_SECONDS = 300; // 5 minutes of active immersion required for daily streak credit
export const MAX_DAILY_ACTIVITY_DAYS = 90;
export const MAX_ACTIVE_STREAK_DATES = 5000;
export const MIN_ANNUAL_GOAL_YEAR = 1970;
export const MAX_ANNUAL_GOAL_YEAR = 2100;
const ISO_CALENDAR_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function clampAnnualGoalYear(year: number): number {
  const safe = Math.floor(Number.isFinite(year) ? year : new Date().getFullYear());
  return Math.min(Math.max(safe, MIN_ANNUAL_GOAL_YEAR), MAX_ANNUAL_GOAL_YEAR);
}

function clampActiveDates(dates: string[]): string[] {
  const dedupedSorted = Array.from(new Set(dates)).sort();
  return dedupedSorted.length > MAX_ACTIVE_STREAK_DATES
    ? dedupedSorted.slice(-MAX_ACTIVE_STREAK_DATES)
    : dedupedSorted;
}

function pruneDailyActivitySeconds(
  record: Record<string, number>,
  maxDays: number = MAX_DAILY_ACTIVITY_DAYS
): Record<string, number> {
  const keys = Object.keys(record);
  if (keys.length <= maxDays) return record;
  const retained = keys.sort().slice(-maxDays);
  const next: Record<string, number> = {};
  for (const key of retained) {
    next[key] = record[key];
  }
  return next;
}

function filterValidIsoDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return clampActiveDates(
    raw.filter((d): d is string => typeof d === 'string' && ISO_CALENDAR_DATE_REGEX.test(d))
  );
}

export interface HabitsState {
  annualGoal: number;
  annualGoalYear: number;
  goalUpdatedAt: string | null;
  activeDates: string[];
  totalReadingSeconds: number;
  totalListeningSeconds: number;
  pendingReadingSeconds: number;
  pendingListeningSeconds: number;
  lastHabitsSyncAt: string | null;
  dailyActivitySeconds: Record<string, number>;
  isSyncing: boolean;

  // Actions
  recordDailyActivity: (dateStr?: string, userId?: string) => void;
  addReadingDuration: (seconds: number, userId?: string) => void;
  addListeningDuration: (seconds: number, userId?: string) => void;
  setAnnualGoal: (target: number, year?: number, userId?: string) => void;
  syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  flushPendingSync: (userId: string) => Promise<void>;
  resetHabits: () => void;

  // Computed Selectors
  getStreakStats: (referenceDate?: Date) => StreakStats;
  getAnnualProgress: (completedBooksCount: number) => AnnualGoalProgress;
  getFormattedDuration: () => string;
  getTotalImmersionSeconds: () => number;
  getTodayImmersionSeconds: (dateStr?: string) => number;
  getStreakProgress: (dateStr?: string) => {
    todaySeconds: number;
    targetSeconds: number;
    remainingSeconds: number;
    remainingMinutes: number;
    percent: number;
    isUnlocked: boolean;
    isCompleted: boolean;
  };
  getFormattedDurationBreakdown: () => {
    total: string;
    reading: string;
    listening: string;
  };
}

export const HABITS_CLOUD_SYNC_DEBOUNCE_MS = 300_000;
export const HABITS_STREAK_UNLOCK_DEBOUNCE_MS = 2_000;
const HABITS_SELECT_COLUMNS =
  'user_id, annual_goal, annual_goal_year, active_dates, total_reading_seconds, total_listening_seconds, completed_books_count, updated_at';

let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const habitsSyncController = createUserSyncController();

function invalidateHabitsSyncCooldown(userId?: string): void {
  habitsSyncController.invalidateCooldown(userId);
}

function recordImmersionDuration(
  set: (partial: Partial<HabitsState> | ((state: HabitsState) => Partial<HabitsState>)) => void,
  get: () => HabitsState,
  channel: 'totalReadingSeconds' | 'totalListeningSeconds',
  seconds: number,
  userId?: string
): void {
  if (seconds <= 0) return;
  const rounded = Math.round(seconds);
  const todayStr = formatLocalDate(new Date());
  const currentDaily = get().dailyActivitySeconds;
  const newDailyToday = (currentDaily[todayStr] || 0) + rounded;
  const currentDates = get().activeDates;
  const didUnlockStreakToday =
    newDailyToday >= MIN_STREAK_DURATION_SECONDS && !currentDates.includes(todayStr);
  const nextDates = didUnlockStreakToday
    ? clampActiveDates([...currentDates, todayStr])
    : currentDates;
  const pendingChannel =
    channel === 'totalReadingSeconds' ? 'pendingReadingSeconds' : 'pendingListeningSeconds';

  set((state) => ({
    [channel]: state[channel] + rounded,
    [pendingChannel]: Math.max(0, (state[pendingChannel] || 0) + rounded),
    dailyActivitySeconds: pruneDailyActivitySeconds({ ...currentDaily, [todayStr]: newDailyToday }),
    activeDates: nextDates,
  }));

  if (userId) {
    habitsSyncController.markDirtyIfInFlight(userId);
    if (didUnlockStreakToday) {
      if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
      syncDebounceTimer = setTimeout(() => {
        syncDebounceTimer = null;
        if (habitsSyncController.isInFlight(userId)) {
          habitsSyncController.markDirty(userId);
        }
        get().syncWithCloud(userId).catch(() => {});
      }, HABITS_STREAK_UNLOCK_DEBOUNCE_MS);
    } else if (syncDebounceTimer === null) {
      // Leading-window batching: do not reset the 5-minute timer on every 60s tick
      syncDebounceTimer = setTimeout(() => {
        syncDebounceTimer = null;
        if (habitsSyncController.isInFlight(userId)) {
          habitsSyncController.markDirty(userId);
        }
        get().syncWithCloud(userId).catch(() => {});
      }, HABITS_CLOUD_SYNC_DEBOUNCE_MS);
    }
  }
}

export const useHabitsStore = create<HabitsState>()(
  persist(
    (set, get) => ({
      annualGoal: 12,
      annualGoalYear: new Date().getFullYear(),
      goalUpdatedAt: null,
      activeDates: [],
      totalReadingSeconds: 0,
      totalListeningSeconds: 0,
      pendingReadingSeconds: 0,
      pendingListeningSeconds: 0,
      lastHabitsSyncAt: null,
      dailyActivitySeconds: {},
      isSyncing: false,

      recordDailyActivity: (dateStr, userId) => {
        const todayStr = dateStr || formatLocalDate(new Date());
        const currentDates = get().activeDates;

        if (!currentDates.includes(todayStr)) {
          const nextDates = clampActiveDates([...currentDates, todayStr]);
          set({ activeDates: nextDates });

          if (userId) {
            habitsSyncController.markDirtyIfInFlight(userId);
            get().syncWithCloud(userId).catch(() => {});
          }
        }
      },

      addReadingDuration: (seconds, userId) => {
        recordImmersionDuration(set, get, 'totalReadingSeconds', seconds, userId);
      },

      addListeningDuration: (seconds, userId) => {
        recordImmersionDuration(set, get, 'totalListeningSeconds', seconds, userId);
      },

      flushPendingSync: async (userId: string) => {
        if (!userId) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        if (syncDebounceTimer === null && !habitsSyncController.isInFlight(userId)) return;

        if (syncDebounceTimer !== null) {
          clearTimeout(syncDebounceTimer);
          syncDebounceTimer = null;
        }
        habitsSyncController.markDirtyIfInFlight(userId);
        invalidateHabitsSyncCooldown(userId);
        await get().syncWithCloud(userId).catch(() => {});
      },

      setAnnualGoal: (target, year, userId) => {
        const safeTarget = Math.min(Math.max(Math.round(target), 1), 365);
        const safeYear = clampAnnualGoalYear(
          year ?? (get().annualGoalYear || new Date().getFullYear())
        );
        const now = new Date().toISOString();

        set({
          annualGoal: safeTarget,
          annualGoalYear: safeYear,
          goalUpdatedAt: now,
        });

        if (userId) {
          habitsSyncController.markDirtyIfInFlight(userId);
          get().syncWithCloud(userId).catch(() => {});
        }
      },

      syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => {
        return habitsSyncController.run(
          userId,
          {
            minSyncIntervalMs: options?.minSyncIntervalMs,
            hasPendingWork: syncDebounceTimer !== null,
            markDirtyOnPendingJoin: false,
          },
          async () => {
            set({ isSyncing: true });

            try {
              const supabase = createClient();
              if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
                return;
              }
              const { data, error } = await supabase
                .from('user_reading_habits')
                .select(HABITS_SELECT_COLUMNS)
                .eq('user_id', userId)
                .maybeSingle();

              if (error && error.code !== 'PGRST116') {
                // Network or schema error, fallback silently
                return;
              }

              const localState = get();
              const snapshotPendingReading = Math.max(
                0,
                Math.floor(localState.pendingReadingSeconds || 0)
              );
              const snapshotPendingListening = Math.max(
                0,
                Math.floor(localState.pendingListeningSeconds || 0)
              );
              const localReadingTotal = localState.totalReadingSeconds || 0;
              const localListeningTotal = localState.totalListeningSeconds || 0;
              const localReadingBase = Math.max(0, localReadingTotal - snapshotPendingReading);
              const localListeningBase = Math.max(0, localListeningTotal - snapshotPendingListening);

              let mergedDates = filterValidIsoDates(localState.activeDates);
              let mergedReadingSeconds = localReadingTotal;
              let mergedListeningSeconds = localListeningTotal;
              let mergedGoal = localState.annualGoal;
              let mergedYear = clampAnnualGoalYear(localState.annualGoalYear);
              let mergedGoalUpdatedAt = localState.goalUpdatedAt;
              let remoteDates: string[] = [];

              if (data) {
                remoteDates = filterValidIsoDates(data.active_dates);
                mergedDates = clampActiveDates([...mergedDates, ...remoteDates]);

                const remoteReading = Math.max(0, Number(data.total_reading_seconds) || 0);
                const remoteListening = Math.max(0, Number(data.total_listening_seconds) || 0);
                const hasAuthoritativeSync = Boolean(localState.lastHabitsSyncAt);
                // On initial un-synced guest merge use Math.max to avoid double-counting overlapping sessions;
                // once synced, merge additive deltas so concurrent multi-device immersion totals never clobber.
                mergedReadingSeconds =
                  hasAuthoritativeSync && remoteReading > localReadingBase
                    ? remoteReading + snapshotPendingReading
                    : Math.max(localReadingTotal, remoteReading);
                mergedListeningSeconds =
                  hasAuthoritativeSync && remoteListening > localListeningBase
                    ? remoteListening + snapshotPendingListening
                    : Math.max(localListeningTotal, remoteListening);

                if (data.annual_goal) {
                  const remoteTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;
                  const localTime = localState.goalUpdatedAt
                    ? new Date(localState.goalUpdatedAt).getTime()
                    : 0;
                  const remoteYear =
                    typeof data.annual_goal_year === 'number'
                      ? clampAnnualGoalYear(data.annual_goal_year)
                      : mergedYear;

                  // Last-Write-Wins across (annualGoal, annualGoalYear) pair together
                  if (!localState.goalUpdatedAt || remoteTime > localTime) {
                    mergedGoal = Number(data.annual_goal);
                    mergedYear = remoteYear;
                    mergedGoalUpdatedAt = data.updated_at || null;
                  }
                }
              }

              // Update local state with merged values
              set({
                activeDates: mergedDates,
                totalReadingSeconds: mergedReadingSeconds,
                totalListeningSeconds: mergedListeningSeconds,
                annualGoal: mergedGoal,
                annualGoalYear: mergedYear,
                goalUpdatedAt: mergedGoalUpdatedAt,
              });

              const bookStatuses = useBookshelfStore.getState().bookStatuses;
              const readingProgress = useReaderStore.getState().readingProgress;
              const localCompletedCount = calculateCompletedBooksCount(
                bookStatuses,
                readingProgress
              );
              const remoteCompletedCount =
                data && typeof data.completed_books_count === 'number'
                  ? Math.max(0, data.completed_books_count)
                  : 0;
              const mergedCompletedBooksCount = Math.max(localCompletedCount, remoteCompletedCount);

              const remoteUpdatedAt =
                data && typeof data.updated_at === 'string' ? data.updated_at : null;
              const hasCompleteRemoteColumns = Boolean(
                data &&
                  Array.isArray(data.active_dates) &&
                  typeof data.total_reading_seconds === 'number' &&
                  typeof data.total_listening_seconds === 'number' &&
                  typeof data.annual_goal === 'number' &&
                  typeof data.annual_goal_year === 'number' &&
                  typeof data.completed_books_count === 'number' &&
                  remoteUpdatedAt !== null
              );
              const hasExactDatesMatch =
                hasCompleteRemoteColumns &&
                Array.isArray(data?.active_dates) &&
                remoteDates.length === data.active_dates.length &&
                remoteDates.length === mergedDates.length &&
                mergedDates.every((dateStr, idx) => remoteDates[idx] === dateStr);
              const isRemoteAlreadyConverged = Boolean(
                hasCompleteRemoteColumns &&
                  hasExactDatesMatch &&
                  data!.total_reading_seconds === mergedReadingSeconds &&
                  data!.total_listening_seconds === mergedListeningSeconds &&
                  data!.annual_goal === mergedGoal &&
                  data!.annual_goal_year === mergedYear &&
                  data!.completed_books_count === mergedCompletedBooksCount &&
                  Boolean(mergedGoalUpdatedAt) &&
                  mergedGoalUpdatedAt === remoteUpdatedAt
              );

              if (isRemoteAlreadyConverged) {
                set((state) => ({
                  pendingReadingSeconds: Math.max(
                    0,
                    (state.pendingReadingSeconds || 0) - snapshotPendingReading
                  ),
                  pendingListeningSeconds: Math.max(
                    0,
                    (state.pendingListeningSeconds || 0) - snapshotPendingListening
                  ),
                  lastHabitsSyncAt: new Date().toISOString(),
                }));
                habitsSyncController.markSynced(userId);
                return;
              }

              const isPassiveDefaultRow =
                !data &&
                mergedDates.length === 0 &&
                mergedReadingSeconds === 0 &&
                mergedListeningSeconds === 0 &&
                mergedGoal === 12 &&
                mergedCompletedBooksCount === 0 &&
                !mergedGoalUpdatedAt;
              if (isPassiveDefaultRow) {
                set({ lastHabitsSyncAt: new Date().toISOString() });
                habitsSyncController.markSynced(userId);
                return;
              }

              const basePayload = {
                user_id: userId,
                annual_goal: mergedGoal,
                annual_goal_year: mergedYear,
                active_dates: mergedDates,
                total_reading_seconds: mergedReadingSeconds,
                total_listening_seconds: mergedListeningSeconds,
                updated_at: mergedGoalUpdatedAt || new Date().toISOString(),
              };

              // Upsert merged state back to Supabase (with schema-cache fallback if column is pre-migration)
              const upsertRes = await supabase.from('user_reading_habits').upsert(
                {
                  ...basePayload,
                  completed_books_count: mergedCompletedBooksCount,
                },
                { onConflict: 'user_id' }
              );

              const subtractUploadedDeltas = () => {
                set((state) => ({
                  pendingReadingSeconds: Math.max(
                    0,
                    (state.pendingReadingSeconds || 0) - snapshotPendingReading
                  ),
                  pendingListeningSeconds: Math.max(
                    0,
                    (state.pendingListeningSeconds || 0) - snapshotPendingListening
                  ),
                  lastHabitsSyncAt: new Date().toISOString(),
                }));
              };

              if (upsertRes?.error?.code === 'PGRST204' || upsertRes?.error?.code === '42703') {
                const fallbackRes = await supabase
                  .from('user_reading_habits')
                  .upsert(basePayload, { onConflict: 'user_id' });
                if (!fallbackRes?.error) {
                  subtractUploadedDeltas();
                  habitsSyncController.markSynced(userId);
                }
              } else if (!upsertRes?.error) {
                subtractUploadedDeltas();
                habitsSyncController.markSynced(userId);
              }
            } catch {
              // Graceful fallback for offline mode
            } finally {
              set({ isSyncing: false });
            }
          }
        );
      },

      resetHabits: () => {
        invalidateHabitsSyncCooldown();
        if (syncDebounceTimer) {
          clearTimeout(syncDebounceTimer);
          syncDebounceTimer = null;
        }
        set({
          annualGoal: 12,
          annualGoalYear: new Date().getFullYear(),
          goalUpdatedAt: null,
          activeDates: [],
          totalReadingSeconds: 0,
          totalListeningSeconds: 0,
          pendingReadingSeconds: 0,
          pendingListeningSeconds: 0,
          lastHabitsSyncAt: null,
          dailyActivitySeconds: {},
        });
      },

      getStreakStats: (referenceDate) => {
        return calculateStreak(get().activeDates, referenceDate);
      },

      getAnnualProgress: (completedBooksCount) => {
        return calculateAnnualGoalProgress(
          completedBooksCount,
          get().annualGoal,
          get().annualGoalYear
        );
      },

      getTotalImmersionSeconds: () => {
        return get().totalReadingSeconds + get().totalListeningSeconds;
      },

      getTodayImmersionSeconds: (dateStr) => {
        const targetDate = dateStr || formatLocalDate(new Date());
        return get().dailyActivitySeconds[targetDate] || 0;
      },

      getStreakProgress: (dateStr) => {
        const targetDate = dateStr || formatLocalDate(new Date());
        const todaySeconds = get().dailyActivitySeconds[targetDate] || 0;
        const targetSeconds = MIN_STREAK_DURATION_SECONDS;
        const remainingSeconds = Math.max(0, targetSeconds - todaySeconds);
        const remainingMinutes = Math.ceil(remainingSeconds / 60);
        const percent = Math.min(100, Math.round((todaySeconds / targetSeconds) * 100));
        const isUnlocked = todaySeconds >= targetSeconds || get().activeDates.includes(targetDate);

        return {
          todaySeconds,
          targetSeconds,
          remainingSeconds,
          remainingMinutes,
          percent,
          isUnlocked,
          isCompleted: isUnlocked,
        };
      },

      getFormattedDuration: () => {
        const total = get().totalReadingSeconds + get().totalListeningSeconds;
        return formatReadingDuration(total);
      },

      getFormattedDurationBreakdown: () => {
        const reading = get().totalReadingSeconds;
        const listening = get().totalListeningSeconds;
        const total = reading + listening;
        return {
          total: formatReadingDuration(total),
          reading: formatReadingDuration(reading),
          listening: formatReadingDuration(listening),
        };
      },
    }),
    {
      name: STORAGE_KEYS.HABITS,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        annualGoal: state.annualGoal,
        annualGoalYear: state.annualGoalYear,
        goalUpdatedAt: state.goalUpdatedAt,
        activeDates: state.activeDates,
        totalReadingSeconds: state.totalReadingSeconds,
        totalListeningSeconds: state.totalListeningSeconds,
        pendingReadingSeconds: state.pendingReadingSeconds,
        pendingListeningSeconds: state.pendingListeningSeconds,
        lastHabitsSyncAt: state.lastHabitsSyncAt,
        dailyActivitySeconds: state.dailyActivitySeconds,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.isSyncing = false;
        if (Array.isArray(state.activeDates)) {
          state.activeDates = filterValidIsoDates(state.activeDates);
        }
        if (typeof state.pendingReadingSeconds !== 'number') {
          state.pendingReadingSeconds = 0;
        }
        if (typeof state.pendingListeningSeconds !== 'number') {
          state.pendingListeningSeconds = 0;
        }
      },
    }
  )
);

/**
 * Hydration-safe React hook for accessing habits store in components.
 */
export function useHydratedHabits() {
  const hasMounted = useHasMounted();
  const store = useHabitsStore(
    useShallow((s) => ({
      annualGoal: s.annualGoal,
      annualGoalYear: s.annualGoalYear,
      activeDates: s.activeDates,
      totalReadingSeconds: s.totalReadingSeconds,
      totalListeningSeconds: s.totalListeningSeconds,
      dailyActivitySeconds: s.dailyActivitySeconds,
      recordDailyActivity: s.recordDailyActivity,
      addReadingDuration: s.addReadingDuration,
      addListeningDuration: s.addListeningDuration,
      setAnnualGoal: s.setAnnualGoal,
      syncWithCloud: s.syncWithCloud,
      resetHabits: s.resetHabits,
      getStreakStats: s.getStreakStats,
      getAnnualProgress: s.getAnnualProgress,
      getFormattedDuration: s.getFormattedDuration,
      getTotalImmersionSeconds: s.getTotalImmersionSeconds,
      getTodayImmersionSeconds: s.getTodayImmersionSeconds,
      getStreakProgress: s.getStreakProgress,
      getFormattedDurationBreakdown: s.getFormattedDurationBreakdown,
    }))
  );

  return {
    ...store,
    isHydrated: hasMounted,
  };
}
