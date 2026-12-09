import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import {
  useHourlyIndex,
  useHourlyTimestamp,
  getCurrentHourlyIndex,
  getCurrentHourlyTimestamp,
} from './useHourlyClock';

describe('useHourlyClock', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shares a single reference-counted 60s interval across subscribers and tears down on final unmount', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-05-01T10:58:00.000Z'));

    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const hookA = renderHook(() => useHourlyIndex());
    const hookB = renderHook(() => useHourlyIndex());
    const hookC = renderHook(() => useHourlyTimestamp());

    const initialHour = getCurrentHourlyIndex();
    expect(hookA.result.current).toBe(initialHour);
    expect(hookB.result.current).toBe(initialHour);
    expect(hookC.result.current).toBe(getCurrentHourlyTimestamp());
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60 * 1000);

    // Advance within the same hour: value stays stable without rollover notifications
    act(() => {
      vi.advanceTimersByTime(60 * 1000);
    });
    expect(hookA.result.current).toBe(initialHour);
    expect(hookB.result.current).toBe(initialHour);

    // Advance across the UTC hour boundary (10:59 -> 11:00): all subscribers update atomically
    act(() => {
      vi.advanceTimersByTime(60 * 1000);
    });
    expect(hookA.result.current).toBe(initialHour + 1);
    expect(hookB.result.current).toBe(initialHour + 1);
    expect(hookC.result.current).toBe((initialHour + 1) * 60 * 60 * 1000);

    // Unmounting two of three subscribers must NOT clear the shared interval
    hookA.unmount();
    hookB.unmount();
    expect(clearIntervalSpy).not.toHaveBeenCalled();

    // Unmounting the final subscriber clears the shared interval cleanly
    hookC.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
  });

  it('returns deterministic 0 SSR snapshots so hydration never drifts across server/client clocks', () => {
    function SsrProbe() {
      const idx = useHourlyIndex();
      const ts = useHourlyTimestamp();
      return React.createElement('span', null, `${idx}:${ts}`);
    }

    expect(renderToString(React.createElement(SsrProbe))).toContain('0:0');
  });
});
