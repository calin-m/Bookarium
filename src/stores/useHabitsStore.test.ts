import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  HABITS_CLOUD_SYNC_DEBOUNCE_MS,
  HABITS_STREAK_UNLOCK_DEBOUNCE_MS,
  MAX_DAILY_ACTIVITY_DAYS,
  useHabitsStore,
} from './useHabitsStore';

const { mockMaybeSingle, mockUpsert } = vi.hoisted(() => ({
  mockMaybeSingle: vi.fn(),
  mockUpsert: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: mockMaybeSingle,
      upsert: mockUpsert,
    })),
  })),
}));

describe('useHabitsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    mockMaybeSingle.mockReset();
    mockUpsert.mockReset();
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ data: null, error: null });
    useHabitsStore.getState().resetHabits();
  });

  it('initializes with default values', () => {
    const state = useHabitsStore.getState();
    expect(state.annualGoal).toBe(12);
    expect(state.annualGoalYear).toBe(new Date().getFullYear());
    expect(state.activeDates).toEqual([]);
    expect(state.totalReadingSeconds).toBe(0);
    expect(state.isSyncing).toBe(false);
  });

  it('records daily activity without duplicates', () => {
    useHabitsStore.getState().recordDailyActivity('2026-09-05');
    expect(useHabitsStore.getState().activeDates).toEqual(['2026-09-05']);

    // Record same date again
    useHabitsStore.getState().recordDailyActivity('2026-09-05');
    expect(useHabitsStore.getState().activeDates).toEqual(['2026-09-05']);

    // Record next date
    useHabitsStore.getState().recordDailyActivity('2026-09-06');
    expect(useHabitsStore.getState().activeDates).toEqual(['2026-09-05', '2026-09-06']);
  });

  it('accumulates reading duration and logs today date once 5-minute threshold is met', () => {
    useHabitsStore.getState().addReadingDuration(120);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(120);
    // Under 300 seconds (5 mins), streak date is not logged yet
    expect(useHabitsStore.getState().activeDates.length).toBe(0);

    useHabitsStore.getState().addReadingDuration(180);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(300);
    // Combined today activity reached 300s, so activeDates is logged
    expect(useHabitsStore.getState().activeDates.length).toBe(1);

    // Negative or zero duration ignored
    useHabitsStore.getState().addReadingDuration(0);
    useHabitsStore.getState().addReadingDuration(-50);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(300);
  });

  it('accumulates listening duration independently and contributes to daily streak threshold', () => {
    useHabitsStore.getState().addListeningDuration(150);
    expect(useHabitsStore.getState().totalListeningSeconds).toBe(150);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(0);
    expect(useHabitsStore.getState().activeDates.length).toBe(0);

    // Add reading duration to reach combined 300 seconds
    useHabitsStore.getState().addReadingDuration(150);
    expect(useHabitsStore.getState().totalListeningSeconds).toBe(150);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(150);
    expect(useHabitsStore.getState().activeDates.length).toBe(1);

    // Negative or zero duration ignored
    useHabitsStore.getState().addListeningDuration(0);
    useHabitsStore.getState().addListeningDuration(-100);
    expect(useHabitsStore.getState().totalListeningSeconds).toBe(150);
  });

  it('updates annual reading target clamped between 1 and 365', () => {
    useHabitsStore.getState().setAnnualGoal(25, 2026);
    expect(useHabitsStore.getState().annualGoal).toBe(25);
    expect(useHabitsStore.getState().annualGoalYear).toBe(2026);

    // Clamps below 1
    useHabitsStore.getState().setAnnualGoal(-5);
    expect(useHabitsStore.getState().annualGoal).toBe(1);

    // Clamps above 365
    useHabitsStore.getState().setAnnualGoal(500);
    expect(useHabitsStore.getState().annualGoal).toBe(365);
  });

  it('resets habits back to defaults', () => {
    useHabitsStore.getState().setAnnualGoal(50);
    useHabitsStore.getState().addReadingDuration(5000);
    useHabitsStore.getState().recordDailyActivity('2026-09-01');

    useHabitsStore.getState().resetHabits();

    const state = useHabitsStore.getState();
    expect(state.annualGoal).toBe(12);
    expect(state.activeDates).toEqual([]);
    expect(state.totalReadingSeconds).toBe(0);
  });

  it('provides computed selectors for streaks, progress, and duration', () => {
    const store = useHabitsStore.getState();
    store.recordDailyActivity('2026-09-06');
    store.addReadingDuration(3600);
    store.setAnnualGoal(20, 2026);

    const refDate = new Date(2026, 8, 6);
    const streaks = useHabitsStore.getState().getStreakStats(refDate);
    expect(streaks.currentStreak).toBe(1);
    expect(streaks.hasReadToday).toBe(true);

    const progress = useHabitsStore.getState().getAnnualProgress(5);
    expect(progress.completedBooks).toBe(5);
    expect(progress.targetBooks).toBe(20);
    expect(progress.percent).toBe(25);

    const formattedTime = useHabitsStore.getState().getFormattedDuration();
    expect(formattedTime).toBe('1.0 hrs');
  });

  it('preserves freshly set local goal over older Supabase goal via Last-Write-Wins', async () => {
    // Supabase has an older record with annual_goal = 12
    mockMaybeSingle.mockResolvedValue({
      data: {
        user_id: 'user-1',
        annual_goal: 12,
        annual_goal_year: 2026,
        active_dates: ['2026-09-01'],
        total_reading_seconds: 1000,
        updated_at: '2026-09-01T10:00:00.000Z',
      },
      error: null,
    });

    // User sets new goal of 1 volume
    useHabitsStore.getState().setAnnualGoal(1, 2026);
    expect(useHabitsStore.getState().annualGoal).toBe(1);

    // Sync with cloud triggers
    await useHabitsStore.getState().syncWithCloud('user-1');

    // Local goal MUST remain 1 and not snap back to 12
    expect(useHabitsStore.getState().annualGoal).toBe(1);

    // Upsert to Supabase sends the new goal = 1
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-1',
        annual_goal: 1,
        annual_goal_year: 2026,
      }),
      { onConflict: 'user_id' }
    );
  });

  it('adopts remote Supabase goal on fresh device where local goal was never modified', async () => {
    // Fresh device: goalUpdatedAt is null
    expect(useHabitsStore.getState().goalUpdatedAt).toBeNull();

    mockMaybeSingle.mockResolvedValue({
      data: {
        user_id: 'user-2',
        annual_goal: 24,
        annual_goal_year: 2026,
        active_dates: ['2026-09-02'],
        total_reading_seconds: 2000,
        updated_at: '2026-09-02T10:00:00.000Z',
      },
      error: null,
    });

    await useHabitsStore.getState().syncWithCloud('user-2');

    // Goal was adopted from Supabase
    expect(useHabitsStore.getState().annualGoal).toBe(24);
    expect(useHabitsStore.getState().activeDates).toEqual(['2026-09-02']);
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(2000);
  });

  it('provides computed immersion selectors and breakdown strings', () => {
    const store = useHabitsStore.getState();
    store.addReadingDuration(3600); // 1.0 hr
    store.addListeningDuration(1800); // 0.5 hr

    expect(store.getTotalImmersionSeconds()).toBe(5400); // 1.5 hrs
    expect(store.getFormattedDuration()).toBe('1.5 hrs');

    const breakdown = store.getFormattedDurationBreakdown();
    expect(breakdown.reading).toBe('1.0 hrs');
    expect(breakdown.listening).toBe('30 min');

    const progress = store.getStreakProgress();
    expect(progress.targetSeconds).toBe(300);
    expect(progress.isCompleted).toBe(true);
    expect(progress.percent).toBe(100);
  });

  it('computes partial streak progress correctly when under 5 minutes', () => {
    const store = useHabitsStore.getState();
    store.addReadingDuration(120); // 2 minutes

    const progress = store.getStreakProgress();
    expect(progress.todaySeconds).toBe(120);
    expect(progress.targetSeconds).toBe(300);
    expect(progress.remainingSeconds).toBe(180);
    expect(progress.remainingMinutes).toBe(3);
    expect(progress.isCompleted).toBe(false);
    expect(progress.percent).toBe(40);
  });

  it('synchronizes and merges total_listening_seconds with Supabase cloud', async () => {
    // Local has 1200 reading, 500 listening
    useHabitsStore.getState().addReadingDuration(1200);
    useHabitsStore.getState().addListeningDuration(500);

    // Remote has 1000 reading, 800 listening
    mockMaybeSingle.mockResolvedValue({
      data: {
        user_id: 'user-3',
        annual_goal: 15,
        annual_goal_year: 2026,
        active_dates: ['2026-09-03'],
        total_reading_seconds: 1000,
        total_listening_seconds: 800,
        updated_at: '2026-09-03T10:00:00.000Z',
      },
      error: null,
    });

    await useHabitsStore.getState().syncWithCloud('user-3');

    // Both should take the maximum (local vs remote)
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(1200);
    expect(useHabitsStore.getState().totalListeningSeconds).toBe(800);

    // Upsert sends merged maximums
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-3',
        total_reading_seconds: 1200,
        total_listening_seconds: 800,
      }),
      { onConflict: 'user_id' }
    );
  });

  it('covers authenticated debounced sync on duration/goal/activity, error handling, getTodayImmersionSeconds, and useHydratedHabits', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 16, 12, 0, 0));
    const { renderHook } = await import('@testing-library/react');
    const { useHydratedHabits } = await import('./useHabitsStore');

    try {
      // Early return on empty userId
      await useHabitsStore.getState().syncWithCloud('');
      expect(mockMaybeSingle).not.toHaveBeenCalled();

      // Error with non-PGRST116 code returns early
      mockMaybeSingle.mockResolvedValueOnce({
        data: null,
        error: { code: '500', message: 'Server error' },
      });
      await useHabitsStore.getState().syncWithCloud('user-err');
      expect(useHabitsStore.getState().isSyncing).toBe(false);

      // Authenticated recordDailyActivity, setAnnualGoal, addReadingDuration, addListeningDuration
      useHabitsStore.getState().recordDailyActivity(undefined, 'user-auth');
      useHabitsStore.getState().setAnnualGoal(30, undefined, 'user-auth');
      useHabitsStore.getState().addReadingDuration(60, 'user-auth');
      useHabitsStore.getState().addListeningDuration(120, 'user-auth');

      vi.advanceTimersByTime(2500);
      expect(useHabitsStore.getState().getTodayImmersionSeconds()).toBe(180);
      expect(useHabitsStore.getState().getTodayImmersionSeconds('1999-01-01')).toBe(0);

      const { result } = renderHook(() => useHydratedHabits());
      expect(result.current.isHydrated).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves the greater completed_books_count and retries only for missing schema columns', async () => {
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    const { useReaderStore } = await import('@/stores/useReaderStore');

    useBookshelfStore.setState({ bookStatuses: { 1342: 'finished' } });
    useReaderStore.setState({ readingProgress: { 84: 100 } });

    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        user_id: 'user-completed',
        annual_goal: 12,
        annual_goal_year: 2026,
        active_dates: [],
        completed_books_count: 5,
      },
      error: null,
    });

    // Simulate PGRST204 schema error on first upsert attempt, succeeding on fallback retry
    mockUpsert
      .mockResolvedValueOnce({ data: null, error: { code: 'PGRST204', message: 'Column missing' } })
      .mockResolvedValueOnce({ data: null, error: null });

    await useHabitsStore.getState().syncWithCloud('user-completed');

    expect(mockUpsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        user_id: 'user-completed',
          completed_books_count: 5,
      }),
      { onConflict: 'user_id' }
    );
    expect(mockUpsert).toHaveBeenNthCalledWith(
      2,
      expect.not.objectContaining({
        completed_books_count: expect.anything(),
      }),
      { onConflict: 'user_id' }
    );

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    mockUpsert.mockReset();
    mockUpsert.mockResolvedValue({ data: null, error: { code: '500', message: 'Server error' } });

    await useHabitsStore.getState().syncWithCloud('user-upsert-error');

    expect(mockUpsert).toHaveBeenCalledTimes(1);

    useBookshelfStore.setState({ bookStatuses: {} });
    useReaderStore.setState({ readingProgress: {} });
  });

  it('skips redundant upsert when remote user_reading_habits already matches converged local state', async () => {
    const syncedAt = '2026-10-15T12:00:00.000Z';
    useHabitsStore.setState({
      annualGoal: 24,
      annualGoalYear: 2026,
      goalUpdatedAt: syncedAt,
      activeDates: ['2026-10-14', '2026-10-15'],
      totalReadingSeconds: 1800,
      totalListeningSeconds: 600,
    });

    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        user_id: 'user-converged',
        annual_goal: 24,
        annual_goal_year: 2026,
        active_dates: ['2026-10-14', '2026-10-15'],
        total_reading_seconds: 1800,
        total_listening_seconds: 600,
        completed_books_count: 0,
        updated_at: syncedAt,
      },
      error: null,
    });

    await useHabitsStore.getState().syncWithCloud('user-converged');

    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('coalesces passive concurrent syncs and executes one trailing pass when setAnnualGoal runs mid-flight', async () => {
    let resolveSelect!: (val: { data: unknown; error: null }) => void;
    const delayedSelect = new Promise<{ data: unknown; error: null }>((resolve) => {
      resolveSelect = resolve;
    });

    mockMaybeSingle.mockReturnValueOnce(delayedSelect).mockResolvedValueOnce({
      data: {
        user_id: 'user-coalesce',
        annual_goal: 12,
        annual_goal_year: 2026,
        active_dates: [],
        total_reading_seconds: 0,
        total_listening_seconds: 0,
        completed_books_count: 0,
        updated_at: '2026-10-01T00:00:00.000Z',
      },
      error: null,
    });

    // Two concurrent passive syncs collapse into one select
    const p1 = useHabitsStore.getState().syncWithCloud('user-coalesce');
    const p2 = useHabitsStore.getState().syncWithCloud('user-coalesce');
    expect(p1).toBe(p2);
    await Promise.resolve();
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

    resolveSelect({
      data: {
        user_id: 'user-coalesce',
        annual_goal: 12,
        annual_goal_year: 2026,
        active_dates: [],
        total_reading_seconds: 0,
        total_listening_seconds: 0,
        completed_books_count: 0,
        updated_at: '2026-10-01T00:00:00.000Z',
      },
      error: null,
    });
    await p1;

    // Now test mid-flight mutation triggering a single trailing sync
    let resolveMidFlightSelect!: (val: { data: unknown; error: null }) => void;
    mockMaybeSingle
      .mockReturnValueOnce(
        new Promise<{ data: unknown; error: null }>((resolve) => {
          resolveMidFlightSelect = resolve;
        })
      )
      .mockResolvedValueOnce({ data: null, error: null });

    const flight = useHabitsStore.getState().syncWithCloud('user-coalesce-dirty');
    await Promise.resolve();
    useHabitsStore.getState().setAnnualGoal(42, 2026, 'user-coalesce-dirty');

    resolveMidFlightSelect({
      data: null,
      error: null,
    });
    await flight;

    expect(mockMaybeSingle).toHaveBeenCalledTimes(3);
    expect(mockUpsert).toHaveBeenLastCalledWith(
      expect.objectContaining({
        user_id: 'user-coalesce-dirty',
        annual_goal: 42,
      }),
      { onConflict: 'user_id' }
    );
  });

  it('respects minSyncIntervalMs passive cooldown and invalidates cooldown after goal mutations', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 16, 12, 0, 0));
    try {
      const syncedAt = '2026-10-16T10:00:00.000Z';
      useHabitsStore.setState({
        annualGoal: 12,
        annualGoalYear: 2026,
        goalUpdatedAt: syncedAt,
        activeDates: [],
        totalReadingSeconds: 0,
        totalListeningSeconds: 0,
      });

      mockMaybeSingle.mockResolvedValue({
        data: {
          user_id: 'user-habits-cd',
          annual_goal: 12,
          annual_goal_year: 2026,
          active_dates: [],
          total_reading_seconds: 0,
          total_listening_seconds: 0,
          completed_books_count: 0,
          updated_at: syncedAt,
        },
        error: null,
      });

      await useHabitsStore.getState().syncWithCloud('user-habits-cd', { minSyncIntervalMs: 15_000 });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // Immediate second passive call within 15s is skipped
      await useHabitsStore.getState().syncWithCloud('user-habits-cd', { minSyncIntervalMs: 15_000 });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // setAnnualGoal invalidates cooldown and pushes goal update
      useHabitsStore.getState().setAnnualGoal(30, 2026, 'user-habits-cd');
      await vi.waitFor(() => {
        expect(mockUpsert).toHaveBeenCalledTimes(1);
      });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);

      // Advancing past 15s allows passive sync again
      vi.advanceTimersByTime(15_001);
      await useHabitsStore.getState().syncWithCloud('user-habits-cd', { minSyncIntervalMs: 15_000 });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('skips empty default row upsert for passive accounts with no remote habits row', async () => {
    useHabitsStore.setState({
      annualGoal: 12,
      annualGoalYear: 2026,
      goalUpdatedAt: null,
      activeDates: [],
      totalReadingSeconds: 0,
      totalListeningSeconds: 0,
    });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    await useHabitsStore.getState().syncWithCloud('user-passive-empty');
    expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('filters malformed non-ISO calendar dates before upserting to native DATE[] user_reading_habits', async () => {
    useHabitsStore.setState({
      annualGoal: 12,
      annualGoalYear: 2026,
      goalUpdatedAt: '2026-11-28T10:00:00.000Z',
      activeDates: ['2026-11-27', 'not-a-date', '2026-13-99', '2026-11-28'],
      totalReadingSeconds: 600,
      totalListeningSeconds: 0,
    });

    mockMaybeSingle.mockResolvedValue({
      data: {
        user_id: 'user-date-filter',
        annual_goal: 12,
        annual_goal_year: 2026,
        active_dates: ['2026-11-26', 'bad-remote'],
        total_reading_seconds: 300,
        total_listening_seconds: 0,
        completed_books_count: 0,
        updated_at: '2026-11-27T10:00:00.000Z',
      },
      error: null,
    });

    await useHabitsStore.getState().syncWithCloud('user-date-filter');

    expect(useHabitsStore.getState().activeDates).toEqual([
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
    ]);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-date-filter',
        active_dates: ['2026-11-26', '2026-11-27', '2026-11-28'],
      }),
      { onConflict: 'user_id' }
    );
  });

  it('flushPendingSync short-circuits when clean or offline and flushes pending immersion debounce timers immediately', async () => {
    vi.useFakeTimers();
    try {
      // 1. Clean state emits zero Supabase calls
      await useHabitsStore.getState().flushPendingSync('user-habits-flush');
      expect(mockMaybeSingle).not.toHaveBeenCalled();
      expect(mockUpsert).not.toHaveBeenCalled();

      // 2. Both reading & listening immersion helpers update shared daily totals and schedule one debounce timer
      expect(HABITS_CLOUD_SYNC_DEBOUNCE_MS).toBe(300_000);
      expect(HABITS_STREAK_UNLOCK_DEBOUNCE_MS).toBe(2_000);
      useHabitsStore.getState().addReadingDuration(180, 'user-habits-flush');
      useHabitsStore.getState().addListeningDuration(150, 'user-habits-flush');
      expect(useHabitsStore.getState().totalReadingSeconds).toBe(180);
      expect(useHabitsStore.getState().totalListeningSeconds).toBe(150);
      expect(useHabitsStore.getState().getTodayImmersionSeconds()).toBe(330);
      expect(useHabitsStore.getState().activeDates).toHaveLength(1);
      expect(mockMaybeSingle).not.toHaveBeenCalled();

      // 3. Offline skips flush cleanly
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
      await useHabitsStore.getState().flushPendingSync('user-habits-flush');
      expect(mockMaybeSingle).not.toHaveBeenCalled();

      // 4. Online flush immediately cancels debounce timer and executes syncWithCloud
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      await useHabitsStore.getState().flushPendingSync('user-habits-flush');
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
      expect(mockUpsert).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(HABITS_CLOUD_SYNC_DEBOUNCE_MS + 1000);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // 5. Routine immersion ticks after streak unlock batch on a 5-minute leading window without resetting
      mockMaybeSingle.mockClear();
      mockUpsert.mockClear();
      useHabitsStore.getState().addReadingDuration(60, 'user-habits-flush');
      await vi.advanceTimersByTimeAsync(120_000);
      expect(mockMaybeSingle).not.toHaveBeenCalled();
      useHabitsStore.getState().addReadingDuration(60, 'user-habits-flush');
      await vi.advanceTimersByTimeAsync(HABITS_CLOUD_SYNC_DEBOUNCE_MS - 120_000 + 100);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      useHabitsStore.getState().resetHabits();
      vi.useRealTimers();
    }
  });

  it('prunes dailyActivitySeconds to the newest MAX_DAILY_ACTIVITY_DAYS (90) entries on immersion recording', () => {
    const seeded: Record<string, number> = {};
    for (let i = 0; i < MAX_DAILY_ACTIVITY_DAYS + 10; i++) {
      const d = new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10);
      seeded[d] = (i + 1) * 10;
    }
    useHabitsStore.setState({ dailyActivitySeconds: seeded });

    useHabitsStore.getState().addReadingDuration(45);

    const updated = useHabitsStore.getState().dailyActivitySeconds;
    const keys = Object.keys(updated).sort();
    expect(keys).toHaveLength(MAX_DAILY_ACTIVITY_DAYS);
    // Oldest entries (starting 2025-01-01) were pruned while today's entry is retained
    expect(updated['2025-01-01']).toBeUndefined();
    expect(updated['2025-01-11']).toBeUndefined();
    const todayStr = new Date().toLocaleDateString('en-CA');
    expect(updated[todayStr]).toBe(45);
  });

  it('Batch B (F-08.4): merges post-sync multi-device deltas additively, preserves pending on error, reconciles goal+year LWW, and clamps activeDates at 5000', async () => {
    // 1. Seed previously synced state at 1200 reading / 400 listening
    useHabitsStore.setState({
      totalReadingSeconds: 1200,
      totalListeningSeconds: 400,
      pendingReadingSeconds: 0,
      pendingListeningSeconds: 0,
      lastHabitsSyncAt: '2026-12-28T09:00:00.000Z',
      annualGoal: 12,
      annualGoalYear: 2026,
      goalUpdatedAt: '2026-12-28T08:00:00.000Z',
    });

    // Offline reading +300s & listening +100s on Device A
    useHabitsStore.getState().addReadingDuration(300);
    useHabitsStore.getState().addListeningDuration(100);
    expect(useHabitsStore.getState().pendingReadingSeconds).toBe(300);
    expect(useHabitsStore.getState().pendingListeningSeconds).toBe(100);

    // Remote has Device B's extra reading (1600 > localBase 1200) and listening (700 > localBase 400)
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        user_id: 'u-delta',
        annual_goal: 24,
        annual_goal_year: 2027,
        active_dates: [],
        total_reading_seconds: 1600,
        total_listening_seconds: 700,
        updated_at: '2026-12-28T10:00:00.000Z',
      },
      error: null,
    });
    mockUpsert.mockResolvedValueOnce({ error: { message: 'Temporary failure' } });

    await useHabitsStore.getState().syncWithCloud('u-delta');
    expect(useHabitsStore.getState().totalReadingSeconds).toBe(1900); // 1600 + 300
    expect(useHabitsStore.getState().totalListeningSeconds).toBe(800); // 700 + 100
    expect(useHabitsStore.getState().annualGoal).toBe(24);
    expect(useHabitsStore.getState().annualGoalYear).toBe(2027);
    // Upsert failed -> pending deltas preserved for retry!
    expect(useHabitsStore.getState().pendingReadingSeconds).toBe(300);
    expect(useHabitsStore.getState().pendingListeningSeconds).toBe(100);

    // Retry succeeds -> deltas subtracted cleanly, no double-count on next sync
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        user_id: 'u-delta',
        annual_goal: 24,
        annual_goal_year: 2027,
        active_dates: [],
        total_reading_seconds: 1600,
        total_listening_seconds: 700,
        updated_at: '2026-12-28T10:00:00.000Z',
      },
      error: null,
    });
    mockUpsert.mockResolvedValueOnce({ error: null });
    await useHabitsStore.getState().syncWithCloud('u-delta');
    expect(useHabitsStore.getState().pendingReadingSeconds).toBe(0);
    expect(useHabitsStore.getState().pendingListeningSeconds).toBe(0);

    // Year clamping to [1970, 2100]
    useHabitsStore.getState().setAnnualGoal(10, 2500);
    expect(useHabitsStore.getState().annualGoalYear).toBe(2100);
    useHabitsStore.getState().setAnnualGoal(10, 1900);
    expect(useHabitsStore.getState().annualGoalYear).toBe(1970);

    // activeDates clamped to newest 5,000 ISO dates
    const oversizedDates = Array.from({ length: 5020 }, (_, i) =>
      new Date(Date.UTC(2012, 0, 1 + i)).toISOString().slice(0, 10)
    );
    useHabitsStore.setState({ activeDates: oversizedDates });
    useHabitsStore.getState().recordDailyActivity('2026-12-28');
    expect(useHabitsStore.getState().activeDates).toHaveLength(5000);
    expect(useHabitsStore.getState().activeDates[4999]).toBe('2026-12-28');
  });

  it('covers streak-unlock debounce timer, leading-window batching, flushPendingSync, and rehydration normalization', async () => {
    vi.useFakeTimers();
    try {
      mockMaybeSingle.mockResolvedValue({ data: null, error: null });
      mockUpsert.mockResolvedValue({ data: null, error: null });

      useHabitsStore.setState({
        activeDates: [],
        dailyActivitySeconds: {},
        pendingReadingSeconds: 0,
        pendingListeningSeconds: 0,
      });

      // 1. Trigger streak-unlock debounce (>= MIN_STREAK_DURATION_SECONDS = 300) and let timer fire
      useHabitsStore.getState().addReadingDuration(300, 'user-streak');
      await vi.advanceTimersByTimeAsync(2500);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);

      // 2. Subsequent duration tick on same day arms leading-window timer; flushPendingSync fires it immediately
      useHabitsStore.getState().addListeningDuration(60, 'user-streak');
      await useHabitsStore.getState().flushPendingSync('user-streak');
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);

      // 3. Rehydration normalizes invalid activeDates and non-number pending counters
      const rehydrateCb = useHabitsStore.persist.getOptions().onRehydrateStorage?.({} as never);
      const mockState = {
        isSyncing: true,
        activeDates: ['2026-12-01', 'not-a-date'],
        pendingReadingSeconds: null as unknown as number,
        pendingListeningSeconds: 'bad' as unknown as number,
      } as ReturnType<typeof useHabitsStore.getState>;
      rehydrateCb?.(mockState, undefined);
      expect(mockState.isSyncing).toBe(false);
      expect(mockState.activeDates).toEqual(['2026-12-01']);
      expect(mockState.pendingReadingSeconds).toBe(0);
      expect(mockState.pendingListeningSeconds).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
