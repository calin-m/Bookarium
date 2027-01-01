import { describe, it, expect } from 'vitest';
import type { ChapterSection } from '@/lib/gutenberg-parser';
import {
  maxReadingCoordinate,
  resolveSavedCoordinateForChapters,
  buildResumeNoticeFromResolved,
  shouldAdoptIncomingReadingPosition,
  resolveChapterPages,
  resolveAdjacentPagePreviews,
  alignPageToSpreadStart,
  resolveSpreadPair,
  computeVolumeProgress,
  computeNextPinnedBookmark,
  computePageTurnDirection,
  resolvePageJumpTarget,
  evaluateReadingPositionPersistence,
} from './reader-session-coordinates';

const SAMPLE_CHAPTERS: ChapterSection[] = [
  {
    id: 0,
    title: 'Chapter I',
    displayTitle: 'Loomings',
    content: 'Page one text.\n\nCall me Ishmael.',
    pages: ['Page one text.', 'Call me Ishmael.'],
    startPageNumber: 1,
    pageCount: 2,
  },
  {
    id: 1,
    title: 'Chapter II',
    displayTitle: 'The Carpet-Bag',
    content: 'Chapter two page one.\n\nChapter two page two.',
    pages: ['Chapter two page one.', 'Chapter two page two.'],
    startPageNumber: 3,
    pageCount: 2,
  },
];

