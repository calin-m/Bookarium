import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpreadViewport } from './useSpreadViewport';

describe('useSpreadViewport', () => {
  const originalMatchMedia = window.matchMedia;
  const originalInnerWidth = window.innerWidth;

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    Object.defineProperty(window, 'innerWidth', {
      value: originalInnerWidth,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it('tracks matchMedia (min-width: 1024px) changes and cleans up listeners on unmount', () => {
    let matches = false;
    const changeListeners = new Set<() => void>();
    const addEventListener = vi.fn((event: string, cb: () => void) => {
      if (event === 'change') changeListeners.add(cb);
    });
    const removeEventListener = vi.fn((event: string, cb: () => void) => {
      if (event === 'change') changeListeners.delete(cb);
    });

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      addEventListener,
      removeEventListener,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }));

    const { result, unmount } = renderHook(() => useSpreadViewport());
    expect(result.current).toBe(false);
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function));

    act(() => {
      matches = true;
      changeListeners.forEach((cb) => cb());
    });
    expect(result.current).toBe(true);

    unmount();
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('falls back to window.innerWidth resize detection when matchMedia is unavailable', () => {
    // @ts-expect-error testing missing matchMedia fallback
    window.matchMedia = undefined;
    Object.defineProperty(window, 'innerWidth', {
      value: 768,
      configurable: true,
      writable: true,
    });

    const { result } = renderHook(() => useSpreadViewport());
    expect(result.current).toBe(false);

    act(() => {
      Object.defineProperty(window, 'innerWidth', {
        value: 1280,
        configurable: true,
        writable: true,
      });
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBe(true);
  });

  it('supports legacy MediaQueryList addListener/removeListener fallback cleanly', () => {
    const legacyListeners = new Set<() => void>();
    const addListener = vi.fn((cb: () => void) => legacyListeners.add(cb));
    const removeListener = vi.fn((cb: () => void) => legacyListeners.delete(cb));
    let matches = false;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      addEventListener: undefined,
      removeEventListener: undefined,
      addListener,
      removeListener,
      dispatchEvent: vi.fn(),
      onchange: null,
    })) as unknown as typeof window.matchMedia;

    const { result, unmount } = renderHook(() => useSpreadViewport());
    expect(result.current).toBe(false);
    expect(addListener).toHaveBeenCalledTimes(1);

    act(() => {
      matches = true;
      legacyListeners.forEach((cb) => cb());
    });
    expect(result.current).toBe(true);

    unmount();
    expect(removeListener).toHaveBeenCalledTimes(1);
  });
});
