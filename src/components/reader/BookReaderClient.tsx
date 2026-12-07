'use client';

/**
 * @module src/components/reader/BookReaderClient
 * @scope Interactive unabridged book reader workspace (`BookReaderClient`) orchestrating plain-text (`useBookContent`) and `.epub`/`.html.zip` archive (`useRichBookArchive`) reading, URL coordinate resolution, synced appearance/speech preferences, bookmark/viewport-aware Read Aloud orchestration, and reader drawer/surface state.
 * @invariant Guard persisted store hydration behind `useHasMounted` for zero SSR mismatch, derive numeric book IDs deterministically from URL path/params or `initialBook`, mount `key={readerKey}` cleanly across edition switches, route `.epub`/`.html.zip` volumes through `useRichBookArchive` + `buildPaginatedRichChapters` synchronous typography pagination, align `textToRead` with `ReaderSurface`'s formatted/paginated prose while anchoring playback to active silk bookmarks or scroll viewports (`resolveSpeechStartSentenceIndex`, remote `"Bookmark p. X"` jump orchestration, and retained paused speech highlights), and mirror preference mutations locally before scheduling debounced cloud sync (`schedulePreferencesCloudSync`).
 * @rationale Isolating stateful reader orchestration from static SSR metadata shells preserves instant shell painting while coordinating plain-text and rich-archive bookmarks, highlights, bookmark/scroll-aware TTS narration, and offline content reads.
 * @adr ADR-012, ADR-016, ADR-018, ADR-058, ADR-068
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useBookContent } from '@/hooks/queries/useBookContent';
import { useRichBookArchive } from '@/hooks/queries/useRichBookArchive';
import { buildPaginatedRichChapters } from '@/lib/epub/epub-reader';
import { useBookTranslations } from '@/hooks/queries/useBookTranslations';
import { useReaderStore, useHydratedReader } from '@/stores/useReaderStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { formatReaderDisplayContent } from '@/lib/gutenberg-parser';
import { useGutenbergParserWorker } from '@/hooks/reader/useGutenbergParserWorker';
import { getReaderTheme } from '@/config/reader-themes';
import {
  resolveBookMetadata,
  resolveBookOpeningSnippet,
  truncateTextAtWordBoundary,
} from '@/lib/book-metadata';
import { resolveBookTags } from '@/lib/book-tags';
import {
  resolveInitialSelectionOffsets,
  resolveReflowedChapterPage,
} from '@/lib/reader-annotator';
import { ReaderHeader } from '@/components/reader/ReaderHeader';
import { ReaderFooter } from '@/components/reader/ReaderFooter';
import { ReaderTocDrawer } from '@/components/reader/ReaderTocDrawer';
import { ReaderSearchDrawer } from '@/components/reader/ReaderSearchDrawer';
import { ReaderControls } from '@/components/reader/ReaderControls';
import { ReaderLanguageDrawer } from '@/components/reader/ReaderLanguageDrawer';
import { ReaderSpeechBar } from '@/components/reader/ReaderSpeechBar';
import { ReaderSurface } from '@/components/reader/ReaderSurface';
import { ReaderLoadingView } from '@/components/reader/ReaderLoadingView';
import { TextHighlightPopover } from '@/components/reader/TextHighlightPopover';
import { ReaderAnnotationsDrawer } from '@/components/reader/ReaderAnnotationsDrawer';
import { DeleteAnnotationModal } from '@/components/reader/DeleteAnnotationModal';
import { VolumeCompletionModal } from '@/components/reader/VolumeCompletionModal';
import { ReaderExitBookmarkModal } from '@/components/reader/ReaderExitBookmarkModal';
import { useReaderDrawers } from '@/hooks/reader/useReaderDrawers';
import { useReaderSpeech } from '@/hooks/reader/useReaderSpeech';
import { resolveSpeechStartSentenceIndex } from '@/lib/speech-utils';
import { useReaderSession } from '@/hooks/reader/useReaderSession';
import { useReaderHabitTelemetry } from '@/hooks/reader/useReaderHabitTelemetry';
import { useReaderAnnotationActions } from '@/hooks/reader/useReaderAnnotationActions';
import { useReaderExitBookmark } from '@/hooks/reader/useReaderExitBookmark';
import { useReaderBookIdentity } from '@/hooks/reader/useReaderBookIdentity';
import { useReaderCloudSync } from '@/hooks/reader/useReaderCloudSync';
import { useReaderKeyboardShortcuts } from '@/hooks/reader/useReaderKeyboardShortcuts';
import { useReaderSurfaceAnnotations } from '@/hooks/reader/useReaderSurfaceAnnotations';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { useShallow } from 'zustand/react/shallow';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import {
  getFactoryPreferences,
  areReaderAppearancePreferencesEqual,
  resetReaderAppearanceToDefaults,
  schedulePreferencesCloudSync,
} from '@/lib/preferences-sync';
import { useHydratedAnnotations } from '@/stores/useAnnotationStore';
import { useHydratedFellowship } from '@/stores/useFellowshipStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore, useBookRating, useReadingStatus } from '@/stores/useBookshelfStore';
import { ROUTES } from '@/config/routes';
import type { CatalogBook } from '@/types/book.types';

export interface BookReaderClientProps {
  initialBook?: CatalogBook | null;
}

/**
 * Wraps a preference setter so every UI or gesture change persists locally
 * and schedules Supabase `public.profiles.preferences` synchronization.
 */
function createSyncedPreferenceSetter<T>(
  setter: (value: T) => void,
  delayMs?: number
): (value: T) => void {
  return (value: T) => {
    setter(value);
    schedulePreferencesCloudSync(delayMs);
  };
}

