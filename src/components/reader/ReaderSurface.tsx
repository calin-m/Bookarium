'use client';

/**
 * @module src/components/reader/ReaderSurface
 * @scope Core Focus Reader reading viewport rendering theme palettes, fluid typography, left-margin row bookmarking (`ReaderRowBookmark`), interactive highlight boundary cropping (`ReaderHighlightAdjustOverlay`), and bidirectional/tactile page-turn visuals (`ReaderPageCurlOverlay` / `.animate-page-turn`).
 * @invariant Keep live `<article>`, `contentBodyRef`, and `ReaderRowBookmark` completely free of CSS 3D/scale transforms (`transform: none`) across `'3d'`, `'fade'`, and `'off'` modes so `getBoundingClientRect()` and `Range.getClientRects()` layout resolution never warps bookmark rows; record pre-flip `scrollTop` per `${activeChapterIndex}:${chapterPage}` inside in-memory `pageScrollTopCacheRef` and execute paginated pre-paint `useLayoutEffect` restoration keyed by `${activeChapterIndex}:${chapterPage}:${currentPageText.length}` (cached `scrollTop` first, then `resolveTextRowSpan` bookmark centering when `bookmarkRow > 0`, then `!bookmarkText` `top: 0` reset) so Frame 1 settles without post-paint flicker or jumps; delegate both triggered clicks and finger-scrubbed tactile `'3d'` curls (`scrubProgress`, `scrubAnchorY`, velocity-scaled settlement, read-only `prevPagePreview`/`nextPagePreview` with `pageScrollTopCacheRef`-first / `prevPageBookmarkRow`-fallback `incoming-unfurl` offsets, `outgoingBookmarkRow` preview badges, and annotated snapshot/underlay previews isolated under `isOverlayPreview: true` without duplicate `data-annotation-id` anchors or interactive test IDs) exclusively to a viewport-pinned `sticky` `ReaderPageCurlOverlay` preserving `outgoingScrollTop` and suppressing duplicate post-commit flips; allow horizontal drag/curl initiation over `<mark>` highlights while suppressing trailing swipe clicks (`lastTouchSwipeAtRef`) so tap-and-release still opens annotation popovers; cancel active curls immediately when bookmark interaction, pinch, selection, or `touchcancel` occurs; downgrade `'3d'` to `'fade'` in continuous `'scroll'` mode; and honor OS `prefers-reduced-motion: reduce` to `'off'`.
 * @rationale Keeping interactive prose and margin geometry untransformed gives `3D Flip` 1:1 bookmark layout parity with `Fade` and `Off`, pre-paint `useLayoutEffect` scroll positioning prevents visual jumps during page turns and backward bookmark restores, and tactile finger drags peel annotated paper sheets seamlessly without shifting session/progress state until release commits.
 * @adr ADR-001, ADR-019, ADR-068, ADR-080
 */

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { animate, motion, AnimatePresence, useMotionValue } from 'framer-motion';
import { BookOpen, ZoomIn } from 'lucide-react';
import { motionTokens } from '@/components/motion/motion-config';
import type {
  ReaderTheme,
  ReaderFontFamily,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import {
  stripDuplicateLeadingChapterHeading,
  type ChapterSection,
} from '@/lib/gutenberg-parser';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import { getReaderTheme } from '@/config/reader-themes';
import {
  READER_FONT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
  resolveCurlSettleDurationSec,
} from '@/config/reader-config';
import { ANNOTATION_COLOR_CONFIG, BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import {
  useReaderGestures,
  type InteractiveCurlEndResult,
} from '@/hooks/reader/useReaderGestures';
import type { ReaderAdjacentPagePreview } from '@/hooks/reader/useReaderSession';
import {
  MIN_ADJUSTED_SELECTION_LENGTH,
  MAX_ADJUSTED_SELECTION_LENGTH,
  computeAnnotationSpans,
  resolveInitialSelectionOffsets,
  snapOffsetToWordBoundary,
  stepSelectionBoundaryByWord,
  expandSpanToSentenceBounds,
  expandSpanToParagraphBounds,
  countSpanOccurrencesInText,
  type AnyAnnotation,
} from '@/lib/reader-annotator';
import {
  collectContentTextSegments,
  buildSourceToDomOffsetMap,
  extractRowTextFromElement,
  resolveTextRowSpanInElement,
  resolveTextOffsetFromClientPoint,
  stepDomOffsetByRow,
  measureSelectionEndpointRects,
} from '@/lib/reader-bookmark-geometry';
import { ReaderErrorView } from './ReaderErrorView';
import { ReaderLoadingView } from './ReaderLoadingView';
import { ReaderRowBookmark } from './ReaderRowBookmark';
import { ReaderPageCurlOverlay } from './ReaderPageCurlOverlay';
import {
  ReaderHighlightAdjustOverlay,
  type EndpointOverlayBox,
} from './ReaderHighlightAdjustOverlay';

function subscribePrefersReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {};
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (media.addEventListener) {
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
  }
  return () => {};
}

function getPrefersReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface PageRenderSnapshot {
  key: string;
  chapterIndex: number;
  chapterPage: number;
  pageTurnCount: number;
  chapterTitle?: string;
  contentToDisplay: string;
  annotations: AnyAnnotation[];
  highlightedSentence?: string;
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

function formatReaderDisplayContent(
  rawText: string,
  sectionChapter: ChapterSection | undefined,
  sectionChapterIndex: number,
  sectionChapterPage: number | undefined,
  readingMode: 'paginated' | 'scroll',
  hasTitleOrAuthor: boolean
): string {
  const showChapterBanner = Boolean(
    sectionChapter && !(sectionChapterIndex === 0 && hasTitleOrAuthor)
  );
  const isFirstSectionPage =
    readingMode !== 'paginated' || !sectionChapterPage || sectionChapterPage === 1;
  return showChapterBanner && isFirstSectionPage
    ? stripDuplicateLeadingChapterHeading(rawText, sectionChapter)
    : rawText;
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
  bookSubjects?: string[];
  openingHook?: string;
  onPreviousPage?: () => void;
  onNextPage?: () => void;
  onFontSizeChange?: (size: number) => void;
  onTapSurface?: () => void;
  isSpeechOpen?: boolean;
  highlightedSentence?: string;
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
  bookSubjects,
  openingHook,
  onPreviousPage,
  onNextPage,
  onFontSizeChange,
  onTapSurface,
  isSpeechOpen = false,
  highlightedSentence,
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
  const overlayContainerRef = useRef<HTMLDivElement>(null);
  const contentBodyRef = useRef<HTMLDivElement>(null);
  const bookmarkElRef = useRef<HTMLDivElement>(null);
  const [draggingAdjustEdge, setDraggingAdjustEdge] = useState<'start' | 'end' | null>(null);
  const [customDraftSpan, setCustomDraftSpan] = useState<{
    key: string;
    start: number;
    end: number;
  } | null>(null);
  const [endpointLayout, setEndpointLayout] = useState<{
    key: string;
    startBox: EndpointOverlayBox | null;
    endBox: EndpointOverlayBox | null;
    containerSize: { width: number; height: number };
  } | null>(null);
  const latestDraftSpanRef = useRef<{ start: number; end: number } | null>(null);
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
  const prefersReducedMotion = useSyncExternalStore(
    subscribePrefersReducedMotion,
    getPrefersReducedMotionSnapshot,
    () => false
  );
  const effectiveTransition: ReaderPageTransition = prefersReducedMotion
    ? 'off'
    : pageTransition === '3d' && readingMode !== 'paginated'
      ? 'fade'
      : pageTransition;
  const latestDragRowRef = useRef(bookmarkRow);
  const lastEmittedReflowRowRef = useRef<number | null>(null);
  const lastAutoScrolledTargetRef = useRef<string | null>(null);
  const lastAutoScrollPageContextRef = useRef<string | null>(null);
  const hasUserInteractedWithBookmarkRef = useRef(false);
  const lastHandledBookmarkJumpNonceRef = useRef(bookmarkJumpNonce);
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

  useEffect(() => {
    latestDragRowRef.current = bookmarkRow;
    lastEmittedReflowRowRef.current = null;
  }, [bookmarkRow]);

  const lineStepPx = Math.max(16, fontSize * lineHeight);
  const hasTitleOrAuthor = Boolean(bookTitle || bookAuthor);
  const chapterTitleText = chapter?.displayTitle || chapter?.title;
  const rawContentToDisplay =
    readingMode === 'paginated' ? currentPageText : (chapter?.content || '');
  const contentToDisplay = formatReaderDisplayContent(
    rawContentToDisplay,
    chapter,
    activeChapterIndex,
    chapterPage,
    readingMode,
    hasTitleOrAuthor
  );

  const adjustSessionKey =
    adjustingAnnotation && contentToDisplay
      ? `${adjustingAnnotation.id}:${activeChapterIndex}:${chapterPage ?? 1}:${contentToDisplay.length}`
      : null;

  const initialAdjustOffsets = useMemo(() => {
    if (!adjustingAnnotation || !contentToDisplay) return null;
    return resolveInitialSelectionOffsets(contentToDisplay, adjustingAnnotation.selectedText);
  }, [adjustingAnnotation, contentToDisplay]);

  const activeDraftSpan = useMemo(() => {
    if (!adjustSessionKey) return null;
    if (customDraftSpan && customDraftSpan.key === adjustSessionKey) {
      return { start: customDraftSpan.start, end: customDraftSpan.end };
    }
    return initialAdjustOffsets
      ? { start: initialAdjustOffsets.start, end: initialAdjustOffsets.end }
      : null;
  }, [adjustSessionKey, customDraftSpan, initialAdjustOffsets]);

  useEffect(() => {
    latestDraftSpanRef.current = activeDraftSpan;
  }, [activeDraftSpan]);

  const draftSelectedText = activeDraftSpan
    ? contentToDisplay.slice(activeDraftSpan.start, activeDraftSpan.end).trim()
    : '';
  const draftOccurrenceCount = useMemo(
    () =>
      draftSelectedText
        ? countSpanOccurrencesInText(contentToDisplay, draftSelectedText)
        : 0,
    [contentToDisplay, draftSelectedText]
  );
  const hasDraftChanged = Boolean(
    adjustingAnnotation &&
      activeDraftSpan &&
      draftSelectedText.length >= MIN_ADJUSTED_SELECTION_LENGTH &&
      draftSelectedText.length <= MAX_ADJUSTED_SELECTION_LENGTH &&
      draftSelectedText !== adjustingAnnotation.selectedText.trim()
  );

  const effectiveAnnotations = useMemo(() => {
    if (
      !adjustingAnnotation ||
      !activeDraftSpan ||
      draftSelectedText.length < MIN_ADJUSTED_SELECTION_LENGTH ||
      draftSelectedText.length > MAX_ADJUSTED_SELECTION_LENGTH
    ) {
      return annotations;
    }
    return annotations.map((ann) =>
      ann.id === adjustingAnnotation.id && !('isFellow' in ann && ann.isFellow)
        ? { ...ann, selectedText: draftSelectedText }
        : ann
    );
  }, [annotations, adjustingAnnotation, activeDraftSpan, draftSelectedText]);

  const applyAdjustedSpan = useCallback(
    (nextStart: number, nextEnd: number) => {
      if (!adjustSessionKey) return;
      let s = Math.max(0, Math.min(nextStart, contentToDisplay.length));
      let e = Math.max(s, Math.min(nextEnd, contentToDisplay.length));
      while (s < e && /\s/.test(contentToDisplay[s])) s++;
      while (e > s && /\s/.test(contentToDisplay[e - 1])) e--;
      const trimmedLen = contentToDisplay.slice(s, e).trim().length;
      if (
        trimmedLen < MIN_ADJUSTED_SELECTION_LENGTH ||
        trimmedLen > MAX_ADJUSTED_SELECTION_LENGTH
      ) {
        return;
      }
      latestDraftSpanRef.current = { start: s, end: e };
      setCustomDraftSpan({ key: adjustSessionKey, start: s, end: e });
    },
    [adjustSessionKey, contentToDisplay]
  );

  const handleStepAdjustWord = useCallback(
    (edge: 'start' | 'end', direction: -1 | 1) => {
      const curSpan = latestDraftSpanRef.current;
      if (!curSpan || !contentToDisplay) return;
      const stepped = stepSelectionBoundaryByWord(
        contentToDisplay,
        curSpan.start,
        curSpan.end,
        edge,
        direction
      );
      if (stepped.start !== curSpan.start || stepped.end !== curSpan.end) {
        applyAdjustedSpan(stepped.start, stepped.end);
      }
    },
    [contentToDisplay, applyAdjustedSpan]
  );

  const handleStepAdjustRow = useCallback(
    (edge: 'start' | 'end', direction: -1 | 1) => {
      const el = contentBodyRef.current;
      const curSpan = latestDraftSpanRef.current;
      if (!el || !curSpan || !contentToDisplay) return;
      const segments = collectContentTextSegments(el);
      const { sourceToDom, domToSource, domTotalChars } = buildSourceToDomOffsetMap(
        contentToDisplay,
        segments
      );
      if (domTotalChars <= 0) return;

      const sourceAnchor =
        edge === 'start' ? curSpan.start : Math.max(curSpan.start, curSpan.end - 1);
      const currentDom = Math.min(domTotalChars - 1, Math.max(0, sourceToDom[sourceAnchor] ?? 0));
      const nextDom = stepDomOffsetByRow(el, currentDom, direction);
      if (nextDom === null) return;

      const rawSource =
        domToSource[Math.max(0, Math.min(nextDom, domToSource.length - 1))] ?? sourceAnchor;
      const snapped = snapOffsetToWordBoundary(contentToDisplay, rawSource, edge);
      if (edge === 'start' && snapped < curSpan.end) {
        applyAdjustedSpan(snapped, curSpan.end);
      } else if (edge === 'end' && snapped > curSpan.start) {
        applyAdjustedSpan(curSpan.start, snapped);
      }
    },
    [contentToDisplay, applyAdjustedSpan]
  );

  const handleExpandAdjustSentence = useCallback(() => {
    const curSpan = latestDraftSpanRef.current;
    if (!curSpan || !contentToDisplay) return;
    const expanded = expandSpanToSentenceBounds(contentToDisplay, curSpan.start, curSpan.end);
    applyAdjustedSpan(expanded.start, expanded.end);
  }, [contentToDisplay, applyAdjustedSpan]);

  const handleExpandAdjustParagraph = useCallback(() => {
    const curSpan = latestDraftSpanRef.current;
    if (!curSpan || !contentToDisplay) return;
    const expanded = expandSpanToParagraphBounds(contentToDisplay, curSpan.start, curSpan.end);
    applyAdjustedSpan(expanded.start, expanded.end);
  }, [contentToDisplay, applyAdjustedSpan]);

  const handleCommitAdjust = useCallback(() => {
    if (!hasDraftChanged || !draftSelectedText) return;
    void onCommitAdjustSelection?.(draftSelectedText);
  }, [hasDraftChanged, draftSelectedText, onCommitAdjustSelection]);

  const canExpandSentence = useMemo(() => {
    if (!activeDraftSpan || !contentToDisplay) return false;
    const next = expandSpanToSentenceBounds(
      contentToDisplay,
      activeDraftSpan.start,
      activeDraftSpan.end
    );
    return next.start < activeDraftSpan.start || next.end > activeDraftSpan.end;
  }, [activeDraftSpan, contentToDisplay]);

  const canExpandParagraph = useMemo(() => {
    if (!activeDraftSpan || !contentToDisplay) return false;
    const next = expandSpanToParagraphBounds(
      contentToDisplay,
      activeDraftSpan.start,
      activeDraftSpan.end
    );
    return next.start < activeDraftSpan.start || next.end > activeDraftSpan.end;
  }, [activeDraftSpan, contentToDisplay]);

  const isMaxLengthReached = useMemo(() => {
    if (!activeDraftSpan || !contentToDisplay) return false;
    if (draftSelectedText.length >= MAX_ADJUSTED_SELECTION_LENGTH) return true;
    const bounded = expandSpanToParagraphBounds(
      contentToDisplay,
      activeDraftSpan.start,
      activeDraftSpan.end
    );
    const unbounded = expandSpanToParagraphBounds(
      contentToDisplay,
      activeDraftSpan.start,
      activeDraftSpan.end,
      Number.MAX_SAFE_INTEGER
    );
    return unbounded.end - unbounded.start > bounded.end - bounded.start;
  }, [activeDraftSpan, contentToDisplay, draftSelectedText]);

  // Measure endpoint bounding rects for start/end crop handles & toolbar
  useEffect(() => {
    if (!adjustSessionKey || !activeDraftSpan || !contentToDisplay) return;
    const bodyEl = contentBodyRef.current;
    const containerEl = overlayContainerRef.current;
    if (!bodyEl || !containerEl || typeof window === 'undefined') return;

    const syncEndpointLayout = () => {
      const containerRect = containerEl.getBoundingClientRect();
      const containerSize = {
        width: containerRect.width || containerEl.clientWidth || 640,
        height: containerRect.height || containerEl.clientHeight || 0,
      };
      const endpoints = measureSelectionEndpointRects(
        bodyEl,
        contentToDisplay,
        activeDraftSpan.start,
        activeDraftSpan.end
      );
      const toRelativeBox = (r: DOMRect): EndpointOverlayBox => ({
        top: r.top - containerRect.top,
        left: r.left - containerRect.left,
        bottom: r.bottom - containerRect.top,
        right: r.right - containerRect.left,
        width: r.width,
        height: r.height,
      });
      setEndpointLayout({
        key: adjustSessionKey,
        startBox: endpoints ? toRelativeBox(endpoints.startRect) : null,
        endBox: endpoints ? toRelativeBox(endpoints.endRect) : null,
        containerSize,
      });
    };

    syncEndpointLayout();
    const rafId = window.requestAnimationFrame(syncEndpointLayout);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncEndpointLayout);
      observer.observe(bodyEl);
    }
    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [
    adjustSessionKey,
    activeDraftSpan,
    contentToDisplay,
    fontSize,
    lineHeight,
    fontFamily,
    columnWidth,
  ]);

  // Window drag listeners for Start/End crop handles (row-snapped vertical + word-snapped horizontal)
  useEffect(() => {
    if (!draggingAdjustEdge || !adjustSessionKey || !contentToDisplay) return;

    const updateFromClientPoint = (clientX: number, clientY: number) => {
      const bodyEl = contentBodyRef.current;
      const curSpan = latestDraftSpanRef.current;
      if (!bodyEl || !curSpan) return;

      const domOffset = resolveTextOffsetFromClientPoint(bodyEl, clientX, clientY);
      if (domOffset === null) return;

      const segments = collectContentTextSegments(bodyEl);
      const { domToSource } = buildSourceToDomOffsetMap(contentToDisplay, segments);
      const rawSourceOffset =
        domToSource[Math.max(0, Math.min(domOffset, domToSource.length - 1))] ?? 0;
      const snapped = snapOffsetToWordBoundary(
        contentToDisplay,
        rawSourceOffset,
        draggingAdjustEdge
      );

      if (draggingAdjustEdge === 'start') {
        if (snapped < curSpan.end) {
          applyAdjustedSpan(snapped, curSpan.end);
        }
      } else if (snapped > curSpan.start) {
        applyAdjustedSpan(curSpan.start, snapped);
      }
    };

    const handlePointerMove = (e: PointerEvent | MouseEvent) => {
      updateFromClientPoint(e.clientX, e.clientY);
    };
    const handleTouchMoveWindow = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        if (e.cancelable) e.preventDefault();
        updateFromClientPoint(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const handleDragEnd = () => {
      setDraggingAdjustEdge(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('touchmove', handleTouchMoveWindow, { passive: false });
    window.addEventListener('pointerup', handleDragEnd);
    window.addEventListener('pointercancel', handleDragEnd);
    window.addEventListener('mouseup', handleDragEnd);
    window.addEventListener('touchend', handleDragEnd);
    window.addEventListener('touchcancel', handleDragEnd);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('touchmove', handleTouchMoveWindow);
      window.removeEventListener('pointerup', handleDragEnd);
      window.removeEventListener('pointercancel', handleDragEnd);
      window.removeEventListener('mouseup', handleDragEnd);
      window.removeEventListener('touchend', handleDragEnd);
      window.removeEventListener('touchcancel', handleDragEnd);
    };
  }, [draggingAdjustEdge, adjustSessionKey, contentToDisplay, applyAdjustedSpan]);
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
    (
      behavior: ScrollBehavior,
      spanOverride?: { startRow: number; endRow: number }
    ): boolean => {
      const mainEl = mainRef.current;
      const bookmarkEl = bookmarkElRef.current;
      if (!mainEl || !bookmarkEl) return false;
      const startRow = spanOverride ? spanOverride.startRow : effectiveStartRow;
      const endRow = spanOverride ? Math.max(spanOverride.startRow, spanOverride.endRow) : effectiveEndRow;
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
    [effectiveStartRow, effectiveEndRow, lineStepPx]
  );

  const getMaxBookmarkRows = useCallback(() => {
    const el = contentBodyRef.current;
    const measuredHeight = el ? el.scrollHeight || el.getBoundingClientRect().height || 0 : 0;
    if (measuredHeight <= 0) {
      return estimatedMaxBookmarkRows;
    }
    return Math.max(0, Math.floor((measuredHeight - lineStepPx / 2) / lineStepPx));
  }, [estimatedMaxBookmarkRows, lineStepPx]);

  const computeRowFromClientY = useCallback(
    (clientY: number) => {
      const el = contentBodyRef.current;
      const rectTop = el ? el.getBoundingClientRect().top : 0;
      const relY = clientY - rectTop;
      const rawRow = Math.round((relY - lineStepPx / 2) / lineStepPx);
      return Math.min(getMaxBookmarkRows(), Math.max(0, rawRow));
    },
    [lineStepPx, getMaxBookmarkRows]
  );

  const extractRowText = useCallback(
    (targetRow: number): string | undefined =>
      extractRowTextFromElement(
        contentBodyRef.current,
        contentToDisplay,
        targetRow,
        computeRowFromClientY
      ),
    [contentToDisplay, computeRowFromClientY]
  );

  const resolveTextRowSpan = useCallback(
    (
      textToFind: string,
      fallbackRow: number
    ): { startRow: number; endRow: number } | null =>
      resolveTextRowSpanInElement(
        contentBodyRef.current,
        contentToDisplay,
        textToFind,
        fallbackRow,
        getMaxBookmarkRows(),
        computeRowFromClientY
      ),
    [contentToDisplay, getMaxBookmarkRows, computeRowFromClientY]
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

  const emitUserBookmarkRowChange = useCallback(
    (nextRow: number) => {
      hasUserInteractedWithBookmarkRef.current = true;
      clearAllActiveFlips();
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
    [clearAllActiveFlips, onBookmarkRowChange, extractRowText, contentToDisplay]
  );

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
  ]);

  useEffect(() => {
    if (!isDraggingBookmark) return;

    const handlePointerMove = (e: PointerEvent | MouseEvent) => {
      const nextRow = computeRowFromClientY(e.clientY);
      latestDragRowRef.current = nextRow;
      onBookmarkRowChange?.(nextRow);
    };

    const handleTouchMoveWindow = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        if (e.cancelable) e.preventDefault();
        const nextRow = computeRowFromClientY(e.touches[0].clientY);
        latestDragRowRef.current = nextRow;
        onBookmarkRowChange?.(nextRow);
      }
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

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('mousemove', handlePointerMove);
    window.addEventListener('touchmove', handleTouchMoveWindow, { passive: false });
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchend', handleEnd);
    window.addEventListener('touchcancel', handleEnd);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('touchmove', handleTouchMoveWindow);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchend', handleEnd);
      window.removeEventListener('touchcancel', handleEnd);
    };
  }, [
    isDraggingBookmark,
    bookmarkRow,
    computeRowFromClientY,
    extractRowText,
    contentToDisplay,
    onBookmarkRowChange,
  ]);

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
      pageScrollTopCacheRef.current.set(
        `${activeChapterIndex}:${chapterPage ?? 1}`,
        currentScrollTop
      );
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
            underlayChapterIndex: targetPreview.chapterIndex,
            underlayChapterTitle: previewTitle,
            underlayContent: formattedPreview,
            underlayAnnotations: nextPageAnnotations ?? effectiveAnnotations,
            underlayHighlightedSentence: highlightedSentence,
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
        effectiveTransition === '3d' ||
        prefersReducedMotion ||
        (typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches)
          ? 'instant'
          : 'smooth';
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
    bookmarkRow,
    bookmarkText,
    activeSpan,
    attemptedBookmarkLayout,
    isDraggingBookmark,
    resolveTextRowSpan,
    centerViewportOnBookmark,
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

    const behavior: ScrollBehavior =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth';

    let clearPulseTimer: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      centerViewportOnBookmark(behavior);
      const guideEl = bookmarkElRef.current?.querySelector<HTMLElement>(
        '[data-testid="reader-bookmark-guide-line"]'
      );
      if (guideEl) {
        guideEl.classList.add('ring-2', BOOKMARK_DRAWER_TOKEN.surfacePulseRingClass, 'animate-pulse');
        clearPulseTimer = setTimeout(() => {
          guideEl.classList.remove('ring-2', BOOKMARK_DRAWER_TOKEN.surfacePulseRingClass, 'animate-pulse');
        }, 2500);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      if (clearPulseTimer) clearTimeout(clearPulseTimer);
    };
  }, [bookmarkJumpNonce, isLoading, bookmarkRow, centerViewportOnBookmark]);

  // Center and visually accent the targeted highlighted passage
  useEffect(() => {
    if (!targetAnnotationId || isLoading) return;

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
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetEl.classList.add('ring-2', 'ring-primary', 'ring-offset-2', 'animate-pulse');
          const clearTimer = setTimeout(() => {
            targetEl.classList.remove('ring-2', 'ring-primary', 'ring-offset-2', 'animate-pulse');
          }, 2500);
          return () => clearTimeout(clearTimer);
        }
      } catch {
        // Ignore malformed annotation query parameters cleanly
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [targetAnnotationId, currentPageText, activeChapterIndex, isLoading, readingMode]);

  const handleSelection = useCallback(() => {
    if (typeof window === 'undefined' || !onTextSelected || adjustingAnnotation) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    let text = selection.toString().trim();
    if (text.length < 2) return;

    // Verify anchor or focus node belongs to reader surface when available
    const anchor = selection.anchorNode;
    if (anchor) {
      const targetElement = anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
      if (targetElement && !mainRef.current?.contains(targetElement)) return;
    }

    try {
      const range = selection.getRangeAt(0);
      // Strip any inline fellow username badges (@username) that may have been captured inside <mark>
      if (typeof range.cloneContents === 'function') {
        const cloned = range.cloneContents();
        const badges = cloned.querySelectorAll?.('[data-testid="fellow-highlight-badge"]');
        if (badges && badges.length > 0) {
          badges.forEach((b) => b.remove());
          const cleanedText = cloned.textContent?.trim();
          if (cleanedText && cleanedText.length >= 2) {
            text = cleanedText;
          }
        }
      }
      // Safety strip for trailing @fellow_username badge text
      text = text.replace(/@[a-zA-Z0-9_-]+$/, '').trim();
      if (text.length < 2) return;

      const clientRects =
        typeof range.getClientRects === 'function'
          ? Array.from(range.getClientRects()).filter(
              (r) => r.width > 0 && r.height > 0
            )
          : [];
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const hasMultiLineRects = clientRects.length > 1;
        const firstRect = hasMultiLineRects ? clientRects[0] : rect;
        const lastRect = hasMultiLineRects
          ? clientRects[clientRects.length - 1]
          : rect;
        onTextSelected({
          text,
          position: {
            top: hasMultiLineRects ? firstRect.top : rect.top,
            bottom: hasMultiLineRects ? lastRect.bottom : rect.bottom,
            left: hasMultiLineRects
              ? lastRect.left + lastRect.width / 2
              : rect.left + rect.width / 2,
          },
        });
      }
    } catch {
      // Non-blocking fallback
    }
  }, [onTextSelected, adjustingAnnotation]);

  // Listen to standard selectionchange event (essential for mobile & tactile touch selection handles)
  useEffect(() => {
    if (typeof window === 'undefined' || !onTextSelected) return;

    let timer: NodeJS.Timeout;
    const handleSelectionChange = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        handleSelection();
      }, 250);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [onTextSelected, handleSelection]);

  const fontClass =
    fontFamily === 'serif'
      ? 'font-serif'
      : fontFamily === 'mono'
      ? 'font-mono'
      : 'font-sans';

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
    isLoading,
    isError,
  }));

  if (effectiveTransition !== '3d' && activeFlip !== null) {
    setActiveFlip(null);
  }

  const hasRenderVisualsChanged =
    prevSnapshot.highlightedSentence !== highlightedSentence ||
    !areAnnotationRenderListsEqual(prevSnapshot.annotations, effectiveAnnotations);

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

  if (isLoading) {
    return (
      <ReaderLoadingView
        activeTheme={activeTheme}
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        subjects={bookSubjects}
        openingHook={openingHook}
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
      />
    );
  }

  const isFlipping3d = effectiveTransition === '3d' && activeFlip !== null;

  const articlePaddingClass = `px-5 sm:px-14 md:px-16 pt-[calc(7.5rem+env(safe-area-inset-top,0px))] sm:pt-[calc(9rem+env(safe-area-inset-top,0px))] ${
    isSpeechOpen || highlightedSentence
      ? 'pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))] sm:pb-[calc(12.5rem+env(safe-area-inset-bottom,0px))]'
      : 'pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] lg:pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]'
  }`;

  const renderSectionBanner = (sectionIdx: number, sectionTitle?: string) => {
    if (sectionIdx === 0 && (bookTitle || bookAuthor)) {
      return (
        <header className={`mb-12 pb-8 border-b text-center ${activeTheme.border}`}>
          <span className="inline-block text-[10px] sm:text-[11px] font-mono uppercase tracking-widest text-primary-600 dark:text-primary-400 font-bold mb-3 px-2.5 py-0.5 rounded-full border border-primary-500/30">
            Public Domain Edition • Project Gutenberg Source
          </span>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-inherit mb-3">
            {bookTitle || sectionTitle}
          </h1>
          {bookAuthor && (
            <p className="text-base sm:text-lg italic text-muted-foreground">
              by {bookAuthor}
            </p>
          )}
        </header>
      );
    }
    if (sectionTitle) {
      return (
        <header className={`mb-10 pb-6 border-b text-center ${activeTheme.border}`}>
          <span className="text-[11px] font-mono uppercase tracking-widest text-primary-600 dark:text-primary-400 font-bold block mb-2">
            Section {sectionIdx + 1} of {totalChapters}
          </span>
          <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-inherit">
            {sectionTitle}
          </h2>
        </header>
      );
    }
    return null;
  };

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
                activeFlip.direction === 1 ? bookmarkRow : (prevPageBookmarkRow ?? 0)
              }
              contentOffsetRef={curlContentOffsetRef}
              articlePaddingClass={articlePaddingClass}
              columnWidthClass={widthClass}
              variant="reader"
              underlayContent={
                activeFlip.underlayContent !== undefined ? (
                  <>
                    {renderSectionBanner(
                      activeFlip.underlayChapterIndex ?? activeChapterIndex,
                      activeFlip.underlayChapterTitle
                    )}
                    <div className="relative z-10 space-y-6 whitespace-pre-wrap text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]">
                      {renderContentWithAnnotations(
                        activeFlip.underlayContent,
                        activeFlip.underlayAnnotations ?? [],
                        activeFlip.underlayHighlightedSentence,
                        theme,
                        undefined,
                        { isOverlayPreview: true }
                      )}
                    </div>
                  </>
                ) : undefined
              }
              onComplete={() =>
                setActiveFlip((cur) => (cur?.id === activeFlip.id ? null : cur))
              }
            >
              {renderSectionBanner(activeFlip.outgoingChapterIndex, activeFlip.outgoingChapterTitle)}
              <div className="relative z-10 space-y-6 whitespace-pre-wrap text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]">
                {renderContentWithAnnotations(
                  activeFlip.outgoingContent,
                  activeFlip.outgoingAnnotations ?? [],
                  activeFlip.outgoingHighlightedSentence,
                  theme,
                  undefined,
                  { isOverlayPreview: true }
                )}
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
        {renderSectionBanner(activeChapterIndex, chapter?.displayTitle || chapter?.title)}

        {/* Standard Reading Body with Interactive Margin Row Bookmark & Highlight Adjust Overlay */}
        <div ref={overlayContainerRef} className="relative">
          {contentToDisplay && (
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
              onStartDrag={() => {
                hasUserInteractedWithBookmarkRef.current = true;
                clearAllActiveFlips();
                setIsDraggingBookmark(true);
              }}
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
                startBox={
                  endpointLayout?.key === adjustSessionKey ? endpointLayout.startBox : null
                }
                endBox={
                  endpointLayout?.key === adjustSessionKey ? endpointLayout.endBox : null
                }
                containerSize={
                  endpointLayout?.key === adjustSessionKey
                    ? endpointLayout.containerSize
                    : { width: 640, height: 0 }
                }
                draggingEdge={draggingAdjustEdge}
                theme={theme}
                onStartDrag={(edge) => setDraggingAdjustEdge(edge)}
                onStepWord={handleStepAdjustWord}
                onStepRow={handleStepAdjustRow}
                onExpandSentence={handleExpandAdjustSentence}
                onExpandParagraph={handleExpandAdjustParagraph}
                onSave={handleCommitAdjust}
                onCancel={() => {
                  setDraggingAdjustEdge(null);
                  setCustomDraftSpan(null);
                  onCancelAdjustSelection?.();
                }}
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
              className="relative z-10 space-y-6 select-text whitespace-pre-wrap text-inherit font-normal antialiased [word-break:normal] [overflow-wrap:break-word] [hyphens:none]"
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: `${lineHeight}`,
              }}
            >
              {contentToDisplay ? (
                renderContentWithAnnotations(
                  contentToDisplay,
                  effectiveAnnotations,
                  highlightedSentence,
                  theme,
                  adjustingAnnotation ? undefined : onSelectAnnotation,
                  { priorityAnnotationId: adjustingAnnotation?.id }
                )
              ) : (
                <div className={`p-8 text-center text-xs font-mono ${activeTheme.textMuted}`}>
                  <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                  Empty section or end of text volume.
                </div>
              )}
            </div>
          </div>
      </article>
    </main>
  );
};

