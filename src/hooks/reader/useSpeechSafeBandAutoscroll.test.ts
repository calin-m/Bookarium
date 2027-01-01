import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSpeechSafeBandAutoscroll } from './useSpeechSafeBandAutoscroll';

describe('useSpeechSafeBandAutoscroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers and tears down the lazy viewport metrics getter in useLayoutEffect', () => {
    const onRegister = vi.fn();
    const mainEl = document.createElement('main');
    const contentEl = document.createElement('div');

    const { unmount } = renderHook(() =>
      useSpeechSafeBandAutoscroll({
        mainRef: { current: mainEl },
        contentBodyRef: { current: contentEl },
        contentToDisplay: 'Sample prose.',
        getMaxBookmarkRows: () => 12,
        onRegisterViewportMetricsGetter: onRegister,
        isSpeechOpen: false,
        isLoading: false,
        readingMode: 'paginated',
        isFlipping3d: false,
        isDraggingBookmark: false,
        hasAdjustingAnnotation: false,
        prefersReducedMotion: false,
      })
    );

    expect(onRegister).toHaveBeenCalledTimes(1);
    const getter = onRegister.mock.calls[0][0] as () => {
      visibleStartOffset: number;
      maxBookmarkRows: number;
    };
    expect(getter().maxBookmarkRows).toBe(12);

    unmount();
    expect(onRegister).toHaveBeenLastCalledWith(null);
  });

  it('auto-scrolls mainEl when speech-highlight sits below the safe band and honors reduced motion', () => {
    const mainEl = document.createElement('main');
    Object.defineProperty(mainEl, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(mainEl, 'scrollHeight', { value: 1600, configurable: true });
    mainEl.scrollTop = 0;
    mainEl.getBoundingClientRect = () =>
      ({ top: 0, bottom: 600, left: 0, right: 400, width: 400, height: 600 } as DOMRect);
    const scrollTo = vi.fn();
    mainEl.scrollTo = scrollTo;

    const contentEl = document.createElement('div');
    const mark = document.createElement('mark');
    mark.setAttribute('data-testid', 'speech-highlight');
    mark.getBoundingClientRect = () =>
      ({ top: 520, bottom: 560, left: 10, right: 200, width: 190, height: 40 } as DOMRect);
    contentEl.appendChild(mark);
    mainEl.appendChild(contentEl);

    const { rerender } = renderHook(
      ({ isFlipping3d, prefersReducedMotion }) =>
        useSpeechSafeBandAutoscroll({
          mainRef: { current: mainEl },
          contentBodyRef: { current: contentEl },
          contentToDisplay: 'Sample prose.',
          getMaxBookmarkRows: () => 12,
          isSpeechOpen: true,
          highlightedSentence: 'Sample prose.',
          isLoading: false,
          readingMode: 'paginated',
          isFlipping3d,
          isDraggingBookmark: false,
          hasAdjustingAnnotation: false,
          prefersReducedMotion,
        }),
      { initialProps: { isFlipping3d: true, prefersReducedMotion: true } }
    );

    expect(scrollTo).not.toHaveBeenCalled();

    rerender({ isFlipping3d: false, prefersReducedMotion: true });
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: 'instant' })
    );
  });
});
