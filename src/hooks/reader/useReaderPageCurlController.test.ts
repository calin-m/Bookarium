import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  areAnnotationRenderListsEqual,
  useReaderPageCurlController,
  type UseReaderPageCurlControllerOptions,
} from './useReaderPageCurlController';
import type { Annotation } from '@/stores/useAnnotationStore';

const baseAnn: Annotation = {
  id: 'ann-1',
  bookId: 1342,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'Truth universally acknowledged',
  color: 'yellow',
  note: '',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function makeOptions(
  overrides: Partial<UseReaderPageCurlControllerOptions> = {}
): UseReaderPageCurlControllerOptions {
  return {
    mainRef: { current: null },
    pageScrollTopCacheRef: { current: new Map() },
    capturedScrollRef: { current: { top: 0, height: 800 } },
    effectiveTransition: '3d',
    readingMode: 'paginated',
    effectivePageKey: 'p-0-1',
    activeChapterIndex: 0,
    chapterPage: 1,
    chapterTitleText: 'Chapter 1',
    currentPageText: 'Page one text.',
    contentToDisplay: 'Page one text.',
    hasTitleOrAuthor: true,
    pageTurnDirection: 1,
    pageTurnCount: 0,
    lineStepPx: 28,
    bookmarkRow: 0,
    effectiveAnnotations: [],
    prevPagePreview: null,
    nextPagePreview: {
      chapterIndex: 0,
      chapterPage: 2,
      text: 'Page two text.',
    },
    isDraggingBookmark: false,
    hasAdjustingAnnotation: false,
    isLoading: false,
    isError: false,
    onNextPage: vi.fn(),
    onPreviousPage: vi.fn(),
    ...overrides,
  };
}

describe('useReaderPageCurlController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  it('compares annotation render lists accurately', () => {
    expect(areAnnotationRenderListsEqual([baseAnn], [{ ...baseAnn }])).toBe(true);
    expect(areAnnotationRenderListsEqual([baseAnn], [{ ...baseAnn, color: 'amber' }])).toBe(false);
    expect(areAnnotationRenderListsEqual([baseAnn], [])).toBe(false);
  });

  it('handles interactive curl start/move/cancel and triggered 3D turns cleanly', () => {
    const { result, rerender, unmount } = renderHook(
      (props: UseReaderPageCurlControllerOptions) => useReaderPageCurlController(props),
      { initialProps: makeOptions() }
    );

    expect(result.current.canInteractiveCurl).toBe(true);
    expect(result.current.canTurnNext).toBe(true);
    expect(result.current.canTurnPrev).toBe(false);

    act(() => {
      result.current.handleInteractiveCurlStart(1, 0.25, 0.7);
      result.current.handleInteractiveCurlMove(0.45, 0.65);
    });
    expect(result.current.isFlipping3d).toBe(true);
    expect(result.current.activeFlip?.source).toBe('interactive');
    expect(result.current.activeFlip?.underlayHighlightedSentence).toBeUndefined();

    act(() => {
      result.current.handleInteractiveCurlCancel();
    });
    expect(result.current.isFlipping3d).toBe(false);

    // Triggered paginated 3D flip
    rerender(
      makeOptions({
        effectivePageKey: 'p-0-2',
        chapterPage: 2,
        pageTurnCount: 1,
        currentPageText: 'Page two text.',
        contentToDisplay: 'Page two text.',
      })
    );
    expect(result.current.isFlipping3d).toBe(true);
    expect(result.current.activeFlip?.source).toBe('triggered');

    act(() => {
      result.current.clearAllActiveFlips();
    });
    expect(result.current.isFlipping3d).toBe(false);

    unmount();
    vi.useRealTimers();
  });
});
