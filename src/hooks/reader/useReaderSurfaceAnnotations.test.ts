import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import type { ChapterSection } from '@/lib/gutenberg-parser';
import { useReaderSurfaceAnnotations } from './useReaderSurfaceAnnotations';

const makeOwnAnnotation = (overrides: Partial<Annotation> = {}): Annotation => ({
  id: 'own-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'Call me Ishmael.',
  color: 'yellow',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeFellowAnnotation = (overrides: Partial<FellowAnnotation> = {}): FellowAnnotation => ({
  id: 'fellow-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 3,
  selectedText: 'Loomings ahead',
  color: 'amber',
  isFellow: true,
  fellowUsername: 'queequeg',
  fellowDisplayName: 'Queequeg',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const CHAPTERS: ChapterSection[] = [
  {
    id: 1,
    title: 'Ch 1',
    displayTitle: 'Ch 1',
    content: 'p1\np2\np3\np4',
    startPageNumber: 1,
    pageCount: 4,
    pages: ['p1', 'p2', 'p3', 'p4'],
  },
  {
    id: 2,
    title: 'Ch 2',
    displayTitle: 'Ch 2',
    content: 'c2p1\nc2p2',
    startPageNumber: 5,
    pageCount: 2,
    pages: ['c2p1', 'c2p2'],
  },
];

describe('useReaderSurfaceAnnotations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces monotonic Spoiler Shield using furthestReadPosition and filters active + adjacent curl previews', () => {
    const own = makeOwnAnnotation({ id: 'own-overlap', chapterIndex: 0, chapterPage: 1 });
    const fellowVisible = makeFellowAnnotation({
      id: 'fellow-visible',
      chapterIndex: 0,
      chapterPage: 2,
      selectedText: 'Page 2 insight',
    });
    const fellowUnlockedAhead = makeFellowAnnotation({
      id: 'fellow-ch0-p3',
      chapterIndex: 0,
      chapterPage: 3,
      selectedText: 'Already unlocked via furthest page 3',
    });
    const fellowSpoiled = makeFellowAnnotation({
      id: 'fellow-ch0-p4',
      chapterIndex: 0,
      chapterPage: 4,
      selectedText: 'Spoiled page 4 insight',
    });

    const { result, rerender } = renderHook(
      ({ spoilerShieldEnabled }) =>
        useReaderSurfaceAnnotations({
          bookAnnotations: [own],
          bookFellowAnnotations: [fellowVisible, fellowUnlockedAhead, fellowSpoiled],
          spoilerShieldEnabled,
          activeChapterIndex: 0,
          currentChapterPage: 1,
          furthestReadPosition: { chapterIndex: 0, chapterPage: 3 },
          prevPagePreview: null,
          nextPagePreview: { chapterIndex: 0, chapterPage: 2, text: 'p2' },
          pinnedBookmark: null,
          chaptersWithPagination: CHAPTERS,
          resolveReflowedAnnotationPage: vi.fn((_, page) => page),
          urlAnnotationId: null,
          allAnnotations: [own],
          jumpTo: vi.fn(),
          closeDrawer: vi.fn(),
          setActiveAnnotationTargetId: vi.fn(),
        }),
      { initialProps: { spoilerShieldEnabled: true } }
    );

    // Even when viewing page 1, furthest page 3 unlocks fellow annotations up to page 3
    expect(result.current.activeChapterFellowAnnotations.map((a) => a.id)).toEqual([
      'fellow-visible',
      'fellow-ch0-p3',
    ]);
    expect(result.current.activeSurfaceAnnotations.map((a) => a.id)).toEqual([
      'own-overlap',
      'fellow-visible',
      'fellow-ch0-p3',
    ]);
    expect(result.current.nextPageAnnotations?.map((a) => a.id)).toEqual([
      'own-overlap',
      'fellow-visible',
      'fellow-ch0-p3',
    ]);

    // Disabling Spoiler Shield exposes all fellow marginalia including page 4
    rerender({ spoilerShieldEnabled: false });
    expect(result.current.activeChapterFellowAnnotations.map((a) => a.id)).toContain(
      'fellow-ch0-p4'
    );
  });

  it('resolves pinned bookmark reflow coordinates, deep-links urlAnnotationId once populated, and handles annotation jumps', () => {
    const own = makeOwnAnnotation({ id: 'ann-url', chapterIndex: 1, chapterPage: 1 });
    const resolveReflowedAnnotationPage = vi.fn(() => 2);
    const jumpTo = vi.fn();
    const closeDrawer = vi.fn();
    const setActiveAnnotationTargetId = vi.fn();

    const { result } = renderHook(() =>
      useReaderSurfaceAnnotations({
        bookAnnotations: [own],
        bookFellowAnnotations: [],
        spoilerShieldEnabled: true,
        activeChapterIndex: 1,
        currentChapterPage: 2,
        furthestReadPosition: { chapterIndex: 1, chapterPage: 2 },
        prevPagePreview: { chapterIndex: 1, chapterPage: 2, text: 'c2p2' },
        nextPagePreview: null,
        pinnedBookmark: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 5,
          bookmarkRow: 5,
          bookmarkText: 'c2p2 anchor',
        },
        chaptersWithPagination: CHAPTERS,
        resolveReflowedAnnotationPage,
        urlAnnotationId: 'ann-url',
        allAnnotations: [own],
        jumpTo,
        closeDrawer,
        setActiveAnnotationTargetId,
      })
    );

    expect(jumpTo).toHaveBeenCalledWith(1, 2);
    expect(result.current.resolvedPinnedBookmark).toEqual({
      chapterIndex: 1,
      chapterPage: 2,
      bookmarkRow: 5,
      bookmarkText: 'c2p2 anchor',
      chapterTitle: 'Ch 2',
    });
    expect(result.current.isViewingPinnedBookmarkPage).toBe(true);
    // prevPagePreview matches pinnedBookmark chapterIndex (1) and chapterPage (1) mismatch -> undefined
    expect(result.current.prevPageBookmarkRow).toBeUndefined();
    expect(result.current.totalUnifiedAnnotationsCount).toBe(1);

    act(() => {
      result.current.handleJumpToAnnotation(1, 1, 'ann-url');
    });
    expect(setActiveAnnotationTargetId).toHaveBeenCalledWith('ann-url');
    expect(jumpTo).toHaveBeenLastCalledWith(1, 2);
    expect(closeDrawer).toHaveBeenCalledTimes(1);
  });

  it('applies urlAnnotationId once without snapping back when jumpTo identity updates on page flips', () => {
    const ann1 = makeOwnAnnotation({ id: 'ann-once', chapterIndex: 0, chapterPage: 1 });
    const ann2 = makeOwnAnnotation({ id: 'ann-second', chapterIndex: 1, chapterPage: 1 });
    const initialJumpTo = vi.fn();
    const flippedJumpTo = vi.fn();
    const setActiveAnnotationTargetId = vi.fn();

    const { rerender } = renderHook(
      ({ jumpTo, urlAnnotationId, currentChapterPage }) =>
        useReaderSurfaceAnnotations({
          bookAnnotations: [ann1, ann2],
          bookFellowAnnotations: [],
          spoilerShieldEnabled: true,
          activeChapterIndex: 0,
          currentChapterPage,
          furthestReadPosition: { chapterIndex: 0, chapterPage: 1 },
          prevPagePreview: null,
          nextPagePreview: null,
          pinnedBookmark: null,
          chaptersWithPagination: CHAPTERS,
          resolveReflowedAnnotationPage: vi.fn((_, page) => page),
          urlAnnotationId,
          allAnnotations: [ann1, ann2],
          jumpTo,
          closeDrawer: vi.fn(),
          setActiveAnnotationTargetId,
        }),
      {
        initialProps: {
          jumpTo: initialJumpTo,
          urlAnnotationId: 'ann-once' as string | null,
          currentChapterPage: 1,
        },
      }
    );

    expect(initialJumpTo).toHaveBeenCalledTimes(1);
    expect(initialJumpTo).toHaveBeenCalledWith(0, 1);

    // Simulating a page flip: currentChapterPage advances and useReaderSession produces a new jumpTo callback
    rerender({
      jumpTo: flippedJumpTo,
      urlAnnotationId: 'ann-once',
      currentChapterPage: 2,
    });
    expect(flippedJumpTo).not.toHaveBeenCalled();

    // Navigating to a brand-new annotationId still jumps once for that new target
    rerender({
      jumpTo: flippedJumpTo,
      urlAnnotationId: 'ann-second',
      currentChapterPage: 2,
    });
    expect(flippedJumpTo).toHaveBeenCalledTimes(1);
    expect(flippedJumpTo).toHaveBeenCalledWith(1, 1);
  });

  it('credits spreadRightChapterPage for Spoiler Shield visibility and right-leaf pinned bookmark state', () => {
    const rightLeafFellow = {
      id: 'fellow-r2',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 2,
      selectedText: 'Right page quote',
      color: 'amber' as const,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      isFellow: true as const,
      fellowUserId: 'f1',
      fellowUsername: 'alice',
      fellowDisplayName: 'Alice',
    };
    const { result } = renderHook(() =>
      useReaderSurfaceAnnotations({
        bookAnnotations: [],
        bookFellowAnnotations: [rightLeafFellow],
        spoilerShieldEnabled: true,
        activeChapterIndex: 0,
        currentChapterPage: 1,
        spreadRightChapterPage: 2,
        furthestReadPosition: { chapterIndex: 0, chapterPage: 2 },
        prevPagePreview: null,
        nextPagePreview: null,
        pinnedBookmark: {
          chapterIndex: 0,
          chapterPage: 2,
          globalPage: 2,
          bookmarkRow: 3,
        },
        chaptersWithPagination: CHAPTERS,
        resolveReflowedAnnotationPage: vi.fn((_, page) => page),
        urlAnnotationId: null,
        allAnnotations: [],
        jumpTo: vi.fn(),
        closeDrawer: vi.fn(),
        setActiveAnnotationTargetId: vi.fn(),
      })
    );

    expect(result.current.activeChapterFellowAnnotations).toHaveLength(1);
    expect(result.current.isViewingPinnedBookmarkPage).toBe(true);
  });
});
