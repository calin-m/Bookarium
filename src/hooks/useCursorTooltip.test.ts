import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCursorTooltip, DEFAULT_TOOLTIP_DELAY_MS } from './useCursorTooltip';

describe('useCursorTooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('initializes with default state and 300ms default delay constant', () => {
    expect(DEFAULT_TOOLTIP_DELAY_MS).toBe(300);
    const { result } = renderHook(() => useCursorTooltip({ initialAction: 'preview' }));

    expect(result.current.mousePos).toBeNull();
    expect(result.current.showTooltip).toBe(false);
    expect(result.current.hoveredAction).toBe('preview');
  });

  it('updates mouse coordinates on handleMouseMove', () => {
    const { result } = renderHook(() => useCursorTooltip());

    act(() => {
      result.current.handleMouseMove({ clientX: 150, clientY: 250 } as any);
    });

    expect(result.current.mousePos).toEqual({ x: 150, y: 250 });
  });

  it('activates tooltip after specified delay on mouseEnter', () => {
    const { result } = renderHook(() => useCursorTooltip({ delayMs: 300 }));

    act(() => {
      result.current.handleMouseEnter();
    });

    expect(result.current.showTooltip).toBe(false);

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(result.current.showTooltip).toBe(true);
  });

  it('cleans up state and resets action on mouseLeave', () => {
    const { result } = renderHook(() => useCursorTooltip({ initialAction: 'default' }));

    act(() => {
      result.current.handleMouseMove({ clientX: 100, clientY: 100 } as any);
      result.current.handleMouseEnter();
      result.current.setHoveredAction('custom');
      vi.advanceTimersByTime(400);
    });

    expect(result.current.showTooltip).toBe(true);
    expect(result.current.hoveredAction).toBe('custom');

    act(() => {
      result.current.handleMouseLeave();
    });

    expect(result.current.showTooltip).toBe(false);
    expect(result.current.mousePos).toBeNull();
    expect(result.current.hoveredAction).toBe('default');
  });

  it('suppresses mousePos React state churn while hidden and updates DOM imperatively when imperativePositioning is enabled', () => {
    const { result } = renderHook(() =>
      useCursorTooltip({ delayMs: 300, imperativePositioning: true })
    );
    const fakeEl = document.createElement('div');
    result.current.tooltipRef.current = fakeEl;

    act(() => {
      result.current.handleMouseEnter();
      result.current.handleMouseMove({ clientX: 50, clientY: 60 } as MouseEvent);
      result.current.handleMouseMove({ clientX: 120, clientY: 140 } as MouseEvent);
    });

    // No state updates during the hidden 300ms delay
    expect(result.current.showTooltip).toBe(false);
    expect(result.current.mousePos).toBeNull();

    // Syncs latest coordinates once when tooltip becomes visible
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(result.current.showTooltip).toBe(true);
    expect(result.current.mousePos).toEqual({ x: 120, y: 140 });

    // Subsequent mouse moves mutate DOM styles directly without re-updating mousePos state
    act(() => {
      result.current.handleMouseMove({ clientX: 220, clientY: 240 } as MouseEvent);
    });
    expect(fakeEl.style.left).toBe('220px');
    expect(fakeEl.style.top).toBe('240px');
    expect(result.current.mousePos).toEqual({ x: 120, y: 140 });
  });
});

