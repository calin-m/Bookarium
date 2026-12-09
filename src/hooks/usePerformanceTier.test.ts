import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  usePerformanceTier,
  usePrefersReducedMotion,
  getClientSnapshot,
  defaultServerInfo,
} from './usePerformanceTier';

describe('usePerformanceTier', () => {
  const originalHardwareConcurrency = Object.getOwnPropertyDescriptor(
    window.navigator,
    'hardwareConcurrency'
  );
  const originalDeviceMemory = Object.getOwnPropertyDescriptor(
    window.navigator,
    'deviceMemory'
  );

  const setHardwareProfile = (cores?: number, deviceMemory?: number) => {
    Object.defineProperty(window.navigator, 'hardwareConcurrency', {
      configurable: true,
      value: cores,
    });
    Object.defineProperty(window.navigator, 'deviceMemory', {
      configurable: true,
      value: deviceMemory,
    });
  };

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalHardwareConcurrency) {
      Object.defineProperty(
        window.navigator,
        'hardwareConcurrency',
        originalHardwareConcurrency
      );
    }
    if (originalDeviceMemory) {
      Object.defineProperty(
        window.navigator,
        'deviceMemory',
        originalDeviceMemory
      );
    } else {
      Reflect.deleteProperty(
        window.navigator as unknown as Record<string, unknown>,
        'deviceMemory'
      );
    }
  });

  it('classifies high, medium, and low hardware tiers and caches frozen snapshots', () => {
    setHardwareProfile(8, 8);
    const { result: highResult } = renderHook(() => usePerformanceTier());
    expect(highResult.current).toEqual({
      tier: 'high',
      allowHeavyMotion: true,
      enablePrefetching: true,
      cores: 8,
    });
    expect(getClientSnapshot()).toBe(highResult.current);
    expect(Object.isFrozen(highResult.current)).toBe(true);
    expect(Object.isFrozen(defaultServerInfo)).toBe(true);

    setHardwareProfile(4, 8);
    const { result: mediumResult } = renderHook(() => usePerformanceTier());
    expect(mediumResult.current).toEqual({
      tier: 'medium',
      allowHeavyMotion: true,
      enablePrefetching: false,
      cores: 4,
    });

    setHardwareProfile(2, 8);
    const { result: lowCoresResult } = renderHook(() => usePerformanceTier());
    expect(lowCoresResult.current).toEqual({
      tier: 'low',
      allowHeavyMotion: false,
      enablePrefetching: false,
      cores: 2,
    });

    setHardwareProfile(8, 2);
    const { result: lowMemoryResult } = renderHook(() => usePerformanceTier());
    expect(lowMemoryResult.current).toEqual({
      tier: 'low',
      allowHeavyMotion: false,
      enablePrefetching: false,
      cores: 8,
    });
  });

  it('should respect reduced motion preference and clean up matchMedia listeners on unmount', () => {
    setHardwareProfile(8, 8);
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();

    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener,
      removeEventListener,
      dispatchEvent: vi.fn(),
    }));

    const { result, unmount } = renderHook(() => usePerformanceTier());
    expect(result.current.tier).toBe('high');
    expect(result.current.allowHeavyMotion).toBe(false);
    expect(result.current.enablePrefetching).toBe(true);
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function));

    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('reactively updates allowHeavyMotion on matchMedia change events and handles missing matchMedia safely', async () => {
    const { act } = await import('@testing-library/react');
    setHardwareProfile(8, 8);
    let matches = false;
    let changeHandler: (() => void) | null = null;

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        get matches() {
          return matches;
        },
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: (_event: string, cb: () => void) => {
          changeHandler = cb;
        },
        removeEventListener: vi.fn(),
      })),
    });

    const { result, unmount } = renderHook(() => usePerformanceTier());
    expect(result.current.allowHeavyMotion).toBe(true);
    expect(result.current.tier).toBe('high');
    expect(changeHandler).not.toBeNull();

    act(() => {
      matches = true;
      changeHandler?.();
    });
    expect(result.current.allowHeavyMotion).toBe(false);
    expect(result.current.tier).toBe('high');

    act(() => {
      matches = false;
      changeHandler?.();
    });
    expect(result.current.allowHeavyMotion).toBe(true);
    expect(result.current.tier).toBe('high');
    unmount();

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: undefined,
    });
    const noMatchMediaResult = renderHook(() => usePerformanceTier());
    expect(noMatchMediaResult.result.current.allowHeavyMotion).toBe(true);
    expect(noMatchMediaResult.result.current.tier).toBe('high');
    noMatchMediaResult.unmount();
  });

  it('shares a single window.matchMedia listener across usePrefersReducedMotion subscribers and handles throwing matchMedia', () => {
    const originalMatchMedia = window.matchMedia;
    let matches = true;
    const listeners = new Set<() => void>();
    const addEventListener = vi.fn(
      (event: string, listener: EventListenerOrEventListenerObject) => {
        if (event === 'change' && typeof listener === 'function') {
          listeners.add(listener as () => void);
        }
      }
    );
    const removeEventListener = vi.fn(
      (event: string, listener: EventListenerOrEventListenerObject) => {
        if (event === 'change' && typeof listener === 'function') {
          listeners.delete(listener as () => void);
        }
      }
    );

    const matchMediaMock = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addEventListener,
      removeEventListener,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: matchMediaMock,
    });

    try {
      const first = renderHook(() => usePrefersReducedMotion());
      const second = renderHook(() => usePrefersReducedMotion());

      expect(first.result.current).toBe(true);
      expect(second.result.current).toBe(true);
      expect(addEventListener).toHaveBeenCalledTimes(1);

      matches = false;
      act(() => {
        listeners.forEach((listener) => listener());
      });

      expect(first.result.current).toBe(false);
      expect(second.result.current).toBe(false);

      first.unmount();
      expect(removeEventListener).not.toHaveBeenCalled();

      second.unmount();
      expect(removeEventListener).toHaveBeenCalledTimes(1);

      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: () => {
          throw new Error('matchMedia unavailable');
        },
      });

      const throwingResult = renderHook(() => usePrefersReducedMotion());
      expect(throwingResult.result.current).toBe(false);
      throwingResult.unmount();
    } finally {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    }
  });
});

