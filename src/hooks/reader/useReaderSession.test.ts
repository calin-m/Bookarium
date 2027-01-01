import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useReaderSession } from './useReaderSession';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { ChapterSection } from '@/lib/gutenberg-parser';

describe('useReaderSession', () => {
  const mockChapters: ChapterSection[] = [
    {
      id: 1,
      title: 'Chapter 1',
      displayTitle: 'Chapter 1',
      content: 'This is the first chapter content. It has multiple words to paginate.',
      pageCount: 2,
      startPageNumber: 1,
      pages: ['Page 1 content', 'Page 2 content'],
    },
    {
      id: 2,
      title: 'Chapter 2',
      displayTitle: 'Chapter 2',
      content: 'This is the second chapter content.',
      pageCount: 1,
      startPageNumber: 3,
      pages: ['Chapter 2 page 1 content'],
    },
  ];

  beforeEach(() => {
    useReaderStore.setState({
      currentBook: null,
      fontSize: 18,
      lineHeight: 1.75,
      fontFamily: 'serif',
      theme: 'light',
      readingProgress: {},
      readingPositions: {},
    });
    useBookshelfStore.setState({
      bookStatuses: {},
      recentBooks: [],
      savedBooks: [],
    });
    vi.clearAllMocks();
  });

  it('initializes on chapter 0 and page 1', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.currentPageText).toBe('Page 1 content');
    expect(result.current.currentGlobalPage).toBe(1);
    expect(result.current.volumeProgress).toBe(0);
  });

  it('handles next and previous page transitions across chapters', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    // Page 1 -> Page 2 within Chapter 1
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.currentPageText).toBe('Page 2 content');

    // Page 2 Chapter 1 -> Page 1 Chapter 2
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.currentPageText).toBe('Chapter 2 page 1 content');

    // Previous page back to Chapter 1 Page 2
    act(() => {
      result.current.handlePrevPage();
    });
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(2);
  });

  it('allows chapter selection and restart to chapter 0 page 1', async () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    act(() => {
      result.current.handleSelectChapter(1);
    });
    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.currentChapterPage).toBe(1);

    await act(async () => {
      result.current.handleRestart();
    });
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
  });

  it('jumps to target page accurately across chapters', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    // Page 3 falls into Chapter 2, Page 1
    act(() => {
      result.current.handlePageJump(3);
    });
    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.currentChapterPage).toBe(1);
  });

  it('auto-resumes from stored local reading position and triggers notice', async () => {
    useReaderStore.getState().saveReadingPosition(100, {
      chapterIndex: 1,
      chapterPage: 1,
      globalPage: 3,
      lastReadAt: new Date().toISOString(),
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    // Wait for microtask queue
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.resumeNotice).toEqual({
      chapterTitle: 'Chapter 2',
      page: 3,
    });
  });

  it('restores position from cloud when authenticated and local is empty', async () => {
    useAuthStore.setState({
      user: { id: 'user-xyz', email: 'test@example.com' } as any,
    });

    const mockRestore = vi.spyOn(useReaderStore.getState(), 'restoreReadingPositionFromCloud').mockResolvedValue({
      chapterIndex: 1,
      chapterPage: 1,
      globalPage: 3,
      lastReadAt: new Date().toISOString(),
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockRestore).toHaveBeenCalledWith(100, 'user-xyz');
    expect(result.current.activeChapterIndex).toBe(1);
    mockRestore.mockRestore();
  });

  it('does not overwrite readingProgress with 0 and shows completed notice when readingStatus is finished', async () => {
    useReaderStore.getState().setProgress(100, 100);
    useReaderStore.getState().saveReadingPosition(100, {
      chapterIndex: 1,
      chapterPage: 1,
      globalPage: 3,
      lastReadAt: new Date().toISOString(),
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
        readingStatus: 'finished',
      })
    );

    // Flush microtask queue
    await act(async () => {
      await Promise.resolve();
    });

    // Initial mount on Page 1 should NOT overwrite progress to 0
    expect(useReaderStore.getState().readingProgress[100]).toBe(100);
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.resumeNotice).toEqual({
      chapterTitle: 'Completed Volume (100%)',
      page: 1,
    });
  });

  it('handleRestart resets progress to 0 and transitions readingStatus to currently_reading', async () => {
    useReaderStore.getState().setProgress(100, 100);
    useBookshelfStore.setState({
      bookStatuses: { 100: 'finished' },
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
        readingStatus: 'finished',
      })
    );

    await act(async () => {});

    await act(async () => {
      result.current.handleRestart();
    });

    expect(useReaderStore.getState().readingProgress[100]).toBe(0);
    expect(useBookshelfStore.getState().bookStatuses[100]).toBe('currently_reading');
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.resumeNotice).toBeNull();
  });

  it('jumps directly to a specified chapter and page using jumpTo', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    act(() => {
      result.current.jumpTo(1, 1);
    });

    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.currentChapterPage).toBe(1);
  });

  it('works with default internalized hasMounted when not explicitly passed', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 100,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
  });

  it('does not save reading position or progress on initial load when remaining on Page 1', async () => {
    useReaderStore.setState({
      readingPositions: {},
      readingProgress: {},
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 200,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 5,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
    expect(useReaderStore.getState().getReadingPosition(200)).toBeNull();
    expect(useReaderStore.getState().getProgress(200)).toBe(0);
    expect(useReaderStore.getState().readingProgress[200]).toBeUndefined();
  });

  it('keeps reading position null on Page 1 & 2, and records position and progress immediately upon reaching Page 3', async () => {
    useReaderStore.setState({
      readingPositions: {},
      readingProgress: {},
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 300,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 5,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Before advancing: no position saved on Page 1
    expect(useReaderStore.getState().getReadingPosition(300)).toBeNull();

    // Advance to Page 2 (exploratory turn): remains null
    act(() => {
      result.current.handleNextPage();
    });

    expect(result.current.currentChapterPage).toBe(2);
    expect(useReaderStore.getState().getReadingPosition(300)).toBeNull();

    // Advance to Page 3 / Chapter 2 (active reading engagement threshold): records position
    act(() => {
      result.current.handleNextPage();
    });

    expect(result.current.currentGlobalPage).toBe(3);
    const savedPos = useReaderStore.getState().getReadingPosition(300);
    expect(savedPos).not.toBeNull();
    expect(savedPos?.chapterIndex).toBe(1);
    expect(savedPos?.chapterPage).toBe(1);
    expect(savedPos?.globalPage).toBe(3);
    expect(useReaderStore.getState().getProgress(300)).toBeGreaterThan(0);
  });

  it('restores saved bookmarkRow with line resumeNotice, persists setBookmarkRow on Page 1, and resets bookmarkRow on page turn', async () => {
    useReaderStore.setState({
      readingPositions: {
        400: {
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 1,
          bookmarkRow: 7,
          lastReadAt: '2026-10-25T10:00:00.000Z',
        },
      },
      readingProgress: {},
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 400,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 5,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.bookmarkRow).toBe(7);
    expect(result.current.resumeNotice).toEqual(
      expect.objectContaining({
        page: 1,
        row: 8,
      })
    );

    // Move bookmark to row 11 with captured line text
    act(() => {
      result.current.setBookmarkRow(11, 'A specific bookmarked line on page one');
    });
    expect(result.current.bookmarkRow).toBe(11);
    expect(result.current.bookmarkText).toBe('A specific bookmarked line on page one');
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkRow).toBe(11);
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkText).toBe(
      'A specific bookmarked line on page one'
    );

    // Layout reflow adjustment (calling setBookmarkRow without 2nd arg) updates row while preserving bookmarkText
    act(() => {
      result.current.setBookmarkRow(14);
    });
    expect(result.current.bookmarkRow).toBe(14);
    expect(result.current.bookmarkText).toBe('A specific bookmarked line on page one');

    // Turning to next page shows resting state (bookmarkRow = 0) on Page 2 while preserving the pinned Page 1 bookmark in the store
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.bookmarkRow).toBe(0);
    expect(result.current.bookmarkText).toBeUndefined();
    expect(useReaderStore.getState().getReadingPosition(400)?.chapterPage).toBe(1);
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkRow).toBe(14);
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkText).toBe(
      'A specific bookmarked line on page one'
    );

    // Turning back to Page 1 automatically restores the active ribbon on Row 14
    act(() => {
      result.current.handlePrevPage();
    });
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.bookmarkRow).toBe(14);
    expect(result.current.bookmarkText).toBe('A specific bookmarked line on page one');

    // Explicitly clearing bookmark (setBookmarkRow(0)) removes it from both state and store
    act(() => {
      result.current.setBookmarkRow(0);
    });
    expect(result.current.bookmarkRow).toBe(0);
    expect(result.current.bookmarkText).toBeUndefined();
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkRow).toBeUndefined();
    expect(useReaderStore.getState().getReadingPosition(400)?.bookmarkText).toBeUndefined();
  });

  it('preserves an existing ahead bookmark in the store when opening a volume via initialPosition', async () => {
    useReaderStore.setState({
      readingPositions: {
        410: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 3,
          bookmarkRow: 6,
          bookmarkText: 'Chapter 2 page 1 content',
          lastReadAt: '2026-10-25T10:00:00.000Z',
        },
      },
      readingProgress: { 410: 100 },
    });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 410,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
        initialPosition: { chapterIndex: 0, chapterPage: 1 },
      })
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Viewport opens at initialPosition (Chapter 0, Page 1) with resting ribbon
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(1);
    expect(result.current.bookmarkRow).toBe(0);

    // Stored bookmark in Chapter 1 remains intact
    const stored = useReaderStore.getState().getReadingPosition(410);
    expect(stored?.chapterIndex).toBe(1);
    expect(stored?.chapterPage).toBe(1);
    expect(stored?.bookmarkRow).toBe(6);
    expect(stored?.bookmarkText).toBe('Chapter 2 page 1 content');
  });

  it('self-heals chapterPage when bookmarkText shifts to an adjacent page after fontSize re-pagination', async () => {
    const reflowChapters: ChapterSection[] = [
      {
        id: 1,
        title: 'Chapter 1',
        displayTitle: 'Chapter 1',
        content: 'Page one content. Target bookmarked sentence on page two.',
        pages: ['Page one content.', 'Target bookmarked sentence on page two.'],
        pageCount: 2,
        startPageNumber: 1,
      },
    ];

    useReaderStore.setState({
      readingPositions: {
        405: {
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 1,
          bookmarkRow: 5,
          bookmarkText: 'Target bookmarked sentence on page two.',
          lastReadAt: '2026-10-25T10:00:00.000Z',
        },
      },
      readingProgress: {},
    });

    const { result, rerender } = renderHook(
      ({ chapters, fontSize }) =>
        useReaderSession({
          numericId: 405,
          hasMounted: true,
          chaptersWithPagination: chapters,
          totalVolumePages: 2,
          fontSize,
          readingMode: 'paginated',
        }),
      {
        initialProps: {
          chapters: reflowChapters,
          fontSize: 18,
        },
      }
    );

    await act(async () => {
      await Promise.resolve();
    });

    // Automatically resolved to Page 2 where bookmarkText actually lives
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.bookmarkText).toBe('Target bookmarked sentence on page two.');

    // Now simulate a dynamic fontSize change that moves bookmarkText back to Page 1
    const shrunkChapters: ChapterSection[] = [
      {
        ...reflowChapters[0],
        pages: ['Page one content. Target bookmarked sentence on page two.', 'Trailing text.'],
      },
    ];

    rerender({ chapters: shrunkChapters, fontSize: 14 });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.currentChapterPage).toBe(1);
  });

  it('supports initialPosition override, scroll mode content, dynamic pagination fallback, within-chapter prevPage, and dismissResumeNotice', async () => {
    vi.useFakeTimers();
    try {
      const chaptersWithoutPrecomputedPages: ChapterSection[] = [
        {
          id: 1,
          title: '',
          displayTitle: '',
          content: 'Word '.repeat(600),
          pageCount: 2,
          startPageNumber: 1,
        },
        {
          id: 2,
          title: '',
          displayTitle: '',
          content: 'Second chapter content',
          pageCount: 1,
          startPageNumber: 3,
        },
      ];

      const { result, rerender } = renderHook(
        ({ mode }: { mode: 'paginated' | 'scroll' }) =>
          useReaderSession({
            numericId: 500,
            hasMounted: true,
            chaptersWithPagination: chaptersWithoutPrecomputedPages,
            totalVolumePages: 3,
            fontSize: 18,
            readingMode: mode,
            initialPosition: { chapterIndex: 1, chapterPage: 1 },
          }),
        { initialProps: { mode: 'paginated' } }
      );

      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current.activeChapterIndex).toBe(1);
      expect(result.current.currentChapterPage).toBe(1);
      expect(result.current.resumeNotice).toEqual({
        chapterTitle: 'Chapter 1',
        page: 3,
      });

      // Dismiss resume notice manually
      act(() => {
        result.current.dismissResumeNotice();
      });
      expect(result.current.resumeNotice).toBeNull();

      // Switch to Chapter 0 Page 2 and test handlePrevPage within the same chapter (currentChapterPage > 1)
      act(() => {
        result.current.jumpTo(0, 2);
      });
      expect(result.current.currentChapterPage).toBe(2);
      act(() => {
        result.current.handlePrevPage();
      });
      expect(result.current.activeChapterIndex).toBe(0);
      expect(result.current.currentChapterPage).toBe(1);

      // Switch to scroll mode and verify full chapter content is returned
      rerender({ mode: 'scroll' });
      expect(result.current.currentPageText).toBe('Word '.repeat(600));

      act(() => {
        vi.advanceTimersByTime(4500);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves localPos.lastReadAt on passive restore and adopts a newer cloud bookmark from another device', async () => {
    useAuthStore.setState({
      user: { id: 'user-cross-device', email: 'scholar@example.com' } as any,
    });

    // Tablet has an older local position at Row 5 (T0)
    useReaderStore.setState({
      readingPositions: {
        600: {
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 1,
          bookmarkRow: 5,
          bookmarkText: 'Page 1 content',
          lastReadAt: '2026-10-30T10:00:00.000Z',
        },
      },
      readingProgress: { 600: 10 },
    });

    // Phone saved a newer bookmark in cloud at Page 2, Row 14 (T1 > T0)
    const mockRestore = vi
      .spyOn(useReaderStore.getState(), 'restoreReadingPositionFromCloud')
      .mockResolvedValue({
        chapterIndex: 0,
        chapterPage: 2,
        globalPage: 2,
        bookmarkRow: 14,
        bookmarkText: 'Page 2 content',
        lastReadAt: '2026-10-30T12:00:00.000Z',
      });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 600,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockRestore).toHaveBeenCalledWith(600, 'user-cross-device');
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.bookmarkRow).toBe(14);
    expect(result.current.bookmarkText).toBe('Page 2 content');
    expect(result.current.resumeNotice).toEqual(
      expect.objectContaining({
        page: 2,
        row: 15,
      })
    );

    // Also adopts a newer store position pushed later by syncWithCloud
    act(() => {
      useReaderStore.setState({
        readingPositions: {
          600: {
            chapterIndex: 1,
            chapterPage: 1,
            globalPage: 3,
            bookmarkRow: 8,
            bookmarkText: 'Chapter 2 page 1 content',
            lastReadAt: '2026-10-30T14:00:00.000Z',
          },
        },
      });
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.bookmarkRow).toBe(8);
    expect(result.current.bookmarkText).toBe('Chapter 2 page 1 content');

    // Simulating ReaderSurface layout reflow ({ isLayoutSync: true }) preserves restoredPositionRef
    // and still allows adopting an even newer cloud bookmark when the user has not manually navigated
    act(() => {
      result.current.setBookmarkRow(11, 'Chapter 2 page 1 content', { isLayoutSync: true });
    });
    expect(result.current.bookmarkRow).toBe(11);

    act(() => {
      useReaderStore.setState({
        readingPositions: {
          600: {
            chapterIndex: 0,
            chapterPage: 2,
            globalPage: 2,
            bookmarkRow: 19,
            bookmarkText: 'Page 2 content',
            lastReadAt: '2026-10-30T16:00:00.000Z',
          },
        },
      });
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.bookmarkRow).toBe(19);
    mockRestore.mockRestore();
  });

  it('exposes decoupled pinnedBookmark coordinates across page turns, clear, and restart', () => {
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 700,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    expect(result.current.pinnedBookmark).toBeNull();

    // Pin bookmark on Chapter 0, Page 1 at row 9
    act(() => {
      result.current.setBookmarkRow(9, 'Pinned sentence on page one');
    });

    expect(result.current.pinnedBookmark).toEqual(
      expect.objectContaining({
        chapterIndex: 0,
        chapterPage: 1,
        globalPage: 1,
        bookmarkRow: 9,
        bookmarkText: 'Pinned sentence on page one',
      })
    );

    // Passive turn to Page 2 keeps pinnedBookmark pointing at Chapter 0, Page 1 while bookmarkRow resets to 0
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.bookmarkRow).toBe(0);
    expect(result.current.pinnedBookmark).toEqual(
      expect.objectContaining({
        chapterIndex: 0,
        chapterPage: 1,
        bookmarkRow: 9,
        bookmarkText: 'Pinned sentence on page one',
      })
    );

    // Jump back to Page 1 and clear bookmark -> pinnedBookmark returns to null
    act(() => {
      result.current.jumpTo(0, 1);
    });
    act(() => {
      result.current.setBookmarkRow(0);
    });
    expect(result.current.pinnedBookmark).toBeNull();

    // Set bookmark again and restart book -> pinnedBookmark returns to null
    act(() => {
      result.current.setBookmarkRow(4, 'Another pinned sentence');
    });
    expect(result.current.pinnedBookmark?.bookmarkRow).toBe(4);
    act(() => {
      result.current.handleRestart();
    });
    expect(result.current.pinnedBookmark).toBeNull();
  });

  it('persists caller-supplied bookMetadata during Page 3+ saves and restart when currentBook is unset', () => {
    useReaderStore.setState({ currentBook: null, readingPositions: {}, readingProgress: {} });

    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 912,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
        bookMetadata: {
          bookTitle: 'Direct Client Navigation Volume',
          bookAuthors: ['Austen, Jane (1775-1817)'],
          coverUrl: '/api/books/content?id=912&type=cover',
        },
      })
    );

    act(() => {
      result.current.jumpTo(1, 1);
    });

    expect(useReaderStore.getState().readingPositions[912]).toMatchObject({
      chapterIndex: 1,
      chapterPage: 1,
      bookTitle: 'Direct Client Navigation Volume',
      bookAuthors: ['Austen, Jane (1775-1817)'],
      coverUrl: '/api/books/content?id=912&type=cover',
    });

    act(() => {
      result.current.handleRestart();
    });

    expect(useReaderStore.getState().readingPositions[912]).toBeUndefined();
    expect(useReaderStore.getState().readingProgress[912]).toBe(0);
  });

  it('tracks bidirectional pageTurnDirection and navigation-only pageTurnCount without firing on layout reflow', () => {
    const multiPageChapters = [
      { ...mockChapters[0], pageCount: 3, pages: ['Page 1', 'Page 2', 'Page 3'] },
      { ...mockChapters[1], pageCount: 2, pages: ['Ch2 Page 1', 'Ch2 Page 2'] },
    ];
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 913,
        hasMounted: true,
        chaptersWithPagination: multiPageChapters,
        totalVolumePages: 5,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    expect(result.current.pageTurnCount).toBe(0);
    expect(result.current.pageTurnDirection).toBe(1);

    // Forward page turn (+1)
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.pageTurnCount).toBe(1);
    expect(result.current.pageTurnDirection).toBe(1);

    // Layout bookmark adjustment does NOT increment pageTurnCount
    act(() => {
      result.current.setBookmarkRow(2, 'Page 2 snippet', { isLayoutSync: true });
    });
    expect(result.current.pageTurnCount).toBe(1);

    // Backward page turn (-1)
    act(() => {
      result.current.handlePrevPage();
    });
    expect(result.current.pageTurnCount).toBe(2);
    expect(result.current.pageTurnDirection).toBe(-1);

    // Forward jump to chapter 2
    act(() => {
      result.current.handleSelectChapter(1);
    });
    expect(result.current.pageTurnCount).toBe(3);
    expect(result.current.pageTurnDirection).toBe(1);

    // Page jump backward to global page 1
    act(() => {
      result.current.handlePageJump(1);
    });
    expect(result.current.pageTurnCount).toBe(4);
    expect(result.current.pageTurnDirection).toBe(-1);

    // JumpTo forward & handleRestart backward
    act(() => {
      result.current.jumpTo(1, 2);
    });
    expect(result.current.pageTurnCount).toBe(5);
    expect(result.current.pageTurnDirection).toBe(1);

    act(() => {
      result.current.handleRestart();
    });
    expect(result.current.pageTurnCount).toBe(6);
    expect(result.current.pageTurnDirection).toBe(-1);
  });

  it('derives read-only prevPagePreview and nextPagePreview across chapter and volume boundaries without mutating session state', () => {
    const multiPageChapters = [
      { ...mockChapters[0], pageCount: 2, pages: ['Ch1 P1 prose', 'Ch1 P2 prose'] },
      { ...mockChapters[1], pageCount: 2, pages: ['Ch2 P1 prose', 'Ch2 P2 prose'] },
    ];
    const { result, rerender } = renderHook(
      ({ readingMode }: { readingMode: 'paginated' | 'scroll' }) =>
        useReaderSession({
          numericId: 914,
          hasMounted: true,
          chaptersWithPagination: multiPageChapters,
          totalVolumePages: 4,
          fontSize: 18,
          readingMode,
        }),
      { initialProps: { readingMode: 'paginated' as 'paginated' | 'scroll' } }
    );

    // At start of book (Ch1 P1): prev is null, next is Ch1 P2
    expect(result.current.prevPagePreview).toBeNull();
    expect(result.current.nextPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 0, chapterPage: 2, text: 'Ch1 P2 prose' })
    );

    // Advance to Ch1 P2: prev is Ch1 P1, next crosses boundary to Ch2 P1
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.prevPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 0, chapterPage: 1, text: 'Ch1 P1 prose' })
    );
    expect(result.current.nextPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 1, chapterPage: 1, text: 'Ch2 P1 prose' })
    );

    // Advance to Ch2 P1: prev crosses boundary to Ch1 P2, next is Ch2 P2
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.prevPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 0, chapterPage: 2, text: 'Ch1 P2 prose' })
    );
    expect(result.current.nextPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 1, chapterPage: 2, text: 'Ch2 P2 prose' })
    );

    // Advance to final page (Ch2 P2): prev is Ch2 P1, next is null
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.prevPagePreview).toEqual(
      expect.objectContaining({ chapterIndex: 1, chapterPage: 1, text: 'Ch2 P1 prose' })
    );
    expect(result.current.nextPagePreview).toBeNull();
    expect(result.current.pageTurnCount).toBe(3);

    // Scroll mode disables paginated adjacent previews
    rerender({ readingMode: 'scroll' });
    expect(result.current.prevPagePreview).toBeNull();
    expect(result.current.nextPagePreview).toBeNull();
  });

  it('tracks monotonic furthestReadPosition across forward progress, backward review, bookmark jumps, and handleRestart', () => {
    const multiPageChapters = [
      { ...mockChapters[0], pageCount: 2, pages: ['Ch1 P1 prose', 'Ch1 P2 prose'] },
      { ...mockChapters[1], pageCount: 2, pages: ['Ch2 P1 prose', 'Ch2 P2 prose'] },
    ];
    useReaderStore.setState({
      readingPositions: {
        915: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 3,
          lastReadAt: '2026-12-01T10:00:00.000Z',
        },
      },
    });

    const { result, unmount } = renderHook(() =>
      useReaderSession({
        numericId: 915,
        hasMounted: true,
        chaptersWithPagination: multiPageChapters,
        totalVolumePages: 4,
        fontSize: 18,
        readingMode: 'paginated',
        initialPosition: { chapterIndex: 0, chapterPage: 1 },
      })
    );

    // Restoring to an earlier initialPosition preserves stored reading progress high-water coordinate
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 1, chapterPage: 1 });

    // Jumping forward past high-water advances furthestReadPosition
    act(() => {
      result.current.jumpTo(1, 2);
    });
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 1, chapterPage: 2 });

    // Stepping backward preserves furthestReadPosition
    act(() => {
      result.current.handlePrevPage();
    });
    act(() => {
      result.current.handlePrevPage();
    });
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.currentChapterPage).toBe(2);
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 1, chapterPage: 2 });

    // Explicit restart resets furthestReadPosition cleanly back to Chapter 0, Page 1
    act(() => {
      result.current.handleRestart();
    });
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 0, chapterPage: 1 });

    // Moving forward after restart increments normally
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 0, chapterPage: 2 });
    unmount();
  });

  it('prevents stale cloud restore from overwriting manual jumpTo and auto-dismisses cross-device resume notice', async () => {
    useAuthStore.setState({
      user: { id: 'user-race', email: 'race@bookarium.test' } as unknown as ReturnType<
        typeof useAuthStore.getState
      >['user'],
    });

    let resolveCloudRestore!: (val: {
      chapterIndex: number;
      chapterPage: number;
      globalPage: number;
      bookmarkRow?: number;
      bookmarkText?: string;
      lastReadAt: string;
    }) => void;
    const mockRestore = vi
      .spyOn(useReaderStore.getState(), 'restoreReadingPositionFromCloud')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveCloudRestore = resolve;
          })
      );

    const { result: jumpResult, unmount: unmountJump } = renderHook(() =>
      useReaderSession({
        numericId: 701,
        hasMounted: true,
        chaptersWithPagination: mockChapters,
        totalVolumePages: 3,
        fontSize: 18,
        readingMode: 'paginated',
      })
    );

    act(() => {
      jumpResult.current.jumpTo(1, 1);
    });
    expect(jumpResult.current.activeChapterIndex).toBe(1);

    await act(async () => {
      resolveCloudRestore({
        chapterIndex: 0,
        chapterPage: 2,
        globalPage: 2,
        lastReadAt: '2026-10-30T12:00:00.000Z',
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(jumpResult.current.activeChapterIndex).toBe(1);
    expect(jumpResult.current.currentChapterPage).toBe(1);
    unmountJump();

    // Cross-device resume notice auto-dismisses after 4000ms
    vi.useFakeTimers();
    try {
      mockRestore.mockResolvedValueOnce({
        chapterIndex: 0,
        chapterPage: 2,
        globalPage: 2,
        bookmarkRow: 4,
        bookmarkText: 'Page 2 content',
        lastReadAt: '2026-10-30T14:00:00.000Z',
      });

      const { result: noticeResult, unmount: unmountNotice } = renderHook(() =>
        useReaderSession({
          numericId: 702,
          hasMounted: true,
          chaptersWithPagination: mockChapters,
          totalVolumePages: 3,
          fontSize: 18,
          readingMode: 'paginated',
        })
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(noticeResult.current.resumeNotice).toEqual(
        expect.objectContaining({ page: 2, row: 5 })
      );

      act(() => {
        vi.advanceTimersByTime(4100);
      });

      expect(noticeResult.current.resumeNotice).toBeNull();
      unmountNotice();
    } finally {
      vi.useRealTimers();
      mockRestore.mockRestore();
    }
  });

  it('steps chapter-aligned odd/even dual-page spreads (±2), credits right leaf progress/high-water, and tracks right-leaf bookmarks', () => {
    const spreadChapters = [
      { ...mockChapters[0], pageCount: 3, startPageNumber: 1, pages: ['Ch1 P1', 'Ch1 P2', 'Ch1 P3'] },
      { ...mockChapters[1], pageCount: 2, startPageNumber: 4, pages: ['Ch2 P1', 'Ch2 P2'] },
    ];
    const { result } = renderHook(() =>
      useReaderSession({
        numericId: 920,
        hasMounted: true,
        chaptersWithPagination: spreadChapters,
        totalVolumePages: 5,
        fontSize: 18,
        readingMode: 'paginated',
        isSpreadActive: true,
      })
    );

    expect(result.current.spreadLeftPage).toBe(1);
    expect(result.current.spreadRightPage).toBe(2);
    expect(result.current.currentPageText).toBe('Ch1 P1');
    expect(result.current.rightPageText).toBe('Ch1 P2');
    expect(result.current.currentGlobalRightPage).toBe(2);
    expect(result.current.maxVisibleGlobalPage).toBe(2);
    expect(result.current.furthestReadPosition).toEqual({ chapterIndex: 0, chapterPage: 2 });

    // Pin bookmark on right leaf (page 2)
    act(() => {
      result.current.setBookmarkRow(3, 'Ch1 P2', { targetChapterPage: 2 });
    });
    expect(result.current.bookmarkSide).toBe('right');
    expect(result.current.bookmarkRow).toBe(3);

    // Step forward +2 to trailing odd page 3 of chapter 1 (right leaf is null)
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.spreadLeftPage).toBe(3);
    expect(result.current.spreadRightPage).toBeNull();
    expect(result.current.rightPageText).toBe('');
    expect(result.current.bookmarkSide).toBeNull();

    // Step forward crosses to chapter 2 page 1–2
    act(() => {
      result.current.handleNextPage();
    });
    expect(result.current.activeChapterIndex).toBe(1);
    expect(result.current.spreadLeftPage).toBe(1);
    expect(result.current.spreadRightPage).toBe(2);
    expect(result.current.volumeProgress).toBe(100);

    // Step back aligns to odd spread start of chapter 1 (page 3)
    act(() => {
      result.current.handlePrevPage();
    });
    expect(result.current.activeChapterIndex).toBe(0);
    expect(result.current.spreadLeftPage).toBe(3);
    expect(result.current.spreadRightPage).toBeNull();
  });
});
