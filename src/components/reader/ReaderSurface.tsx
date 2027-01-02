'use client';

/**
 * @module src/components/reader/ReaderSurface
 * @scope Core Focus Reader reading viewport orchestrating theme palettes, fluid typography (`READER_FONT_FAMILY_CLASS`), plain-text (`ReaderAnnotatedProse`) and rich-archive (`EpubContentRenderer`) rendering, optional dual-page open-book spreads (`isSpreadActive` with two separate untransformed sibling page containers and center spine gutter), pre-paint scroll/bookmark restoration, and cohesive delegation to `useHighlightAdjustSession`, `useRowBookmarkController`, `useReaderTextSelection`, `useReaderPageCurlController`, `useSpeechSafeBandAutoscroll`, and `ReaderSectionBanner`.
 * @invariant Keep live `<article>`, `contentBodyRef`, `rightContentBodyRef`, and `ReaderRowBookmark` completely free of CSS 3D/scale transforms (`transform: none`) and never use CSS `columns-2` across `'3d'`, `'fade'`, `'off'`, and dual-page spread modes so `getBoundingClientRect()` and `Range.getClientRects()` layout resolution retains strictly monotonic `Y` inside each container; delegate optional `richNodes?: EpubNode[]` pages to `EpubContentRenderer` while skipping `[data-epub-nonprose="true"]` during text selection/bookmark-row geometry and coercing `'3d'` page transitions to `'fade'` on rich archive pages and active dual-page spreads; keep `mainRef`, LRU-bounded `pageScrollTopCacheRef` (`100` entries, purged cleanly after mount when font/layout props change), and `capturedScrollRef` owned by `ReaderSurface` and execute paginated pre-paint `useLayoutEffect` restoration keyed by `${activeChapterIndex}:${chapterPage}:${currentPageText.length}` (cached `scrollTop` first, then `resolveTextRowSpan` bookmark centering when `bookmarkRow > 0`, then `!bookmarkText` `top: 0` reset) so Frame 1 settles without post-paint flicker or jumps; delegate 3D curl physics, tactile finger scrubbing, velocity-scaled settlement, snapshot diffing, and curl stage layout sync to `useReaderPageCurlController` (breaking the `useRowBookmarkController` ordering cycle via `clearActiveFlipsRef` updated in `useLayoutEffect`) while mounting a viewport-pinned `sticky` `ReaderPageCurlOverlay` with `isOverlayPreview: true` and cleaning up nested annotation highlight timers on unmount; delegate safe-band Read Aloud auto-scroll and `useLayoutEffect` viewport metrics registration to `useSpeechSafeBandAutoscroll`; allow horizontal drag/curl initiation over `<mark>` highlights while suppressing trailing swipe clicks (`lastTouchSwipeAtRef`); downgrade `'3d'` to `'fade'` in continuous `'scroll'` mode; and honor OS `prefers-reduced-motion: reduce` to `'off'`.
 * @rationale Keeping interactive prose and margin geometry untransformed inside independent sibling leaf containers gives `3D Flip` and Dual-Page Spread 1:1 bookmark layout parity with `Fade` and `Off`, pre-paint `useLayoutEffect` scroll positioning prevents visual jumps during page turns and backward bookmark restores, and delegating 3D curl orchestration and Read Aloud viewport scrolling isolates animation/scroll side effects into dedicated hooks.
 * @adr ADR-001, ADR-018, ADR-019, ADR-068, ADR-080, ADR-089, ADR-096
 */

import React, {
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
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
} from '@/config/reader-config';
import { useReaderGestures } from '@/hooks/reader/useReaderGestures';
import { useHighlightAdjustSession } from '@/hooks/reader/useHighlightAdjustSession';
import { useRowBookmarkController } from '@/hooks/reader/useRowBookmarkController';
import { useReaderTextSelection } from '@/hooks/reader/useReaderTextSelection';
import { useReaderPageCurlController } from '@/hooks/reader/useReaderPageCurlController';
import { useSpeechSafeBandAutoscroll } from '@/hooks/reader/useSpeechSafeBandAutoscroll';
import type { ReaderAdjacentPagePreview } from '@/hooks/reader/useReaderSession';
import type { AnyAnnotation } from '@/lib/reader-annotator';
import {
  buildSourceToDomOffsetMap,
  collectContentTextSegments,
  findBestTextMatch,
  measureCharRect,
} from '@/lib/reader-bookmark-geometry';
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

