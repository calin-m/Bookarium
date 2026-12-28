import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useReaderHabitTelemetry } from './useReaderHabitTelemetry';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useReaderStore } from '@/stores/useReaderStore';
import type { CatalogResponse } from '@/types/book.types';

describe('useReaderHabitTelemetry', () => {
  beforeEach(() => {
    useBookshelfStore.getState().clearBookshelf();
    useFellowshipStore.getState().clearFellowshipState();
    useReaderStore.setState({
      currentBook: null,
      readingProgress: {},
      readingPositions: {},
    });
  });

  it('transitions reading status to currently_reading on start and finished at end, and derives symposium companion milestones', () => {
    const setReadingStatus = vi.fn();
    const syncSymposiumProgress = vi.fn();
    const updateBookMetadata = vi.fn();
    const refetch = vi.fn();

    const { result, rerender } = renderHook(
      (props: { isAtEnd: boolean; readingStatus: 'want_to_read' | 'currently_reading' | 'finished' | null }) =>
        useReaderHabitTelemetry({
          numericId: 1342,
          userId: 'user-host',
          isContentLoading: false,
          isContentError: false,
          contentText: 'Sample book content',
          isPlayingTTS: false,
          isAtEnd: props.isAtEnd,
          readingStatus: props.readingStatus,
          setReadingStatus,
          symposiums: [
            {
              id: 'symp-1',
              host_id: 'user-host',
              host_username: 'host_scholar',
              host_display_name: 'Dr. Host',
              fellow_id: 'user-fellow',
              fellow_username: 'fellow_scholar',
              fellow_display_name: 'Dr. Fellow',
              book_id: 1342,
              book_title: 'Pride and Prejudice',
              status: 'active',
              host_chapter: 1,
              host_progress: 20,
              fellow_chapter: 2,
              fellow_progress: 50,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          activeChapterIndex: 1,
          volumeProgress: 30,
          syncSymposiumProgress,
          resolvedIdentity: {
            id: 1342,
            title: 'Pride and Prejudice',
            author: 'Jane Austen',
            displayAuthor: 'Jane Austen',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            primarySubject: 'Fiction',
            subjects: ['Fiction'],
            bookshelves: [],
            languages: ['en'],
            isPublicDomain: true,
          },
          refetch,
          updateBookMetadata,
        }),
      {
        initialProps: { isAtEnd: false, readingStatus: 'want_to_read' },
      }
    );

    expect(updateBookMetadata).toHaveBeenCalledWith(1342, 'Pride and Prejudice', 'Jane Austen');
    expect(setReadingStatus).toHaveBeenCalledWith(1342, 'currently_reading', 'user-host');
    expect(syncSymposiumProgress).toHaveBeenCalledWith(1342, 1, 30);
    expect(result.current.symposiumCompanion).toEqual({
      username: 'fellow_scholar',
      displayName: 'Dr. Fellow',
      isPublic: false,
      progress: 50,
      currentChapterIndex: 2,
    });
    expect(result.current.symposiumMilestoneNotice?.progress).toBe(50);

    act(() => {
      result.current.dismissSymposiumMilestone();
    });
    expect(result.current.symposiumMilestoneNotice).toBeNull();

    rerender({ isAtEnd: true, readingStatus: 'currently_reading' });
    expect(setReadingStatus).toHaveBeenCalledWith(1342, 'finished', 'user-host');
    expect(result.current.isCompletionModalOpen).toBe(true);

    act(() => {
      result.current.dismissCompletionModal();
    });
    expect(result.current.isCompletionModalOpen).toBe(false);
  });

  it('enriches stores from booksData, auto-retries refetch once on content error when lifespans arrive, updates document.title, and derives fellow-side symposium progress', () => {
    const addRecentSpy = vi.spyOn(useBookshelfStore.getState(), 'addRecentBook');
    const enrichSavedSpy = vi.spyOn(useBookshelfStore.getState(), 'enrichSavedBooks');
    const openReaderSpy = vi.spyOn(useReaderStore.getState(), 'openReader');
    const enrichPositionsSpy = vi.spyOn(useReaderStore.getState(), 'enrichReadingPositions');
    const refetch = vi.fn();

    const apiBook = {
      id: 84,
      title: 'Frankenstein; Or, The Modern Prometheus',
      authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
      translators: [],
      subjects: ['Science fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 18000,
    };

    const { result, rerender } = renderHook(() =>
      useReaderHabitTelemetry({
        numericId: 84,
        userId: 'user-fellow',
        isContentLoading: false,
        isContentError: true,
        contentText: undefined,
        isPlayingTTS: false,
        isAtEnd: false,
        readingStatus: 'currently_reading',
        setReadingStatus: vi.fn(),
        symposiums: [
          {
            id: 'symp-84',
            host_id: 'user-host',
            host_username: 'byron',
            host_display_name: 'Lord Byron',
            host_is_public: true,
            fellow_id: 'user-fellow',
            fellow_username: 'mary_s',
            fellow_display_name: 'Mary Shelley',
            book_id: 84,
            book_title: 'Frankenstein',
            status: 'active',
            host_chapter: 4,
            host_progress: 65,
            fellow_chapter: 2,
            fellow_progress: 30,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        ],
        activeChapterIndex: 2,
        volumeProgress: 30,
        syncSymposiumProgress: vi.fn(),
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [apiBook],
        },
        resolvedIdentity: {
          id: 84,
          title: 'Frankenstein',
          author: 'Mary Shelley',
          displayAuthor: 'Mary Shelley',
          authors: apiBook.authors,
          translators: [],
          primarySubject: 'Science fiction',
          subjects: ['Science fiction'],
          bookshelves: [],
          languages: ['en'],
          isPublicDomain: true,
        },
        refetch,
        updateBookMetadata: vi.fn(),
      })
    );

    expect(document.title).toBe('Frankenstein by Mary Shelley — Read Free Online | Bookarium');
    expect(addRecentSpy).toHaveBeenCalledWith(apiBook);
    expect(openReaderSpy).toHaveBeenCalledWith(apiBook);
    expect(enrichSavedSpy).toHaveBeenCalledWith([apiBook]);
    expect(enrichPositionsSpy).toHaveBeenCalledWith([apiBook]);
    expect(refetch).toHaveBeenCalledTimes(1);

    // Re-rendering with same numericId should not trigger an infinite auto-retry loop
    rerender();
    expect(refetch).toHaveBeenCalledTimes(1);

    // Fellow-side companion telemetry reflects the host's progress, chapter, and publicity
    expect(result.current.symposiumCompanion).toEqual({
      username: 'byron',
      displayName: 'Lord Byron',
      isPublic: true,
      progress: 65,
      currentChapterIndex: 4,
    });
  });

  it('gates currently_reading auto-transition to active engagement (page >= 3, chapter > 0, bookmark placed)', () => {
    const setReadingStatus = vi.fn();
    const baseParams = {
      numericId: 1342,
      userId: 'user-1',
      isContentLoading: false,
      isContentError: false,
      contentText: 'Pride and Prejudice opening text',
      isPlayingTTS: false,
      isAtEnd: false,
      readingStatus: null,
      setReadingStatus,
      symposiums: [],
      activeChapterIndex: 0,
      currentChapterPage: 1,
      currentGlobalPage: 1,
      bookmarkRow: 0,
      volumeProgress: 0,
      syncSymposiumProgress: vi.fn(),
      resolvedIdentity: {
        id: 1342,
        title: 'Pride and Prejudice',
        author: 'Jane Austen',
        displayAuthor: 'Jane Austen',
        authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
        translators: [],
        primarySubject: 'Fiction',
        subjects: ['Fiction'],
        bookshelves: [],
        languages: ['en'],
        isPublicDomain: true,
      },
      refetch: vi.fn(),
      updateBookMetadata: vi.fn(),
    };

    // 1. Initial render on Chapter 0, Page 1: should NOT call setReadingStatus
    const { rerender } = renderHook((props: typeof baseParams) => useReaderHabitTelemetry(props), {
      initialProps: baseParams,
    });
    expect(setReadingStatus).not.toHaveBeenCalledWith(1342, 'currently_reading', 'user-1');

    // 2. Turning to Page 2: still below page 3 threshold: should NOT call setReadingStatus
    rerender({
      ...baseParams,
      currentChapterPage: 2,
      currentGlobalPage: 2,
    });
    expect(setReadingStatus).not.toHaveBeenCalledWith(1342, 'currently_reading', 'user-1');

    // 3. Advancing to Page 3: reaches threshold: SHOULD call setReadingStatus
    rerender({
      ...baseParams,
      currentChapterPage: 3,
      currentGlobalPage: 3,
    });
    expect(setReadingStatus).toHaveBeenCalledWith(1342, 'currently_reading', 'user-1');

    // 4. Resetting and setting a line bookmark even on Page 1 should activate currently_reading
    setReadingStatus.mockClear();
    renderHook(() =>
      useReaderHabitTelemetry({
        ...baseParams,
        currentChapterPage: 1,
        currentGlobalPage: 1,
        bookmarkRow: 4,
        bookmarkText: 'It is a truth universally acknowledged',
      })
    );
    expect(setReadingStatus).toHaveBeenCalledWith(1342, 'currently_reading', 'user-1');
  });

  it('heals sparse readingPositions from header fallback without lifespans and from late-arriving API books', () => {
    // 1. Offline / header-only metadata lacking numeric lifespans still heals sparse readingPositions
    useBookshelfStore.setState({ recentBooks: [], savedBooks: [], favoriteBooks: [] });
    useReaderStore.setState({
      readingPositions: {
        9901: {
          chapterIndex: 0,
          chapterPage: 3,
          globalPage: 3,
          lastReadAt: '2026-11-27T10:00:00.000Z',
        },
      },
    });

    const baseProps = {
      userId: 'user-heal-1',
      isContentLoading: false,
      isContentError: false,
      contentText: 'Sample opening chapter text',
      isPlayingTTS: false,
      isAtEnd: false,
      readingStatus: null,
      setReadingStatus: vi.fn(),
      symposiums: [],
      activeChapterIndex: 0,
      currentChapterPage: 1,
      currentGlobalPage: 1,
      bookmarkRow: 0,
      volumeProgress: 0,
      syncSymposiumProgress: vi.fn(),
      refetch: vi.fn(),
      updateBookMetadata: vi.fn(),
    };

    renderHook(() =>
      useReaderHabitTelemetry({
        ...baseProps,
        numericId: 9901,
        booksData: undefined,
        resolvedIdentity: {
          id: 9901,
          title: 'Letters from the Frontier',
          author: 'Clara Vance',
          displayAuthor: 'Clara Vance',
          authors: [{ name: 'Clara Vance', birth_year: null, death_year: null }],
          translators: [],
          primarySubject: 'History',
          subjects: ['History'],
          bookshelves: [],
          languages: ['en'],
          isPublicDomain: true,
        },
      })
    );

    expect(useReaderStore.getState().readingPositions[9901]).toMatchObject({
      bookTitle: 'Letters from the Frontier',
      bookAuthors: ['Clara Vance'],
    });

    // 2. Late-arriving booksData without lifespans heals sparse readingPositions after header initialization
    useReaderStore.setState({ readingPositions: {} });
    const { rerender } = renderHook(
      (props: { booksData?: CatalogResponse }) =>
        useReaderHabitTelemetry({
          ...baseProps,
          numericId: 9902,
          booksData: props.booksData,
          resolvedIdentity: {
            id: 9902,
            title: 'Late Monograph',
            author: '',
            displayAuthor: 'Public Domain Classic',
            authors: [],
            translators: [],
            primarySubject: 'Classic Literature',
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            isPublicDomain: true,
          },
        }),
      { initialProps: { booksData: undefined as CatalogResponse | undefined } }
    );

    act(() => {
      useReaderStore.setState({
        readingPositions: {
          9902: {
            chapterIndex: 0,
            chapterPage: 3,
            globalPage: 3,
            lastReadAt: '2026-11-27T10:05:00.000Z',
          },
        },
      });
    });

    rerender({
      booksData: {
        count: 1,
        next: null,
        previous: null,
        results: [
          {
            id: 9902,
            title: 'Late Monograph',
            authors: [{ name: 'Archival Essayist', birth_year: null, death_year: null }],
            translators: [],
            subjects: ['Essays'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 10,
          },
        ],
      },
    });

    expect(useReaderStore.getState().readingPositions[9902]).toMatchObject({
      bookTitle: 'Late Monograph',
      bookAuthors: ['Archival Essayist'],
    });
  });

  it('flushes pending debounced symposium progress on pagehide and unmount when an active symposium is open', async () => {
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    const flushSpy = vi
      .spyOn(useFellowshipStore.getState(), 'flushPendingSymposiumProgress')
      .mockResolvedValue(undefined);

    const { unmount } = renderHook(() =>
      useReaderHabitTelemetry({
        numericId: 1342,
        userId: 'user-flush-1',
        isContentLoading: false,
        isContentError: false,
        contentText: 'Chapter 1 text',
        isPlayingTTS: false,
        isAtEnd: false,
        readingStatus: 'currently_reading',
        setReadingStatus: vi.fn(),
        symposiums: [
          {
            id: 'sym-flush-1',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-flush-1',
            host_username: 'host_u',
            host_display_name: 'Host',
            fellow_id: 'fellow-2',
            fellow_username: 'fellow_u',
            fellow_display_name: 'Fellow',
            status: 'active',
            host_chapter: 1,
            host_progress: 25,
            fellow_chapter: 1,
            fellow_progress: 30,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
        activeChapterIndex: 1,
        volumeProgress: 25,
        syncSymposiumProgress: vi.fn(),
        resolvedIdentity: {
          id: 1342,
          title: 'Pride and Prejudice',
          author: 'Jane Austen',
          displayAuthor: 'Jane Austen',
          authors: [],
          translators: [],
          primarySubject: 'Fiction',
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          isPublicDomain: true,
        },
        refetch: vi.fn(),
        updateBookMetadata: vi.fn(),
      })
    );

    window.dispatchEvent(new Event('pagehide'));
    expect(flushSpy).toHaveBeenCalledWith('user-flush-1');

    flushSpy.mockClear();
    unmount();
    expect(flushSpy).toHaveBeenCalledWith('user-flush-1');
    flushSpy.mockRestore();
  });

  it('ignores mismatched booksData entries whose id differs from numericId', () => {
    useBookshelfStore.setState({ recentBooks: [], savedBooks: [], favoriteBooks: [] });
    const mismatchBook = {
      id: 9999,
      title: 'Wrong Book',
      authors: [{ name: 'Wrong Author', birth_year: 1800, death_year: 1870 }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10,
    };

    renderHook(() =>
      useReaderHabitTelemetry({
        numericId: 1342,
        userId: undefined,
        isContentLoading: false,
        isContentError: false,
        contentText: 'Sample text',
        isPlayingTTS: false,
        isAtEnd: false,
        readingStatus: null,
        setReadingStatus: vi.fn(),
        symposiums: [],
        activeChapterIndex: 0,
        currentChapterPage: 1,
        currentGlobalPage: 1,
        bookmarkRow: 0,
        volumeProgress: 0,
        syncSymposiumProgress: vi.fn(),
        booksData: { count: 1, next: null, previous: null, results: [mismatchBook] },
        resolvedIdentity: {
          id: 1342,
          title: 'Pride and Prejudice',
          author: 'Jane Austen',
          displayAuthor: 'Jane Austen',
          authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
          translators: [],
          primarySubject: 'Fiction',
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          isPublicDomain: true,
        },
        refetch: vi.fn(),
        updateBookMetadata: vi.fn(),
      })
    );

    expect(useBookshelfStore.getState().recentBooks.find((b) => b.id === 9999)).toBeUndefined();
  });

  it('Batch D (F-09.4): persists dismissed 25% milestone bucket across remounts and re-surfaces at 50%', () => {
    const makeProps = (fellowProgress: number) => ({
      numericId: 1342,
      userId: 'user-host',
      isContentLoading: false,
      isContentError: false,
      contentText: 'Sample book content',
      isPlayingTTS: false,
      isAtEnd: false,
      readingStatus: 'currently_reading' as const,
      setReadingStatus: vi.fn(),
      symposiums: [
        {
          id: 'symp-persist',
          host_id: 'user-host',
          host_username: 'host_scholar',
          host_display_name: 'Dr. Host',
          fellow_id: 'user-fellow',
          fellow_username: 'fellow_scholar',
          fellow_display_name: 'Dr. Fellow',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          status: 'active' as const,
          host_chapter: 1,
          host_progress: 20,
          fellow_chapter: 2,
          fellow_progress: fellowProgress,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      activeChapterIndex: 1,
      volumeProgress: 20,
      syncSymposiumProgress: vi.fn(),
      resolvedIdentity: {
        id: 1342,
        title: 'Pride and Prejudice',
        author: 'Jane Austen',
        displayAuthor: 'Jane Austen',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        primarySubject: 'Fiction',
        subjects: ['Fiction'],
        bookshelves: [],
        languages: ['en'],
        isPublicDomain: true,
      },
      refetch: vi.fn(),
      updateBookMetadata: vi.fn(),
    });

    const first = renderHook(() => useReaderHabitTelemetry(makeProps(30)));
    expect(first.result.current.symposiumMilestoneNotice?.progress).toBe(30);

    act(() => {
      first.result.current.dismissSymposiumMilestone();
    });
    expect(first.result.current.symposiumMilestoneNotice).toBeNull();
    first.unmount();

    // Remount at 40% (same 25% bucket) -> stays dismissed
    const second = renderHook(() => useReaderHabitTelemetry(makeProps(40)));
    expect(second.result.current.symposiumMilestoneNotice).toBeNull();
    second.unmount();

    // Remount at 50% (next bucket) -> re-surfaces automatically
    const third = renderHook(() => useReaderHabitTelemetry(makeProps(50)));
    expect(third.result.current.symposiumMilestoneNotice?.progress).toBe(50);
  });
});