function BookReaderContent({ initialBook = null }: BookReaderClientProps) {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawId = params?.id;
  const paramBookId = typeof rawId === 'string' ? rawId : Array.isArray(rawId) ? rawId[0] : '';
  const pathnameBookId =
    typeof window !== 'undefined'
      ? window.location.pathname.split('?')[0].match(/^\/read\/(\d+)(?:\/|$)/)?.[1] || ''
      : '';
  const bookId = pathnameBookId || paramBookId || (initialBook?.id ? String(initialBook.id) : '');
  const numericId = parseInt(bookId, 10) || 0;

  const urlChapter = searchParams.get('chapter');
  const urlPage = searchParams.get('page');
  const urlAnnotationId = searchParams.get('annotationId');
  const [activeAnnotationTargetId, setActiveAnnotationTargetId] = useState<string | null>(null);
  const [bookmarkJumpNonce, setBookmarkJumpNonce] = useState(0);
  const targetAnnotationId = activeAnnotationTargetId || urlAnnotationId;

  // Hydrated Global Reader Store (Guarded with useHasMounted for zero SSR hydration mismatch)
  const { tier: performanceTier } = usePerformanceTier();
  const {
    hasMounted,
    currentBook,
    fontSize,
    lineHeight,
    fontFamily,
    theme,
    brightness,
    readingMode,
    columnWidth,
    pageTransition,
    setFontSize,
    setLineHeight,
    setFontFamily,
    setTheme,
    setBrightness,
    setReadingMode,
    setColumnWidth,
    setPageTransition,
  } = useHydratedReader();

  // Persistent User Preferences
  const {
    speechRate,
    setSpeechRate,
    speechVoiceURI,
    setSpeechVoiceURI,
    speechAutoPageAdvance,
    speechHighlightEnabled,
    customDefaults,
    exitBookmarkReminderEnabled,
    setExitBookmarkReminderEnabled,
  } = usePreferencesStore(
    useShallow((s) => ({
      speechRate: s.speechRate,
      setSpeechRate: s.setSpeechRate,
      speechVoiceURI: s.speechVoiceURI,
      setSpeechVoiceURI: s.setSpeechVoiceURI,
      speechAutoPageAdvance: s.speechAutoPageAdvance,
      speechHighlightEnabled: s.speechHighlightEnabled,
      customDefaults: s.customDefaults,
      exitBookmarkReminderEnabled: s.exitBookmarkReminderEnabled,
      setExitBookmarkReminderEnabled: s.setExitBookmarkReminderEnabled,
    }))
  );

  // Local Reader State
  const {
    activeDrawer,
    isTocOpen,
    isSearchOpen,
    isControlsOpen,
    isTranslationsOpen,
    isAnnotationsOpen,
    toggleDrawer,
    closeDrawer,
  } = useReaderDrawers();

  const currentReaderAppearance = useMemo(
    () => ({
      theme,
      fontFamily,
      fontSize,
      lineHeight,
      brightness,
      readingMode,
      columnWidth,
      pageTransition,
    }),
    [theme, fontFamily, fontSize, lineHeight, brightness, readingMode, columnWidth, pageTransition]
  );

  const isAtReaderFactoryDefaults = useMemo(
    () =>
      areReaderAppearancePreferencesEqual(
        currentReaderAppearance,
        getFactoryPreferences(undefined, performanceTier)
      ),
    [currentReaderAppearance, performanceTier]
  );

  const isAtReaderCustomDefaults = useMemo(
    () =>
      Boolean(customDefaults) &&
      areReaderAppearancePreferencesEqual(currentReaderAppearance, customDefaults),
    [currentReaderAppearance, customDefaults]
  );

  // Annotations & Highlights Management
  const {
    annotations,
    fellowAnnotations,
    spoilerShieldEnabled,
    setSpoilerShieldEnabled,
    addAnnotation,
    updateAnnotationColor,
    updateAnnotationNote,
    updateAnnotationSelection,
    deleteAnnotation,
    syncWithCloud,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
    updateBookMetadata,
  } = useHydratedAnnotations();
  const {
    circles,
    symposiums,
    fetchFellowshipData,
    syncSymposiumProgress,
  } = useHydratedFellowship();
  const user = useAuthStore((s) => s.user);
  const { isOffline } = useNetworkStatus();

  useReaderCloudSync({
    userId: user?.id,
    isOffline,
    numericId,
    isAnnotationsOpen,
    fellowAnnotationsCount: fellowAnnotations.length,
    symposiums,
    circles,
    syncWithCloud,
    fetchFellowshipData,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
  });

  const [isImmersiveBarsHidden, setIsImmersiveBarsHidden] = useState(false);

  const bookAnnotations = useMemo(() => {
    return annotations.filter((a) => a.bookId === numericId);
  }, [numericId, annotations]);

  const bookFellowAnnotations = useMemo(() => {
    return fellowAnnotations.filter((a) => a.bookId === numericId);
  }, [numericId, fellowAnnotations]);

  // Synchronize global application theme with reader theme on mount
  useEffect(() => {
    if (hasMounted) {
      const globalTheme = useThemeStore.getState().theme;
      const currentReaderTheme = useReaderStore.getState().theme;
      if (globalTheme && globalTheme !== currentReaderTheme) {
        useReaderStore.getState().setTheme(globalTheme);
      }
    }
  }, [hasMounted]);

  const knownFormat =
    initialBook?.id === numericId && initialBook.content_format
      ? initialBook.content_format
      : currentBook?.id === numericId
        ? ('content_format' in currentBook && currentBook.content_format
            ? currentBook.content_format
            : 'contentFormat' in currentBook && currentBook.contentFormat
              ? currentBook.contentFormat
              : undefined)
        : undefined;
  const isKnownNonTxtFormat = Boolean(knownFormat && knownFormat !== 'txt');

  // Queries
  const { data: contentText, isLoading: isContentLoading, isError: isContentError, error: contentError, refetch } = useBookContent(undefined, numericId, {
    enabled: !isKnownNonTxtFormat,
  });

  const {
    booksData,
    resolvedIdentity,
    positionBookMetadata,
    contentFormat,
    bookTitle,
    bookAuthor,
    loadingSubjects,
    loadingOpeningHook,
  } = useReaderBookIdentity({
    numericId,
    currentBook,
    initialBook,
    contentText,
    isOffline,
  });

  // Language & International Translations
  const { translations, isLoading: isTranslationsLoading } = useBookTranslations(
    bookTitle,
    bookAuthor,
    numericId,
    resolvedIdentity.languages,
    !isOffline
  );

  // Parse Chapters and Volume Spread via Web Worker (plain text) or sanitized EPUB/HTML-ZIP AST
  const richArchiveFormat =
    contentFormat === 'epub' || contentFormat === 'html_zip' ? contentFormat : null;
  const {
    data: richArchive,
    isLoading: isRichLoading,
    isError: isRichError,
    error: richError,
    refetch: refetchRich,
  } = useRichBookArchive(numericId, richArchiveFormat);

  const isRichMode = Boolean(richArchiveFormat);

  const { chaptersWithPagination: textChapters, totalVolumePages: textTotalPages } =
    useGutenbergParserWorker(isRichMode ? undefined : contentText, fontSize);

  const richPagination = useMemo(
    () => (richArchive ? buildPaginatedRichChapters(richArchive.chapters, fontSize) : null),
    [richArchive, fontSize]
  );

  const chaptersWithPagination = useMemo(
    () => (isRichMode ? (richPagination?.chaptersWithPagination ?? []) : textChapters),
    [isRichMode, richPagination, textChapters]
  );
  const totalVolumePages = isRichMode ? (richPagination?.totalVolumePages ?? 1) : textTotalPages;

  const effectiveIsLoading = isRichMode ? isRichLoading : isContentLoading;
  const effectiveIsError = isRichMode ? isRichError : isContentError;
  const effectiveError = isRichMode ? richError : contentError;
  const effectiveRefetch = isRichMode ? refetchRich : refetch;
  const hasLoadedContent = isRichMode
    ? Boolean(richArchive && richArchive.chapters.length > 0)
    : Boolean(contentText);

  // Personal Curation: Reading Status & Ratings
  const readingStatus = useReadingStatus(numericId);
  const bookRating = useBookRating(numericId);
  const setReadingStatus = useBookshelfStore((s) => s.setReadingStatus);
  const setBookRating = useBookshelfStore((s) => s.setBookRating);

  const resolveReflowedAnnotationPage = useCallback(
    (chapterIndex: number, fallbackPage: number, selectedText: string): number => {
      const chapter = chaptersWithPagination[chapterIndex];
      return (
        resolveReflowedChapterPage(chapter?.pages, selectedText, fallbackPage, {
          allowBoundaryPartial: true,
          checkPreferredFirst: false,
        }) ?? fallbackPage
      );
    },
    [chaptersWithPagination]
  );

  // Resolve dynamic initial position from URL params or targeted annotation (with font reflow healing)
  const initialPosition = useMemo(() => {
    if (urlAnnotationId) {
      const ann = annotations.find((a) => a.id === urlAnnotationId);
      if (ann) {
        return {
          chapterIndex: ann.chapterIndex,
          chapterPage: resolveReflowedAnnotationPage(
            ann.chapterIndex,
            ann.chapterPage,
            ann.selectedText
          ),
        };
      }
    }
    if (urlChapter !== null) {
      const parsedChap = parseInt(urlChapter, 10);
      const parsedPage = urlPage !== null ? parseInt(urlPage, 10) : 1;
      if (!isNaN(parsedChap)) {
        return {
          chapterIndex: Math.max(0, parsedChap),
          chapterPage: Math.max(1, isNaN(parsedPage) ? 1 : parsedPage),
        };
      }
    }
    return null;
  }, [urlAnnotationId, urlChapter, urlPage, annotations, resolveReflowedAnnotationPage]);

  const {
    activeChapterIndex,
    currentChapterPage,
    furthestReadPosition,
    pinnedBookmark,
    bookmarkRow,
    bookmarkText,
    setBookmarkRow,
    activeChapter,
    activeChapterPageCount,
    currentPageText,
    prevPagePreview,
    nextPagePreview,
    currentGlobalPage,
    volumeProgress,
    resumeNotice,
    dismissResumeNotice,
    handlePrevPage,
    handleNextPage,
    handleSelectChapter,
    handlePageJump,
    jumpTo,
    handleRestart,
    pageTurnDirection,
    pageTurnCount,
  } = useReaderSession({
    numericId,
    hasMounted,
    chaptersWithPagination,
    totalVolumePages,
    fontSize,
    readingMode,
    readingStatus,
    initialPosition,
    bookMetadata: positionBookMetadata,
  });

  const {
    activeChapterAnnotations,
    activeChapterFellowAnnotations,
    activeSurfaceAnnotations,
    prevPageAnnotations,
    nextPageAnnotations,
    prevPageBookmarkRow,
    totalUnifiedAnnotationsCount,
    resolvedPinnedBookmark,
    isViewingPinnedBookmarkPage,
    handleJumpToAnnotation,
  } = useReaderSurfaceAnnotations({
    bookAnnotations,
    bookFellowAnnotations,
    spoilerShieldEnabled,
    activeChapterIndex,
    currentChapterPage,
    furthestReadPosition,
    prevPagePreview,
    nextPagePreview,
    pinnedBookmark,
    chaptersWithPagination,
    resolveReflowedAnnotationPage,
    urlAnnotationId,
    allAnnotations: annotations,
    jumpTo,
    closeDrawer,
    setActiveAnnotationTargetId,
  });

  const {
    annotationToDelete,
    setAnnotationToDelete,
    selectionPopover,
    adjustingAnnotation,
    startAdjustingSelection,
    cancelAdjustingSelection,
    commitAdjustedSelection,
    dismissSelectionPopover,
    handleTextSelected,
    handleSelectAnnotation,
    saveNewBookAnnotation,
    handleSelectColor,
    handleSaveNote,
    handleDeleteAnnotation,
  } = useReaderAnnotationActions({
    numericId,
    bookTitle: resolvedIdentity.title,
    bookAuthor: resolvedIdentity.author,
    userId: user?.id,
    activeChapterIndex,
    currentChapterPage,
    activeChapterAnnotations,
    activeChapterFellowAnnotations,
    addAnnotation,
    updateAnnotationColor,
    updateAnnotationNote,
    updateAnnotationSelection,
  });

  // Compute exact visible surface text so split-page highlights safely skip Adjust Mode when partial
  const canAdjustActivePopoverSelection = useMemo(() => {
    if (!selectionPopover.activeAnnotation || selectionPopover.isFellowOnly) {
      return false;
    }
    const rawVisible =
      readingMode === 'paginated' ? currentPageText : (activeChapter?.content || '');
    const visibleText = formatReaderDisplayContent(
      rawVisible,
      activeChapter,
      activeChapterIndex,
      currentChapterPage,
      readingMode,
      Boolean(bookTitle || bookAuthor)
    );
    return Boolean(
      resolveInitialSelectionOffsets(
        visibleText,
        selectionPopover.activeAnnotation.selectedText
      )
    );
  }, [
    selectionPopover.activeAnnotation,
    selectionPopover.isFellowOnly,
    activeChapter,
    activeChapterIndex,
    bookTitle,
    bookAuthor,
    readingMode,
    currentChapterPage,
    currentPageText,
  ]);

  // Dismiss floating text selection popover and selection adjust overlay whenever a reader drawer is toggled
  const handleToggleDrawer = useCallback(
    (drawer: Parameters<typeof toggleDrawer>[0]) => {
      setIsImmersiveBarsHidden(false);
      dismissSelectionPopover();
      cancelAdjustingSelection();
      toggleDrawer(drawer);
    },
    [toggleDrawer, dismissSelectionPopover, cancelAdjustingSelection]
  );

  const handleTapReaderSurface = useCallback(() => {
    if (activeDrawer || selectionPopover.isOpen || adjustingAnnotation) return;
    setIsImmersiveBarsHidden((prev) => !prev);
  }, [activeDrawer, selectionPopover.isOpen, adjustingAnnotation]);

  const handleToggleSearchShortcut = useCallback(() => {
    handleToggleDrawer('search');
  }, [handleToggleDrawer]);

  useReaderKeyboardShortcuts({
    onToggleSearch: handleToggleSearchShortcut,
    onNextPage: handleNextPage,
    onPrevPage: handlePrevPage,
  });

  const handleSelectSearchMatch = useCallback((chapterIndex: number, page: number) => {
    jumpTo(chapterIndex, page);
    closeDrawer();
  }, [closeDrawer, jumpTo]);

  const isPrevDisabled = activeChapterIndex === 0 && currentChapterPage === 1;
  const isNextDisabled =
    chaptersWithPagination.length > 0 &&
    activeChapterIndex === chaptersWithPagination.length - 1 &&
    currentChapterPage === activeChapterPageCount;

  const isAtEnd = isNextDisabled && chaptersWithPagination.length > 0;

  const activeTheme = getReaderTheme(theme);

  const [isSpeechOpen, setIsSpeechOpen] = useState(false);
  const areBarsHidden =
    isImmersiveBarsHidden && !activeDrawer && !isSpeechOpen && !selectionPopover.isOpen;

  // Active reading content aligned 1:1 with ReaderSurface display prose
  const rawPageText = readingMode === 'paginated' ? currentPageText : (activeChapter?.content || '');

  const textToRead = useMemo(() => {
    if (isRichMode) {
      return (
        richPagination?.chaptersWithPagination[activeChapterIndex]?.pages?.[
          Math.max(0, currentChapterPage - 1)
        ] ?? rawPageText
      );
    }
    return formatReaderDisplayContent(
      rawPageText,
      activeChapter,
      activeChapterIndex,
      currentChapterPage,
      readingMode,
      Boolean(bookTitle || bookAuthor)
    );
  }, [
    isRichMode,
    richPagination,
    activeChapterIndex,
    currentChapterPage,
    rawPageText,
    activeChapter,
    readingMode,
    bookTitle,
    bookAuthor,
  ]);
  const speechLanguage = resolvedIdentity.languages?.[0] || 'en';

  const viewportMetricsGetterRef = useRef<
    (() => { visibleStartOffset: number; maxBookmarkRows: number }) | null
  >(null);
  const handleRegisterViewportMetricsGetter = useCallback(
    (getter: (() => { visibleStartOffset: number; maxBookmarkRows: number }) | null) => {
      viewportMetricsGetterRef.current = getter;
    },
    []
  );
  const pendingBookmarkSpeechRef = useRef<{
    chapterIndex: number;
    chapterPage: number;
    bookmarkRow: number;
    bookmarkText?: string;
  } | null>(null);

  const handleFontSizeChange = useMemo(
    () => createSyncedPreferenceSetter(setFontSize),
    [setFontSize]
  );
  const handleSpeechRateChange = useMemo(
    () => createSyncedPreferenceSetter(setSpeechRate),
    [setSpeechRate]
  );
  const handleSpeechVoiceChange = useMemo(
    () => createSyncedPreferenceSetter(setSpeechVoiceURI),
    [setSpeechVoiceURI]
  );
  const handleExitBookmarkReminderChange = useMemo(
    () => createSyncedPreferenceSetter(setExitBookmarkReminderEnabled),
    [setExitBookmarkReminderEnabled]
  );
  const handleSpoilerShieldChange = useMemo(
    () => createSyncedPreferenceSetter(setSpoilerShieldEnabled),
    [setSpoilerShieldEnabled]
  );
  const handleImmediateThemeChange = useMemo(
    () => createSyncedPreferenceSetter(setTheme, 0),
    [setTheme]
  );

  const speech = useReaderSpeech({
    text: textToRead,
    bookTitle,
    bookAuthor,
    language: speechLanguage,
    currentPage: currentChapterPage,
    totalPages: activeChapterPageCount,
    defaultRate: speechRate,
    preferredVoiceURI: speechVoiceURI,
    onRateChange: handleSpeechRateChange,
    onVoiceChange: handleSpeechVoiceChange,
    onPageComplete: () => {
      if (speechAutoPageAdvance && readingMode === 'paginated' && !isNextDisabled) {
        handleNextPage();
      }
    },
    onNextPage: handleNextPage,
    onPreviousPage: handlePrevPage,
  });

  const resolveCurrentSpeechStartIndex = useCallback((): number => {
    const metrics = viewportMetricsGetterRef.current?.();
    const sameChapterScrollBookmark =
      readingMode === 'scroll' &&
      !isRichMode &&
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
      sentenceSpans: speech.sentenceSpans,
      textToRead,
      bookmarkRow: effectiveBookmarkRow,
      bookmarkText: effectiveBookmarkText,
      maxBookmarkRows: metrics?.maxBookmarkRows,
      viewportStartOffset:
        readingMode === 'scroll' && !isRichMode ? (metrics?.visibleStartOffset ?? 0) : 0,
    });
  }, [
    readingMode,
    isRichMode,
    resolvedPinnedBookmark,
    activeChapterIndex,
    bookmarkRow,
    bookmarkText,
    speech.sentenceSpans,
    textToRead,
  ]);

  const remoteBookmarkPage = useMemo(() => {
    if (!resolvedPinnedBookmark || resolvedPinnedBookmark.bookmarkRow <= 0) {
      return undefined;
    }
    const isRemote =
      resolvedPinnedBookmark.chapterIndex !== activeChapterIndex ||
      ((readingMode === 'paginated' || isRichMode) &&
        resolvedPinnedBookmark.chapterPage !== currentChapterPage);
    return isRemote ? resolvedPinnedBookmark.chapterPage : undefined;
  }, [
    resolvedPinnedBookmark,
    activeChapterIndex,
    readingMode,
    isRichMode,
    currentChapterPage,
  ]);

  const { sentenceSpans: speechSentenceSpans, play: playSpeech } = speech;

  const handleToggleSpeech = useCallback(() => {
    setIsImmersiveBarsHidden(false);
    const next = !isSpeechOpen;
    setIsSpeechOpen(next);
    if (next) {
      closeDrawer();
      if (!speech.isPlaying && !speech.isPaused) {
        speech.play(resolveCurrentSpeechStartIndex());
      }
    } else if (speech.isPlaying || speech.isPaused) {
      speech.stop();
    }
  }, [isSpeechOpen, closeDrawer, speech, resolveCurrentSpeechStartIndex]);

  const handlePlaySpeech = useCallback(() => {
    if (speech.currentSentenceIndex > 0) {
      speech.play();
    } else {
      speech.play(resolveCurrentSpeechStartIndex());
    }
  }, [speech, resolveCurrentSpeechStartIndex]);

  const handleJumpToBookmarkAndSpeak = useCallback(() => {
    if (!resolvedPinnedBookmark || resolvedPinnedBookmark.bookmarkRow <= 0) return;
    speech.stop();
    pendingBookmarkSpeechRef.current = {
      chapterIndex: resolvedPinnedBookmark.chapterIndex,
      chapterPage: resolvedPinnedBookmark.chapterPage,
      bookmarkRow: resolvedPinnedBookmark.bookmarkRow,
      bookmarkText: resolvedPinnedBookmark.bookmarkText,
    };
    jumpTo(resolvedPinnedBookmark.chapterIndex, resolvedPinnedBookmark.chapterPage);
    setBookmarkJumpNonce((n) => n + 1);
  }, [resolvedPinnedBookmark, speech, jumpTo]);

  useEffect(() => {
    const pending = pendingBookmarkSpeechRef.current;
    if (!pending) return;
    if (
      activeChapterIndex !== pending.chapterIndex ||
      ((readingMode === 'paginated' || isRichMode) &&
        currentChapterPage !== pending.chapterPage)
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
    readingMode,
    isRichMode,
    textToRead,
    speechSentenceSpans,
    playSpeech,
  ]);

  const {
    activeSymposium,
    symposiumCompanion,
    symposiumMilestoneNotice,
    dismissSymposiumMilestone,
    isCompletionModalOpen,
    dismissCompletionModal,
  } = useReaderHabitTelemetry({
    numericId,
    userId: user?.id,
    isContentLoading: effectiveIsLoading,
    isContentError: effectiveIsError,
    contentText,
    hasLoadedContent,
    isPlayingTTS: speech.isPlaying,
    isAtEnd,
    readingStatus,
    setReadingStatus,
    symposiums,
    activeChapterIndex,
    currentChapterPage,
    currentGlobalPage,
    bookmarkRow,
    bookmarkText,
    volumeProgress,
    syncSymposiumProgress,
    booksData,
    resolvedIdentity,
    refetch: effectiveRefetch,
    updateBookMetadata,
  });

  const handleCloseAllDrawers = useCallback(() => {
    closeDrawer();
    dismissSelectionPopover();
  }, [closeDrawer, dismissSelectionPopover]);

  const {
    isExitModalOpen,
    closeExitModal,
    handleHeaderBack,
    handleConfirmBookmarkAndExit,
    handleConfirmExitWithoutSaving,
    isUnderThreshold,
  } = useReaderExitBookmark({
    numericId,
    activeChapterIndex,
    currentChapterPage,
    currentGlobalPage,
    bookmarkRow,
    bookmarkText,
    currentPageText,
    isRichFormat: isRichMode,
    chaptersWithPagination,
    readingStatus,
    exitBookmarkReminderEnabled,
    userId: user?.id,
    isAnyDrawerOpen: Boolean(activeDrawer || selectionPopover.isOpen),
    closeAllDrawers: handleCloseAllDrawers,
    setReadingStatus,
    setBookmarkRow,
    bookMetadata: positionBookMetadata,
  });

  // Reset any residual outer window scroll when entering the full-viewport reader
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && window.scrollY > 0) {
      window.scrollTo(0, 0);
    }
  }, []);

  return (
    <div className={`fixed inset-0 h-[100dvh] w-full flex flex-col overflow-hidden overscroll-none transition-colors duration-theme ${activeTheme.surface}`}>
      
      {/* Top Navigation & Toolbar */}
      <ReaderHeader
        title={bookTitle}
        author={bookAuthor}
        bookId={bookId}
        progress={volumeProgress}
        onBack={handleHeaderBack}
        isTocOpen={isTocOpen}
        onToggleToc={() => handleToggleDrawer('toc')}
        isSearchOpen={isSearchOpen}
        onToggleSearch={() => handleToggleDrawer('search')}
        isControlsOpen={isControlsOpen}
        onToggleControls={() => handleToggleDrawer('controls')}
        isTranslationsOpen={isTranslationsOpen}
        onToggleTranslations={() => handleToggleDrawer('translations')}
        isSpeechOpen={isSpeechOpen}
        onToggleSpeech={handleToggleSpeech}
        isAnnotationsOpen={isAnnotationsOpen}
        onToggleAnnotations={() => handleToggleDrawer('annotations')}
        annotationsCount={totalUnifiedAnnotationsCount}
        hasPinnedBookmark={Boolean(resolvedPinnedBookmark)}
        totalChapters={chaptersWithPagination.length || 1}
        currentChapterIndex={activeChapterIndex}
        theme={theme}
        onThemeChange={handleImmediateThemeChange}
        resumeNotice={resumeNotice}
        onRestart={handleRestart}
        onDismissResume={dismissResumeNotice}
        translations={translations}
        isTranslationsLoading={isTranslationsLoading}
        onSelectTranslation={(targetBookId) => {
          router.replace(ROUTES.READ(targetBookId));
        }}
        symposiumCompanion={symposiumCompanion}
        symposiumMilestoneNotice={symposiumMilestoneNotice}
        onDismissSymposiumMilestone={dismissSymposiumMilestone}
        isHidden={areBarsHidden}
      />

      {/* Main Editorial Reading Canvas */}
      <ReaderSurface
        theme={theme}
        brightness={brightness}
        fontFamily={fontFamily}
        fontSize={fontSize}
        lineHeight={lineHeight}
        columnWidth={columnWidth}
        readingMode={readingMode}
        pageTransition={pageTransition}
        pageTurnDirection={pageTurnDirection}
        pageTurnCount={pageTurnCount}
        chapter={activeChapter}
        currentPageText={currentPageText}
        prevPagePreview={prevPagePreview}
        nextPagePreview={nextPagePreview}
        prevPageAnnotations={prevPageAnnotations}
        nextPageAnnotations={nextPageAnnotations}
        prevPageBookmarkRow={prevPageBookmarkRow}
        chapterPage={currentChapterPage}
        bookmarkRow={bookmarkRow}
        bookmarkText={bookmarkText}
        onBookmarkRowChange={setBookmarkRow}
        activeChapterIndex={activeChapterIndex}
        totalChapters={chaptersWithPagination.length || 1}
        isLoading={effectiveIsLoading}
        isError={effectiveIsError}
        error={effectiveError}
        onRetry={() => effectiveRefetch()}
        bookTitle={bookTitle}
        bookAuthor={bookAuthor}
        bookId={numericId}
        contentFormat={contentFormat}
        richPageNodes={
          isRichMode
            ? richPagination?.richPagesByChapter[activeChapterIndex]?.[
                Math.max(0, currentChapterPage - 1)
              ]
            : undefined
        }
        suppressChapterBanner={
          isRichMode &&
          Boolean(richArchive?.chapters[activeChapterIndex]?.startsWithHeading) &&
          currentChapterPage === 1
        }
        bookSubjects={loadingSubjects}
        openingHook={loadingOpeningHook}
        onPreviousPage={handlePrevPage}
        onNextPage={handleNextPage}
        onFontSizeChange={handleFontSizeChange}
        onTapSurface={handleTapReaderSurface}
        isSpeechOpen={isSpeechOpen}
        highlightedSentence={
          isSpeechOpen && (speech.isPlaying || speech.isPaused) && speechHighlightEnabled
            ? speech.currentSentence
            : undefined
        }
        highlightedSentenceOffsetRatio={speech.currentSentenceOffsetRatio}
        onRegisterViewportMetricsGetter={handleRegisterViewportMetricsGetter}
        annotations={activeSurfaceAnnotations}
        targetAnnotationId={targetAnnotationId}
        bookmarkJumpNonce={bookmarkJumpNonce}
        onSelectAnnotation={handleSelectAnnotation}
        onTextSelected={handleTextSelected}
        adjustingAnnotation={adjustingAnnotation}
        onCommitAdjustSelection={commitAdjustedSelection}
        onCancelAdjustSelection={cancelAdjustingSelection}
      />

      {/* Fixed Sticky 0-CLS Bottom Pagination Footer */}
      <ReaderFooter
        globalPage={currentGlobalPage}
        totalBookPages={totalVolumePages}
        chapterTitle={activeChapter?.displayTitle || activeChapter?.title || 'Volume'}
        chapterPage={currentChapterPage}
        chapterPageCount={activeChapterPageCount}
        onPrevPage={handlePrevPage}
        onNextPage={handleNextPage}
        onPageJump={handlePageJump}
        isPrevDisabled={isPrevDisabled}
        isNextDisabled={isNextDisabled}
        readingMode={readingMode}
        theme={theme}
        currentChapterIndex={activeChapterIndex}
        totalChapters={chaptersWithPagination.length || 1}
        onSelectChapter={handleSelectChapter}
        onToggleToc={() => handleToggleDrawer('toc')}
        onToggleControls={() => handleToggleDrawer('controls')}
        onToggleSearch={() => handleToggleDrawer('search')}
        onToggleSpeech={handleToggleSpeech}
        onToggleAnnotations={() => handleToggleDrawer('annotations')}
        onToggleTranslations={() => handleToggleDrawer('translations')}
        onThemeChange={handleImmediateThemeChange}
        isTocOpen={isTocOpen}
        isControlsOpen={isControlsOpen}
        isSearchOpen={isSearchOpen}
        isSpeechOpen={isSpeechOpen}
        isAnnotationsOpen={isAnnotationsOpen}
        isTranslationsOpen={isTranslationsOpen}
        isSelectionPopoverOpen={selectionPopover.isOpen}
        annotationsCount={totalUnifiedAnnotationsCount}
        hasPinnedBookmark={Boolean(resolvedPinnedBookmark)}
        isHidden={areBarsHidden}
      />

      {/* Floating Appearance & Typography Controls Popover */}
      <ReaderControls
        isOpen={isControlsOpen}
        onClose={closeDrawer}
        fontSize={fontSize}
        onFontSizeChange={handleFontSizeChange}
        lineHeight={lineHeight}
        onLineHeightChange={(height) => {
          setLineHeight(height);
          schedulePreferencesCloudSync();
        }}
        fontFamily={fontFamily}
        onFontFamilyChange={(family) => {
          setFontFamily(family);
          schedulePreferencesCloudSync();
        }}
        theme={theme}
        onThemeChange={(nextTheme) => {
          setTheme(nextTheme);
          schedulePreferencesCloudSync();
        }}
        brightness={brightness}
        onBrightnessChange={(val) => {
          setBrightness(val);
          schedulePreferencesCloudSync();
        }}
        readingMode={readingMode}
        onReadingModeChange={(mode) => {
          setReadingMode(mode);
          schedulePreferencesCloudSync();
        }}
        columnWidth={columnWidth}
        onColumnWidthChange={(width) => {
          setColumnWidth(width);
          schedulePreferencesCloudSync();
        }}
        pageTransition={pageTransition}
        onPageTransitionChange={(transition) => {
          setPageTransition(transition);
          schedulePreferencesCloudSync();
        }}
        hasCustomDefaults={Boolean(customDefaults)}
        isAtCustomDefaults={isAtReaderCustomDefaults}
        isAtFactoryDefaults={isAtReaderFactoryDefaults}
        onRevertToCustomDefaults={() => {
          resetReaderAppearanceToDefaults('custom');
        }}
        onResetToFactoryDefaults={() => {
          resetReaderAppearanceToDefaults('factory', { tier: performanceTier });
        }}
        exitBookmarkReminderEnabled={exitBookmarkReminderEnabled}
        onExitBookmarkReminderChange={handleExitBookmarkReminderChange}
      />

      {/* Slide-out Table of Contents Drawer */}
      <ReaderTocDrawer
        isOpen={isTocOpen}
        onClose={closeDrawer}
        chapters={chaptersWithPagination}
        activeChapterIndex={activeChapterIndex}
        onSelectChapter={handleSelectChapter}
        bookTitle={bookTitle}
        theme={theme}
      />

      {/* Slide-out In-Book Full-Text Search Drawer */}
      <ReaderSearchDrawer
        isOpen={isSearchOpen}
        onClose={closeDrawer}
        chapters={chaptersWithPagination}
        fontSize={fontSize}
        onSelectMatch={handleSelectSearchMatch}
        bookTitle={bookTitle}
        theme={theme}
      />

      {/* Slide-out Language Editions & Translations Drawer */}
      <ReaderLanguageDrawer
        isOpen={isTranslationsOpen}
        onClose={closeDrawer}
        translations={translations}
        onSelectTranslation={(targetBookId) => {
          router.replace(ROUTES.READ(targetBookId));
        }}
        theme={theme}
      />

      {/* Floating Read Aloud Audio Narration Mini-Bar */}
      <ReaderSpeechBar
        speech={speech}
        isOpen={isSpeechOpen}
        isDrawerOpen={Boolean(activeDrawer)}
        onPlay={handlePlaySpeech}
        onClose={() => {
          speech.stop();
          setIsSpeechOpen(false);
        }}
        remoteBookmarkPage={remoteBookmarkPage}
        onStartFromRemoteBookmark={handleJumpToBookmarkAndSpeak}
        theme={theme}
        bookTitle={bookTitle}
        currentPage={currentChapterPage}
        totalPages={activeChapterPageCount}
        isPrevDisabled={isPrevDisabled}
        isNextDisabled={isNextDisabled}
      />

      {/* Text Highlight & Annotations Floating Contextual Popover */}
      <TextHighlightPopover
        isOpen={selectionPopover.isOpen && !activeDrawer}
        selectedText={selectionPopover.selectedText}
        position={selectionPopover.position}
        activeColor={selectionPopover.activeAnnotation?.color}
        existingNote={selectionPopover.activeAnnotation?.note}
        existingAnnotationId={selectionPopover.activeAnnotation?.id}
        fellowAnnotation={selectionPopover.fellowAnnotation}
        isFellowOnly={selectionPopover.isFellowOnly}
        isSpeechOpen={isSpeechOpen}
        onSelectColor={handleSelectColor}
        onSaveNote={handleSaveNote}
        onDelete={handleDeleteAnnotation}
        onAdjustSelection={
          canAdjustActivePopoverSelection
            ? () => startAdjustingSelection(selectionPopover.activeAnnotation)
            : undefined
        }
        onClose={dismissSelectionPopover}
        theme={theme}
      />

      {/* Slide-out Annotations & Highlights Drawer */}
      <ReaderAnnotationsDrawer
        isOpen={isAnnotationsOpen}
        onClose={closeDrawer}
        annotations={bookAnnotations}
        fellowAnnotations={bookFellowAnnotations}
        pinnedBookmark={resolvedPinnedBookmark}
        isViewingPinnedBookmarkPage={isViewingPinnedBookmarkPage}
        onJumpToBookmark={() => {
          if (!resolvedPinnedBookmark) return;
          setActiveAnnotationTargetId(null);
          jumpTo(resolvedPinnedBookmark.chapterIndex, resolvedPinnedBookmark.chapterPage);
          setBookmarkJumpNonce((n) => n + 1);
          closeDrawer();
        }}
        onClearBookmark={() => setBookmarkRow(0)}
        hasActiveSymposium={Boolean(activeSymposium)}
        symposiumCompanionUsername={symposiumCompanion?.username}
        symposiumCompanionDisplayName={symposiumCompanion?.displayName}
        activeChapterIndex={activeChapterIndex}
        activeChapterPage={currentChapterPage}
        furthestChapterIndex={furthestReadPosition.chapterIndex}
        furthestChapterPage={furthestReadPosition.chapterPage}
        spoilerShieldEnabled={spoilerShieldEnabled}
        onToggleSpoilerShield={handleSpoilerShieldChange}
        bookTitle={bookTitle}
        theme={theme}
        onJumpToAnnotation={handleJumpToAnnotation}
        onDeleteAnnotation={(id) => deleteAnnotation(id, user?.id)}
        onUpdateNote={(id, note) => updateAnnotationNote(id, note, user?.id)}
        onSaveFellowAnnotation={async (fellow, noteText, color) => {
          await saveNewBookAnnotation({
            chapterIndex: fellow.chapterIndex,
            chapterPage: fellow.chapterPage,
            selectedText: fellow.selectedText,
            color: color || 'yellow',
            note: noteText,
          });
        }}
      />

      {/* Delete Single Annotation Confirmation Modal */}
      <DeleteAnnotationModal
        isOpen={annotationToDelete !== null}
        onClose={() => setAnnotationToDelete(null)}
        onConfirm={async () => {
          if (annotationToDelete) {
            await deleteAnnotation(annotationToDelete.id, user?.id);
            setAnnotationToDelete(null);
          }
        }}
        annotation={annotationToDelete}
        theme={theme}
        backdropClassName="bg-black/40 backdrop-blur-xs"
      />

      {/* Volume Completion Modal */}
      <VolumeCompletionModal
        isOpen={isCompletionModalOpen}
        onClose={dismissCompletionModal}
        bookTitle={bookTitle}
        bookRating={bookRating}
        onRateChange={(newRating) => setBookRating(numericId, newRating, user?.id)}
        onOpenBookshelf={() => {
          router.push(ROUTES.BOOKSHELF);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        }}
        theme={theme}
      />

      {/* Exit Bookmark Discovery & Reminder Modal */}
      <ReaderExitBookmarkModal
        isOpen={isExitModalOpen}
        onClose={closeExitModal}
        onConfirmExitWithoutSaving={handleConfirmExitWithoutSaving}
        onConfirmBookmarkAndExit={handleConfirmBookmarkAndExit}
        bookTitle={bookTitle}
        currentPage={currentGlobalPage}
        isUnderThreshold={isUnderThreshold}
        theme={theme}
        backdropClassName="bg-black/40 backdrop-blur-xs"
        initialReminderEnabled={exitBookmarkReminderEnabled}
        onToggleReminder={handleExitBookmarkReminderChange}
      />

    </div>
  );
}