describe('reader-session-coordinates', () => {
  it('compares reading coordinates lexicographically', () => {
    expect(
      maxReadingCoordinate({ chapterIndex: 0, chapterPage: 2 }, { chapterIndex: 1, chapterPage: 1 })
    ).toEqual({ chapterIndex: 1, chapterPage: 1 });
    expect(
      maxReadingCoordinate({ chapterIndex: 1, chapterPage: 3 }, { chapterIndex: 1, chapterPage: 2 })
    ).toEqual({ chapterIndex: 1, chapterPage: 3 });
  });

  it('resolves reflowed coordinates by bookmarkText and formats resume notices', () => {
    const resolved = resolveSavedCoordinateForChapters(
      { chapterIndex: 0, chapterPage: 1, bookmarkText: 'Call me Ishmael', bookmarkRow: 2 },
      SAMPLE_CHAPTERS
    );
    expect(resolved.clampedChap).toBe(0);
    expect(resolved.clampedPage).toBe(2);
    expect(resolved.savedGlobalPage).toBe(2);
    expect(buildResumeNoticeFromResolved(resolved)).toEqual({
      chapterTitle: 'Loomings',
      page: 2,
      row: 3,
    });
  });

  it('adopts newer or bookmarkText-enriched incoming positions only', () => {
    expect(
      shouldAdoptIncomingReadingPosition({
        hasCurrent: true,
        currentLastReadAt: '2026-12-01T00:00:00.000Z',
        incomingLastReadAt: '2026-12-02T00:00:00.000Z',
      })
    ).toBe(true);

    expect(
      shouldAdoptIncomingReadingPosition({
        hasCurrent: true,
        currentLastReadAt: '2026-12-02T00:00:00.000Z',
        currentBookmarkText: undefined,
        incomingLastReadAt: '2026-12-02T00:00:00.000Z',
        incomingBookmarkText: 'Saved phrase',
      })
    ).toBe(true);

    expect(
      shouldAdoptIncomingReadingPosition({
        hasCurrent: true,
        currentLastReadAt: '2026-12-03T00:00:00.000Z',
        currentBookmarkText: 'Existing',
        incomingLastReadAt: '2026-12-02T00:00:00.000Z',
      })
    ).toBe(false);
  });

  it('computes adjacent page previews across chapter boundaries in paginated mode only', () => {
    expect(resolveChapterPages(undefined, 18)).toEqual([]);

    const scrollPreviews = resolveAdjacentPagePreviews({
      readingMode: 'scroll',
      chaptersWithPagination: SAMPLE_CHAPTERS,
      activeChapterIndex: 0,
      currentChapterPage: 1,
      activeChapter: SAMPLE_CHAPTERS[0],
      activeChapterPageCount: 2,
      fontSize: 18,
    });
    expect(scrollPreviews).toEqual({ prevPagePreview: null, nextPagePreview: null });

    const crossBoundary = resolveAdjacentPagePreviews({
      readingMode: 'paginated',
      chaptersWithPagination: SAMPLE_CHAPTERS,
      activeChapterIndex: 0,
      currentChapterPage: 2,
      activeChapter: SAMPLE_CHAPTERS[0],
      activeChapterPageCount: 2,
      fontSize: 18,
    });
    expect(crossBoundary.prevPagePreview?.text).toBe('Page one text.');
    expect(crossBoundary.nextPagePreview).toMatchObject({
      chapterIndex: 1,
      chapterPage: 1,
      text: 'Chapter two page one.',
    });
  });

  it('aligns dual-page spread coordinates to chapter-aligned odd/even pairs', () => {
    expect(alignPageToSpreadStart(1, 5)).toBe(1);
    expect(alignPageToSpreadStart(2, 5)).toBe(1);
    expect(alignPageToSpreadStart(4, 5)).toBe(3);
    expect(alignPageToSpreadStart(5, 5)).toBe(5);
    expect(alignPageToSpreadStart(99, 5)).toBe(5);

    expect(resolveSpreadPair(2, 5, false)).toEqual({
      leftPage: 2,
      rightPage: null,
      maxVisiblePage: 2,
    });
    expect(resolveSpreadPair(2, 5, true)).toEqual({
      leftPage: 1,
      rightPage: 2,
      maxVisiblePage: 2,
    });
    expect(resolveSpreadPair(5, 5, true)).toEqual({
      leftPage: 5,
      rightPage: null,
      maxVisiblePage: 5,
    });
  });

  it('persists right-leaf targetChapterPage and targetGlobalPage when pinning bookmarks', () => {
    const res = computeNextPinnedBookmark({
      prev: null,
      restored: null,
      row: 4,
      nextBookmarkText: 'Right leaf sentence',
      activeChapterIndex: 0,
      currentChapterPage: 1,
      currentGlobalPage: 1,
      targetChapterPage: 2,
      targetGlobalPage: 2,
    });
    expect(res.nextPinned).toMatchObject({
      chapterIndex: 0,
      chapterPage: 2,
      globalPage: 2,
      bookmarkRow: 4,
      bookmarkText: 'Right leaf sentence',
    });
  });

  it('computes volume progress, directions, page jumps, and bookmark transitions', () => {
    expect(computeVolumeProgress(1, 5)).toBe(0);
    expect(computeVolumeProgress(3, 5)).toBe(50);
    expect(computeVolumeProgress(5, 5)).toBe(100);

    expect(computePageTurnDirection(1, 2, 0, 1)).toBe(-1);
    expect(computePageTurnDirection(0, 2, 1, 1)).toBe(1);

    expect(resolvePageJumpTarget(SAMPLE_CHAPTERS, 3)).toEqual({ chapterIndex: 1, chapterPage: 1 });
    expect(resolvePageJumpTarget(SAMPLE_CHAPTERS, 99)).toBeNull();

    const cleared = computeNextPinnedBookmark({
      prev: { chapterIndex: 0, chapterPage: 1, globalPage: 1, bookmarkRow: 2 },
      restored: null,
      row: 0,
      activeChapterIndex: 0,
      currentChapterPage: 1,
      currentGlobalPage: 1,
    });
    expect(cleared).toEqual({ clampedRow: 0, nextPinned: null, nextRestored: null });

    const updated = computeNextPinnedBookmark({
      prev: null,
      restored: { chapterIndex: 0, chapterPage: 1, bookmarkRow: 1, lastReadAt: '2026-12-01T00:00:00Z' },
      row: 3,
      nextBookmarkText: 'Line three',
      isLayoutSync: true,
      activeChapterIndex: 0,
      currentChapterPage: 1,
      currentGlobalPage: 1,
    });
    expect(updated.nextPinned?.bookmarkRow).toBe(3);
    expect(updated.nextRestored?.bookmarkText).toBe('Line three');
  });

  it('deduplicates unchanged restores and builds save payloads when dirty', () => {
    const unchanged = evaluateReadingPositionPersistence({
      pinnedBookmark: null,
      restored: { chapterIndex: 0, chapterPage: 2, bookmarkRow: 0, lastReadAt: '2026-12-01T00:00:00Z' },
      existingStored: { chapterIndex: 0, chapterPage: 2 },
      hasUserModifiedSession: false,
      activeChapterIndex: 0,
      currentChapterPage: 2,
      currentGlobalPage: 2,
      bookMetadata: undefined,
      nowIso: '2026-12-05T00:00:00Z',
    });
    expect(unchanged.shouldPersist).toBe(false);

    const dirty = evaluateReadingPositionPersistence({
      pinnedBookmark: null,
      restored: null,
      existingStored: undefined,
      hasUserModifiedSession: true,
      activeChapterIndex: 1,
      currentChapterPage: 1,
      currentGlobalPage: 3,
      bookMetadata: { bookTitle: 'Moby-Dick', bookAuthors: ['Herman Melville'] },
      nowIso: '2026-12-05T00:00:00Z',
    });
    expect(dirty.shouldPersist).toBe(true);
    expect(dirty.payload).toEqual({
      chapterIndex: 1,
      chapterPage: 1,
      globalPage: 3,
      bookTitle: 'Moby-Dick',
      bookAuthors: ['Herman Melville'],
      lastReadAt: '2026-12-05T00:00:00Z',
    });
  });
});
