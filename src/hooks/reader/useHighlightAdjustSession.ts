'use client';

/**
 * @module src/hooks/reader/useHighlightAdjustSession
 * @scope Live interactive highlight boundary cropping session hook (draft word/row/sentence/paragraph stepping, DOM endpoint rect synchronization, and `attachWindowDragListeners` handle dragging) extracted from `ReaderSurface.tsx`.
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Annotation } from '@/stores/useAnnotationStore';
import type { ReaderFontFamily, ReaderColumnWidth } from '@/stores/useReaderStore';
import {
  MIN_ADJUSTED_SELECTION_LENGTH,
  MAX_ADJUSTED_SELECTION_LENGTH,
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
  resolveTextOffsetFromClientPoint,
  stepDomOffsetByRow,
  measureSelectionEndpointRects,
} from '@/lib/reader-bookmark-geometry';
import { attachWindowDragListeners } from '@/lib/scroll-utils';
import type { EndpointOverlayBox } from '@/components/reader/ReaderHighlightAdjustOverlay';

export interface UseHighlightAdjustSessionParams {
  adjustingAnnotation: Annotation | null;
  annotations: AnyAnnotation[];
  contentToDisplay: string;
  activeChapterIndex: number;
  chapterPage?: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: ReaderFontFamily;
  columnWidth: ReaderColumnWidth;
  contentBodyRef: React.RefObject<HTMLDivElement | null>;
  overlayContainerRef: React.RefObject<HTMLDivElement | null>;
  onCommitAdjustSelection?: (selectedText: string) => Promise<void> | void;
  onCancelAdjustSelection?: () => void;
}

/**
 * Manages live interactive highlight boundary cropping (word, row, sentence, paragraph, and drag handles)
 * inside `ReaderSurface` while keeping DOM endpoint boxes aligned across layout reflows.
 */
export function useHighlightAdjustSession({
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
}: UseHighlightAdjustSessionParams) {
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
      draftSelectedText ? countSpanOccurrencesInText(contentToDisplay, draftSelectedText) : 0,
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
    [contentBodyRef, contentToDisplay, applyAdjustedSpan]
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

  const handleCancelAdjust = useCallback(() => {
    setDraggingAdjustEdge(null);
    setCustomDraftSpan(null);
    onCancelAdjustSelection?.();
  }, [onCancelAdjustSelection]);

  const handleStartAdjustDrag = useCallback((edge: 'start' | 'end') => {
    setDraggingAdjustEdge(edge);
  }, []);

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
    contentBodyRef,
    overlayContainerRef,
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

    return attachWindowDragListeners({
      onMove: (e) => {
        if ('touches' in e) {
          updateFromClientPoint(e.touches[0].clientX, e.touches[0].clientY);
        } else {
          updateFromClientPoint(e.clientX, e.clientY);
        }
      },
      onEnd: () => {
        setDraggingAdjustEdge(null);
      },
    });
  }, [draggingAdjustEdge, adjustSessionKey, contentToDisplay, applyAdjustedSpan, contentBodyRef]);

  return {
    adjustSessionKey,
    activeDraftSpan,
    effectiveAnnotations,
    draftSelectedText,
    draftOccurrenceCount,
    hasDraftChanged,
    canExpandSentence,
    canExpandParagraph,
    isMaxLengthReached,
    startBox: endpointLayout?.key === adjustSessionKey ? endpointLayout.startBox : null,
    endBox: endpointLayout?.key === adjustSessionKey ? endpointLayout.endBox : null,
    containerSize:
      endpointLayout?.key === adjustSessionKey
        ? endpointLayout.containerSize
        : { width: 640, height: 0 },
    draggingAdjustEdge,
    handleStartDrag: handleStartAdjustDrag,
    handleStepAdjustWord,
    handleStepAdjustRow,
    handleExpandAdjustSentence,
    handleExpandAdjustParagraph,
    handleCommitAdjust,
    handleCancelAdjust,
  };
}
