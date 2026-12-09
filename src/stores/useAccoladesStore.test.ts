import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAccoladesStore, MAX_PINNED_ACCOLADES } from './useAccoladesStore';

const { mockSelect, mockEq, mockUpsert, mockUpdate } = vi.hoisted(() => ({
  mockSelect: vi.fn(),
  mockEq: vi.fn(),
  mockUpsert: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      select: mockSelect.mockReturnThis(),
      eq: mockEq,
      upsert: mockUpsert,
      update: mockUpdate.mockReturnThis(),
    })),
  })),
}));

describe('useAccoladesStore', () => {
  beforeEach(() => {
    localStorage.clear();
    mockSelect.mockReset();
    mockEq.mockReset();
    mockUpsert.mockReset();
    mockUpdate.mockReset();
    mockSelect.mockReturnThis();
    mockUpdate.mockReturnThis();
    mockEq.mockResolvedValue({ data: null, error: null });
    mockUpsert.mockResolvedValue({ data: null, error: null });
    useAccoladesStore.getState().resetAccolades();
  });

  it('initializes with clean default state', () => {
    const state = useAccoladesStore.getState();
    expect(state.unlockedAccolades).toEqual({});
    expect(state.pinnedAccoladeIds).toEqual([]);
    expect(state.pendingCelebrations).toEqual([]);
    expect(state.activeCelebration).toBeNull();
    expect(state.isSyncing).toBe(false);
  });

  it('evaluates and unlocks accolades when context meets criteria', () => {
    const { newlyUnlocked, progressMap } = useAccoladesStore.getState().evaluateAndUnlock({
      currentStreak: 7,
      longestStreak: 7,
    });

    expect(newlyUnlocked.some((a) => a.id === 'seven-day-sage')).toBe(true);
    expect(progressMap['seven-day-sage'].isUnlocked).toBe(true);
    expect(useAccoladesStore.getState().isUnlocked('seven-day-sage')).toBe(true);
    expect(useAccoladesStore.getState().activeCelebration?.id).toBe('seven-day-sage');
  });

  it('dismisses active celebration and shifts next pending celebration', () => {
    // Unlock multiple
    useAccoladesStore.getState().evaluateAndUnlock({
      currentStreak: 30,
      longestStreak: 30,
    });

    const state = useAccoladesStore.getState();
    expect(state.pendingCelebrations.length).toBeGreaterThanOrEqual(2); // 7-day and 30-day

    const firstId = state.activeCelebration?.id;
    useAccoladesStore.getState().dismissCelebration();

    const nextState = useAccoladesStore.getState();
    expect(nextState.activeCelebration?.id).not.toBe(firstId);
  });

  it('toggles pinning of unlocked accolades up to MAX_PINNED_ACCOLADES', async () => {
    // Unlock two accolades
    useAccoladesStore.getState().evaluateAndUnlock({
      currentStreak: 30,
      totalReadingSeconds: 90000,
    });

    // Pin 7-day sage
    const pin1 = await useAccoladesStore.getState().togglePin('seven-day-sage');
    expect(pin1).toBe(true);
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(true);
    expect(useAccoladesStore.getState().pinnedAccoladeIds).toEqual(['seven-day-sage']);

    // Unpin 7-day sage
    const unpin1 = await useAccoladesStore.getState().togglePin('seven-day-sage');
    expect(unpin1).toBe(true);
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(false);
    expect(useAccoladesStore.getState().pinnedAccoladeIds).toEqual([]);
  });

  it('rejects pinning locked accolades', async () => {
    const success = await useAccoladesStore.getState().togglePin('centurion-of-letters');
    expect(success).toBe(false);
    expect(useAccoladesStore.getState().pinnedAccoladeIds).toEqual([]);
  });

  it('enforces maximum pinned limit of 3 accolades', async () => {
    // Unlock several
    useAccoladesStore.getState().evaluateAndUnlock({
      currentStreak: 30,
      totalReadingSeconds: 90000,
      totalListeningSeconds: 18000,
      totalAnnotationsCount: 15,
    });

    // Pin 3 accolades
    await useAccoladesStore.getState().togglePin('seven-day-sage');
    await useAccoladesStore.getState().togglePin('equinox-scholar');
    await useAccoladesStore.getState().togglePin('the-marathon-reader');

    expect(useAccoladesStore.getState().pinnedAccoladeIds.length).toBe(MAX_PINNED_ACCOLADES);

    // Attempting to pin a 4th should be rejected
    const pin4 = await useAccoladesStore.getState().togglePin('audio-ascetic');
    expect(pin4).toBe(false);
    expect(useAccoladesStore.getState().pinnedAccoladeIds.length).toBe(MAX_PINNED_ACCOLADES);
  });

  it('retrieves pinned accolade definitions via selector', async () => {
    useAccoladesStore.getState().evaluateAndUnlock({ currentStreak: 7 });
    await useAccoladesStore.getState().togglePin('seven-day-sage');

    const pinned = useAccoladesStore.getState().getPinnedAccolades();
    expect(pinned.length).toBe(1);
    expect(pinned[0].id).toBe('seven-day-sage');
  });

  it('syncs with cloud by merging remote accolades and pushing local ones', async () => {
    // Set a local unlocked accolade
    useAccoladesStore.getState().evaluateAndUnlock({ currentStreak: 7 });

    // Mock remote returning a different unlocked accolade
    mockEq.mockResolvedValueOnce({
      data: [
        {
          id: 'remote-row-1',
          user_id: 'user-123',
          accolade_id: 'century-voyager',
          unlocked_at: '2026-09-01T12:00:00.000Z',
          is_pinned: true,
          metadata: {},
          created_at: '2026-09-01T12:00:00.000Z',
          updated_at: '2026-09-01T12:00:00.000Z',
        },
      ],
      error: null,
    });

    await useAccoladesStore.getState().syncWithCloud('user-123');

    const state = useAccoladesStore.getState();
    // Both local 'seven-day-sage' and remote 'century-voyager' should now be present
    expect(state.unlockedAccolades['seven-day-sage']).toBeDefined();
    expect(state.unlockedAccolades['century-voyager']).toBeDefined();
    expect(state.pinnedAccoladeIds).toContain('century-voyager');

    // Local accolade not in cloud should have been pushed via upsert
    expect(mockUpsert).toHaveBeenCalled();
  });

  it('covers authenticated evaluateAndUnlock, authenticated togglePin, dismissCelebration empty guard, syncWithCloud errors, and useHydratedAccolades', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { useHydratedAccolades } = await import('./useAccoladesStore');

    // 1. dismissCelebration when activeCelebration is null
    useAccoladesStore.getState().dismissCelebration();
    expect(useAccoladesStore.getState().activeCelebration).toBeNull();

    // 2. evaluateAndUnlock with userId and upsert fallback
    mockUpsert.mockResolvedValueOnce({ data: null, error: { message: 'Upsert warning' } });
    useAccoladesStore.getState().evaluateAndUnlock({ currentStreak: 7 }, 'user-123');
    expect(mockUpsert).toHaveBeenCalled();

    // Dismiss the single celebration -> activeCelebration becomes null
    useAccoladesStore.getState().dismissCelebration();
    expect(useAccoladesStore.getState().activeCelebration).toBeNull();

    // 3. togglePin with userId (both pin and unpin)
    const pinEqAccolade = vi.fn().mockResolvedValue({ error: null });
    mockEq.mockReturnValueOnce({ eq: pinEqAccolade });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      is_pinned: true,
      updated_at: expect.any(String),
    });
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123');
    expect(pinEqAccolade).toHaveBeenCalledWith('accolade_id', 'seven-day-sage');

    const unpinEqAccolade = vi.fn().mockResolvedValue({ error: null });
    mockEq.mockReturnValueOnce({ eq: unpinEqAccolade });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(false);
    expect(mockUpdate).toHaveBeenCalledWith({
      is_pinned: false,
      updated_at: expect.any(String),
    });
    expect(unpinEqAccolade).toHaveBeenCalledWith('accolade_id', 'seven-day-sage');

    // 4. syncWithCloud empty userId, fetch error, and thrown exception
    await useAccoladesStore.getState().syncWithCloud('');
    mockEq.mockResolvedValueOnce({ data: null, error: { message: 'Fetch failed' } });
    await useAccoladesStore.getState().syncWithCloud('user-123');
    expect(useAccoladesStore.getState().isSyncing).toBe(false);

    mockEq.mockRejectedValueOnce(new Error('Network crash'));
    await useAccoladesStore.getState().syncWithCloud('user-123');
    expect(useAccoladesStore.getState().isSyncing).toBe(false);

    // 5. useHydratedAccolades hook
    const { result } = renderHook(() => useHydratedAccolades());
    expect(result.current.isHydrated).toBe(true);
  });

  it('queues pendingPinUpdates when togglePin is called offline and flushes them on syncWithCloud', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    useAccoladesStore.getState().evaluateAndUnlock({ currentStreak: 7 });

    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(true);
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({
      'seven-day-sage': true,
    });

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    mockEq.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: null }) });
    mockEq.mockResolvedValueOnce({
      data: [
        {
          id: 'row-1',
          user_id: 'user-123',
          accolade_id: 'seven-day-sage',
          unlocked_at: '2026-10-20T00:00:00.000Z',
          is_pinned: false,
          metadata: {},
        },
      ],
      error: null,
    });

    await useAccoladesStore.getState().syncWithCloud('user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({});
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(true);

    // Offline unpin + offline syncWithCloud early return
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().isPinned('seven-day-sage')).toBe(false);
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({
      'seven-day-sage': false,
    });
    await useAccoladesStore.getState().syncWithCloud('user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({
      'seven-day-sage': false,
    });

    // Online pin/unpin when Supabase returns an error or throws
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    mockEq.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: new Error('Pin failed') }) });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates['seven-day-sage']).toBe(true);

    mockEq.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: new Error('Unpin failed') }) });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates['seven-day-sage']).toBe(false);

    mockEq.mockReturnValueOnce({ eq: vi.fn().mockRejectedValue(new Error('Pin crash')) });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates['seven-day-sage']).toBe(true);

    mockEq.mockReturnValueOnce({ eq: vi.fn().mockRejectedValue(new Error('Unpin crash')) });
    await useAccoladesStore.getState().togglePin('seven-day-sage', 'user-123');
    expect(useAccoladesStore.getState().pendingPinUpdates['seven-day-sage']).toBe(false);
  });

  it('respects minSyncIntervalMs passive cooldown unless pendingPinUpdates exist or pin state changes', async () => {
    vi.useFakeTimers();
    try {
      mockEq.mockResolvedValue({ data: [], error: null });

      await useAccoladesStore.getState().syncWithCloud('user-acc-cd', { minSyncIntervalMs: 15_000 });
      expect(mockEq).toHaveBeenCalledTimes(1);

      // Immediate passive call within 15s is skipped
      await useAccoladesStore.getState().syncWithCloud('user-acc-cd', { minSyncIntervalMs: 15_000 });
      expect(mockEq).toHaveBeenCalledTimes(1);

      // Pending pin update bypasses passive cooldown immediately
      mockEq
        .mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: null }) })
        .mockResolvedValue({ data: [], error: null });
      useAccoladesStore.setState({ pendingPinUpdates: { 'seven-day-sage': true } });
      await useAccoladesStore.getState().syncWithCloud('user-acc-cd', { minSyncIntervalMs: 15_000 });
      expect(mockEq).toHaveBeenCalledTimes(3);
      expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({});

      // Advancing past 15s allows passive sync again
      vi.advanceTimersByTime(15_001);
      await useAccoladesStore.getState().syncWithCloud('user-acc-cd', { minSyncIntervalMs: 15_000 });
      expect(mockEq).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flushPendingPinUpdates short-circuits when clean or offline and flushes dirty pin updates cleanly', async () => {
    // 1. Clean state triggers zero Supabase calls
    await useAccoladesStore.getState().flushPendingPinUpdates('user-pin-flush');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockEq).not.toHaveBeenCalled();

    // 2. Offline skips flush while keeping pendingPinUpdates
    useAccoladesStore.setState({ pendingPinUpdates: { 'seven-day-sage': true } });
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    await useAccoladesStore.getState().flushPendingPinUpdates('user-pin-flush');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({ 'seven-day-sage': true });

    // 3. Online flushes pending pin updates and clears map
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    mockEq.mockReturnValueOnce({ eq: vi.fn().mockResolvedValue({ error: null }) });
    await useAccoladesStore.getState().flushPendingPinUpdates('user-pin-flush');
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ is_pinned: true }));
    expect(useAccoladesStore.getState().pendingPinUpdates).toEqual({});
  });

  it('prevents unhandled rejections during evaluateAndUnlock upsert failures and skips markSynced on sync upload errors', async () => {
    mockUpsert.mockRejectedValueOnce(new Error('Background upsert timeout'));
    const unlockRes = useAccoladesStore.getState().evaluateAndUnlock(
      { currentStreak: 7, longestStreak: 7 },
      'user-acc-err'
    );
    expect(unlockRes.newlyUnlocked.length).toBeGreaterThan(0);
    await Promise.resolve();

    // syncWithCloud skips cooldown markSynced if uploading localOnly accolades returns { error }
    mockEq.mockResolvedValue({ data: [], error: null });
    mockUpsert.mockResolvedValueOnce({ error: new Error('Upsert denied') });
    await useAccoladesStore.getState().syncWithCloud('user-acc-err', { minSyncIntervalMs: 15_000 });
    expect(mockEq).toHaveBeenCalledTimes(1);

    mockUpsert.mockResolvedValueOnce({ error: null });
    await useAccoladesStore.getState().syncWithCloud('user-acc-err', { minSyncIntervalMs: 15_000 });
    expect(mockEq).toHaveBeenCalledTimes(2);
  });
});

