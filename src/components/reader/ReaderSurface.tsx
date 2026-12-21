'use client';

/**
 * @module src/components/reader/ReaderSurface
 * @scope Core Focus Reader reading viewport orchestrating theme palettes, fluid typography (`READER_FONT_FAMILY_CLASS`), plain-text (`ReaderAnnotatedProse`) and rich-archive (`EpubContentRenderer`) rendering, pre-paint scroll/bookmark restoration, safe-band Read Aloud auto-scrolling and lazy viewport-offset metrics (`onRegisterViewportMetricsGetter`), synchronous render-phase 3D curl state (`ReaderPageCurlOverlay` / `.animate-page-turn`), and cohesive delegation to `useHighlightAdjustSession`, `useRowBookmarkController`, `useReaderTextSelection`, and `ReaderSectionBanner`.
 * @invariant Keep live `<article>`, `contentBodyRef`, and `ReaderRowBookmark` completely free of CSS 3D/scale transforms (`transform: none`) across `'3d'`, `'fade'`, and `'off'` modes so `getBoundingClientRect()` and `Range.getClientRects()` layout resolution never warps bookmark rows; delegate optional `richNodes?: EpubNode[]` pages to `EpubContentRenderer` while skipping `[data-epub-nonprose="true"]` during text selection/bookmark-row geometry and coercing `'3d'` page transitions to `'fade'` on rich archive pages; record pre-flip `scrollTop` per `${activeChapterIndex}:${chapterPage}` inside a layout-scoped, LRU-bounded `pageScrollTopCacheRef` (`100` entries, purged cleanly after mount when font/layout props change) and execute paginated pre-paint `useLayoutEffect` restoration keyed by `${activeChapterIndex}:${chapterPage}:${currentPageText.length}` (cached `scrollTop` first, then `resolveTextRowSpan` bookmark centering when `bookmarkRow > 0`, then `!bookmarkText` `top: 0` reset) so Frame 1 settles without post-paint flicker or jumps; delegate both triggered clicks and finger-scrubbed tactile `'3d'` curls (`scrubProgress`, `scrubAnchorY`, velocity-scaled settlement, read-only `prevPagePreview`/`nextPagePreview` with `pageScrollTopCacheRef`-first / `prevPageBookmarkRow`-fallback `incoming-unfurl` offsets, `outgoingBookmarkRow` preview badges, `underlayHighlightedSentence: undefined` isolation on forward underlays, and annotated snapshot/underlay previews isolated under `isOverlayPreview: true` without duplicate `data-annotation-id` anchors or interactive test IDs) exclusively to a viewport-pinned `sticky` `ReaderPageCurlOverlay` preserving `outgoingScrollTop` and suppressing duplicate post-commit flips (updating `hasRenderVisualsChanged` only when `effectiveTransition === '3d' && readingMode === 'paginated'` and cleaning up nested annotation highlight timers on unmount); keep Read Aloud's active `[data-testid="speech-highlight"]` inside the safe visible band above `ReaderSpeechBar` (`useLayoutEffect` commit registration for `onRegisterViewportMetricsGetter`, `resolveFirstVisibleSourceOffset` + smooth auto-scroll guarded by `!isFlipping3d && !isDraggingBookmark && !targetAnnotationId && !adjustingAnnotation && mainEl.clientHeight > 0 && markRect.height > 0` while honoring `usePrefersReducedMotion`); allow horizontal drag/curl initiation over `<mark>` highlights while suppressing trailing swipe clicks (`lastTouchSwipeAtRef`) so tap-and-release still opens annotation popovers; cancel active curls immediately when bookmark interaction, pinch, selection, or `touchcancel` occurs; downgrade `'3d'` to `'fade'` in continuous `'scroll'` mode; and honor OS `prefers-reduced-motion: reduce` to `'off'`.
 * @rationale Keeping interactive prose and margin geometry untransformed gives `3D Flip` 1:1 bookmark layout parity with `Fade` and `Off`, pre-paint `useLayoutEffect` scroll positioning prevents visual jumps during page turns and backward bookmark restores, gating visual-change re-renders to 3D paginated mode avoids double-renders on every spoken TTS sentence, and purging layout-reflow scroll caches prevents stale pixel offsets after typography changes.
 * @adr ADR-001, ADR-018, ADR-019, ADR-068, ADR-080, ADR-089
 */

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from 'react';
import Link from 'next/link';
import { animate, motion, AnimatePresence, useMotionValue } from 'framer-motion';
import { BookOpen, ChevronDown, ZoomIn } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { motionTokens } from '@/components/motion/motion-config';
import { usePrefersReducedMotion } from '@/hooks/usePerformanceTier';
import type {
  ReaderTheme,
  ReaderFontFamily,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import {
  formatReaderDisplayContent,
  type ChapterSection,
} from '@/lib/gutenberg-parser';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import { getReaderTheme, READER_FONT_FAMILY_CLASS } from '@/config/reader-themes';
import {
  READER_FONT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
  resolveCurlSettleDurationSec,
} from '@/config/reader-config';
import {
  useReaderGestures,
  type InteractiveCurlEndResult,
} from '@/hooks/reader/useReaderGestures';
import { useHighlightAdjustSession } from '@/hooks/reader/useHighlightAdjustSession';
import { useRowBookmarkController } from '@/hooks/reader/useRowBookmarkController';
import { useReaderTextSelection } from '@/hooks/reader/useReaderTextSelection';
import type { ReaderAdjacentPagePreview } from '@/hooks/reader/useReaderSession';
import type { AnyAnnotation } from '@/lib/reader-annotator';
import { resolveFirstVisibleSourceOffset } from '@/lib/reader-bookmark-geometry';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';
import type { BookContentFormat } from '@/types/book.types';
import type { EpubNode } from '@/lib/epub/epub-reader';
import { ReaderErrorView } from './ReaderErrorView';
import { EpubContentRenderer } from './EpubContentRenderer';
import {
  ReaderLoadingView,
  type ReaderCollectionHubLink,
  type ReaderPrimaryAuthorLink,
  type ReaderPrimaryGenreLink,
  type ReaderRelatedBookLink,
  type ReaderSsrTranslationItem,
} from './ReaderLoadingView';
import { ReaderRowBookmark } from './ReaderRowBookmark';
import { ReaderPageCurlOverlay } from './ReaderPageCurlOverlay';
import { ReaderHighlightAdjustOverlay } from './ReaderHighlightAdjustOverlay';
import { ReaderAnnotatedProse, ReaderSectionBanner } from './ReaderAnnotatedProse';

const MAX_SCROLL_TOP_CACHE_ENTRIES = 100;

interface PageRenderSnapshot {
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

interface ActivePageFlipState {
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

function areAnnotationRenderListsEqual(a: AnyAnnotation[], b: AnyAnnotation[]): boolean {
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

export interface ReaderSurfaceProps {
  theme: ReaderTheme;
  brightness?: number;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  columnWidth: 'narrow' | 'normal' | 'wide';
  readingMode: 'paginated' | 'scroll';
  pageTransition?: ReaderPageTransition;
  pageTurnDirection?: 1 | -1;
  pageTurnCount?: number;
  chapter?: ChapterSection;
  currentPageText: string;
  prevPagePreview?: ReaderAdjacentPagePreview | null;
  nextPagePreview?: ReaderAdjacentPagePreview | null;
  prevPageAnnotations?: AnyAnnotation[];
  nextPageAnnotations?: AnyAnnotation[];
  prevPageBookmarkRow?: number;
  chapterPage?: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  onBookmarkRowChange?: (
    row: number,
    bookmarkText?: string,
    options?: { isLayoutSync?: boolean }
  ) => void;
  activeChapterIndex: number;
  totalChapters: number;
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  onRetry?: () => void;
  bookTitle?: string;
  bookAuthor?: string;
  bookId?: number;
  contentFormat?: BookContentFormat;
  richPageNodes?: EpubNode[];
  suppressChapterBanner?: boolean;
  bookSubjects?: string[];
  openingHook?: string;
  primaryGenreHub?: ReaderPrimaryGenreLink | null;
  primaryAuthorHub?: ReaderPrimaryAuthorLink | null;
  collectionLinks?: ReaderCollectionHubLink[];
  ssrTranslations?: ReaderSsrTranslationItem[];
  relatedBooks?: ReaderRelatedBookLink[];
  onPreviousPage?: () => void;
  onNextPage?: () => void;
  onFontSizeChange?: (size: number) => void;
  onTapSurface?: () => void;
  isSpeechOpen?: boolean;
  highlightedSentence?: string;
  highlightedSentenceOffsetRatio?: number;
  onRegisterViewportMetricsGetter?: (
    getter: (() => { visibleStartOffset: number; maxBookmarkRows: number }) | null
  ) => void;
  annotations?: AnyAnnotation[];
  targetAnnotationId?: string | null;
  bookmarkJumpNonce?: number;
  onSelectAnnotation?: (
    annotation: AnyAnnotation,
    position?: { top: number; left: number },
    overlappingFellow?: FellowAnnotation
  ) => void;
  onTextSelected?: (selection: { text: string; position: { top: number; left: number; bottom?: number } }) => void;
  adjustingAnnotation?: Annotation | null;
  onCommitAdjustSelection?: (selectedText: string) => Promise<void> | void;
  onCancelAdjustSelection?: () => void;
}

export const ReaderSurface: React.FC<ReaderSurfaceProps> = ({
  theme,
  brightness = READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
  fontFamily,
  fontSize,
  lineHeight,
  columnWidth,
  readingMode,
  pageTransition = READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  pageTurnDirection,
  pageTurnCount,
  chapter,
  currentPageText,
  prevPagePreview,
  nextPagePreview,
  prevPageAnnotations,
  nextPageAnnotations,
  prevPageBookmarkRow,
  chapterPage,
  bookmarkRow = 0,
  bookmarkText,
  onBookmarkRowChange,
  activeChapterIndex,
  totalChapters,
  isLoading,
  isError,
  error,
  onRetry,
  bookTitle,
  bookAuthor,
  bookId,
  contentFormat,
  richPageNodes,
  suppressChapterBanner = false,
  bookSubjects,
  openingHook,
  primaryGenreHub,
  primaryAuthorHub,
  collectionLinks = [],
  ssrTranslations = [],
  relatedBooks = [],
  onPreviousPage,
  onNextPage,
  onFontSizeChange,
  onTapSurface,
  isSpeechOpen = false,
  highlightedSentence,
  highlightedSentenceOffsetRatio,
  onRegisterViewportMetricsGetter,
  annotations = [],
  targetAnnotationId,
  bookmarkJumpNonce = 0,
  onSelectAnnotation,
  onTextSelected,
  adjustingAnnotation = null,
  onCommitAdjustSelection,
  onCancelAdjustSelection,
}) => {
  const activeTheme = getReaderTheme(theme);
  const mainRef = useRef<HTMLElement>(null);
  const pageScrollTopCacheRef = useRef<Map<string, number>>(new Map());
  const layoutScrollCacheKey = `${fontSize}:${lineHeight}:${columnWidth}:${fontFamily}:${readingMode}`;
  const prevLayoutScrollCacheKeyRef = useRef<string>(layoutScrollCacheKey);
  const overlayContainerRef = useRef<HTMLDivElement>(null);
  const contentBodyRef = useRef<HTMLDivElement>(null);
  const bookmarkElRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const isRichMode = richPageNodes !== undefined;
  const effectiveTransition: ReaderPageTransition = prefersReducedMotion
    ? 'off'
    : pageTransition === '3d' && (readingMode !== 'paginated' || isRichMode)
      ? 'fade'
      : pageTransition;
  const lastAutoScrolledTargetRef = useRef<string | null>(null);
  const lastAutoScrollPageContextRef = useRef<string | null>(null);
  const hasUserInteractedWithBookmarkRef = useRef(false);
  const curlStageBoxRef = useRef<HTMLDivElement>(null);
  const curlContentOffsetRef = useRef<HTMLDivElement>(null);
  const capturedScrollRef = useRef({ top: 0, height: 0 });
  const lastAppliedCurlIdRef = useRef<number | null>(null);
  const isFlipping3dRef = useRef(false);
  const scrubProgress = useMotionValue(0);
  const scrubAnchorY = useMotionValue(0.78);
  const scrubControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const scrubSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeInteractiveIdRef = useRef<number | null>(null);
  const lastTouchSwipeAtRef = useRef<number>(0);
  const [activeFlip, setActiveFlip] = useState<ActivePageFlipState | null>(null);

  const lineStepPx = Math.max(16, fontSize * lineHeight);
  const hasTitleOrAuthor = Boolean(bookTitle || bookAuthor);
  const chapterTitleText = chapter?.displayTitle || chapter?.title;
  const rawContentToDisplay =
    readingMode === 'paginated' ? currentPageText : (chapter?.content || '');
  const contentToDisplay = useMemo(
    () =>
      isRichMode
        ? rawContentToDisplay
        : formatReaderDisplayContent(
            rawContentToDisplay,
            chapter,
            activeChapterIndex,
            chapterPage,
            readingMode,
            hasTitleOrAuthor
          ),
    [
      isRichMode,
      rawContentToDisplay,
      chapter,
      activeChapterIndex,
      chapterPage,
      readingMode,
      hasTitleOrAuthor,
    ]
  );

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

  const {
    activeDraftSpan,
    effectiveAnnotations,
    draftSelectedText,
    draftOccurrenceCount,
    hasDraftChanged,
    canExpandSentence,
    canExpandParagraph,
    isMaxLengthReached,
    startBox,
    endBox,
    containerSize,
    draggingAdjustEdge,
    handleStartDrag: handleStartAdjustDrag,
    handleStepAdjustWord,
    handleStepAdjustRow,
    handleExpandAdjustSentence,
    handleExpandAdjustParagraph,
    handleCommitAdjust,
    handleCancelAdjust,
  } = useHighlightAdjustSession({
    adjustingAnnotation,
    annotations,
    contentToDisplay,
    activeChapterIndex,
    chapterPage,
    fontSize,
    lineHeight,
    fontFamily,
    columnWidth,
    contentBodyRef,
    overlayContainerRef,
    onCommitAdjustSelection,
    onCancelAdjustSelection,
  });

  const {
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
  } = useRowBookmarkController({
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
    onBookmarkInteractionStart: clearAllActiveFlips,
    onBookmarkRowChange,
  });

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
    !adjustingAnnotation &&
    !isLoading &&
    !isError;
  const canTurnNext =
    readingMode === 'paginated' && (nextPagePreview !== undefined ? Boolean(nextPagePreview) : true);
  const canTurnPrev =
    readingMode === 'paginated' && (prevPagePreview !== undefined ? Boolean(prevPagePreview) : true);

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
        targetPreview.chapter,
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

  const handleTouchSwipeTriggered = useCallback(() => {
    lastTouchSwipeAtRef.current = Date.now();
  }, []);

  const { zoomFeedback, handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel } =
    useReaderGestures({
      fontSize,
      readingMode,
      onFontSizeChange,
      onNextPage,
      onPreviousPage,
      onTapSurface,
      onTouchSwipeTriggered: handleTouchSwipeTriggered,
      containerRef: mainRef,
      enableInteractiveCurl: canInteractiveCurl,
      canTurnNext,
      canTurnPrev,
      onInteractiveCurlStart: handleInteractiveCurlStart,
      onInteractiveCurlMove: handleInteractiveCurlMove,
      onInteractiveCurlEnd: handleInteractiveCurlEnd,
      onInteractiveCurlCancel: handleInteractiveCurlCancel,
    });

  // Pre-paint paginated scroll-to-top on page/chapter turn, or synchronous bookmark centering on resume
  useLayoutEffect(() => {
    if (prevLayoutScrollCacheKeyRef.current !== layoutScrollCacheKey) {
      prevLayoutScrollCacheKeyRef.current = layoutScrollCacheKey;
      pageScrollTopCacheRef.current.clear();
      lastAutoScrolledTargetRef.current = null;
    }

    const pageContextKey = `${activeChapterIndex}:${chapterPage ?? 1}:${currentPageText.length}`;
    if (lastAutoScrollPageContextRef.current !== pageContextKey) {
      lastAutoScrollPageContextRef.current = pageContextKey;
      lastAutoScrolledTargetRef.current = null;
      hasUserInteractedWithBookmarkRef.current = false;
    }

    if (readingMode === 'paginated' && mainRef.current && !targetAnnotationId && !isDraggingBookmark) {
      const currentScrollKey = `${activeChapterIndex}:${chapterPage ?? 1}`;
      const cachedScrollTop = pageScrollTopCacheRef.current.get(currentScrollKey);
      const behavior: ScrollBehavior =
        effectiveTransition === '3d' || prefersReducedMotion
          ? 'instant'
          : resolveAccessibleScrollBehavior('smooth');
      if (cachedScrollTop !== undefined && lastAutoScrolledTargetRef.current === null) {
        lastAutoScrolledTargetRef.current = `${currentScrollKey}:cached`;
        mainRef.current.scrollTo({
          top: cachedScrollTop,
          behavior: 'instant',
        });
        capturedScrollRef.current = {
          top: cachedScrollTop,
          height: mainRef.current.clientHeight,
        };
      } else if (bookmarkRow > 0) {
        if (hasUserInteractedWithBookmarkRef.current) return;
        let spanToCenter: { startRow: number; endRow: number } | undefined;
        if (activeSpan) {
          spanToCenter = {
            startRow: activeSpan.startRow,
            endRow: Math.max(activeSpan.startRow, activeSpan.endRow),
          };
        } else if (bookmarkText) {
          spanToCenter = resolveTextRowSpan(bookmarkText, bookmarkRow) ?? undefined;
          if (!spanToCenter && !attemptedBookmarkLayout) {
            return;
          }
        }
        const targetKey = `${activeChapterIndex}:${chapterPage ?? 1}:bookmark`;
        if (lastAutoScrolledTargetRef.current !== targetKey) {
          if (centerViewportOnBookmark(behavior, spanToCenter)) {
            lastAutoScrolledTargetRef.current = targetKey;
            capturedScrollRef.current = {
              top: mainRef.current.scrollTop,
              height: mainRef.current.clientHeight,
            };
          }
        }
      } else if (!bookmarkText) {
        const resetKey = `${activeChapterIndex}:${chapterPage ?? 1}:top`;
        if (lastAutoScrolledTargetRef.current !== resetKey) {
          lastAutoScrolledTargetRef.current = resetKey;
          mainRef.current.scrollTo({
            top: 0,
            behavior,
          });
          capturedScrollRef.current = {
            top: mainRef.current.scrollTop,
            height: mainRef.current.clientHeight,
          };
        }
      }
    }
  }, [
    currentPageText,
    activeChapterIndex,
    chapterPage,
    readingMode,
    effectiveTransition,
    prefersReducedMotion,
    targetAnnotationId,
    layoutScrollCacheKey,
    bookmarkRow,
    bookmarkText,
    activeSpan,
    attemptedBookmarkLayout,
    isDraggingBookmark,
    resolveTextRowSpan,
    centerViewportOnBookmark,
  ]);

  // Center and visually accent the targeted highlighted passage
  useEffect(() => {
    if (!targetAnnotationId || isLoading) return;
    let clearTimer: ReturnType<typeof setTimeout> | null = null;

    const timer = setTimeout(() => {
      try {
        const escapedId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(targetAnnotationId)
            : targetAnnotationId.replace(/["\\\]\[]/g, '\\$&');
        const targetEl = mainRef.current?.querySelector<HTMLElement>(
          `[data-annotation-id="${escapedId}"]`
        );
        if (targetEl) {
          targetEl.scrollIntoView({
            behavior: resolveAccessibleScrollBehavior('smooth'),
            block: 'center',
          });
          targetEl.classList.add('ring-2', 'ring-primary', 'ring-offset-2', 'animate-pulse', 'motion-reduce:animate-none');
          clearTimer = setTimeout(() => {
            targetEl.classList.remove('ring-2', 'ring-primary', 'ring-offset-2', 'animate-pulse', 'motion-reduce:animate-none');
          }, 2500);
        }
      } catch {
        // Ignore malformed annotation query parameters cleanly
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      if (clearTimer !== null) {
        clearTimeout(clearTimer);
      }
    };
  }, [targetAnnotationId, currentPageText, activeChapterIndex, isLoading, readingMode]);

  const { handleSelection } = useReaderTextSelection({
    containerRef: mainRef,
    enabled: !adjustingAnnotation,
    onTextSelected,
  });

  const fontClass = READER_FONT_FAMILY_CLASS[fontFamily] ?? 'font-sans';

  const widthClass =
    columnWidth === 'narrow'
      ? 'max-w-xl'
      : columnWidth === 'wide'
      ? 'max-w-5xl'
      : 'max-w-3xl';

  const effectivePageKey =
    readingMode === 'paginated'
      ? `p-${activeChapterIndex}-${chapterPage ?? (contentToDisplay?.slice(0, 30) || '0')}`
      : `s-${activeChapterIndex}`;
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
  }, [effectiveTransition, activeFlip, currentPageText, activeChapterIndex, chapterPage]);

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
  }, [onRegisterViewportMetricsGetter, contentToDisplay, getMaxBookmarkRows]);

  const isFlipping3d = effectiveTransition === '3d' && activeFlip !== null;

  // Keep the active Read Aloud sentence highlight visible inside the safe band above ReaderSpeechBar
  useEffect(() => {
    if (
      !isSpeechOpen ||
      !highlightedSentence ||
      isLoading ||
      isFlipping3d ||
      isDraggingBookmark ||
      targetAnnotationId ||
      adjustingAnnotation
    ) {
      return;
    }

    const mainEl = mainRef.current;
    const contentEl = contentBodyRef.current;
    if (!mainEl || !contentEl || typeof mainEl.scrollTo !== 'function') return;

    const speechMark = contentEl.querySelector<HTMLElement>('[data-testid="speech-highlight"]');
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
    isSpeechOpen,
    highlightedSentence,
    highlightedSentenceOffsetRatio,
    isLoading,
    readingMode,
    isFlipping3d,
    isDraggingBookmark,
    targetAnnotationId,
    adjustingAnnotation,
    prefersReducedMotion,
  ]);

  if (contentFormat === 'none') {
    return (
      <ReaderErrorView
        activeTheme={activeTheme}
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        bookId={bookId}
        contentFormat={contentFormat}
      />
    );
  }

  if (isLoading) {
    return (
      <ReaderLoadingView
        activeTheme={activeTheme}
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        subjects={bookSubjects}
        openingHook={openingHook}
        primaryGenreHub={primaryGenreHub}
        primaryAuthorHub={primaryAuthorHub}
        collectionLinks={collectionLinks}
        translations={ssrTranslations}
        relatedBooks={relatedBooks}
      />
    );
  }

  if (isError) {
    return (
      <ReaderErrorView
        activeTheme={activeTheme}
        onRetry={onRetry}
        error={error}
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        bookId={bookId}
        contentFormat={contentFormat}
      />
    );
  }

  const articlePaddingClass = `px-5 sm:px-14 md:px-16 pt-[calc(7.5rem+env(safe-area-inset-top,0px))] sm:pt-[calc(9rem+env(safe-area-inset-top,0px))] ${
    isSpeechOpen || highlightedSentence
      ? 'pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(12.5rem+env(safe-area-inset-bottom,0px))]'
      : 'pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] lg:pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]'
  }`;

  const articleTransitionClass = effectiveTransition === 'fade' ? 'animate-page-turn' : '';

  const articleKey =
    effectiveTransition === 'off'
      ? readingMode === 'paginated'
        ? 'reader-static-paginated'
        : 'reader-static-scroll'
      : effectivePageKey;

  return (
    <main
      ref={mainRef}
      data-brightness={brightness}
      className={`relative flex-1 h-full w-full overflow-x-clip overflow-y-scroll overscroll-y-contain transition-colors duration-theme select-text touch-pan-y ${activeTheme.surface} ${activeTheme.scrollbarClass}`}
      role="main"
      onScroll={(e) => {
        if (!isFlipping3dRef.current) {
          capturedScrollRef.current = {
            top: e.currentTarget.scrollTop,
            height: e.currentTarget.clientHeight,
          };
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={(e) => {
        handleTouchEnd(e);
        handleSelection();
      }}
      onTouchCancel={handleTouchCancel}
      style={{
        fontSize: `${fontSize}px`,
        lineHeight: `${lineHeight}`,
        ...(brightness < 100 ? { filter: `brightness(${brightness / 100})` } : {}),
      }}
    >
      {/* Floating Font Size Zoom HUD Pill */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
        <AnimatePresence>
          {zoomFeedback?.visible && (
            <motion.div
              key="font-zoom-hud"
              data-testid="font-zoom-hud"
              initial={{ opacity: 0, scale: 0.94, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -4 }}
              transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
              className="px-4 py-2 rounded-full bg-stone-900/90 text-white dark:bg-stone-100/95 dark:text-stone-900 shadow-2xl border border-white/20 font-mono text-xs font-bold flex items-center gap-2 pointer-events-none"
            >
              <ZoomIn className="w-3.5 h-3.5 text-primary-400 dark:text-primary-600" />
              <span>Font Size: {zoomFeedback.size}px</span>
              {zoomFeedback.size === READER_FONT_CONFIG.MIN_SIZE && (
                <span className="text-[10px] text-amber-400 font-bold uppercase">(Min)</span>
              )}
              {zoomFeedback.size === READER_FONT_CONFIG.MAX_SIZE && (
                <span className="text-[10px] text-amber-400 font-bold uppercase">(Max)</span>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {isFlipping3d && activeFlip && (
        <div className="sticky top-0 inset-x-0 h-0 z-20 pointer-events-none overflow-visible">
          <div
            ref={curlStageBoxRef}
            className={`relative mx-auto w-full ${widthClass}`}
            style={{ height: '100dvh' }}
          >
            <ReaderPageCurlOverlay
              key={`curl-${activeFlip.id}`}
              direction={activeFlip.direction}
              curlBehavior={activeFlip.curlBehavior}
              externalProgress={activeFlip.source === 'interactive' ? scrubProgress : undefined}
              externalAnchorY={activeFlip.source === 'interactive' ? scrubAnchorY : undefined}
              theme={theme}
              fontFamily={fontFamily}
              fontSize={fontSize}
              lineHeight={lineHeight}
              brightness={brightness}
              surfaceClassName={activeTheme.surface}
              outgoingScrollTop={activeFlip.outgoingScrollTop}
              outgoingBookmarkRow={
                activeFlip.curlBehavior === 'outgoing-peel'
                  ? (activeFlip.outgoingBookmarkRow ?? 0)
                  : (prevPageBookmarkRow ?? 0)
              }
              contentOffsetRef={curlContentOffsetRef}
              articlePaddingClass={articlePaddingClass}
              columnWidthClass={widthClass}
              variant="reader"
              underlayContent={
                activeFlip.underlayContent !== undefined ? (
                  <>
                    <ReaderSectionBanner
                      sectionIndex={activeFlip.underlayChapterIndex ?? activeChapterIndex}
                      sectionTitle={activeFlip.underlayChapterTitle}
                      totalChapters={totalChapters}
                      bookTitle={bookTitle}
                      bookAuthor={bookAuthor}
                      borderClassName={activeTheme.border}
                    />
                    <div className="relative z-10 space-y-6 whitespace-pre-wrap text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]">
                      <ReaderAnnotatedProse
                        text={activeFlip.underlayContent}
                        annotations={activeFlip.underlayAnnotations ?? []}
                        highlightedSentence={activeFlip.underlayHighlightedSentence}
                        theme={theme}
                        isOverlayPreview={true}
                      />
                    </div>
                  </>
                ) : undefined
              }
              onComplete={() =>
                setActiveFlip((cur) => (cur?.id === activeFlip.id ? null : cur))
              }
            >
              <ReaderSectionBanner
                sectionIndex={activeFlip.outgoingChapterIndex}
                sectionTitle={activeFlip.outgoingChapterTitle}
                totalChapters={totalChapters}
                bookTitle={bookTitle}
                bookAuthor={bookAuthor}
                borderClassName={activeTheme.border}
              />
              <div className="relative z-10 space-y-6 whitespace-pre-wrap text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]">
                <ReaderAnnotatedProse
                  text={activeFlip.outgoingContent}
                  annotations={activeFlip.outgoingAnnotations ?? []}
                  highlightedSentence={activeFlip.outgoingHighlightedSentence}
                  highlightedSentenceOffsetRatio={activeFlip.outgoingHighlightedSentenceOffsetRatio}
                  theme={theme}
                  isOverlayPreview={true}
                />
              </div>
            </ReaderPageCurlOverlay>
          </div>
        </div>
      )}
      <article
        key={articleKey}
        data-page-transition={effectiveTransition}
        data-flip-direction={
          isFlipping3d ? (activeFlip?.direction === -1 ? 'backward' : 'forward') : undefined
        }
        onMouseUp={handleSelection}
        className={`mx-auto ${articlePaddingClass} select-text ${widthClass} ${fontClass} ${articleTransitionClass}`.trim()}
        style={{
          fontSize: `${fontSize}px`,
          lineHeight: `${lineHeight}`,
        }}
      >
        {/* Archival Opening Frontispiece (Section 1 / Chapter Banner) */}
        {!suppressChapterBanner && (
          <ReaderSectionBanner
            sectionIndex={activeChapterIndex}
            sectionTitle={chapter?.displayTitle || chapter?.title}
            totalChapters={totalChapters}
            bookTitle={bookTitle}
            bookAuthor={bookAuthor}
            borderClassName={activeTheme.border}
          />
        )}

        {/* Standard Reading Body with Interactive Margin Row Bookmark & Highlight Adjust Overlay */}
        <div ref={overlayContainerRef} className="relative">
          {(contentToDisplay || (isRichMode && richPageNodes && richPageNodes.length > 0)) && (
            <ReaderRowBookmark
              bookmarkElRef={bookmarkElRef}
              effectiveStartRow={effectiveStartRow}
              effectiveEndRow={effectiveEndRow}
              bookmarkSpanRows={bookmarkSpanRows}
              estimatedMaxBookmarkRows={estimatedMaxBookmarkRows}
              lineStepPx={lineStepPx}
              isBookmarkActive={isBookmarkActive}
              isDraggingBookmark={isDraggingBookmark}
              getMaxBookmarkRows={getMaxBookmarkRows}
              computeRowFromClientY={computeRowFromClientY}
              onStartDrag={handleStartBookmarkDrag}
              onEmitRowChange={emitUserBookmarkRowChange}
            />
          )}

            {adjustingAnnotation && activeDraftSpan && contentToDisplay && (
              <ReaderHighlightAdjustOverlay
                annotation={adjustingAnnotation}
                draftStart={activeDraftSpan.start}
                draftEnd={activeDraftSpan.end}
                totalTextLength={contentToDisplay.length}
                draftText={draftSelectedText}
                occurrenceCount={draftOccurrenceCount}
                hasChanged={hasDraftChanged}
                canExpandSentence={canExpandSentence}
                canExpandParagraph={canExpandParagraph}
                isMaxLengthReached={isMaxLengthReached}
                startBox={startBox}
                endBox={endBox}
                containerSize={containerSize}
                draggingEdge={draggingAdjustEdge}
                theme={theme}
                onStartDrag={handleStartAdjustDrag}
                onStepWord={handleStepAdjustWord}
                onStepRow={handleStepAdjustRow}
                onExpandSentence={handleExpandAdjustSentence}
                onExpandParagraph={handleExpandAdjustParagraph}
                onSave={handleCommitAdjust}
                onCancel={handleCancelAdjust}
              />
            )}

            <div
              ref={contentBodyRef}
              data-testid="reader-content-body"
              onClickCapture={(e) => {
                if (Date.now() - lastTouchSwipeAtRef.current < 350) {
                  e.stopPropagation();
                }
              }}
              className={`relative z-10 space-y-6 select-text ${
                isRichMode ? 'whitespace-normal' : 'whitespace-pre-wrap'
              } text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]`}
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: `${lineHeight}`,
              }}
            >
              {isRichMode && richPageNodes && richPageNodes.length > 0 ? (
                <EpubContentRenderer
                  nodes={richPageNodes}
                  annotations={effectiveAnnotations}
                  highlightedSentence={highlightedSentence}
                  highlightedSentenceOffsetRatio={highlightedSentenceOffsetRatio}
                  theme={theme}
                  onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                  priorityAnnotationId={adjustingAnnotation?.id}
                />
              ) : contentToDisplay ? (
                <ReaderAnnotatedProse
                  text={contentToDisplay}
                  annotations={effectiveAnnotations}
                  highlightedSentence={highlightedSentence}
                  highlightedSentenceOffsetRatio={highlightedSentenceOffsetRatio}
                  theme={theme}
                  onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                  priorityAnnotationId={adjustingAnnotation?.id}
                />
              ) : (
                <div className={`p-8 text-center text-xs font-mono ${activeTheme.textMuted}`}>
                  <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  Empty section or end of text volume.
                </div>
              )}
            </div>
          </div>

          {(primaryAuthorHub ||
            primaryGenreHub ||
            collectionLinks.length > 0 ||
            ssrTranslations.length > 0 ||
            relatedBooks.length > 0) && (
            <details
              data-testid="about-edition-panel"
              className={`mt-10 pt-3 border-t text-xs font-sans ${activeTheme.border} ${activeTheme.textMuted}`}
            >
              <summary className="cursor-pointer select-none font-mono text-[11px] uppercase tracking-wider flex items-center justify-between py-1 hover:opacity-80 list-none">
                <span>About This Edition</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
              </summary>
              <div className="pt-3 space-y-3">
                {primaryAuthorHub && (
                  <p>
                    Author bibliography:{' '}
                    <Link
                      href={ROUTES.AUTHOR(primaryAuthorHub.slug)}
                      prefetch={false}
                      className="text-primary underline-offset-4 hover:underline font-medium"
                    >
                      All free books by {primaryAuthorHub.name} →
                    </Link>
                  </p>
                )}
                {(primaryGenreHub || collectionLinks.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {primaryGenreHub && (
                      <Link
                        href={ROUTES.GENRE(primaryGenreHub.slug)}
                        prefetch={false}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border border-primary/40 text-primary hover:bg-primary/10 transition-colors"
                      >
                        {primaryGenreHub.label}
                      </Link>
                    )}
                    {collectionLinks.map((col) => (
                      <Link
                        key={col.slug}
                        href={ROUTES.COLLECTION(col.slug)}
                        prefetch={false}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border border-border hover:border-primary/60 hover:text-primary transition-colors"
                      >
                        {col.label}
                      </Link>
                    ))}
                  </div>
                )}
                {ssrTranslations.length > 0 && (
                  <nav aria-label="Edition translations" className="space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-widest opacity-80">
                      Other Language Editions
                    </p>
                    <ul className="flex flex-wrap gap-1.5">
                      {ssrTranslations.slice(0, 6).map((ed) => (
                        <li key={ed.bookId}>
                          <Link
                            href={ROUTES.READ(ed.bookId)}
                            prefetch={false}
                            hrefLang={ed.languageCode}
                            className="inline-block px-2 py-0.5 rounded border border-border hover:border-primary/60 hover:text-primary transition-colors text-[11px]"
                          >
                            {ed.languageCode.toUpperCase()} — {ed.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </nav>
                )}
                {relatedBooks.length > 0 && (
                  <nav aria-label="Related editions" className="space-y-1">
                    <p className="text-[10px] font-mono uppercase tracking-widest opacity-80">
                      Related Free Classics
                    </p>
                    <ul className="flex flex-wrap gap-1.5">
                      {relatedBooks.map((rel) => (
                        <li key={rel.id}>
                          <Link
                            href={ROUTES.READ(rel.id)}
                            prefetch={false}
                            className="inline-block px-2 py-0.5 rounded border border-border hover:border-primary/60 hover:text-primary transition-colors text-[11px]"
                          >
                            {rel.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </nav>
                )}
              </div>
            </details>
          )}
      </article>
    </main>
  );
};

