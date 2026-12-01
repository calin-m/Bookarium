import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useReaderGestures } from './useReaderGestures';

describe('useReaderGestures Hook', () => {
  it('initializes with null zoom feedback', () => {
    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    expect(result.current.zoomFeedback).toBeNull();
  });

  it('triggers onNextPage on leftward swipe with sufficient distance', () => {
    const handleNext = vi.fn();
    const handlePrev = vi.fn();

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
        onPreviousPage: handlePrev,
      })
    );

    // Simulate 1-finger touch start at x=200, y=100
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 200, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    // Simulate 1-finger touch end at x=100, y=100 (deltaX = -100, swipe left)
    act(() => {
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(handleNext).toHaveBeenCalledTimes(1);
    expect(handlePrev).not.toHaveBeenCalled();
  });

  it('triggers onPreviousPage on rightward swipe with sufficient distance', () => {
    const handleNext = vi.fn();
    const handlePrev = vi.fn();

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
        onPreviousPage: handlePrev,
      })
    );

    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    act(() => {
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 200, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(handlePrev).toHaveBeenCalledTimes(1);
    expect(handleNext).not.toHaveBeenCalled();
  });

  it('does not trigger swipe if vertical delta exceeds threshold ratio', () => {
    const handleNext = vi.fn();
    const handlePrev = vi.fn();

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
        onPreviousPage: handlePrev,
      })
    );

    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    // deltaX = 50, deltaY = 60 (dominant vertical scroll)
    act(() => {
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 150, clientY: 160 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(handlePrev).not.toHaveBeenCalled();
    expect(handleNext).not.toHaveBeenCalled();
  });

  it('handles 2-finger pinch scaling with 14px deadzone and 24px-per-step damping', () => {
    const handleFontChange = vi.fn();

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onFontSizeChange: handleFontChange,
      })
    );

    // Initial 2-finger touch: distance = 100 -> waits for deadzone before showing feedback
    act(() => {
      result.current.handleTouchStart({
        touches: [
          { clientX: 100, clientY: 100 } as React.Touch,
          { clientX: 200, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });

    expect(result.current.zoomFeedback).toBeNull();

    // Small movement within 14px deadzone (distance = 108, delta = +8px < 14px) -> ignored
    act(() => {
      result.current.handleTouchMove({
        touches: [
          { clientX: 96, clientY: 100 } as React.Touch,
          { clientX: 204, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });
    expect(handleFontChange).not.toHaveBeenCalled();
    expect(result.current.zoomFeedback).toBeNull();

    // Pinch expand: distance = 186 -> delta = +86px -> effectiveDelta = 86 - 14 = 72px -> +3 steps (72 / 24) -> target = 21
    act(() => {
      result.current.handleTouchMove({
        touches: [
          { clientX: 57, clientY: 100 } as React.Touch,
          { clientX: 243, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });

    expect(handleFontChange).toHaveBeenCalledWith(21);
    expect(result.current.zoomFeedback).toEqual({ visible: true, size: 21 });
  });

  it('cancels pending zoom feedback timeout upon unmounting or repeated pinch operations', () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const onFontSizeChange = vi.fn();

    const { result, unmount } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onFontSizeChange,
      })
    );

    // Call handleTouchEnd when touchStartRef is null (early return)
    act(() => {
      result.current.handleTouchEnd({
        touches: [],
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    // Trigger pinch touch start + move beyond deadzone
    act(() => {
      result.current.handleTouchStart({
        touches: [
          { clientX: 100, clientY: 100 } as React.Touch,
          { clientX: 200, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [
          { clientX: 80, clientY: 100 } as React.Touch,
          { clientX: 220, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });

    // Trigger pinch touch end (schedules zoom timeout)
    act(() => {
      result.current.handleTouchEnd({
        touches: [],
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    // Another pinch move while zoomTimeoutRef is set clears the pending timeout
    act(() => {
      result.current.handleTouchStart({
        touches: [
          { clientX: 100, clientY: 100 } as React.Touch,
          { clientX: 200, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [
          { clientX: 80, clientY: 100 } as React.Touch,
          { clientX: 220, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });

    // End pinch again and advance timer to execute timeout callback
    act(() => {
      result.current.handleTouchEnd({
        touches: [],
        changedTouches: [{ clientX: 80, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(result.current.zoomFeedback).toBeNull();

    // Trigger one more pinch touch + move + end to schedule timeout before unmount
    act(() => {
      result.current.handleTouchStart({
        touches: [
          { clientX: 100, clientY: 100 } as React.Touch,
          { clientX: 200, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [
          { clientX: 80, clientY: 100 } as React.Touch,
          { clientX: 220, clientY: 100 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
      result.current.handleTouchEnd({
        touches: [],
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    // Unmount hook while timeout is pending
    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
    vi.useRealTimers();
    clearTimeoutSpy.mockRestore();
  });

  it('suppresses swipe navigation when text selection is active', () => {
    const handleNext = vi.fn();
    const handlePrev = vi.fn();

    // Mock active selection
    const mockSelection = {
      isCollapsed: false,
      toString: () => 'selected sentence for note or highlight',
    };
    vi.spyOn(window, 'getSelection').mockReturnValue(mockSelection as unknown as Selection);

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
        onPreviousPage: handlePrev,
      })
    );

    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 200, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    act(() => {
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(handleNext).not.toHaveBeenCalled();
    expect(handlePrev).not.toHaveBeenCalled();

    vi.restoreAllMocks();
  });

  it('suppresses swipe navigation when touch target is inside a dialog or popover', () => {
    const handleNext = vi.fn();
    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
      })
    );

    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 200, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    const mockTarget = {
      closest: vi.fn((selector: string) => {
        if (selector.includes('[role="dialog"]')) return document.createElement('div');
        return null;
      }),
    };

    act(() => {
      result.current.handleTouchEnd({
        target: mockTarget,
        changedTouches: [{ clientX: 100, clientY: 100 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(handleNext).not.toHaveBeenCalled();
  });

  it('triggers onTapSurface on clean single-finger tap and ignores taps on marks or swipes', () => {
    const onTapSurface = vi.fn();
    const handleNext = vi.fn();

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onNextPage: handleNext,
        onTapSurface,
      })
    );

    // 1. Clean single tap (movement <= 10px) triggers onTapSurface
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 150, clientY: 200 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    act(() => {
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 152, clientY: 201 } as React.Touch],
      } as unknown as React.TouchEvent);
    });

    expect(onTapSurface).toHaveBeenCalledTimes(1);
    expect(handleNext).not.toHaveBeenCalled();

    // 2. Tapping inside a highlight <mark> does NOT trigger onTapSurface
    onTapSurface.mockClear();
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 150, clientY: 200 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    const markTarget = {
      closest: vi.fn((selector: string) =>
        selector.includes('mark') ? document.createElement('mark') : null
      ),
    };
    act(() => {
      result.current.handleTouchEnd({
        target: markTarget,
        changedTouches: [{ clientX: 150, clientY: 200 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onTapSurface).not.toHaveBeenCalled();
  });

  it('attaches non-passive listeners to containerRef and prevents native browser canvas zoom on 2-finger gestures and gesturestart', () => {
    const container = document.createElement('div');
    const containerRef = { current: container };
    const handleFontChange = vi.fn();

    const addEventListenerSpy = vi.spyOn(container, 'addEventListener');
    const removeEventListenerSpy = vi.spyOn(container, 'removeEventListener');

    const { unmount } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'scroll',
        onFontSizeChange: handleFontChange,
        containerRef,
      })
    );

    // Verify non-passive listeners were registered for touchmove and gesturestart
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'touchmove',
      expect.any(Function),
      { passive: false }
    );
    expect(addEventListenerSpy).toHaveBeenCalledWith(
      'gesturestart',
      expect.any(Function),
      { passive: false }
    );

    // 1. Dispatch 1-finger touchmove: should NOT call preventDefault
    const oneFingerEvent = new Event('touchmove', { cancelable: true });
    Object.defineProperty(oneFingerEvent, 'touches', {
      value: [{ clientX: 100, clientY: 100 }],
    });
    const oneFingerPreventSpy = vi.spyOn(oneFingerEvent, 'preventDefault');
    container.dispatchEvent(oneFingerEvent);
    expect(oneFingerPreventSpy).not.toHaveBeenCalled();

    // 2. Dispatch 2-finger touchmove: MUST call preventDefault to cancel browser viewport zoom
    const twoFingerEvent = new Event('touchmove', { cancelable: true });
    Object.defineProperty(twoFingerEvent, 'touches', {
      value: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    });
    const twoFingerPreventSpy = vi.spyOn(twoFingerEvent, 'preventDefault');
    container.dispatchEvent(twoFingerEvent);
    expect(twoFingerPreventSpy).toHaveBeenCalledTimes(1);

    // 3. Dispatch gesturestart (iOS/iPadOS Safari): MUST call preventDefault
    const gestureEvent = new Event('gesturestart', { cancelable: true });
    const gesturePreventSpy = vi.spyOn(gestureEvent, 'preventDefault');
    container.dispatchEvent(gestureEvent);
    expect(gesturePreventSpy).toHaveBeenCalledTimes(1);

    // 4. On unmount, listeners must be removed cleanly
    unmount();
    expect(removeEventListenerSpy).toHaveBeenCalledWith('touchmove', expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith('gesturestart', expect.any(Function));
  });

  it('calls e.preventDefault on synthetic handleTouchMove if 2 fingers are present and event is cancelable', () => {
    const handleFontChange = vi.fn();
    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onFontSizeChange: handleFontChange,
      })
    );

    const preventDefaultSpy = vi.fn();
    act(() => {
      result.current.handleTouchMove({
        touches: [
          { clientX: 100, clientY: 100 } as React.Touch,
          { clientX: 200, clientY: 100 } as React.Touch,
        ],
        cancelable: true,
        preventDefault: preventDefaultSpy,
      } as unknown as React.TouchEvent);
    });

    expect(preventDefaultSpy).toHaveBeenCalledTimes(1);
  });

  it('supports live horizontal curl scrubbing with vertical anchorY tracking, native scroll lock, flick vs snap-back, and boundary guards', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));

    const container = document.createElement('div');
    Object.defineProperty(container, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 800, right: 400, bottom: 800 }),
    });
    const containerRef = { current: container };
    const onNextPage = vi.fn();
    const onPreviousPage = vi.fn();
    const onTapSurface = vi.fn();
    const onStart = vi.fn();
    const onMove = vi.fn();
    const onEnd = vi.fn();
    const onCancel = vi.fn();

    const { result, rerender } = renderHook(
      ({
        canTurnNext,
        canTurnPrev,
        enableInteractiveCurl,
      }: {
        canTurnNext: boolean;
        canTurnPrev: boolean;
        enableInteractiveCurl: boolean;
      }) =>
        useReaderGestures({
          fontSize: 18,
          readingMode: 'paginated',
          onNextPage,
          onPreviousPage,
          onTapSurface,
          containerRef,
          enableInteractiveCurl,
          canTurnNext,
          canTurnPrev,
          onInteractiveCurlStart: onStart,
          onInteractiveCurlMove: onMove,
          onInteractiveCurlEnd: onEnd,
          onInteractiveCurlCancel: onCancel,
        }),
      {
        initialProps: {
          canTurnNext: true,
          canTurnPrev: true,
          enableInteractiveCurl: true,
        },
      }
    );

    // Cross horizontal lock distance with horizontal dominance (dx = -24, dy = -10) -> starts curl
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 570 } as React.Touch],
      } as unknown as React.TouchEvent);
      // Small move inside deadzone does not lock curl yet
      result.current.handleTouchMove({
        touches: [{ clientX: 294, clientY: 568 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(30);
      result.current.handleTouchMove({
        touches: [{ clientX: 276, clientY: 560 } as React.Touch],
        cancelable: true,
        preventDefault: vi.fn(),
      } as unknown as React.TouchEvent);
    });
    expect(onStart).toHaveBeenCalledWith(1, expect.any(Number), 0.7);

    // Native touchmove now prevents default while horizontal curl is locked
    const nativeCurlMove = new Event('touchmove', { cancelable: true });
    Object.defineProperty(nativeCurlMove, 'touches', { value: [{ clientX: 220, clientY: 200 }] });
    const preventNative = vi.spyOn(nativeCurlMove, 'preventDefault');
    container.dispatchEvent(nativeCurlMove);
    expect(preventNative).toHaveBeenCalledTimes(1);

    // Drag further left near top edge (y=160 -> anchorY=0.2, progress >= 0.35)
    act(() => {
      vi.advanceTimersByTime(100);
      result.current.handleTouchMove({
        touches: [{ clientX: 160, clientY: 160 } as React.Touch],
        cancelable: true,
        preventDefault: vi.fn(),
      } as unknown as React.TouchEvent);
    });
    expect(onMove).toHaveBeenCalled();
    const lastMoveArgs = onMove.mock.calls[onMove.mock.calls.length - 1];
    expect(lastMoveArgs[0]).toBeGreaterThanOrEqual(0.35);
    expect(lastMoveArgs[1]).toBeCloseTo(0.2, 2);

    act(() => {
      vi.advanceTimersByTime(20);
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 155, clientY: 160 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onEnd).toHaveBeenCalledWith(
      expect.objectContaining({ commit: true, direction: 1 })
    );
    expect(onNextPage).not.toHaveBeenCalled();
    expect(onTapSurface).not.toHaveBeenCalled();

    // 2. Brisk fast flick commits even below 0.35 drag span
    onStart.mockClear();
    onEnd.mockClear();
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      vi.advanceTimersByTime(16);
      result.current.handleTouchMove({
        touches: [{ clientX: 278, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      vi.advanceTimersByTime(20);
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 235, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onEnd).toHaveBeenCalledWith(
      expect.objectContaining({ commit: true, direction: 1 })
    );

    // 3. Backward slow short pull cancels (commit: false) and handleTouchCancel aborts cleanly
    onEnd.mockClear();
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 80, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      vi.advanceTimersByTime(250);
      result.current.handleTouchMove({
        touches: [{ clientX: 110, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      vi.advanceTimersByTime(250);
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 112, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onEnd).toHaveBeenCalledWith(
      expect.objectContaining({ commit: false, direction: -1 })
    );

    // Cancel via 2-finger pinch switch & handleTouchCancel
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 80, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 120, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchCancel();
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Boundary lock: canTurnNext = false blocks leftward curl
    onStart.mockClear();
    rerender({ canTurnNext: false, canTurnPrev: true, enableInteractiveCurl: true });
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 240, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();

    // [data-prevent-swipe] target at touchstart suppresses curl entirely
    const preventTarget = {
      closest: vi.fn((sel: string) =>
        sel.includes('data-prevent-swipe') ? document.createElement('div') : null
      ),
    };
    act(() => {
      result.current.handleTouchStart({
        target: preventTarget,
        touches: [{ clientX: 100, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 180, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();

    // Vertical scroll disarms horizontal curl cleanly
    rerender({ canTurnNext: true, canTurnPrev: true, enableInteractiveCurl: true });
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 200, clientY: 300 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 202, clientY: 330 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 280, clientY: 330 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();

    // Non-3D mode skips interactive curl start completely
    rerender({ canTurnNext: true, canTurnPrev: true, enableInteractiveCurl: false });
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 200, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it('cancels an active interactive curl when DOM text selection or 2-finger pinch begins', () => {
    const onCancel = vi.fn();
    const onFontSizeChange = vi.fn();
    const container = document.createElement('div');
    Object.defineProperty(container, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 800, right: 400, bottom: 800 }),
    });

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        onFontSizeChange,
        containerRef: { current: container },
        enableInteractiveCurl: true,
        onInteractiveCurlCancel: onCancel,
      })
    );

    // Case A: 2-finger pinch cancels active 1-finger curl
    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 250, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchStart({
        touches: [
          { clientX: 150, clientY: 400 } as React.Touch,
          { clientX: 250, clientY: 400 } as React.Touch,
        ],
      } as unknown as React.TouchEvent);
    });
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Case B: Non-collapsed window text selection cancels active curl during touchmove
    onCancel.mockClear();
    const getSelectionSpy = vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      toString: () => 'highlighted passage',
    } as unknown as Selection);
    // Start cleanly first with collapsed selection
    getSelectionSpy.mockReturnValueOnce({
      isCollapsed: true,
      toString: () => '',
    } as unknown as Selection);

    act(() => {
      result.current.handleTouchStart({
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 250, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onCancel).not.toHaveBeenCalled();

    // Now simulate active text selection during subsequent touchmove
    getSelectionSpy.mockReturnValue({
      isCollapsed: false,
      toString: () => 'highlighted passage',
    } as unknown as Selection);
    act(() => {
      result.current.handleTouchMove({
        touches: [{ clientX: 200, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('allows horizontal swipe and 3D curl starting on <mark> highlights while reserving stationary taps for popovers', () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();
    const onCancel = vi.fn();
    const onTapSurface = vi.fn();
    const onTouchSwipeTriggered = vi.fn();
    const container = document.createElement('div');
    Object.defineProperty(container, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 800, right: 400, bottom: 800 }),
    });
    const markTarget = {
      closest: vi.fn((selector: string) =>
        selector.includes('mark') ? document.createElement('mark') : null
      ),
    };

    const { result } = renderHook(() =>
      useReaderGestures({
        fontSize: 18,
        readingMode: 'paginated',
        containerRef: { current: container },
        enableInteractiveCurl: true,
        canTurnNext: true,
        canTurnPrev: true,
        onTapSurface,
        onTouchSwipeTriggered,
        onInteractiveCurlStart: onStart,
        onInteractiveCurlEnd: onEnd,
        onInteractiveCurlCancel: onCancel,
      })
    );

    // 1. Horizontal drag starting on <mark> locks 3D curl and notifies onTouchSwipeTriggered
    act(() => {
      result.current.handleTouchStart({
        target: markTarget,
        touches: [{ clientX: 300, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchMove({
        touches: [{ clientX: 140, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchEnd({
        target: markTarget,
        changedTouches: [{ clientX: 130, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).toHaveBeenCalledWith(1, expect.any(Number), 0.5);
    expect(onEnd).toHaveBeenCalledWith(expect.objectContaining({ commit: true, direction: 1 }));
    expect(onTouchSwipeTriggered).toHaveBeenCalled();
    expect(onTapSurface).not.toHaveBeenCalled();

    // 2. Stationary tap on <mark> still blocks onTapSurface (even if touchEnd target lacks mark) so <mark onClick> owns the popover
    onStart.mockClear();
    onTouchSwipeTriggered.mockClear();
    act(() => {
      result.current.handleTouchStart({
        target: markTarget,
        touches: [{ clientX: 200, clientY: 400 } as React.Touch],
      } as unknown as React.TouchEvent);
      result.current.handleTouchEnd({
        changedTouches: [{ clientX: 202, clientY: 401 } as React.Touch],
      } as unknown as React.TouchEvent);
    });
    expect(onStart).not.toHaveBeenCalled();
    expect(onTouchSwipeTriggered).not.toHaveBeenCalled();
    expect(onTapSurface).not.toHaveBeenCalled();
  });
});

