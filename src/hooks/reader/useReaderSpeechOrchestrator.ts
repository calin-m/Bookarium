/**
 * @module src/hooks/reader/useReaderSpeechOrchestrator
 * @scope Focus Reader Read Aloud orchestration hook wrapping `useReaderSpeech`, open/close bar state, lazy viewport-metrics ref registration (`handleRegisterViewportMetricsGetter`), silk-bookmark-aware start sentence resolution (`resolveSpeechStartSentenceIndex`), remote `"Bookmark p. X"` jump-and-speak handoff (`pendingBookmarkSpeechRef`), and active highlight sentence derivation.
 * @invariant Keep `viewportMetricsGetterRef` and `pendingBookmarkSpeechRef` strictly inside callbacks/effects (zero render-phase `.current` reads/writes), treat pinned bookmarks on either visible spread leaf (`currentChapterPage` or `visibleRightChapterPage`) as local, trigger auto-start from `pendingBookmarkSpeechRef` only once the active chapter and visible page pair match the target bookmark coordinates, and retain `highlightedSentence` while paused whenever `speechHighlightEnabled` is active.
 * @rationale Consolidating Read Aloud state, viewport-offset bridging, and remote bookmark jump sequencing in a focused hook removes ~160 lines of speech orchestration from `BookReaderClient` without altering Web Speech lifecycle guarantees.
 * @adr ADR-012, ADR-068, ADR-089, ADR-096
 */

import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { useReaderSpeech, type UseReaderSpeechReturn } from '@/hooks/reader/useReaderSpeech';
import { resolveSpeechStartSentenceIndex } from '@/lib/speech-utils';

export interface ReaderViewportMetricsGetter {
  (): { visibleStartOffset: number; maxBookmarkRows: number };
}

export interface PinnedBookmarkCoord {
  chapterIndex: number;
  chapterPage: number;
  bookmarkRow: number;
  bookmarkText?: string;
}

export interface UseReaderSpeechOrchestratorOptions {
  textToRead: string;
  bookTitle: string;
  bookAuthor: string;
  speechLanguage: string;
  speechRate: number;
  speechVoiceURI: string | null;
  speechAutoPageAdvance: boolean;
  speechHighlightEnabled: boolean;
  readingMode: 'paginated' | 'scroll';
  isRichMode: boolean;
  isNextDisabled: boolean;
  activeChapterIndex: number;
  currentChapterPage: number;
  visibleRightChapterPage?: number | null;
  bookmarkRow: number;
  bookmarkText?: string;
  resolvedPinnedBookmark: PinnedBookmarkCoord | null;
  onRateChange: (rate: number) => void;
  onVoiceChange: (uri: string | null) => void;
  onNextPage: () => void;
  onPreviousPage: () => void;
  closeDrawer: () => void;
  jumpTo: (chapterIndex: number, page: number) => void;
  onOpenSpeech: () => void;
  onBookmarkJump: () => void;
}

export interface ReaderSpeechOrchestratorResult {
  speech: UseReaderSpeechReturn;
  isSpeechOpen: boolean;
  remoteBookmarkPage: number | undefined;
  highlightedSentence: string | undefined;
  handleRegisterViewportMetricsGetter: (getter: ReaderViewportMetricsGetter | null) => void;
  handleToggleSpeech: () => void;
  handlePlaySpeech: () => void;
  handleJumpToBookmarkAndSpeak: () => void;
  handleCloseSpeech: () => void;
}