export interface ReaderSurfaceProps {
  theme: ReaderTheme;
  brightness?: number;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  columnWidth: 'narrow' | 'normal' | 'wide';
  readingMode: 'paginated' | 'scroll';
  isSpreadActive?: boolean;
  pageTransition?: ReaderPageTransition;
  pageTurnDirection?: 1 | -1;
  pageTurnCount?: number;
  chapter?: ChapterSection;
  currentPageText: string;
  rightPageText?: string;
  rightChapterPage?: number | null;
  leftGlobalPage?: number;
  rightGlobalPage?: number | null;
  bookmarkSide?: 'left' | 'right' | null;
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
    options?: { isLayoutSync?: boolean; targetChapterPage?: number }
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
  rightRichPageNodes?: EpubNode[];
  richCurrentDocPath?: string;
  onNavigateFragment?: (targetId: string, targetDocPath?: string) => void;
  pendingFragmentTarget?: {
    chapterIndex: number;
    page: number;
    targetId: string;
    nonce: number;
  } | null;
  searchScrollTarget?: {
    chapterIndex: number;
    page: number;
    query: string;
    nonce: number;
  } | null;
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
  rightHighlightedSentence?: string;
  rightHighlightedSentenceOffsetRatio?: number;
  onRegisterViewportMetricsGetter?: (
    getter: (() => { visibleStartOffset: number; maxBookmarkRows: number }) | null
  ) => void;
  annotations?: AnyAnnotation[];
  rightAnnotations?: AnyAnnotation[];
  targetAnnotationId?: string | null;
  bookmarkJumpNonce?: number;
  onSelectAnnotation?: (
    annotation: AnyAnnotation,
    position?: { top: number; left: number },
    overlappingFellow?: FellowAnnotation
  ) => void;
  onTextSelected?: (selection: {
    text: string;
    position: { top: number; left: number; bottom?: number };
    chapterPage?: number;
  }) => void;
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
  isSpreadActive = false,
  pageTransition = READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  pageTurnDirection,
  pageTurnCount,
  chapter,
  currentPageText,
  rightPageText = '',
  rightChapterPage = null,
  leftGlobalPage,
  rightGlobalPage = null,
  bookmarkSide = null,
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
  rightRichPageNodes,
  richCurrentDocPath,
  onNavigateFragment,
  pendingFragmentTarget = null,
  searchScrollTarget = null,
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
  rightHighlightedSentence,
  rightHighlightedSentenceOffsetRatio,
  onRegisterViewportMetricsGetter,
  annotations = [],
  rightAnnotations,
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
  const isSpreadView = Boolean(isSpreadActive && readingMode === 'paginated');
  const layoutScrollCacheKey = `${fontSize}:${lineHeight}:${columnWidth}:${fontFamily}:${readingMode}:${isSpreadView ? 'spread' : 'single'}`;
  const prevLayoutScrollCacheKeyRef = useRef<string>(layoutScrollCacheKey);
  const overlayContainerRef = useRef<HTMLDivElement>(null);
  const contentBodyRef = useRef<HTMLDivElement>(null);
  const rightOverlayContainerRef = useRef<HTMLDivElement>(null);
  const rightContentBodyRef = useRef<HTMLDivElement>(null);
  const bookmarkElRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const isRichMode = richPageNodes !== undefined;
  const effectiveTransition: ReaderPageTransition = prefersReducedMotion
    ? 'off'
    : pageTransition === '3d' && (readingMode !== 'paginated' || isRichMode || isSpreadView)
      ? 'fade'
      : pageTransition;
  const lastAutoScrolledTargetRef = useRef<string | null>(null);
  const lastAutoScrollPageContextRef = useRef<string | null>(null);
  const lastScrollModeChapterRef = useRef<string | null>(null);
  const hasUserInteractedWithBookmarkRef = useRef(false);
  const [imageLoadTick, setImageLoadTick] = useState(0);
  const handleRichImageLoad = useCallback(() => {
    setImageLoadTick((n) => n + 1);
  }, []);
  const capturedScrollRef = useRef({ top: 0, height: 0 });
  const clearActiveFlipsRef = useRef<() => void>(() => {});
  const lastTouchSwipeAtRef = useRef<number>(0);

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

