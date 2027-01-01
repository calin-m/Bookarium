'use client';

/**
 * @module src/hooks/reader/useReaderTextSelection
 * @scope Focus Reader DOM highlight selection listener (`useReaderTextSelection`) capturing quote text, owning spread leaf `chapterPage`, and multi-line popover anchor bounds across mouse and touch gestures.
 * @invariant Scope selections strictly inside `containerRef.current`, resolve optional `chapterPage` from the closest `[data-chapter-page]` ancestor inside `containerRef.current`, clone and strip `[data-testid="fellow-highlight-badge"]` and `[data-epub-nonprose="true"]` subtrees (plus trailing `@username` handle tokens) before emitting `onTextSelected`, and debounce mobile `selectionchange` capture cleanly with timer cleanup.
 * @rationale Excluding inline marginalia badges and non-prose SVG/MathML/image nodes keeps saved annotation quotes 1:1 aligned with canonical plain-text and EPUB DOM prose offsets, while capturing `[data-chapter-page]` guarantees right-leaf spread highlights persist accurate coordinates.
 * @adr ADR-019, ADR-055, ADR-086, ADR-089, ADR-096
 */

import { useCallback, useEffect } from 'react';

export interface UseReaderTextSelectionParams {
  containerRef: React.RefObject<HTMLElement | null>;
  enabled: boolean;
  onTextSelected?: (selection: {
    text: string;
    position: { top: number; left: number; bottom?: number };
    chapterPage?: number;
  }) => void;
}

/**
 * Resolves native mouse and touch text selections inside the reader viewport, strips embedded fellow
 * handle badges before capturing the quote, and positions selection popovers cleanly across wrapped lines.
 */
export function useReaderTextSelection({
  containerRef,
  enabled,
  onTextSelected,
}: UseReaderTextSelectionParams) {
  const handleSelection = useCallback(() => {
    if (typeof window === 'undefined' || !onTextSelected || !enabled) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    let text = selection.toString().trim();
    if (text.length < 2) return;

    // Verify anchor or focus node belongs to reader surface when available
    let resolvedChapterPage: number | undefined;
    const anchor = selection.anchorNode;
    if (anchor) {
      const targetElement =
        anchor.nodeType === Node.ELEMENT_NODE ? (anchor as Element) : anchor.parentElement;
      if (targetElement && !containerRef.current?.contains(targetElement)) return;
      const pageHost = targetElement?.closest?.('[data-chapter-page]');
      if (pageHost && containerRef.current?.contains(pageHost)) {
        const parsedPage = parseInt(pageHost.getAttribute('data-chapter-page') || '', 10);
        if (Number.isInteger(parsedPage) && parsedPage > 0) {
          resolvedChapterPage = parsedPage;
        }
      }
    }

    try {
      const range = selection.getRangeAt(0);
      // Strip any inline fellow username badges (@username) and non-prose SVG/MathML/img subtrees
      if (typeof range.cloneContents === 'function') {
        const cloned = range.cloneContents();
        const excluded = cloned.querySelectorAll?.(
          '[data-testid="fellow-highlight-badge"], [data-epub-nonprose="true"]'
        );
        if (excluded && excluded.length > 0) {
          excluded.forEach((node) => node.remove());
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
          ? Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
          : [];
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const hasMultiLineRects = clientRects.length > 1;
        const firstRect = hasMultiLineRects ? clientRects[0] : rect;
        const lastRect = hasMultiLineRects ? clientRects[clientRects.length - 1] : rect;
        onTextSelected({
          text,
          position: {
            top: hasMultiLineRects ? firstRect.top : rect.top,
            bottom: hasMultiLineRects ? lastRect.bottom : rect.bottom,
            left: hasMultiLineRects ? lastRect.left + lastRect.width / 2 : rect.left + rect.width / 2,
          },
          ...(resolvedChapterPage !== undefined ? { chapterPage: resolvedChapterPage } : {}),
        });
      }
    } catch {
      // Non-blocking fallback
    }
  }, [containerRef, enabled, onTextSelected]);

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

  return { handleSelection };
}
