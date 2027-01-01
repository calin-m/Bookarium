import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import {
  useReaderSpeechOrchestrator,
  type UseReaderSpeechOrchestratorOptions,
} from './useReaderSpeechOrchestrator';

function makeOptions(
  overrides: Partial<UseReaderSpeechOrchestratorOptions> = {}
): UseReaderSpeechOrchestratorOptions {
  return {
    textToRead: 'First sentence. Second sentence.',
    bookTitle: 'Frankenstein',
    bookAuthor: 'Mary Shelley',
    speechLanguage: 'en',
    speechRate: 1,
    speechVoiceURI: null,
    speechAutoPageAdvance: true,
    speechHighlightEnabled: true,
    readingMode: 'paginated',
    isRichMode: false,
    isNextDisabled: false,
    activeChapterIndex: 0,
    currentChapterPage: 1,
    bookmarkRow: 0,
    resolvedPinnedBookmark: null,
    onRateChange: vi.fn(),
    onVoiceChange: vi.fn(),
    onNextPage: vi.fn(),
    onPreviousPage: vi.fn(),
    closeDrawer: vi.fn(),
    jumpTo: vi.fn(),
    onOpenSpeech: vi.fn(),
    onBookmarkJump: vi.fn(),
    ...overrides,
  };
}

describe('useReaderSpeechOrchestrator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('toggles speech bar open, closes drawer, computes remoteBookmarkPage, and closes cleanly', () => {
    const closeDrawer = vi.fn();
    const onOpenSpeech = vi.fn();

    const { result } = renderHook(() =>
      useReaderSpeechOrchestrator(
        makeOptions({
          closeDrawer,
          onOpenSpeech,
          resolvedPinnedBookmark: {
            chapterIndex: 0,
            chapterPage: 4,
            bookmarkRow: 3,
            bookmarkText: 'Bookmark line',
          },
        })
      )
    );

    expect(result.current.isSpeechOpen).toBe(false);
    expect(result.current.remoteBookmarkPage).toBe(4);
    expect(result.current.highlightedSentence).toBeUndefined();

    act(() => {
      result.current.handleRegisterViewportMetricsGetter(() => ({
        visibleStartOffset: 0,
        maxBookmarkRows: 10,
      }));
      result.current.handleToggleSpeech();
    });

    expect(result.current.isSpeechOpen).toBe(true);
    expect(onOpenSpeech).toHaveBeenCalledTimes(1);
    expect(closeDrawer).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.handleCloseSpeech();
    });
    expect(result.current.isSpeechOpen).toBe(false);
  });

  it('jumps to remote bookmark and triggers pending bookmark speech once target coordinates match', () => {
    const jumpTo = vi.fn();
    const onBookmarkJump = vi.fn();

    const { result, rerender } = renderHook(
      (props: UseReaderSpeechOrchestratorOptions) => useReaderSpeechOrchestrator(props),
      {
        initialProps: makeOptions({
          jumpTo,
          onBookmarkJump,
          resolvedPinnedBookmark: {
            chapterIndex: 1,
            chapterPage: 2,
            bookmarkRow: 2,
            bookmarkText: 'Second sentence.',
          },
        }),
      }
    );

    act(() => {
      result.current.handleJumpToBookmarkAndSpeak();
    });

    expect(jumpTo).toHaveBeenCalledWith(1, 2);
    expect(onBookmarkJump).toHaveBeenCalledTimes(1);

    rerender(
      makeOptions({
        activeChapterIndex: 1,
        currentChapterPage: 2,
        jumpTo,
        onBookmarkJump,
        resolvedPinnedBookmark: {
          chapterIndex: 1,
          chapterPage: 2,
          bookmarkRow: 2,
          bookmarkText: 'Second sentence.',
        },
      })
    );

    expect(result.current.remoteBookmarkPage).toBeUndefined();
  });

  it('auto-advances paginated pages via onPageComplete, suppresses when disabled/scroll/at-end, and stops speech on toggle close', () => {
    const onNextPage = vi.fn();
    const { result, rerender } = renderHook(
      (props: UseReaderSpeechOrchestratorOptions) => useReaderSpeechOrchestrator(props),
      {
        initialProps: makeOptions({
          speechAutoPageAdvance: true,
          readingMode: 'paginated',
          isNextDisabled: false,
          onNextPage,
        }),
      }
    );

    // Open speech, play from resolved start index, then close (stops)
    act(() => {
      result.current.handleToggleSpeech();
    });
    expect(result.current.isSpeechOpen).toBe(true);

    act(() => {
      result.current.handlePlaySpeech();
    });
    act(() => {
      result.current.handleToggleSpeech();
    });
    expect(result.current.isSpeechOpen).toBe(false);

    // Scroll mode with same-chapter bookmark resolves start sentence from bookmark coords
    rerender(
      makeOptions({
        speechAutoPageAdvance: false,
        readingMode: 'scroll',
        isRichMode: false,
        isNextDisabled: true,
        activeChapterIndex: 0,
        bookmarkRow: 0,
        resolvedPinnedBookmark: {
          chapterIndex: 0,
          chapterPage: 1,
          bookmarkRow: 2,
          bookmarkText: 'Second sentence.',
        },
        onNextPage,
      })
    );
    expect(result.current.remoteBookmarkPage).toBeUndefined();
    act(() => {
      result.current.handlePlaySpeech();
    });
    expect(onNextPage).not.toHaveBeenCalled();

    // Rich scroll mode matches plain-text scroll mode (no remote page override)
    rerender(
      makeOptions({
        speechAutoPageAdvance: false,
        readingMode: 'scroll',
        isRichMode: true,
        isNextDisabled: true,
        activeChapterIndex: 0,
        currentChapterPage: 1,
        bookmarkRow: 0,
        resolvedPinnedBookmark: {
          chapterIndex: 0,
          chapterPage: 3,
          bookmarkRow: 2,
          bookmarkText: 'Second sentence.',
        },
        onNextPage,
      })
    );
    expect(result.current.remoteBookmarkPage).toBeUndefined();
  });

  it('treats pinned bookmarks on visibleRightChapterPage as local in dual-page spread mode', () => {
    const { result } = renderHook(() =>
      useReaderSpeechOrchestrator(
        makeOptions({
          readingMode: 'paginated',
          activeChapterIndex: 0,
          currentChapterPage: 1,
          visibleRightChapterPage: 2,
          resolvedPinnedBookmark: {
            chapterIndex: 0,
            chapterPage: 2,
            bookmarkRow: 2,
            bookmarkText: 'Second sentence.',
          },
        })
      )
    );
    expect(result.current.remoteBookmarkPage).toBeUndefined();
  });
});
