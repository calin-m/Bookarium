/**
 * @module src/stores/useHabitsStore
 * @scope Reading streak telemetry (`MIN_STREAK_DURATION_SECONDS = 300`), daily activity calendar, annual reading goal tracking, and dual reading vs. listening immersion counters.
 * @invariant Require `>= 300` active daily immersion seconds to unlock a streak day, validate calendar entries as strict `YYYY-MM-DD` strings (`filterValidIsoDates`) before native PostgreSQL `DATE[]` upserts, coalesce syncs via `coalesceInFlightByUser`, and skip redundant `user_reading_habits` upserts when `isRemoteAlreadyConverged` holds.
 * @invariant Bypass caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) passive mount cooldown (`lastHabitsSyncByUser`) whenever debounce timers or dirty updates are pending, resetting timers cleanly on factory resets.
 * @rationale Skipping converged no-op upserts cuts redundant Postgres writes across navigation/account mounts while strict ISO date filtering protects native `DATE[]` storage against malformed local calendar strings.
 * @adr ADR-027, ADR-029, ADR-032, ADR-080, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import { STORAGE_KEYS } from '@/config/site-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import { createClient } from '@/lib/supabase/client';
import {
  coalesceInFlightByUser,
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from './useAuthStore';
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
const ISO_CALENDAR_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

function filterValidIsoDates(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (d): d is string => typeof d === 'string' && ISO_CALENDAR_DATE_REGEX.test(d)
  );
}

export interface HabitsState {
  annualGoal: number;
  annualGoalYear: number;
  goalUpdatedAt: string | null;
  activeDates: string[];
  totalReadingSeconds: number;
  totalListeningSeconds: number;
  dailyActivitySeconds: Record<string, number>;
  isSyncing: boolean;

  // Actions
  recordDailyActivity: (dateStr?: string, userId?: string) => void;
  addReadingDuration: (seconds: number, userId?: string) => void;
  addListeningDuration: (seconds: number, userId?: string) => void;
  setAnnualGoal: (target: number, year?: number, userId?: string) => void;
  syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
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

let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const inFlightHabitsSyncs = new Map<string, Promise<void>>();
const dirtyHabitsSyncUsers = new Set<string>();
const lastHabitsSyncByUser = new Map<string, number>();

function invalidateHabitsSyncCooldown(userId?: string): void {
  if (userId) {
    lastHabitsSyncByUser.delete(userId);
  } else {
    lastHabitsSyncByUser.clear();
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
      dailyActivitySeconds: {},
      isSyncing: false,

      recordDailyActivity: (dateStr, userId) => {
        const todayStr = dateStr || formatLocalDate(new Date());
        const currentDates = get().activeDates;

        if (!currentDates.includes(todayStr)) {
          const nextDates = [...currentDates, todayStr].sort();
          set({ activeDates: nextDates });

          if (userId) {
            invalidateHabitsSyncCooldown(userId);
            if (inFlightHabitsSyncs.has(userId)) {
              dirtyHabitsSyncUsers.add(userId);
            }
            get().syncWithCloud(userId).catch(() => {});
          }
        }
      },

      addReadingDuration: (seconds, userId) => {
        if (seconds <= 0) return;
        const rounded = Math.round(seconds);
        const todayStr = formatLocalDate(new Date());
        const currentDaily = get().dailyActivitySeconds;
        const newDailyToday = (currentDaily[todayStr] || 0) + rounded;
        const currentDates = get().activeDates;
        const nextDates =
          newDailyToday >= MIN_STREAK_DURATION_SECONDS && !currentDates.includes(todayStr)
            ? [...currentDates, todayStr].sort()
            : currentDates;

        set((state) => ({
          totalReadingSeconds: state.totalReadingSeconds + rounded,
          dailyActivitySeconds: { ...currentDaily, [todayStr]: newDailyToday },
          activeDates: nextDates,
        }));

        if (userId) {
          invalidateHabitsSyncCooldown(userId);
          if (inFlightHabitsSyncs.has(userId)) {
            dirtyHabitsSyncUsers.add(userId);
          }
          if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
          syncDebounceTimer = setTimeout(() => {
            syncDebounceTimer = null;
            if (inFlightHabitsSyncs.has(userId)) {
              dirtyHabitsSyncUsers.add(userId);
            }
            get().syncWithCloud(userId).catch(() => {});
          }, 2000);
        }
      },

      addListeningDuration: (seconds, userId) => {
        if (seconds <= 0) return;
        const rounded = Math.round(seconds);
        const todayStr = formatLocalDate(new Date());
        const currentDaily = get().dailyActivitySeconds;
        const newDailyToday = (currentDaily[todayStr] || 0) + rounded;
        const currentDates = get().activeDates;
        const nextDates =
          newDailyToday >= MIN_STREAK_DURATION_SECONDS && !currentDates.includes(todayStr)
            ? [...currentDates, todayStr].sort()
            : currentDates;

        set((state) => ({
          totalListeningSeconds: state.totalListeningSeconds + rounded,
          dailyActivitySeconds: { ...currentDaily, [todayStr]: newDailyToday },
          activeDates: nextDates,
        }));

        if (userId) {
          invalidateHabitsSyncCooldown(userId);
          if (inFlightHabitsSyncs.has(userId)) {
            dirtyHabitsSyncUsers.add(userId);
          }
          if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
          syncDebounceTimer = setTimeout(() => {
            syncDebounceTimer = null;
            if (inFlightHabitsSyncs.has(userId)) {
              dirtyHabitsSyncUsers.add(userId);
            }
            get().syncWithCloud(userId).catch(() => {});
          }, 2000);
        }
      },

      setAnnualGoal: (target, year, userId) => {
        const safeTarget = Math.min(Math.max(Math.round(target), 1), 365);
        const safeYear = year || get().annualGoalYear || new Date().getFullYear();
        const now = new Date().toISOString();

        set({
          annualGoal: safeTarget,
          annualGoalYear: safeYear,
          goalUpdatedAt: now,
        });

        if (userId) {
          invalidateHabitsSyncCooldown(userId);
          if (inFlightHabitsSyncs.has(userId)) {
            dirtyHabitsSyncUsers.add(userId);
          }
          get().syncWithCloud(userId).catch(() => {});
        }
      },

      syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => {
        if (!userId) return Promise.resolve();

        const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;
        if (
          minSyncIntervalMs > 0 &&
          !inFlightHabitsSyncs.has(userId) &&
          !dirtyHabitsSyncUsers.has(userId) &&
          syncDebounceTimer === null
        ) {
          const lastSyncAt = lastHabitsSyncByUser.get(userId);
          if (lastSyncAt !== undefined && Date.now() - lastSyncAt < minSyncIntervalMs) {
            return Promise.resolve();
          }
        }

        return coalesceInFlightByUser(
          inFlightHabitsSyncs,
          userId,
          async () => {
            set({ isSyncing: true });

            try {
              const supabase = createClient();
              if (
                shouldVerifyCloudSession(supabase) &&
                !(await verifyActiveCloudSession(supabase, userId))
              ) {
                return;
              }
              const { data, error } = await supabase
                .from('user_reading_habits')
                .select('*')
                .eq('user_id', userId)
                .maybeSingle();

              if (error && error.code !== 'PGRST116') {
                // Network or schema error, fallback silently
                return;
              }

              const localState = get();
              let mergedDates = filterValidIsoDates(localState.activeDates);
              let mergedReadingSeconds = localState.totalReadingSeconds || 0;
              let mergedListeningSeconds = localState.totalListeningSeconds || 0;
              let mergedGoal = localState.annualGoal;
              const mergedYear = localState.annualGoalYear;
              let mergedGoalUpdatedAt = localState.goalUpdatedAt;
              let remoteDates: string[] = [];

              if (data) {
                remoteDates = filterValidIsoDates(data.active_dates);
                const dateSet = new Set<string>([...mergedDates, ...remoteDates]);
                mergedDates = Array.from(dateSet).sort();
                mergedReadingSeconds = Math.max(
                  mergedReadingSeconds,
                  Number(data.total_reading_seconds) || 0
                );
                mergedListeningSeconds = Math.max(
                  mergedListeningSeconds,
                  Number(data.total_listening_seconds) || 0
                );

                if (data.annual_goal_year === mergedYear && data.annual_goal) {
                  const remoteTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;
                  const localTime = localState.goalUpdatedAt
                    ? new Date(localState.goalUpdatedAt).getTime()
                    : 0;

                  // Last-Write-Wins: only adopt remote goal if remote is strictly newer than local modification
                  if (!localState.goalUpdatedAt || remoteTime > localTime) {
                    mergedGoal = Number(data.annual_goal);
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
                lastHabitsSyncByUser.set(userId, Date.now());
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

              if (upsertRes?.error?.code === 'PGRST204' || upsertRes?.error?.code === '42703') {
                const fallbackRes = await supabase
                  .from('user_reading_habits')
                  .upsert(basePayload, { onConflict: 'user_id' });
                if (!fallbackRes?.error) {
                  lastHabitsSyncByUser.set(userId, Date.now());
                }
              } else if (!upsertRes?.error) {
                lastHabitsSyncByUser.set(userId, Date.now());
              }
            } catch {
              // Graceful fallback for offline mode
            } finally {
              set({ isSyncing: false });
            }
          },
          dirtyHabitsSyncUsers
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
        dailyActivitySeconds: state.dailyActivitySeconds,
      }),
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
