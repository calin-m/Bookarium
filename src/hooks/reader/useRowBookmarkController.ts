'use client';

/**
 * @module src/hooks/reader/useRowBookmarkController
 * @scope Silk margin row-bookmark geometry, reflow-resilient phrase span syncing, `attachWindowDragListeners` drag tracking, viewport centering, and jump pulse animation controller extracted from `ReaderSurface.tsx`.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ReaderFontFamily, ReaderColumnWidth } from '@/stores/useReaderStore';
import { BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import {
  extractRowTextFromElement,
  resolveTextRowSpanInElement,
} from '@/lib/reader-bookmark-geometry';
import {
  attachWindowDragListeners,
  resolveAccessibleScrollBehavior,
} from '@/lib/scroll-utils';

export interface UseRowBookmarkControllerParams {
  bookmarkRow: number;
  bookmarkText?: string;
  bookmarkJumpNonce: number;
  isLoading: boolean;
  contentToDisplay: string;
  lineStepPx: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: ReaderFontFamily;
  columnWidth: ReaderColumnWidth;
  mainRef: React.RefObject<HTMLElement | null>;
  contentBodyRef: React.RefObject<HTMLDivElement | null>;
  bookmarkElRef: React.RefObject<HTMLDivElement | null>;
  hasUserInteractedWithBookmarkRef: React.MutableRefObject<boolean>;
  lastAutoScrolledTargetRef: React.MutableRefObject<string | null>;
  onBookmarkInteractionStart?: () => void;
  onBookmarkRowChange?: (
    row: number,
    bookmarkText?: string,
    options?: { isLayoutSync?: boolean }
  ) => void;
}

/**
 * Manages silk margin row-bookmark geometry, reflow-resilient phrase anchoring, window drag tracking,
 * viewport centering, and explicit bookmark jump animations for `ReaderSurface`.
 */
