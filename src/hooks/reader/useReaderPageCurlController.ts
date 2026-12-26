/**
 * @module src/hooks/reader/useReaderPageCurlController
 * @scope Focus Reader 3D page-curl transition and tactile finger-scrub state controller managing `PageRenderSnapshot` render-phase reconciliation, interactive curl velocity settlement (`framer-motion` `animate`), LRU scroll-top snapshot recording (`MAX_SCROLL_TOP_CACHE_ENTRIES = 100`), curl stage box/offset layout synchronization, and safe cancellation/unmount cleanup.
 * @invariant Keep `mainRef`, `pageScrollTopCacheRef`, and `capturedScrollRef` owned by `ReaderSurface` so pre-paint scroll restoration and curl snapshots share one source of truth; gate `hasRenderVisualsChanged` strictly to `effectiveTransition === '3d' && readingMode === 'paginated'` to avoid double-renders on spoken TTS sentences; suppress duplicate post-commit flips after interactive settlement; isolate forward underlay previews with `underlayHighlightedSentence: undefined`; and clear all pending animation controls/timers deterministically on cancel, bookmark interaction, or unmount.
 * @rationale Separating ~410 lines of 3D curl physics, snapshot diffing, and velocity settlement from `ReaderSurface` isolates animation orchestration while preserving untransformed live `<article>` geometry and 1:1 bookmark parity.
 * @adr ADR-001, ADR-018, ADR-019, ADR-089
 */

import { useState, useRef, useEffect, useLayoutEffect, useCallback, type RefObject } from 'react';
import { animate, useMotionValue, type MotionValue } from 'framer-motion';
import { formatReaderDisplayContent, type ChapterSection } from '@/lib/gutenberg-parser';
import {
  READER_PAGE_TRANSITION_CONFIG,
  resolveCurlSettleDurationSec,
} from '@/config/reader-config';
import type { ReaderPageTransition } from '@/stores/useReaderStore';
import type { ReaderAdjacentPagePreview } from '@/hooks/reader/useReaderSession';
import type { InteractiveCurlEndResult } from '@/hooks/reader/useReaderGestures';
import type { AnyAnnotation } from '@/lib/reader-annotator';

export const MAX_SCROLL_TOP_CACHE_ENTRIES = 100;

export interface PageRenderSnapshot {
  key: string;
  chapterIndex: number;
  chapterPage: number;
  pageTurnCount: number;
  chapterTitle?: string;
  contentToDisplay: string;
  annotations: AnyAnnotation[];
  highlightedSentence?: string;
  highlightedSentenceOffsetRatio?: number;
  bookmarkRow: number;
  isLoading: boolean;
  isError: boolean;
}

export interface ActivePageFlipState {
  id: number;
  source: 'triggered' | 'interactive';
  phase?: 'scrubbing' | 'settling' | 'committed';
  curlBehavior: 'outgoing-peel' | 'incoming-unfurl';
  direction: 1 | -1;
  outgoingChapterIndex: number;
  outgoingChapterTitle?: string;
  outgoingContent: string;
  outgoingScrollTop?: number;
  outgoingAnnotations?: AnyAnnotation[];
  outgoingHighlightedSentence?: string;
  outgoingHighlightedSentenceOffsetRatio?: number;
  outgoingBookmarkRow?: number;
  underlayChapterIndex?: number;
  underlayChapterTitle?: string;
  underlayContent?: string;
  underlayAnnotations?: AnyAnnotation[];
  underlayHighlightedSentence?: string;
}

export function areAnnotationRenderListsEqual(a: AnyAnnotation[], b: AnyAnnotation[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].color !== b[i].color ||
      a[i].selectedText !== b[i].selectedText ||
      a[i].note !== b[i].note
    ) {
      return false;
    }
  }
  return true;
}