export function BookReaderClient({ initialBook = null }: BookReaderClientProps) {
  const params = useParams();
  const rawId = params?.id;
  const paramId = typeof rawId === 'string' ? rawId : Array.isArray(rawId) ? rawId[0] : '';
  const readerKey = paramId || (initialBook?.id ? String(initialBook.id) : 'reader');

  const initialIdentity = initialBook
    ? resolveBookMetadata({
        id: initialBook.id,
        booksData: { count: 1, next: null, previous: null, results: [initialBook] },
      })
    : null;
  const fallbackTags = initialIdentity
    ? resolveBookTags(initialIdentity.subjects, initialIdentity.bookshelves).primaryDesktop
    : [];
  const fallbackHook = initialBook
    ? truncateTextAtWordBoundary(resolveBookOpeningSnippet(initialBook.id, initialBook), 160)
    : '';

  return (
    <React.Suspense
      fallback={
        <div className="fixed inset-0 h-[100dvh] w-full flex flex-col overflow-hidden overscroll-none">
          <ReaderLoadingView
            activeTheme={getReaderTheme('light')}
            bookTitle={initialIdentity?.title}
            bookAuthor={initialIdentity?.author}
            subjects={fallbackTags}
            openingHook={fallbackHook}
          />
        </div>
      }
    >
      <BookReaderContent key={readerKey} initialBook={initialBook} />
    </React.Suspense>
  );
}
