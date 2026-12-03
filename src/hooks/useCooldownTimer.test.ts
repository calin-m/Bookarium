import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCooldownTimer } from './useCooldownTimer';

describe('useCooldownTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts down once per second until zero and cleans up interval on reset or unmount', () => {
    const { result, unmount } = renderHook(() => useCooldownTimer());
    expect(result.current.secondsLeft).toBe(0);

    act(() => {
      result.current.startCooldown(3);
    });
    expect(result.current.secondsLeft).toBe(3);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.secondsLeft).toBe(2);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.secondsLeft).toBe(0);

    // Further ticks remain at 0
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current.secondsLeft).toBe(0);

    // Explicit reset stops active countdown cleanly
    act(() => {
      result.current.startCooldown(5);
    });
    expect(result.current.secondsLeft).toBe(5);
    act(() => {
      result.current.resetCooldown();
    });
    expect(result.current.secondsLeft).toBe(0);

    act(() => {
      result.current.startCooldown(4);
    });
    unmount();
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
  });
});