  const rightContentToDisplay = useMemo(
    () =>
      !isSpreadView || rightChapterPage == null
        ? ''
        : isRichMode
          ? rightPageText
          : formatReaderDisplayContent(
              rightPageText,
              chapter,
              activeChapterIndex,
              rightChapterPage,
              readingMode,
              hasTitleOrAuthor
            ),
    [
      isSpreadView,
      rightChapterPage,
      isRichMode,
      rightPageText,
      chapter,
      activeChapterIndex,
      readingMode,
      hasTitleOrAuthor,
    ]
  );

  const isAdjustingOnRight = Boolean(
    isSpreadView &&
      adjustingAnnotation &&
      rightChapterPage != null &&
      adjustingAnnotation.chapterPage === rightChapterPage
  );
  const isBookmarkOnRight = Boolean(
    isSpreadView && bookmarkSide === 'right' && rightChapterPage != null
  );
  const resolvedRightAnnotations = rightAnnotations ?? annotations;

  const handleBookmarkRowChangeForLeaf = useCallback(
    (
      row: number,
      nextBookmarkText?: string,
      options?: { isLayoutSync?: boolean }
    ) => {
      if (!onBookmarkRowChange) return;
      if (isBookmarkOnRight && rightChapterPage != null) {
        onBookmarkRowChange(row, nextBookmarkText, {
          ...options,
          targetChapterPage: rightChapterPage,
        });
      } else if (options !== undefined) {
        onBookmarkRowChange(row, nextBookmarkText, options);
      } else if (nextBookmarkText !== undefined) {
        onBookmarkRowChange(row, nextBookmarkText);
      } else {
        onBookmarkRowChange(row);
      }
    },
    [onBookmarkRowChange, isBookmarkOnRight, rightChapterPage]
  );