export function useRowBookmarkController({
  bookmarkRow,
  bookmarkText,
  bookmarkJumpNonce,
  isLoading,
  contentToDisplay,
  lineStepPx,
  fontSize,
  lineHeight,
  fontFamily,
  columnWidth,
  mainRef,
  contentBodyRef,
  bookmarkElRef,
  hasUserInteractedWithBookmarkRef,
  lastAutoScrolledTargetRef,
  onBookmarkInteractionStart,
  onBookmarkRowChange,
}: UseRowBookmarkControllerParams) {
  const [isDraggingBookmark, setIsDraggingBookmark] = useState(false);
  const [resolvedBookmarkSpan, setResolvedBookmarkSpan] = useState<{
    text: string;
    pageContent: string;
    startRow: number;
    endRow: number;
  } | null>(null);
  const [attemptedBookmarkLayout, setAttemptedBookmarkLayout] = useState<{
    text: string;
    pageContent: string;
  } | null>(null);

  const latestDragRowRef = useRef(bookmarkRow);
  const lastEmittedReflowRowRef = useRef<number | null>(null);
  const lastHandledBookmarkJumpNonceRef = useRef(bookmarkJumpNonce);

  useEffect(() => {
    latestDragRowRef.current = bookmarkRow;
    lastEmittedReflowRowRef.current = null;
  }, [bookmarkRow]);

  const estimatedMaxBookmarkRows = Math.max(10, Math.ceil((contentToDisplay?.length || 800) / 65));
  const isBookmarkActive = bookmarkRow > 0 || isDraggingBookmark;
  const activeSpan =
    !isDraggingBookmark &&
    bookmarkRow > 0 &&
    bookmarkText &&
    resolvedBookmarkSpan?.text === bookmarkText &&
    resolvedBookmarkSpan?.pageContent === contentToDisplay
      ? resolvedBookmarkSpan
      : null;
  const effectiveStartRow = activeSpan ? activeSpan.startRow : bookmarkRow;
  const effectiveEndRow = activeSpan
    ? Math.max(activeSpan.startRow, activeSpan.endRow)
    : bookmarkRow;
  const bookmarkSpanRows = Math.max(1, effectiveEndRow - effectiveStartRow + 1);

  const centerViewportOnBookmark = useCallback(
    (behavior: ScrollBehavior, spanOverride?: { startRow: number; endRow: number }): boolean => {
      const mainEl = mainRef.current;
      const bookmarkEl = bookmarkElRef.current;
      if (!mainEl || !bookmarkEl) return false;
      const startRow = spanOverride ? spanOverride.startRow : effectiveStartRow;
      const endRow = spanOverride
        ? Math.max(spanOverride.startRow, spanOverride.endRow)
        : effectiveEndRow;
      const contentEl = contentBodyRef.current;
      if (contentEl && mainEl.clientHeight > 0) {
        const mainRect = mainEl.getBoundingClientRect();
        const contentRect = contentEl.getBoundingClientRect();
        const contentOffsetTop = contentRect.top - mainRect.top + mainEl.scrollTop;
        const spanCenterOffsetPx = ((startRow + endRow + 1) / 2) * lineStepPx;
        const targetScrollTop = Math.max(
          0,
          Math.round(contentOffsetTop + spanCenterOffsetPx - mainEl.clientHeight / 2)
        );
        mainEl.scrollTo({ top: targetScrollTop, behavior });
      } else {
        bookmarkEl.scrollIntoView?.({ behavior, block: 'center' });
      }
      return true;
    },
    [effectiveStartRow, effectiveEndRow, lineStepPx, mainRef, bookmarkElRef, contentBodyRef]
  );

  const getMaxBookmarkRows = useCallback(() => {
    const el = contentBodyRef.current;
    const measuredHeight = el ? el.scrollHeight || el.getBoundingClientRect().height || 0 : 0;
    if (measuredHeight <= 0) {
      return estimatedMaxBookmarkRows;
    }
    return Math.max(0, Math.floor((measuredHeight - lineStepPx / 2) / lineStepPx));
  }, [estimatedMaxBookmarkRows, lineStepPx, contentBodyRef]);

  const computeRowFromClientY = useCallback(
    (clientY: number) => {
      const el = contentBodyRef.current;
      const rectTop = el ? el.getBoundingClientRect().top : 0;
      const relY = clientY - rectTop;
      const rawRow = Math.round((relY - lineStepPx / 2) / lineStepPx);
      return Math.min(getMaxBookmarkRows(), Math.max(0, rawRow));
    },
    [lineStepPx, getMaxBookmarkRows, contentBodyRef]
  );

  const extractRowText = useCallback(
    (targetRow: number): string | undefined =>
      extractRowTextFromElement(
        contentBodyRef.current,
        contentToDisplay,
        targetRow,
        computeRowFromClientY
      ),
    [contentToDisplay, computeRowFromClientY, contentBodyRef]
  );

  const resolveTextRowSpan = useCallback(
    (textToFind: string, fallbackRow: number): { startRow: number; endRow: number } | null =>
      resolveTextRowSpanInElement(
        contentBodyRef.current,
        contentToDisplay,
        textToFind,
        fallbackRow,
        getMaxBookmarkRows(),
        computeRowFromClientY
      ),
    [contentToDisplay, getMaxBookmarkRows, computeRowFromClientY, contentBodyRef]
  );

  const emitUserBookmarkRowChange = useCallback(
    (nextRow: number) => {
      hasUserInteractedWithBookmarkRef.current = true;
      onBookmarkInteractionStart?.();
      if (!onBookmarkRowChange) return;
      if (nextRow <= 0) {
        onBookmarkRowChange(0);
        return;
      }
      const extracted = extractRowText(nextRow);
      if (extracted) {
        setResolvedBookmarkSpan({
          text: extracted,
          pageContent: contentToDisplay,
          startRow: nextRow,
          endRow: nextRow,
        });
        onBookmarkRowChange(nextRow, extracted);
      } else {
        onBookmarkRowChange(nextRow);
      }
    },
    [
      hasUserInteractedWithBookmarkRef,
      onBookmarkInteractionStart,
      onBookmarkRowChange,
      extractRowText,
      contentToDisplay,
    ]
  );

  const handleStartBookmarkDrag = useCallback(() => {
    hasUserInteractedWithBookmarkRef.current = true;
    onBookmarkInteractionStart?.();
    setIsDraggingBookmark(true);
  }, [hasUserInteractedWithBookmarkRef, onBookmarkInteractionStart]);

  // Re-evaluate startRow..endRow when display width, columnWidth, or typography changes
  useEffect(() => {
    if (isDraggingBookmark || bookmarkRow <= 0 || !contentToDisplay) {
      return;
    }
    const el = contentBodyRef.current;
    if (!el || typeof window === 'undefined') return;

    const syncBookmarkToLayout = () => {
      if (!bookmarkText) {
        const healedText = extractRowText(bookmarkRow);
        if (healedText) {
          onBookmarkRowChange?.(bookmarkRow, healedText, { isLayoutSync: true });
        }
        return;
      }

      const span = resolveTextRowSpan(bookmarkText, bookmarkRow);
      if (!span) {
        setAttemptedBookmarkLayout((prev) =>
          prev?.text === bookmarkText && prev?.pageContent === contentToDisplay
            ? prev
            : { text: bookmarkText, pageContent: contentToDisplay }
        );
        return;
      }

      setResolvedBookmarkSpan((prev) => {
        if (
          prev &&
          prev.text === bookmarkText &&
          prev.pageContent === contentToDisplay &&
          prev.startRow === span.startRow &&
          prev.endRow === span.endRow
        ) {
          return prev;
        }
        return {
          text: bookmarkText,
          pageContent: contentToDisplay,
          startRow: span.startRow,
          endRow: span.endRow,
        };
      });

      if (span.startRow !== bookmarkRow && lastEmittedReflowRowRef.current !== span.startRow) {
        lastEmittedReflowRowRef.current = span.startRow;
        onBookmarkRowChange?.(span.startRow, bookmarkText, { isLayoutSync: true });
      }
    };

    syncBookmarkToLayout();
    const rafId = window.requestAnimationFrame(syncBookmarkToLayout);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        syncBookmarkToLayout();
      });
      observer.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [
    isDraggingBookmark,
    bookmarkRow,
    bookmarkText,
    contentToDisplay,
    fontSize,
    lineHeight,
    fontFamily,
    columnWidth,
    extractRowText,
    resolveTextRowSpan,
    onBookmarkRowChange,
    contentBodyRef,
  ]);

  useEffect(() => {
    if (!isDraggingBookmark) return;

    const updateMove = (clientY: number) => {
      const nextRow = computeRowFromClientY(clientY);
      latestDragRowRef.current = nextRow;
      onBookmarkRowChange?.(nextRow);
    };

    const handleEnd = () => {
      setIsDraggingBookmark(false);
      const finalRow = latestDragRowRef.current;
      if (finalRow > 0) {
        const extracted = extractRowText(finalRow);
        if (extracted) {
          setResolvedBookmarkSpan({
            text: extracted,
            pageContent: contentToDisplay,
            startRow: finalRow,
            endRow: finalRow,
          });
          onBookmarkRowChange?.(finalRow, extracted);
        }
      } else if (bookmarkRow === 0) {
        const extracted =
          extractRowText(1) ||
          contentToDisplay
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)[0]
            ?.slice(0, 100);
        if (extracted) {
          setResolvedBookmarkSpan({
            text: extracted,
            pageContent: contentToDisplay,
            startRow: 1,
            endRow: 1,
          });
          onBookmarkRowChange?.(1, extracted);
        } else {
          onBookmarkRowChange?.(1);
        }
      }
    };

    return attachWindowDragListeners({
      onMove: (e) => {
        updateMove('touches' in e ? e.touches[0].clientY : e.clientY);
      },
      onEnd: handleEnd,
    });
  }, [
    isDraggingBookmark,
    bookmarkRow,
    computeRowFromClientY,
    extractRowText,
    contentToDisplay,
    onBookmarkRowChange,
  ]);

  // Explicit jump-to-bookmark trigger: centers viewport (even on same-page or Scroll mode) and pulses guide line
  useEffect(() => {
    if (
      bookmarkJumpNonce <= 0 ||
      bookmarkJumpNonce === lastHandledBookmarkJumpNonceRef.current ||
      isLoading ||
      bookmarkRow <= 0
    ) {
      return;
    }

    lastHandledBookmarkJumpNonceRef.current = bookmarkJumpNonce;
    lastAutoScrolledTargetRef.current = null;
    hasUserInteractedWithBookmarkRef.current = false;

    const behavior = resolveAccessibleScrollBehavior('smooth');

    let clearPulseTimer: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      centerViewportOnBookmark(behavior);
      const guideEl = bookmarkElRef.current?.querySelector<HTMLElement>(
        '[data-testid="reader-bookmark-guide-line"]'
      );
      if (guideEl) {
        guideEl.classList.add(
          'ring-2',
          BOOKMARK_DRAWER_TOKEN.surfacePulseRingClass,
          'animate-pulse',
          'motion-reduce:animate-none'
        );
        clearPulseTimer = setTimeout(() => {
          guideEl.classList.remove(
            'ring-2',
            BOOKMARK_DRAWER_TOKEN.surfacePulseRingClass,
            'animate-pulse',
            'motion-reduce:animate-none'
          );
        }, 2500);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      if (clearPulseTimer) clearTimeout(clearPulseTimer);
    };
  }, [
    bookmarkJumpNonce,
    isLoading,
    bookmarkRow,
    centerViewportOnBookmark,
    lastAutoScrolledTargetRef,
    hasUserInteractedWithBookmarkRef,
    bookmarkElRef,
  ]);

  return {
    isDraggingBookmark,
    isBookmarkActive,
    activeSpan,
    attemptedBookmarkLayout,
    effectiveStartRow,
    effectiveEndRow,
    bookmarkSpanRows,
    estimatedMaxBookmarkRows,
    centerViewportOnBookmark,
    getMaxBookmarkRows,
    computeRowFromClientY,
    resolveTextRowSpan,
    emitUserBookmarkRowChange,
    handleStartBookmarkDrag,
  };
}
