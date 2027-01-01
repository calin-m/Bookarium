/**
 * @module src/hooks/reader/useSpeechSafeBandAutoscroll
 * @scope Focus Reader Read Aloud viewport-metrics registration (`useLayoutEffect` commit bridge for `resolveFirstVisibleSourceOffset` and `maxBookmarkRows`) and safe-band `[top + 88, bottom - 180]` auto-scroll coordinator keeping `[data-testid="speech-highlight"]` comfortably visible above `ReaderSpeechBar`.
 * @invariant Register and tear down `onRegisterViewportMetricsGetter` synchronously at commit phase (`useLayoutEffect`), query `[data-testid="speech-highlight"]` across `mainEl` so both left and right dual-page spread leaves stay visible inside the safe band, skip auto-scrolling when `isFlipping3d`, `isDraggingBookmark`, `targetAnnotationId`, `adjustingAnnotation`, or zero-height rects apply, and honor `prefersReducedMotion` via `'instant'` scroll behavior.
 * @rationale Extracting Read Aloud viewport tracking and safe-band scroll math from `ReaderSurface` keeps scroll-geometry side effects isolated and directly unit-testable without mounting the full reading surface.
 * @adr ADR-068, ADR-089, ADR-096
 */

import { useEffect, useLayoutEffect, type RefObject } from 'react';
import { resolveFirstVisibleSourceOffset } from '@/lib/reader-bookmark-geometry';

export interface UseSpeechSafeBandAutoscrollOptions {
  mainRef: RefObject<HTMLElement | null>;
  contentBodyRef: RefObject<HTMLDivElement | null>;
  contentToDisplay: string;
  getMaxBookmarkRows: () => number;
  onRegisterViewportMetricsGetter?: (
    getter: (() => { visibleStartOffset: number; maxBookmarkRows: number }) | null
  ) => void;
  isSpeechOpen: boolean;
  highlightedSentence?: string;
  highlightedSentenceOffsetRatio?: number;
  isLoading: boolean;
  readingMode: 'paginated' | 'scroll';
  isFlipping3d: boolean;
  isDraggingBookmark: boolean;
  targetAnnotationId?: string | null;
  hasAdjustingAnnotation: boolean;
  prefersReducedMotion: boolean;
}

export function useSpeechSafeBandAutoscroll({
  mainRef,
  contentBodyRef,
  contentToDisplay,
  getMaxBookmarkRows,
  onRegisterViewportMetricsGetter,
  isSpeechOpen,
  highlightedSentence,
  highlightedSentenceOffsetRatio,
  isLoading,
  readingMode,
  isFlipping3d,
  isDraggingBookmark,
  targetAnnotationId,
  hasAdjustingAnnotation,
  prefersReducedMotion,
}: UseSpeechSafeBandAutoscrollOptions): void {
  // Register lazy scroll-viewport and row-budget getter synchronously at commit phase for Read Aloud without scroll-listener churn
  useLayoutEffect(() => {
    if (!onRegisterViewportMetricsGetter) return;
    onRegisterViewportMetricsGetter(() => ({
      visibleStartOffset: resolveFirstVisibleSourceOffset(
        mainRef.current,
        contentBodyRef.current,
        contentToDisplay
      ),
      maxBookmarkRows: getMaxBookmarkRows(),
    }));
    return () => {
      onRegisterViewportMetricsGetter(null);
    };
  }, [mainRef, contentBodyRef, onRegisterViewportMetricsGetter, contentToDisplay, getMaxBookmarkRows]);

  // Keep the active Read Aloud sentence highlight visible inside the safe band above ReaderSpeechBar
  useEffect(() => {
    if (
      !isSpeechOpen ||
      !highlightedSentence ||
      isLoading ||
      isFlipping3d ||
      isDraggingBookmark ||
      targetAnnotationId ||
      hasAdjustingAnnotation
    ) {
      return;
    }

    const mainEl = mainRef.current;
    if (!mainEl || typeof mainEl.scrollTo !== 'function') return;

    const speechMark = mainEl.querySelector<HTMLElement>('[data-testid="speech-highlight"]');
    if (!speechMark) return;

    const mainRect = mainEl.getBoundingClientRect();
    const markRect = speechMark.getBoundingClientRect();
    if (mainEl.clientHeight <= 0 || markRect.height <= 0) return;

    const safeTop = mainRect.top + 88;
    const safeBottom = Math.max(safeTop + 40, mainRect.bottom - 180);
    if (markRect.top >= safeTop && markRect.bottom <= safeBottom) {
      return;
    }

    const safeHeight = Math.max(80, safeBottom - safeTop);
    const desiredTopInViewport = safeTop + safeHeight * 0.32;
    const delta = markRect.top - desiredTopInViewport;
    const maxScrollTop = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight);
    const nextScrollTop = Math.min(maxScrollTop, Math.max(0, mainEl.scrollTop + delta));

    mainEl.scrollTo({
      top: nextScrollTop,
      behavior: prefersReducedMotion ? 'instant' : 'smooth',
    });
  }, [
    mainRef,
    contentBodyRef,
    isSpeechOpen,
    highlightedSentence,
    highlightedSentenceOffsetRatio,
    isLoading,
    readingMode,
    isFlipping3d,
    isDraggingBookmark,
    targetAnnotationId,
    hasAdjustingAnnotation,
    prefersReducedMotion,
  ]);
}