  const handleBookmarkInteractionStart = useCallback(() => {
    clearActiveFlipsRef.current();
  }, []);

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
    annotations: isAdjustingOnRight ? resolvedRightAnnotations : annotations,
    contentToDisplay: isAdjustingOnRight ? rightContentToDisplay : contentToDisplay,
    activeChapterIndex,
    chapterPage: isAdjustingOnRight ? (rightChapterPage ?? chapterPage) : chapterPage,
    fontSize,
    lineHeight,
    fontFamily,
    columnWidth,
    contentBodyRef: isAdjustingOnRight ? rightContentBodyRef : contentBodyRef,
    overlayContainerRef: isAdjustingOnRight ? rightOverlayContainerRef : overlayContainerRef,
    onCommitAdjustSelection,
    onCancelAdjustSelection,
  });

  const leftSurfaceAnnotations = isAdjustingOnRight ? annotations : effectiveAnnotations;
  const rightSurfaceAnnotations = isAdjustingOnRight
    ? effectiveAnnotations
    : resolvedRightAnnotations;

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
    contentToDisplay: isBookmarkOnRight ? rightContentToDisplay : contentToDisplay,
    lineStepPx,
    fontSize,
    lineHeight,
    fontFamily,
    columnWidth,
    mainRef,
    contentBodyRef: isBookmarkOnRight ? rightContentBodyRef : contentBodyRef,
    bookmarkElRef,
    hasUserInteractedWithBookmarkRef,
    lastAutoScrolledTargetRef,
    onBookmarkInteractionStart: handleBookmarkInteractionStart,
    onBookmarkRowChange: handleBookmarkRowChangeForLeaf,
  });

  const effectivePageKey =
    readingMode === 'paginated'
      ? `p-${activeChapterIndex}-${chapterPage ?? (contentToDisplay?.slice(0, 30) || '0')}`
      : `s-${activeChapterIndex}`;

  const {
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
  } = useReaderPageCurlController({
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
    hasAdjustingAnnotation: Boolean(adjustingAnnotation),
    isLoading,
    isError,
    onNextPage,
    onPreviousPage,
  });

  useLayoutEffect(() => {
    clearActiveFlipsRef.current = clearAllActiveFlips;
  }, [clearAllActiveFlips]);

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
    } else if (
      readingMode === 'scroll' &&
      mainRef.current &&
      !targetAnnotationId &&
      !isDraggingBookmark &&
      searchScrollTarget?.chapterIndex !== activeChapterIndex &&
      pendingFragmentTarget?.chapterIndex !== activeChapterIndex
    ) {
      const scrollChapterKey = `scroll-chapter:${activeChapterIndex}`;
      if (lastScrollModeChapterRef.current !== scrollChapterKey) {
        if (bookmarkRow > 0 && !hasUserInteractedWithBookmarkRef.current) {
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
          if (centerViewportOnBookmark('instant', spanToCenter)) {
            lastScrollModeChapterRef.current = scrollChapterKey;
            capturedScrollRef.current = {
              top: mainRef.current.scrollTop,
              height: mainRef.current.clientHeight,
            };
          }
        } else {
          lastScrollModeChapterRef.current = scrollChapterKey;
          mainRef.current.scrollTo({
            top: 0,
            behavior: 'instant',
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
    searchScrollTarget?.chapterIndex,
    pendingFragmentTarget?.chapterIndex,
  ]);

  // Scroll to targeted in-book search match when selecting a result in continuous scroll mode
  useEffect(() => {
    if (
      readingMode !== 'scroll' ||
      isLoading ||
      !searchScrollTarget ||
      searchScrollTarget.chapterIndex !== activeChapterIndex ||
      !mainRef.current ||
      !contentBodyRef.current
    ) {
      return;
    }

    const queryText = searchScrollTarget.query.trim();
    if (!queryText) return;

    const timer = setTimeout(() => {
      const mainEl = mainRef.current;
      const bodyEl = contentBodyRef.current;
      if (!mainEl || !bodyEl) return;

      const totalPagesInChapter = Math.max(1, chapter?.pageCount || chapter?.pages?.length || 1);
      const approxRatio = Math.min(
        1,
        Math.max(0, (Math.max(1, searchScrollTarget.page) - 1) / totalPagesInChapter)
      );
      const match = findBestTextMatch(
        contentToDisplay.toLowerCase(),
        queryText.toLowerCase(),
        approxRatio
      );
      if (match) {
        const segments = collectContentTextSegments(bodyEl);
        if (segments.length > 0) {
          const { sourceToDom, domTotalChars } = buildSourceToDomOffsetMap(
            contentToDisplay,
            segments
          );
          const domOffset = Math.min(
            Math.max(0, sourceToDom[match.start] ?? 0),
            Math.max(0, domTotalChars - 1)
          );
          const charRect = measureCharRect(segments, domOffset);
          if (charRect && charRect.height > 0) {
            const mainRect = mainEl.getBoundingClientRect();
            const targetTop =
              mainEl.scrollTop + (charRect.top - mainRect.top) - mainEl.clientHeight / 2;
            mainEl.scrollTo({
              top: Math.max(0, targetTop),
              behavior: resolveAccessibleScrollBehavior('smooth'),
            });
            return;
          }
        }
      }

      if (mainEl.scrollHeight > mainEl.clientHeight) {
        mainEl.scrollTo({
          top: Math.max(0, Math.round(approxRatio * (mainEl.scrollHeight - mainEl.clientHeight))),
          behavior: resolveAccessibleScrollBehavior('smooth'),
        });
      }
    }, 60);

    return () => clearTimeout(timer);
  }, [
    readingMode,
    isLoading,
    searchScrollTarget,
    activeChapterIndex,
    chapter?.pageCount,
    chapter?.pages?.length,
    contentToDisplay,
  ]);

  // Scroll to cross-page or cross-spine EPUB #fragment anchor once the destination chapter/page mounts
  useEffect(() => {
    const isFragmentPageVisible =
      pendingFragmentTarget?.page === (chapterPage ?? 1) ||
      (isSpreadView && rightChapterPage != null && pendingFragmentTarget?.page === rightChapterPage);
    if (
      !isRichMode ||
      isLoading ||
      !pendingFragmentTarget ||
      pendingFragmentTarget.chapterIndex !== activeChapterIndex ||
      (readingMode === 'paginated' && !isFragmentPageVisible)
    ) {
      return;
    }

    const timer = setTimeout(() => {
      try {
        const rawId = pendingFragmentTarget.targetId;
        const normalizedId = rawId.startsWith('epub-') ? rawId : `epub-${rawId}`;
        const escapedId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(normalizedId)
            : normalizedId.replace(/["\\\]\[]/g, '\\$&');
        const targetEl = (
          isSpreadView ? mainRef.current : contentBodyRef.current
        )?.querySelector<HTMLElement>(`#${escapedId}`);
        if (targetEl) {
          targetEl.scrollIntoView({
            behavior: resolveAccessibleScrollBehavior('smooth'),
            block: 'start',
          });
        }
      } catch {
        // Ignore malformed fragment identifiers cleanly
      }
    }, 60);

    return () => clearTimeout(timer);
  }, [
    isRichMode,
    isLoading,
    pendingFragmentTarget,
    activeChapterIndex,
    readingMode,
    chapterPage,
    isSpreadView,
    rightChapterPage,
  ]);

  // Re-sync bookmark centering when late-decoded EPUB/HTML-ZIP illustrations shift vertical layout
  useEffect(() => {
    if (imageLoadTick === 0 || !mainRef.current || bookmarkRow <= 0 || isDraggingBookmark) return;
    if (hasUserInteractedWithBookmarkRef.current) return;
    const spanToCenter = activeSpan
      ? { startRow: activeSpan.startRow, endRow: Math.max(activeSpan.startRow, activeSpan.endRow) }
      : bookmarkText
        ? (resolveTextRowSpan(bookmarkText, bookmarkRow) ?? undefined)
        : undefined;
    centerViewportOnBookmark('instant', spanToCenter);
  }, [
    imageLoadTick,
    bookmarkRow,
    bookmarkText,
    activeSpan,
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

  const widthClass = isSpreadView
    ? columnWidth === 'narrow'
      ? 'max-w-5xl'
      : columnWidth === 'wide'
        ? 'max-w-7xl'
        : 'max-w-6xl'
    : columnWidth === 'narrow'
      ? 'max-w-xl'
      : columnWidth === 'wide'
        ? 'max-w-5xl'
        : 'max-w-3xl';

  useSpeechSafeBandAutoscroll({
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
    hasAdjustingAnnotation: Boolean(adjustingAnnotation),
    prefersReducedMotion,
  });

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

  const articlePaddingClass = `pl-8 pr-5 sm:px-14 md:px-16 pt-[calc(7.5rem+env(safe-area-inset-top,0px))] sm:pt-[calc(9rem+env(safe-area-inset-top,0px))] ${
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
      id="main-content"
      tabIndex={-1}
      ref={mainRef}
      data-brightness={brightness}
      className={`relative flex-1 h-full w-full overflow-x-clip overflow-y-scroll overscroll-y-contain transition-colors duration-theme select-text touch-pan-y focus:outline-hidden ${activeTheme.surface} ${activeTheme.scrollbarClass}`}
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
      <div className="fixed top-[calc(5.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[10002] pointer-events-none">
        <AnimatePresence>
          {zoomFeedback?.visible && (
            <motion.div
              key="font-zoom-hud"
              data-testid="font-zoom-hud"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, scale: 0.94, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: -4 }}
              transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
              className="px-4 py-2 rounded-full bg-stone-900/90 text-white dark:bg-stone-100/95 dark:text-stone-900 sepia:bg-[#fef6eb]/95 sepia:text-[#2b1d16] shadow-2xl border border-white/20 font-mono text-xs font-bold flex items-center gap-2 pointer-events-none"
            >
              <ZoomIn className="w-3.5 h-3.5 text-primary-400 dark:text-primary-600 sepia:text-amber-700" aria-hidden="true" />
              <span>Font Size: {zoomFeedback.size}px</span>
              {zoomFeedback.size === READER_FONT_CONFIG.MIN_SIZE && (
                <span className="text-[10px] text-amber-300 dark:text-amber-700 sepia:text-amber-800 font-bold uppercase">(Min)</span>
              )}
              {zoomFeedback.size === READER_FONT_CONFIG.MAX_SIZE && (
                <span className="text-[10px] text-amber-300 dark:text-amber-700 sepia:text-amber-800 font-bold uppercase">(Max)</span>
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
              onComplete={() => dismissFlipById(activeFlip.id)}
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
        {!isSpreadView && !suppressChapterBanner && (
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
        {isSpreadView ? (
          <div
            data-testid="reader-spread-container"
            data-page-layout="spread"
            className="relative grid grid-cols-2 gap-0 items-start"
          >
            {/* Center Book-Spine Gutter Crease */}
            <div
              data-testid="reader-spread-gutter"
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-8 z-20 ${
                theme === 'dark'
                  ? 'bg-gradient-to-r from-transparent via-black/45 to-transparent'
                  : theme === 'sepia'
                    ? 'bg-gradient-to-r from-transparent via-[#7a5d3b]/20 to-transparent'
                    : 'bg-gradient-to-r from-transparent via-stone-900/12 to-transparent'
              }`}
            >
              <div className={`mx-auto h-full w-px opacity-50 ${activeTheme.border} border-r`} />
            </div>

            {/* Left Leaf (Odd Chapter Page) */}
            <div
              data-testid="reader-spread-left-page"
              data-spread-page="left"
              data-chapter-page={chapterPage ?? 1}
              className="min-w-0 pr-8 xl:pr-10 flex flex-col justify-between"
            >
              {!suppressChapterBanner && (chapterPage ?? 1) === 1 && (
                <ReaderSectionBanner
                  sectionIndex={activeChapterIndex}
                  sectionTitle={chapter?.displayTitle || chapter?.title}
                  totalChapters={totalChapters}
                  bookTitle={bookTitle}
                  bookAuthor={bookAuthor}
                  borderClassName={activeTheme.border}
                />
              )}
              <div ref={overlayContainerRef} className="relative">
                {!isBookmarkOnRight &&
                  (contentToDisplay || (isRichMode && richPageNodes && richPageNodes.length > 0)) && (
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
                {isBookmarkOnRight &&
                  onBookmarkRowChange &&
                  (contentToDisplay || (isRichMode && richPageNodes && richPageNodes.length > 0)) && (
                    <div
                      data-testid="reader-bookmark-rail-left"
                      data-prevent-swipe
                      aria-hidden="true"
                      title="Click to snap reading bookmark to this line"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = contentBodyRef.current?.getBoundingClientRect();
                        const nextRow = rect
                          ? Math.max(0, Math.floor((e.clientY - rect.top) / Math.max(16, lineStepPx)))
                          : 0;
                        onBookmarkRowChange(nextRow, undefined, { targetChapterPage: chapterPage });
                      }}
                      className="absolute right-full mr-0 top-0 bottom-0 w-10 sm:w-12 z-10 cursor-pointer group/rail select-none"
                    >
                      <div className="mx-auto h-full w-px bg-transparent group-hover/rail:bg-primary/20 transition-colors" />
                    </div>
                  )}

                {!isAdjustingOnRight &&
                  adjustingAnnotation &&
                  activeDraftSpan &&
                  contentToDisplay && (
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
                      annotations={leftSurfaceAnnotations}
                      highlightedSentence={highlightedSentence}
                      highlightedSentenceOffsetRatio={highlightedSentenceOffsetRatio}
                      theme={theme}
                      onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                      priorityAnnotationId={
                        !isAdjustingOnRight ? adjustingAnnotation?.id : undefined
                      }
                      onImageLoad={handleRichImageLoad}
                      currentDocPath={richCurrentDocPath}
                      onNavigateFragment={onNavigateFragment}
                    />
                  ) : contentToDisplay ? (
                    <ReaderAnnotatedProse
                      text={contentToDisplay}
                      annotations={leftSurfaceAnnotations}
                      highlightedSentence={highlightedSentence}
                      highlightedSentenceOffsetRatio={highlightedSentenceOffsetRatio}
                      theme={theme}
                      onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                      priorityAnnotationId={
                        !isAdjustingOnRight ? adjustingAnnotation?.id : undefined
                      }
                    />
                  ) : (
                    <div className={`p-8 text-center text-xs font-mono ${activeTheme.textMuted}`}>
                      <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-50" />
                      Empty section or end of text volume.
                    </div>
                  )}
                </div>
              </div>

              {(leftGlobalPage ?? chapterPage) !== undefined && (
                <div
                  className={`mt-8 pt-3 text-center text-[11px] font-mono opacity-60 select-none ${activeTheme.textMuted}`}
                >
                  p. {leftGlobalPage ?? chapterPage}
                </div>
              )}
            </div>

            {/* Right Leaf (Even Chapter Page or Blank Verso Ornament) */}
            <div
              data-testid="reader-spread-right-page"
              data-spread-page="right"
              data-chapter-page={rightChapterPage ?? undefined}
              className="min-w-0 pl-8 xl:pl-10 flex flex-col justify-between"
            >
              {rightChapterPage != null ? (
                <>
                  <div ref={rightOverlayContainerRef} className="relative">
                    {isBookmarkOnRight &&
                      (rightContentToDisplay ||
                        (isRichMode && rightRichPageNodes && rightRichPageNodes.length > 0)) && (
                        <ReaderRowBookmark
                          bookmarkElRef={bookmarkElRef}
                          side="right"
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
                    {!isBookmarkOnRight &&
                      onBookmarkRowChange &&
                      (rightContentToDisplay ||
                        (isRichMode && rightRichPageNodes && rightRichPageNodes.length > 0)) && (
                        <div
                          data-testid="reader-bookmark-rail-right"
                          data-prevent-swipe
                          aria-hidden="true"
                          title="Click to snap reading bookmark to this line"
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = rightContentBodyRef.current?.getBoundingClientRect();
                            const nextRow = rect
                              ? Math.max(0, Math.floor((e.clientY - rect.top) / Math.max(16, lineStepPx)))
                              : 0;
                            onBookmarkRowChange(nextRow, undefined, { targetChapterPage: rightChapterPage });
                          }}
                          className="absolute left-full ml-0 top-0 bottom-0 w-10 sm:w-12 z-10 cursor-pointer group/rail select-none"
                        >
                          <div className="mx-auto h-full w-px bg-transparent group-hover/rail:bg-primary/20 transition-colors" />
                        </div>
                      )}

                    {isAdjustingOnRight &&
                      adjustingAnnotation &&
                      activeDraftSpan &&
                      rightContentToDisplay && (
                        <ReaderHighlightAdjustOverlay
                          annotation={adjustingAnnotation}
                          draftStart={activeDraftSpan.start}
                          draftEnd={activeDraftSpan.end}
                          totalTextLength={rightContentToDisplay.length}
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
                      ref={rightContentBodyRef}
                      data-testid="reader-content-body-right"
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
                      {isRichMode && rightRichPageNodes && rightRichPageNodes.length > 0 ? (
                        <EpubContentRenderer
                          nodes={rightRichPageNodes}
                          annotations={rightSurfaceAnnotations}
                          highlightedSentence={rightHighlightedSentence}
                          highlightedSentenceOffsetRatio={rightHighlightedSentenceOffsetRatio}
                          theme={theme}
                          onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                          priorityAnnotationId={
                            isAdjustingOnRight ? adjustingAnnotation?.id : undefined
                          }
                          onImageLoad={handleRichImageLoad}
                          currentDocPath={richCurrentDocPath}
                          onNavigateFragment={onNavigateFragment}
                        />
                      ) : rightContentToDisplay ? (
                        <ReaderAnnotatedProse
                          text={rightContentToDisplay}
                          annotations={rightSurfaceAnnotations}
                          highlightedSentence={rightHighlightedSentence}
                          highlightedSentenceOffsetRatio={rightHighlightedSentenceOffsetRatio}
                          theme={theme}
                          onSelectAnnotation={adjustingAnnotation ? undefined : onSelectAnnotation}
                          priorityAnnotationId={
                            isAdjustingOnRight ? adjustingAnnotation?.id : undefined
                          }
                        />
                      ) : null}
                    </div>
                  </div>

                  <div
                    className={`mt-8 pt-3 text-center text-[11px] font-mono opacity-60 select-none ${activeTheme.textMuted}`}
                  >
                    p. {rightGlobalPage ?? rightChapterPage}
                  </div>
                </>
              ) : (
                <div
                  data-testid="reader-spread-end-ornament"
                  className={`flex flex-col items-center justify-center min-h-[24rem] text-center select-none ${activeTheme.textMuted}`}
                >
                  <span className="text-3xl opacity-40 mb-3" aria-hidden="true">
                    ❦
                  </span>
                  <span className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-60">
                    {activeChapterIndex >= totalChapters - 1 ? 'End of Volume' : 'End of Section'}
                  </span>
                </div>
              )}
            </div>
          </div>
        ) : (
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
                  onImageLoad={handleRichImageLoad}
                  currentDocPath={richCurrentDocPath}
                  onNavigateFragment={onNavigateFragment}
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
        )}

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