function renderContentWithAnnotations(
  text: string,
  annotations: AnyAnnotation[],
  highlightedSentence: string | undefined,
  theme: ReaderTheme,
  onSelectAnnotation?: (
    annotation: AnyAnnotation,
    position?: { top: number; left: number },
    overlappingFellow?: FellowAnnotation
  ) => void,
  options?: {
    priorityAnnotationId?: string;
    isOverlayPreview?: boolean;
  }
): React.ReactNode {
  if (!highlightedSentence && (!annotations || annotations.length === 0)) {
    return text;
  }

  const isOverlayPreview = Boolean(options?.isOverlayPreview);
  const priorityAnnotationId = options?.priorityAnnotationId;
  const speechHighlightClass = getReaderTheme(theme).speechHighlight;
  const renderSliceWithSpeechHighlight = (
    rawSlice: string,
    keyPrefix: string
  ): React.ReactNode => {
    if (!highlightedSentence || !rawSlice.includes(highlightedSentence)) {
      return rawSlice;
    }
    return (
      <React.Fragment key={keyPrefix}>
        {rawSlice.split(highlightedSentence).map((part, pIdx, pArr) => (
          <React.Fragment key={pIdx}>
            {part}
            {pIdx < pArr.length - 1 && (
              <mark
                data-testid={isOverlayPreview ? 'curl-speech-highlight' : 'speech-highlight'}
                className={`rounded-xs px-1 transition-colors duration-200 ${speechHighlightClass}`}
              >
                {highlightedSentence}
              </mark>
            )}
          </React.Fragment>
        ))}
      </React.Fragment>
    );
  };

  const cleanSpans = computeAnnotationSpans(
    text,
    annotations || [],
    priorityAnnotationId ? { priorityAnnotationId } : undefined
  );

  if (cleanSpans.length === 0) {
    return renderSliceWithSpeechHighlight(text, 'text-full');
  }

  const elements: React.ReactNode[] = [];
  let currentIndex = 0;

  cleanSpans.forEach((span, i) => {
    if (span.start > currentIndex) {
      elements.push(
        renderSliceWithSpeechHighlight(text.slice(currentIndex, span.start), `text-${i}`)
      );
    }

    const colorConfig = ANNOTATION_COLOR_CONFIG[span.annotation.color] || ANNOTATION_COLOR_CONFIG.yellow;
    const isFellowOnly = Boolean(span.fellowAnnotation && !span.selfAnnotation);
    const hasOverlap = Boolean(span.selfAnnotation && span.fellowAnnotation);

    const highlightClass = isFellowOnly
      ? 'bg-amber-500/15 border-b-2 border-dashed border-amber-600/75 dark:border-amber-400/75 rounded-xs px-0.5 cursor-pointer transition-colors hover:bg-amber-500/25 text-inherit'
      : hasOverlap
      ? 'py-[3.5px] px-0.5 bg-amber-500/20 dark:bg-amber-500/25 border-b-2 border-dashed border-amber-600/85 dark:border-amber-400/85 rounded-xs cursor-pointer transition-colors text-inherit'
      : colorConfig.surfaceHighlightClass;

    elements.push(
      <mark
        key={`ann-${span.annotation.id}-${i}`}
        data-testid={
          isOverlayPreview
            ? isFellowOnly
              ? 'curl-fellow-annotation-highlight'
              : 'curl-user-annotation-highlight'
            : isFellowOnly
              ? 'fellow-annotation-highlight'
              : 'user-annotation-highlight'
        }
        data-annotation-id={isOverlayPreview ? undefined : span.annotation.id}
        data-annotation-color={span.annotation.color}
        data-fellow-username={span.fellowAnnotation?.fellowUsername}
        data-fellow-display-name={span.fellowAnnotation?.fellowDisplayName}
        onClick={
          isOverlayPreview
            ? undefined
            : (e) => {
                e.stopPropagation();
                // If the user has an active non-collapsed text selection (e.g. dragged to select text inside <mark>),
                // allow handleSelection to handle it without being clobbered by whole-annotation click.
                const sel = typeof window !== 'undefined' ? window.getSelection() : null;
                if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) {
                  return;
                }

                const rect = e.currentTarget.getBoundingClientRect();
                const pos = {
                  top: rect.top,
                  bottom: rect.bottom,
                  left: rect.left + rect.width / 2,
                };
                if (hasOverlap && span.selfAnnotation && span.fellowAnnotation) {
                  onSelectAnnotation?.(span.selfAnnotation, pos, span.fellowAnnotation);
                } else {
                  onSelectAnnotation?.(span.annotation, pos);
                }
              }
        }
        className={highlightClass}
      >
        {hasOverlap ? (
          <span
            data-testid={
              isOverlayPreview ? 'curl-overlapping-inner-highlight' : 'overlapping-inner-highlight'
            }
            className={`py-[0.5px] px-0.5 rounded-xs ring-1 ring-inset ${colorConfig.overlapRingClass} ${colorConfig.surfaceHighlightClass}`}
          >
            {text.slice(span.start, span.end)}
          </span>
        ) : (
          text.slice(span.start, span.end)
        )}
        {span.fellowAnnotation && span.isFellowEnd !== false && (
          <sup
            data-testid={isOverlayPreview ? 'curl-fellow-highlight-badge' : 'fellow-highlight-badge'}
            className="ml-0.5 inline-flex items-center px-1 py-0 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 select-none"
          >
            {span.fellowAnnotation.fellowDisplayName || `@${span.fellowAnnotation.fellowUsername}`}
          </sup>
        )}
      </mark>
    );

    currentIndex = span.end;
  });

  if (currentIndex < text.length) {
    elements.push(renderSliceWithSpeechHighlight(text.slice(currentIndex), 'text-end'));
  }

  return <>{elements}</>;
}