export interface UseReaderPageCurlControllerOptions {
  mainRef: RefObject<HTMLElement | null>;
  pageScrollTopCacheRef: RefObject<Map<string, number>>;
  capturedScrollRef: RefObject<{ top: number; height: number }>;
  effectiveTransition: ReaderPageTransition;
  readingMode: 'paginated' | 'scroll';
  effectivePageKey: string;
  activeChapterIndex: number;
  chapterPage?: number;
  chapterTitleText?: string;
  currentPageText: string;
  contentToDisplay: string;
  hasTitleOrAuthor: boolean;
  pageTurnDirection?: 1 | -1;
  pageTurnCount?: number;
  lineStepPx: number;
  bookmarkRow: number;
  effectiveAnnotations: AnyAnnotation[];
  highlightedSentence?: string;
  highlightedSentenceOffsetRatio?: number;
  prevPagePreview?: ReaderAdjacentPagePreview | null;
  nextPagePreview?: ReaderAdjacentPagePreview | null;
  prevPageAnnotations?: AnyAnnotation[];
  nextPageAnnotations?: AnyAnnotation[];
  prevPageBookmarkRow?: number;
  isDraggingBookmark: boolean;
  hasAdjustingAnnotation: boolean;
  isLoading: boolean;
  isError: boolean;
  onNextPage?: () => void;
  onPreviousPage?: () => void;
}

export interface ReaderPageCurlControllerResult {
  activeFlip: ActivePageFlipState | null;
  isFlipping3d: boolean;
  isFlipping3dRef: RefObject<boolean>;
  curlStageBoxRef: RefObject<HTMLDivElement | null>;
  curlContentOffsetRef: RefObject<HTMLDivElement | null>;
  scrubProgress: MotionValue<number>;
  scrubAnchorY: MotionValue<number>;
  canInteractiveCurl: boolean;
  canTurnNext: boolean;
  canTurnPrev: boolean;
  clearAllActiveFlips: () => void;
  dismissFlipById: (flipId: number) => void;
  handleInteractiveCurlStart: (
    direction: 1 | -1,
    initialProgress: number,
    anchorYRatio: number
  ) => void;
  handleInteractiveCurlMove: (progress: number, anchorYRatio: number) => void;
  handleInteractiveCurlCancel: () => void;
  handleInteractiveCurlEnd: (result: InteractiveCurlEndResult) => void;
}