export function useReaderSpeechOrchestrator({
  textToRead,
  bookTitle,
  bookAuthor,
  speechLanguage,
  speechRate,
  speechVoiceURI,
  speechAutoPageAdvance,
  speechHighlightEnabled,
  readingMode,
  isRichMode: _isRichMode,
  isNextDisabled,
  activeChapterIndex,
  currentChapterPage,
  visibleRightChapterPage = null,
  bookmarkRow,
  bookmarkText,
  resolvedPinnedBookmark,
  onRateChange,
  onVoiceChange,
  onNextPage,
  onPreviousPage,
  closeDrawer,
  jumpTo,
  onOpenSpeech,
  onBookmarkJump,
}: UseReaderSpeechOrchestratorOptions): ReaderSpeechOrchestratorResult {
  const [isSpeechOpen, setIsSpeechOpen] = useState(false);

  const viewportMetricsGetterRef = useRef<ReaderViewportMetricsGetter | null>(null);
  const handleRegisterViewportMetricsGetter = useCallback(
    (getter: ReaderViewportMetricsGetter | null) => {
      viewportMetricsGetterRef.current = getter;
    },
    []
  );

  const pendingBookmarkSpeechRef = useRef<PinnedBookmarkCoord | null>(null);

  const speech = useReaderSpeech({
    text: textToRead,
    bookTitle,
    bookAuthor,
    language: speechLanguage,
    defaultRate: speechRate,
    preferredVoiceURI: speechVoiceURI,
    onRateChange,
    onVoiceChange,
    onPageComplete: () => {
      if (speechAutoPageAdvance && readingMode === 'paginated' && !isNextDisabled) {
        onNextPage();
      }
    },
    onNextPage,
    onPreviousPage,
  });

  const {
    sentenceSpans: speechSentenceSpans,
    play: playSpeech,
    stop: stopSpeech,
    isPlaying: isSpeechPlaying,
    isPaused: isSpeechPaused,
    currentSentenceIndex: speechCurrentSentenceIndex,
  } = speech;

  const resolveCurrentSpeechStartIndex = useCallback((): number => {
    const metrics = viewportMetricsGetterRef.current?.();
    const sameChapterScrollBookmark =
      readingMode === 'scroll' &&
      resolvedPinnedBookmark &&
      resolvedPinnedBookmark.chapterIndex === activeChapterIndex &&
      resolvedPinnedBookmark.bookmarkRow > 0
        ? resolvedPinnedBookmark
        : null;

    const effectiveBookmarkRow =
      bookmarkRow > 0 ? bookmarkRow : (sameChapterScrollBookmark?.bookmarkRow ?? 0);
    const effectiveBookmarkText =
      bookmarkRow > 0 ? bookmarkText : sameChapterScrollBookmark?.bookmarkText;

    return resolveSpeechStartSentenceIndex({
      sentenceSpans: speechSentenceSpans,
      textToRead,
      bookmarkRow: effectiveBookmarkRow,
      bookmarkText: effectiveBookmarkText,
      maxBookmarkRows: metrics?.maxBookmarkRows,
      viewportStartOffset:
        readingMode === 'scroll' ? (metrics?.visibleStartOffset ?? 0) : 0,
    });
  }, [
    readingMode,
    resolvedPinnedBookmark,
    activeChapterIndex,
    bookmarkRow,
    bookmarkText,
    speechSentenceSpans,
    textToRead,
  ]);

  const remoteBookmarkPage = useMemo(() => {
    if (!resolvedPinnedBookmark || resolvedPinnedBookmark.bookmarkRow <= 0) {
      return undefined;
    }
    const isVisibleOnCurrentSpread =
      resolvedPinnedBookmark.chapterPage === currentChapterPage ||
      (visibleRightChapterPage != null &&
        resolvedPinnedBookmark.chapterPage === visibleRightChapterPage);
    const isRemote =
      resolvedPinnedBookmark.chapterIndex !== activeChapterIndex ||
      (readingMode === 'paginated' && !isVisibleOnCurrentSpread);
    return isRemote ? resolvedPinnedBookmark.chapterPage : undefined;
  }, [
    resolvedPinnedBookmark,
    activeChapterIndex,
    readingMode,
    currentChapterPage,
    visibleRightChapterPage,
  ]);

  const handleToggleSpeech = useCallback(() => {
    onOpenSpeech();
    const next = !isSpeechOpen;
    setIsSpeechOpen(next);
    if (next) {
      closeDrawer();
      if (!isSpeechPlaying && !isSpeechPaused) {
        playSpeech(resolveCurrentSpeechStartIndex());
      }
    } else if (isSpeechPlaying || isSpeechPaused) {
      stopSpeech();
    }
  }, [
    onOpenSpeech,
    isSpeechOpen,
    closeDrawer,
    isSpeechPlaying,
    isSpeechPaused,
    playSpeech,
    stopSpeech,
    resolveCurrentSpeechStartIndex,
  ]);

  const handlePlaySpeech = useCallback(() => {
    if (speechCurrentSentenceIndex > 0) {
      playSpeech();
    } else {
      playSpeech(resolveCurrentSpeechStartIndex());
    }
  }, [speechCurrentSentenceIndex, playSpeech, resolveCurrentSpeechStartIndex]);

  const handleJumpToBookmarkAndSpeak = useCallback(() => {
    if (!resolvedPinnedBookmark || resolvedPinnedBookmark.bookmarkRow <= 0) return;
    stopSpeech();
    pendingBookmarkSpeechRef.current = {
      chapterIndex: resolvedPinnedBookmark.chapterIndex,
      chapterPage: resolvedPinnedBookmark.chapterPage,
      bookmarkRow: resolvedPinnedBookmark.bookmarkRow,
      bookmarkText: resolvedPinnedBookmark.bookmarkText,
    };
    jumpTo(resolvedPinnedBookmark.chapterIndex, resolvedPinnedBookmark.chapterPage);
    onBookmarkJump();
  }, [resolvedPinnedBookmark, stopSpeech, jumpTo, onBookmarkJump]);

  const handleCloseSpeech = useCallback(() => {
    stopSpeech();
    setIsSpeechOpen(false);
  }, [stopSpeech]);

  useEffect(() => {
    const pending = pendingBookmarkSpeechRef.current;
    if (!pending) return;
    const isPendingPageVisible =
      currentChapterPage === pending.chapterPage ||
      (visibleRightChapterPage != null &&
        visibleRightChapterPage === pending.chapterPage);
    if (
      activeChapterIndex !== pending.chapterIndex ||
      (readingMode === 'paginated' && !isPendingPageVisible)
    ) {
      return;
    }
    pendingBookmarkSpeechRef.current = null;
    const metrics = viewportMetricsGetterRef.current?.();
    const targetIdx = resolveSpeechStartSentenceIndex({
      sentenceSpans: speechSentenceSpans,
      textToRead,
      bookmarkRow: pending.bookmarkRow,
      bookmarkText: pending.bookmarkText,
      maxBookmarkRows: metrics?.maxBookmarkRows,
      viewportStartOffset: 0,
    });
    playSpeech(targetIdx);
  }, [
    activeChapterIndex,
    currentChapterPage,
    visibleRightChapterPage,
    readingMode,
    textToRead,
    speechSentenceSpans,
    playSpeech,
  ]);

  const highlightedSentence =
    isSpeechOpen && (speech.isPlaying || speech.isPaused) && speechHighlightEnabled
      ? speech.currentSentence
      : undefined;

  return {
    speech,
    isSpeechOpen,
    remoteBookmarkPage,
    highlightedSentence,
    handleRegisterViewportMetricsGetter,
    handleToggleSpeech,
    handlePlaySpeech,
    handleJumpToBookmarkAndSpeak,
    handleCloseSpeech,
  };
}
