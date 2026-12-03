import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Annotation } from '@/stores/useAnnotationStore';

const bookmarkGeometryMocks = vi.hoisted(() => ({
  collectContentTextSegments: vi.fn((el: HTMLElement) => {
    const textNode = el.firstChild;
    const content = textNode?.textContent ?? el.textContent ?? '';
    return textNode ? [{ node: textNode, domStart: 0, domEnd: content.length }] : [];
  }),
  buildSourceToDomOffsetMap: vi.fn((text: string) => ({
    sourceToDom: Array.from({ length: text.length + 1 }, (_, i) => i),
    domToSource: Array.from({ length: text.length + 1 }, (_, i) => i),
    domTotalChars: text.length,
  })),
  resolveTextOffsetFromClientPoint: vi.fn(),
  stepDomOffsetByRow: vi.fn(),
  measureSelectionEndpointRects: vi.fn(() => ({
    startRect: {
      top: 120,
      left: 140,
      bottom: 140,
      right: 160,
      width: 20,
      height: 20,
    } as DOMRect,
    endRect: {
      top: 160,
      left: 240,
      bottom: 180,
      right: 260,
      width: 20,
      height: 20,
    } as DOMRect,
  })),
}));

vi.mock('@/lib/reader-bookmark-geometry', () => bookmarkGeometryMocks);

import { useHighlightAdjustSession } from './useHighlightAdjustSession';

const SAMPLE_PROSE =
  'Alpha beta gamma delta. Epsilon zeta eta theta.\n\nSecond paragraph starts cleanly here.';

const makeAdjustingAnnotation = (selectedText = 'beta gamma'): Annotation => ({
  id: 'ann-adjust-1',
  bookId: 100,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText,
  color: 'yellow',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('useHighlightAdjustSession', () => {
  let contentBodyEl: HTMLDivElement;
  let overlayContainerEl: HTMLDivElement;
  let contentBodyRef: React.RefObject<HTMLDivElement | null>;
  let overlayContainerRef: React.RefObject<HTMLDivElement | null>;

  beforeEach(() => {
    vi.clearAllMocks();
    contentBodyEl = document.createElement('div');
    contentBodyEl.textContent = SAMPLE_PROSE;
    overlayContainerEl = document.createElement('div');
    vi.spyOn(overlayContainerEl, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      left: 100,
      bottom: 700,
      right: 740,
      width: 640,
      height: 600,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });
    document.body.appendChild(overlayContainerEl);
    overlayContainerEl.appendChild(contentBodyEl);
    contentBodyRef = { current: contentBodyEl };
    overlayContainerRef = { current: overlayContainerEl };
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('initializes draft offsets, measures relative endpoint boxes, and steps word/row and sentence/paragraph boundaries', () => {
    const ann = makeAdjustingAnnotation('beta gamma');
    const onCommitAdjustSelection = vi.fn();
    const onCancelAdjustSelection = vi.fn();

    const { result } = renderHook(() =>
      useHighlightAdjustSession({
        adjustingAnnotation: ann,
        annotations: [ann],
        contentToDisplay: SAMPLE_PROSE,
        activeChapterIndex: 0,
        chapterPage: 1,
        fontSize: 18,
        lineHeight: 1.7,
        fontFamily: 'serif',
        columnWidth: 'normal',
        contentBodyRef,
        overlayContainerRef,
        onCommitAdjustSelection,
        onCancelAdjustSelection,
      })
    );

    expect(result.current.draftSelectedText).toBe('beta gamma');
    expect(result.current.hasDraftChanged).toBe(false);
    expect(result.current.canExpandSentence).toBe(true);
    expect(result.current.canExpandParagraph).toBe(true);
    expect(result.current.startBox).toMatchObject({ top: 20, left: 40, width: 20, height: 20 });
    expect(result.current.endBox).toMatchObject({ top: 60, left: 140, width: 20, height: 20 });

    // Step end edge +1 word -> includes "delta"
    act(() => {
      result.current.handleStepAdjustWord('end', 1);
    });
    expect(result.current.draftSelectedText).toContain('delta');
    expect(result.current.hasDraftChanged).toBe(true);
    expect(result.current.effectiveAnnotations[0].selectedText).toBe(
      result.current.draftSelectedText
    );

    // Step start edge by row using mocked DOM offset resolution
    bookmarkGeometryMocks.stepDomOffsetByRow.mockReturnValue(0);
    act(() => {
      result.current.handleStepAdjustRow('start', -1);
    });
    expect(result.current.draftSelectedText.startsWith('Alpha')).toBe(true);

    // Expand to full paragraph chains into trailing/next sentence & paragraph
    act(() => {
      result.current.handleExpandAdjustSentence();
    });
    expect(result.current.draftSelectedText).toBe(
      'Alpha beta gamma delta. Epsilon zeta eta theta.'
    );
    expect(result.current.canExpandParagraph).toBe(true);

    act(() => {
      result.current.handleExpandAdjustParagraph();
    });
    expect(result.current.draftSelectedText).toContain('Second paragraph starts cleanly here.');
    expect(result.current.canExpandParagraph).toBe(false);

    // Commit invokes callback with revised draft text
    act(() => {
      result.current.handleCommitAdjust();
    });
    expect(onCommitAdjustSelection).toHaveBeenCalledWith(SAMPLE_PROSE);

    // Cancel clears draft overrides and delegates
    act(() => {
      result.current.handleCancelAdjust();
    });
    expect(onCancelAdjustSelection).toHaveBeenCalledTimes(1);
    expect(result.current.draftSelectedText).toBe('beta gamma');
  });

  it('tracks window pointer dragging for start and end handles and ignores commit when text is unchanged', () => {
    const ann = makeAdjustingAnnotation('beta gamma');
    const onCommitAdjustSelection = vi.fn();

    const { result } = renderHook(() =>
      useHighlightAdjustSession({
        adjustingAnnotation: ann,
        annotations: [ann],
        contentToDisplay: SAMPLE_PROSE,
        activeChapterIndex: 0,
        fontSize: 18,
        lineHeight: 1.7,
        fontFamily: 'serif',
        columnWidth: 'normal',
        contentBodyRef,
        overlayContainerRef,
        onCommitAdjustSelection,
      })
    );

    // Commit with unchanged selection is a no-op
    act(() => {
      result.current.handleCommitAdjust();
    });
    expect(onCommitAdjustSelection).not.toHaveBeenCalled();

    // Drag start handle toward offset 0 ("Alpha")
    bookmarkGeometryMocks.resolveTextOffsetFromClientPoint.mockReturnValue(0);
    act(() => {
      result.current.handleStartDrag('start');
    });
    expect(result.current.draggingAdjustEdge).toBe('start');

    act(() => {
      window.dispatchEvent(new MouseEvent('mousemove', { clientX: 110, clientY: 110 }));
    });
    expect(result.current.draftSelectedText.startsWith('Alpha')).toBe(true);

    act(() => {
      window.dispatchEvent(new MouseEvent('mouseup'));
    });
    expect(result.current.draggingAdjustEdge).toBeNull();
  });
});