export function useReaderPageCurlController({
  mainRef,
  pageScrollTopCacheRef,
  capturedScrollRef,
  effectiveTransition,
  readingMode,
  effectivePageKey,
  activeChapterIndex,
  chapterPage,
  chapterTitleText,
  currentPageText,
  contentToDisplay,
  hasTitleOrAuthor,
  pageTurnDirection,
  pageTurnCount,
  lineStepPx,
  bookmarkRow,
  effectiveAnnotations,
  highlightedSentence,
  highlightedSentenceOffsetRatio,
  prevPagePreview,
  nextPagePreview,
  prevPageAnnotations,
  nextPageAnnotations,
  prevPageBookmarkRow,
  isDraggingBookmark,
  hasAdjustingAnnotation,
  isLoading,
  isError,
  onNextPage,
  onPreviousPage,
}: UseReaderPageCurlControllerOptions): ReaderPageCurlControllerResult {
  const curlStageBoxRef = useRef<HTMLDivElement>(null);
  const curlContentOffsetRef = useRef<HTMLDivElement>(null);
  const lastAppliedCurlIdRef = useRef<number | null>(null);
  const isFlipping3dRef = useRef(false);
  const scrubProgress = useMotionValue(0);
  const scrubAnchorY = useMotionValue(0.78);
  const scrubControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const scrubSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeInteractiveIdRef = useRef<number | null>(null);
  const [activeFlip, setActiveFlip] = useState<ActivePageFlipState | null>(null);

  const clearAllActiveFlips = useCallback(() => {
    if (scrubSettleTimerRef.current) {
      clearTimeout(scrubSettleTimerRef.current);
      scrubSettleTimerRef.current = null;
    }
    scrubControlsRef.current?.stop();
    scrubControlsRef.current = null;
    activeInteractiveIdRef.current = null;
    scrubProgress.set(0);
    setActiveFlip(null);
  }, [scrubProgress]);

  const dismissFlipById = useCallback((flipId: number) => {
    setActiveFlip((cur) => (cur?.id === flipId ? null : cur));
  }, []);

  useEffect(() => {
    return () => {
      if (scrubSettleTimerRef.current) {
        clearTimeout(scrubSettleTimerRef.current);
        scrubSettleTimerRef.current = null;
      }
      scrubControlsRef.current?.stop();
      scrubControlsRef.current = null;
      activeInteractiveIdRef.current = null;
    };
  }, []);

  const hasInteractivePreviewProps =
    prevPagePreview !== undefined || nextPagePreview !== undefined;
  const canInteractiveCurl =
    effectiveTransition === '3d' &&
    readingMode === 'paginated' &&
    hasInteractivePreviewProps &&
    !isDraggingBookmark &&
    !hasAdjustingAnnotation &&
    !isLoading &&
    !isError;
  const canTurnNext =
    readingMode === 'paginated' &&
    (nextPagePreview !== undefined ? Boolean(nextPagePreview) : true);
  const canTurnPrev =
    readingMode === 'paginated' &&
    (prevPagePreview !== undefined ? Boolean(prevPagePreview) : true);

  const handleInteractiveCurlStart = useCallback(
    (direction: 1 | -1, initialProgress: number, anchorYRatio: number) => {
      scrubControlsRef.current?.stop();
      scrubControlsRef.current = null;
      if (effectiveTransition !== '3d' || readingMode !== 'paginated' || !contentToDisplay) {
        return;
      }
      const targetPreview = direction === 1 ? nextPagePreview : prevPagePreview;
      if (!targetPreview) return;

      const formattedPreview = formatReaderDisplayContent(
        targetPreview.text,
        targetPreview.chapter as ChapterSection | undefined,
        targetPreview.chapterIndex,
        targetPreview.chapterPage,
        readingMode,
        hasTitleOrAuthor
      );
      const previewTitle = targetPreview.chapter?.displayTitle || targetPreview.chapter?.title;

      if (mainRef.current) {
        capturedScrollRef.current = {
          top: mainRef.current.scrollTop,
          height: mainRef.current.clientHeight,
        };
      }
      const currentScrollTop = mainRef.current?.scrollTop ?? capturedScrollRef.current.top;
      const scrollCacheKey = `${activeChapterIndex}:${chapterPage ?? 1}`;
      const scrollCache = pageScrollTopCacheRef.current;
      if (scrollCache.has(scrollCacheKey)) {
        scrollCache.delete(scrollCacheKey);
      } else if (scrollCache.size >= MAX_SCROLL_TOP_CACHE_ENTRIES) {
        const oldestKey = scrollCache.keys().next().value;
        if (oldestKey !== undefined) {
          scrollCache.delete(oldestKey);
        }
      }
      scrollCache.set(scrollCacheKey, currentScrollTop);
      const viewportHeight =
        mainRef.current?.clientHeight ||
        capturedScrollRef.current.height ||
        (typeof window !== 'undefined' ? window.innerHeight : 800);
      const cachedIncomingScrollTop =
        direction === -1
          ? pageScrollTopCacheRef.current.get(
              `${targetPreview.chapterIndex}:${targetPreview.chapterPage}`
            )
          : undefined;
      const estimatedIncomingBookmarkScrollTop =
        direction === -1 && prevPageBookmarkRow && prevPageBookmarkRow > 0
          ? Math.max(
              0,
              Math.round((prevPageBookmarkRow + 0.5) * lineStepPx + 144 - viewportHeight / 2)
            )
          : 0;
      const resolvedIncomingScrollTop =
        cachedIncomingScrollTop !== undefined
          ? cachedIncomingScrollTop
          : estimatedIncomingBookmarkScrollTop;
      scrubProgress.set(initialProgress);
      scrubAnchorY.set(anchorYRatio);

      setActiveFlip((prev) => {
        const nextId = (prev?.id ?? 0) + 1;
        activeInteractiveIdRef.current = nextId;
        if (direction === 1) {
          return {
            id: nextId,
            source: 'interactive',
            phase: 'scrubbing',
            curlBehavior: 'outgoing-peel',
            direction: 1,
            outgoingChapterIndex: activeChapterIndex,
            outgoingChapterTitle: chapterTitleText,
            outgoingContent: contentToDisplay,
            outgoingScrollTop: mainRef.current?.scrollTop ?? capturedScrollRef.current.top,
            outgoingAnnotations: effectiveAnnotations,
            outgoingHighlightedSentence: highlightedSentence,
            outgoingHighlightedSentenceOffsetRatio: highlightedSentenceOffsetRatio,
            outgoingBookmarkRow: bookmarkRow,
            underlayChapterIndex: targetPreview.chapterIndex,
            underlayChapterTitle: previewTitle,
            underlayContent: formattedPreview,
            underlayAnnotations: nextPageAnnotations ?? effectiveAnnotations,
            underlayHighlightedSentence: undefined,
          };
        }
        return {
          id: nextId,
          source: 'interactive',
          phase: 'scrubbing',
          curlBehavior: 'incoming-unfurl',
          direction: -1,
          outgoingChapterIndex: targetPreview.chapterIndex,
          outgoingChapterTitle: previewTitle,
          outgoingContent: formattedPreview,
          outgoingScrollTop: resolvedIncomingScrollTop,
          outgoingAnnotations: prevPageAnnotations ?? effectiveAnnotations,
          outgoingHighlightedSentence: highlightedSentence,
          outgoingHighlightedSentenceOffsetRatio: highlightedSentenceOffsetRatio,
        };
      });
    },
    [
      mainRef,
      pageScrollTopCacheRef,
      capturedScrollRef,
      effectiveTransition,
      readingMode,
      contentToDisplay,
      nextPagePreview,
      prevPagePreview,
      hasTitleOrAuthor,
      activeChapterIndex,
      chapterPage,
      chapterTitleText,
      effectiveAnnotations,
      highlightedSentence,
      highlightedSentenceOffsetRatio,
      bookmarkRow,
      nextPageAnnotations,
      prevPageAnnotations,
      prevPageBookmarkRow,
      lineStepPx,
      scrubProgress,
      scrubAnchorY,
    ]
  );

  const handleInteractiveCurlMove = useCallback(
    (progress: number, anchorYRatio: number) => {
      scrubProgress.set(progress);
      scrubAnchorY.set(anchorYRatio);
    },
    [scrubProgress, scrubAnchorY]
  );

  const handleInteractiveCurlCancel = useCallback(() => {
    if (scrubSettleTimerRef.current) {
      clearTimeout(scrubSettleTimerRef.current);
      scrubSettleTimerRef.current = null;
    }
    scrubControlsRef.current?.stop();
    scrubControlsRef.current = null;
    activeInteractiveIdRef.current = null;
    scrubProgress.set(0);
    setActiveFlip((cur) => (cur?.source === 'interactive' ? null : cur));
  }, [scrubProgress]);

  const handleInteractiveCurlEnd = useCallback(
    (result: InteractiveCurlEndResult) => {
      const currentFlipId = activeInteractiveIdRef.current;
      if (currentFlipId === null) return;

      if (scrubSettleTimerRef.current) {
        clearTimeout(scrubSettleTimerRef.current);
        scrubSettleTimerRef.current = null;
      }
      scrubControlsRef.current?.stop();
      scrubProgress.set(result.progress);
      scrubAnchorY.set(result.anchorYRatio);

      const target: 0 | 1 = result.commit ? 1 : 0;
      const speedTowardTarget = Math.max(
        0,
        result.commit ? result.directionalVelocityPxPerMs : -result.directionalVelocityPxPerMs
      );
      const durationSec = resolveCurlSettleDurationSec({
        currentProgress: result.progress,
        targetProgress: target,
        directionalVelocityPxPerMs: speedTowardTarget,
      });

      let didFinish = false;
      const finishSettle = () => {
        if (didFinish || activeInteractiveIdRef.current !== currentFlipId) return;
        didFinish = true;
        if (scrubSettleTimerRef.current) {
          clearTimeout(scrubSettleTimerRef.current);
          scrubSettleTimerRef.current = null;
        }
        scrubControlsRef.current = null;
        activeInteractiveIdRef.current = null;
        if (result.commit) {
          setActiveFlip((cur) =>
            cur && cur.id === currentFlipId ? { ...cur, phase: 'committed' } : cur
          );
          if (result.direction === 1) {
            onNextPage?.();
          } else {
            onPreviousPage?.();
          }
        } else {
          scrubProgress.set(0);
          setActiveFlip((cur) => (cur && cur.id === currentFlipId ? null : cur));
        }
      };

      setActiveFlip((cur) =>
        cur && cur.id === currentFlipId ? { ...cur, phase: 'settling' } : cur
      );
      scrubControlsRef.current = animate(scrubProgress, target, {
        duration: durationSec,
        ease: result.commit ? [0.22, 0.82, 0.3, 1] : [0.22, 1, 0.36, 1],
        onComplete: finishSettle,
      });
      scrubSettleTimerRef.current = setTimeout(() => {
        scrubControlsRef.current?.stop();
        scrubProgress.set(target);
        finishSettle();
      }, Math.round(durationSec * 1000) + 40);
    },
    [scrubProgress, scrubAnchorY, onNextPage, onPreviousPage]
  );

  const resolvedChapterPage = chapterPage ?? 1;
  const hasExternalTurnCounter = pageTurnCount !== undefined;
  const currentTurnCount = pageTurnCount ?? 0;

  const [prevSnapshot, setPrevSnapshot] = useState<PageRenderSnapshot>(() => ({
    key: effectivePageKey,
    chapterIndex: activeChapterIndex,
    chapterPage: resolvedChapterPage,
    pageTurnCount: currentTurnCount,
    chapterTitle: chapterTitleText,
    contentToDisplay,
    annotations: effectiveAnnotations,
    highlightedSentence,
    highlightedSentenceOffsetRatio,
    bookmarkRow,
    isLoading,
    isError,
  }));

  if (effectiveTransition !== '3d' && activeFlip !== null) {
    setActiveFlip(null);
  }

  const shouldTrackRenderVisuals =
    effectiveTransition === '3d' && readingMode === 'paginated';
  const hasRenderVisualsChanged =
    shouldTrackRenderVisuals &&
    (prevSnapshot.highlightedSentence !== highlightedSentence ||
      prevSnapshot.highlightedSentenceOffsetRatio !== highlightedSentenceOffsetRatio ||
      prevSnapshot.bookmarkRow !== bookmarkRow ||
      !areAnnotationRenderListsEqual(prevSnapshot.annotations, effectiveAnnotations));

  if (
    prevSnapshot.key !== effectivePageKey ||
    prevSnapshot.pageTurnCount !== currentTurnCount ||
    prevSnapshot.isLoading !== isLoading ||
    prevSnapshot.isError !== isError ||
    hasRenderVisualsChanged
  ) {
    const wasReady = !prevSnapshot.isLoading && !prevSnapshot.isError;
    const isReady = !isLoading && !isError;
    const keyChanged = prevSnapshot.key !== effectivePageKey;
    const wasCommittedInteractiveTurn = Boolean(
      keyChanged &&
        activeFlip?.source === 'interactive' &&
        activeFlip.phase === 'committed'
    );
    const shouldTriggerTurn =
      wasReady &&
      isReady &&
      keyChanged &&
      !wasCommittedInteractiveTurn &&
      readingMode === 'paginated' &&
      (!hasExternalTurnCounter || prevSnapshot.pageTurnCount !== currentTurnCount);

    if (
      shouldTriggerTurn &&
      effectiveTransition === '3d' &&
      prevSnapshot.contentToDisplay.length > 0 &&
      contentToDisplay.length > 0
    ) {
      const resolvedDirection: 1 | -1 =
        pageTurnDirection !== undefined
          ? pageTurnDirection
          : activeChapterIndex < prevSnapshot.chapterIndex ||
              (activeChapterIndex === prevSnapshot.chapterIndex &&
                resolvedChapterPage < prevSnapshot.chapterPage)
            ? -1
            : 1;
      setActiveFlip((prev) => ({
        id: (prev?.id ?? 0) + 1,
        source: 'triggered',
        curlBehavior: 'outgoing-peel',
        direction: resolvedDirection,
        outgoingChapterIndex: prevSnapshot.chapterIndex,
        outgoingChapterTitle: prevSnapshot.chapterTitle,
        outgoingContent: prevSnapshot.contentToDisplay,
        outgoingAnnotations: prevSnapshot.annotations,
        outgoingHighlightedSentence: prevSnapshot.highlightedSentence,
        outgoingHighlightedSentenceOffsetRatio: prevSnapshot.highlightedSentenceOffsetRatio,
        outgoingBookmarkRow: prevSnapshot.bookmarkRow,
      }));
    } else if (keyChanged && activeFlip !== null) {
      setActiveFlip(null);
    }

    setPrevSnapshot({
      key: effectivePageKey,
      chapterIndex: activeChapterIndex,
      chapterPage: resolvedChapterPage,
      pageTurnCount: currentTurnCount,
      chapterTitle: chapterTitleText,
      contentToDisplay,
      annotations: effectiveAnnotations,
      highlightedSentence,
      highlightedSentenceOffsetRatio,
      bookmarkRow,
      isLoading,
      isError,
    });
  }

  useEffect(() => {
    if (!activeFlip || activeFlip.source !== 'interactive') {
      scrubControlsRef.current?.stop();
      scrubControlsRef.current = null;
      activeInteractiveIdRef.current = null;
    }
    if (!activeFlip) return;
    if (activeFlip.source === 'interactive' && activeFlip.phase === 'scrubbing') {
      return;
    }
    const activeId = activeFlip.id;
    const timeoutMs =
      activeFlip.source === 'interactive' && activeFlip.phase === 'committed'
        ? 120
        : READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 140;
    const timer = setTimeout(() => {
      if (activeInteractiveIdRef.current === activeId) {
        scrubControlsRef.current?.stop();
        scrubControlsRef.current = null;
        activeInteractiveIdRef.current = null;
      }
      setActiveFlip((cur) => (cur?.id === activeId ? null : cur));
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [activeFlip]);

  useLayoutEffect(() => {
    const mainEl = mainRef.current;
    const isCurlActive = Boolean(effectiveTransition === '3d' && activeFlip);
    isFlipping3dRef.current = isCurlActive;
    if (!mainEl) return;

    if (!isCurlActive || !activeFlip) {
      lastAppliedCurlIdRef.current = null;
      capturedScrollRef.current = {
        top: mainEl.scrollTop,
        height: mainEl.clientHeight,
      };
      return;
    }

    if (lastAppliedCurlIdRef.current !== activeFlip.id) {
      lastAppliedCurlIdRef.current = activeFlip.id;
      const prevSnap = capturedScrollRef.current;
      if (curlStageBoxRef.current) {
        curlStageBoxRef.current.style.height =
          mainEl.clientHeight > 0
            ? `${mainEl.clientHeight}px`
            : prevSnap.height > 0
              ? `${prevSnap.height}px`
              : '100dvh';
      }
      if (curlContentOffsetRef.current) {
        const verticalOffset = -(activeFlip.outgoingScrollTop ?? prevSnap.top);
        curlContentOffsetRef.current.style.transform = `translateY(${verticalOffset}px)`;
      }
    }
  }, [
    mainRef,
    capturedScrollRef,
    effectiveTransition,
    activeFlip,
    currentPageText,
    activeChapterIndex,
    chapterPage,
  ]);

  const isFlipping3d = effectiveTransition === '3d' && activeFlip !== null;

  return {
    activeFlip,
    isFlipping3d,
    isFlipping3dRef,
    curlStageBoxRef,
    curlContentOffsetRef,
    scrubProgress,
    scrubAnchorY,
    canInteractiveCurl,
    canTurnNext,
    canTurnPrev,
    clearAllActiveFlips,
    dismissFlipById,
    handleInteractiveCurlStart,
    handleInteractiveCurlMove,
    handleInteractiveCurlCancel,
    handleInteractiveCurlEnd,
  };
}
