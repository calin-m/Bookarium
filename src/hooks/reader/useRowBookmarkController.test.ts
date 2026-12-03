import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const bookmarkGeometryMocks = vi.hoisted(() => ({
  extractRowTextFromElement: vi.fn(),
  resolveTextRowSpanInElement: vi.fn(),
}));

vi.mock('@/lib/reader-bookmark-geometry', () => bookmarkGeometryMocks);

import { useRowBookmarkController } from './useRowBookmarkController';

describe('useRowBookmarkController', () => {
  let mainEl: HTMLElement;
  let contentBodyEl: HTMLDivElement;
  let bookmarkEl: HTMLDivElement;
  let guideEl: HTMLDivElement;
  let mainRef: React.RefObject<HTMLElement | null>;
  let contentBodyRef: React.RefObject<HTMLDivElement | null>;
  let bookmarkElRef: React.RefObject<HTMLDivElement | null>;
  let hasUserInteractedWithBookmarkRef: React.MutableRefObject<boolean>;
  let lastAutoScrolledTargetRef: React.MutableRefObject<string | null>;

  beforeEach(() => {
    vi.clearAllMocks();
    mainEl = document.createElement('main');
    Object.defineProperty(mainEl, 'clientHeight', { configurable: true, value: 600 });
    Object.defineProperty(mainEl, 'scrollTop', { configurable: true, value: 100 });
    mainEl.scrollTo = vi.fn();
    vi.spyOn(mainEl, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      left: 0,
      bottom: 600,
      right: 800,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    contentBodyEl = document.createElement('div');
    Object.defineProperty(contentBodyEl, 'scrollHeight', { configurable: true, value: 900 });
    vi.spyOn(contentBodyEl, 'getBoundingClientRect').mockReturnValue({
      top: 50,
      left: 0,
      bottom: 950,
      right: 800,
      width: 800,
      height: 900,
      x: 0,
      y: 50,
      toJSON: () => ({}),
    });

    bookmarkEl = document.createElement('div');
    guideEl = document.createElement('div');
    guideEl.setAttribute('data-testid', 'reader-bookmark-guide-line');
    bookmarkEl.appendChild(guideEl);

    mainEl.appendChild(contentBodyEl);
    mainEl.appendChild(bookmarkEl);
    document.body.appendChild(mainEl);

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });

    mainRef = { current: mainEl };
    contentBodyRef = { current: contentBodyEl };
    bookmarkElRef = { current: bookmarkEl };
    hasUserInteractedWithBookmarkRef = { current: false };
    lastAutoScrolledTargetRef = { current: null };
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('computes row bounds, resolves layout reflow spans, and centers viewport cleanly', () => {
    bookmarkGeometryMocks.resolveTextRowSpanInElement.mockReturnValue({ startRow: 5, endRow: 7 });
    const onBookmarkRowChange = vi.fn();

    const { result } = renderHook(() =>
      useRowBookmarkController({
        bookmarkRow: 4,
        bookmarkText: 'Call me Ishmael',
        bookmarkJumpNonce: 0,
        isLoading: false,
        contentToDisplay: 'Line 1\nCall me Ishmael\nSome years ago.',
        lineStepPx: 30,
        fontSize: 18,
        lineHeight: 1.7,
        fontFamily: 'serif',
        columnWidth: 'normal',
        mainRef,
        contentBodyRef,
        bookmarkElRef,
        hasUserInteractedWithBookmarkRef,
        lastAutoScrolledTargetRef,
        onBookmarkRowChange,
      })
    );

    expect(result.current.isBookmarkActive).toBe(true);
    expect(result.current.effectiveStartRow).toBe(5);
    expect(result.current.effectiveEndRow).toBe(7);
    expect(result.current.bookmarkSpanRows).toBe(3);
    expect(onBookmarkRowChange).toHaveBeenCalledWith(5, 'Call me Ishmael', {
      isLayoutSync: true,
    });

    // Compute row from Y inside content body (top = 50, lineStepPx = 30 -> Y=185 => relY=135 -> round((135-15)/30)=4)
    expect(result.current.computeRowFromClientY(185)).toBe(4);

    // Center viewport computes scrollTop from span center
    let didCenter = false;
    act(() => {
      didCenter = result.current.centerViewportOnBookmark('smooth');
    });
    expect(didCenter).toBe(true);
    expect(mainEl.scrollTo).toHaveBeenCalledWith({ top: 45, behavior: 'smooth' });
  });

  it('handles user drag tracking, phrase extraction on release, and bookmarkJumpNonce pulse animation', () => {
    vi.useFakeTimers();
    bookmarkGeometryMocks.extractRowTextFromElement.mockReturnValue('Dragged line phrase');
    const onBookmarkInteractionStart = vi.fn();
    const onBookmarkRowChange = vi.fn();
    hasUserInteractedWithBookmarkRef = { current: true };
    lastAutoScrolledTargetRef = { current: '0:1:4' };

    const { result, rerender } = renderHook(
      ({ bookmarkJumpNonce, bookmarkRow }) =>
        useRowBookmarkController({
          bookmarkRow,
          bookmarkText: 'Pinned phrase',
          bookmarkJumpNonce,
          isLoading: false,
          contentToDisplay: 'Paragraph one\nDragged line phrase\nEnd',
          lineStepPx: 30,
          fontSize: 18,
          lineHeight: 1.7,
          fontFamily: 'serif',
          columnWidth: 'normal',
          mainRef,
          contentBodyRef,
          bookmarkElRef,
          hasUserInteractedWithBookmarkRef,
          lastAutoScrolledTargetRef,
          onBookmarkInteractionStart,
          onBookmarkRowChange,
        }),
      { initialProps: { bookmarkJumpNonce: 0, bookmarkRow: 2 } }
    );

    // Start drag and move mouse to row 6 (top=50 + 6*30 + 15 = 245)
    act(() => {
      result.current.handleStartBookmarkDrag();
    });
    expect(result.current.isDraggingBookmark).toBe(true);
    expect(onBookmarkInteractionStart).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new MouseEvent('mousemove', { clientY: 245 }));
    });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(6);

    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup'));
    });
    expect(result.current.isDraggingBookmark).toBe(false);
    expect(onBookmarkRowChange).toHaveBeenLastCalledWith(6, 'Dragged line phrase');

    // Emit explicit row clearing (row = 0)
    act(() => {
      result.current.emitUserBookmarkRowChange(0);
    });
    expect(onBookmarkRowChange).toHaveBeenLastCalledWith(0);

    // Increment bookmarkJumpNonce -> scrolls and toggles pulse classes on guideEl
    rerender({ bookmarkJumpNonce: 1, bookmarkRow: 2 });
    expect(lastAutoScrolledTargetRef.current).toBeNull();
    expect(hasUserInteractedWithBookmarkRef.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(guideEl.classList.contains('animate-pulse')).toBe(true);

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(guideEl.classList.contains('animate-pulse')).toBe(false);
  });
});
