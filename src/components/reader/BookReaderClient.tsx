'use client';

/**
 * @module src/components/reader/BookReaderClient
 * @scope Interactive unabridged book reader workspace (`BookReaderClient`) orchestrating plain-text (`useBookContent`) and `.epub`/`.html.zip` archive (`useRichBookArchive`) reading, URL coordinate resolution, synced appearance/speech preferences, and delegation to `useReaderSpeechOrchestrator` (bookmark/viewport-aware Read Aloud) and `ReaderOverlaysHost` (lazy `next/dynamic` secondary drawer/modal orchestration + re-exported `preloadReaderDrawers`).
 * @invariant Guard persisted store hydration behind `useHasMounted` for zero SSR mismatch, derive numeric book IDs deterministically from URL path/params or `initialBook`, mount `key={readerKey}` cleanly across edition switches, route `.epub`/`.html.zip` volumes through `useRichBookArchive` + `buildPaginatedRichChapters` synchronous typography pagination, share one memoized `formatReaderDisplayContent` pass between `textToRead` and `canAdjustActivePopoverSelection`, mirror preference mutations locally before scheduling debounced cloud sync (`createSyncedPreferenceSetter` / `schedulePreferencesCloudSync`), delegate Read Aloud anchoring and remote `"Bookmark p. X"` jumps to `useReaderSpeechOrchestrator`, and delegate all 10 secondary `next/dynamic` drawers/modals with open-latch mounting to `ReaderOverlaysHost` while keeping `preloadReaderDrawers()` re-exported for online idle and offline download pre-warming.
 * @rationale Isolating stateful reader orchestration from static SSR metadata shells and delegating Read Aloud and secondary overlay trees keeps the primary reader workspace focused while preserving offline PWA drawer availability.
 * @adr ADR-012, ADR-016, ADR-018, ADR-058, ADR-068, ADR-089, ADR-090
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useBookContent } from '@/hooks/queries/useBookContent';
import { useRichBookArchive } from '@/hooks/queries/useRichBookArchive';
import { buildPaginatedRichChapters } from '@/lib/epub/epub-reader';
import { useBookTranslations } from '@/hooks/queries/useBookTranslations';
import { useReaderStore, useHydratedReaderAppearance } from '@/stores/useReaderStore';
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
  resolvePrimaryGenreHubForBook,
  resolveVerifiedAuthorHub,
} from '@/lib/seo-hubs';
import {
  resolveInitialSelectionOffsets,
  resolveReflowedChapterPage,
} from '@/lib/reader-annotator';
import { ReaderHeader } from '@/components/reader/ReaderHeader';
import { ReaderFooter } from '@/components/reader/ReaderFooter';
import { ReaderSurface } from '@/components/reader/ReaderSurface';
import {
  ReaderOverlaysHost,
  preloadReaderDrawers,
} from '@/components/reader/ReaderOverlaysHost';
import {
  ReaderLoadingView,
  type ReaderCollectionHubLink,
  type ReaderPrimaryAuthorLink,
  type ReaderPrimaryGenreLink,
  type ReaderRelatedBookLink,
  type ReaderSsrTranslationItem,
} from '@/components/reader/ReaderLoadingView';
import { useReaderDrawers } from '@/hooks/reader/useReaderDrawers';
import { useReaderSpeechOrchestrator } from '@/hooks/reader/useReaderSpeechOrchestrator';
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
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore, useBookRating, useReadingStatus } from '@/stores/useBookshelfStore';
import { ROUTES } from '@/config/routes';
import type { CatalogBook } from '@/types/book.types';

export { preloadReaderDrawers };

export interface BookReaderClientProps {
  initialBook?: CatalogBook | null;
  primaryGenreHub?: ReaderPrimaryGenreLink | null;
  primaryAuthorHub?: ReaderPrimaryAuthorLink | null;
  collectionLinks?: ReaderCollectionHubLink[];
  ssrTranslations?: ReaderSsrTranslationItem[];
  relatedBooks?: ReaderRelatedBookLink[];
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

function BookReaderContent({
  initialBook = null,
  primaryGenreHub = null,
  primaryAuthorHub = null,
  collectionLinks = [],
  ssrTranslations = [],
  relatedBooks = [],
}: BookReaderClientProps) {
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
  const [dismissedUrlAnnotationId, setDismissedUrlAnnotationId] = useState<string | null>(null);
  const [bookmarkJumpNonce, setBookmarkJumpNonce] = useState(0);
  const targetAnnotationId =
    activeAnnotationTargetId ||
    (urlAnnotationId && urlAnnotationId !== dismissedUrlAnnotationId ? urlAnnotationId : null);

  const dismissAnnotationTarget = useCallback(() => {
    setActiveAnnotationTargetId(null);
    if (urlAnnotationId) {
      setDismissedUrlAnnotationId(urlAnnotationId);
    }
  }, [urlAnnotationId]);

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
  } = useHydratedReaderAppearance();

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

  const [hasOpenedTranslations, setHasOpenedTranslations] = useState(false);
  if (isTranslationsOpen && !hasOpenedTranslations) {
    setHasOpenedTranslations(true);
  }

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
    annotations: rawAnnotations,
    fellowAnnotations: rawFellowAnnotations,
    spoilerShieldEnabled: rawSpoilerShieldEnabled,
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
  } = useAnnotationStore(
    useShallow((s) => ({
      annotations: s.annotations,
      fellowAnnotations: s.fellowAnnotations,
      spoilerShieldEnabled: s.spoilerShieldEnabled,
      setSpoilerShieldEnabled: s.setSpoilerShieldEnabled,
      addAnnotation: s.addAnnotation,
      updateAnnotationColor: s.updateAnnotationColor,
      updateAnnotationNote: s.updateAnnotationNote,
      updateAnnotationSelection: s.updateAnnotationSelection,
      deleteAnnotation: s.deleteAnnotation,
      syncWithCloud: s.syncWithCloud,
      fetchFellowAnnotationsForBook: s.fetchFellowAnnotationsForBook,
      enrichFellowAnnotations: s.enrichFellowAnnotations,
      updateBookMetadata: s.updateBookMetadata,
    }))
  );
  const annotations = useMemo(
    () => (hasMounted ? rawAnnotations : []),
    [hasMounted, rawAnnotations]
  );
  const fellowAnnotations = useMemo(
    () => (hasMounted ? rawFellowAnnotations : []),
    [hasMounted, rawFellowAnnotations]
  );
  const spoilerShieldEnabled = hasMounted ? rawSpoilerShieldEnabled : true;
  const {
    circles: rawCircles,
    symposiums: rawSymposiums,
    fetchFellowshipData,
    syncSymposiumProgress,
  } = useFellowshipStore(
    useShallow((s) => ({
      circles: s.circles,
      symposiums: s.symposiums,
      fetchFellowshipData: s.fetchFellowshipData,
      syncSymposiumProgress: s.syncSymposiumProgress,
    }))
  );
  const circles = useMemo(
    () => (hasMounted ? rawCircles : []),
    [hasMounted, rawCircles]
  );
  const symposiums = useMemo(
    () => (hasMounted ? rawSymposiums : []),
    [hasMounted, rawSymposiums]
  );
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

  // Language & International Translations (hydrated from SSR when present; client fetch deferred until drawer open)
  const { translations, isLoading: isTranslationsLoading } = useBookTranslations(
    bookTitle,
    bookAuthor,
    numericId,
    resolvedIdentity.languages,
    !isOffline && (isTranslationsOpen || hasOpenedTranslations) && ssrTranslations.length === 0,
    ssrTranslations
  );

  const mergedTranslationsForDiscovery = useMemo<ReaderSsrTranslationItem[]>(() => {
    const byId = new Map<number, ReaderSsrTranslationItem>();
    for (const item of ssrTranslations) {
      if (item.bookId !== numericId) byId.set(item.bookId, item);
    }
    for (const item of translations) {
      if (item.bookId && item.bookId !== numericId && !byId.has(item.bookId)) {
        byId.set(item.bookId, {
          bookId: item.bookId,
          title: item.title,
          languageCode: item.languageCode,
        });
      }
    }
    return Array.from(byId.values());
  }, [ssrTranslations, translations, numericId]);

  const resolvedAuthorHubForReader = useMemo<ReaderPrimaryAuthorLink | null>(() => {
    if (primaryAuthorHub) return primaryAuthorHub;
    const match = resolveVerifiedAuthorHub(resolvedIdentity.authors);
    return match ? { slug: match.slug, name: match.name } : null;
  }, [primaryAuthorHub, resolvedIdentity.authors]);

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

  const rawPageText = readingMode === 'paginated' ? currentPageText : (activeChapter?.content || '');
  const hasTitleOrAuthor = Boolean(bookTitle || bookAuthor);
  const formattedPlainText = useMemo(
    () =>
      formatReaderDisplayContent(
        rawPageText,
        activeChapter,
        activeChapterIndex,
        currentChapterPage,
        readingMode,
        hasTitleOrAuthor
      ),
    [
      rawPageText,
      activeChapter,
      activeChapterIndex,
      currentChapterPage,
      readingMode,
      hasTitleOrAuthor,
    ]
  );

  // Compute exact visible surface text so split-page highlights safely skip Adjust Mode when partial
  const canAdjustActivePopoverSelection = useMemo(() => {
    if (!selectionPopover.activeAnnotation || selectionPopover.isFellowOnly) {
      return false;
    }
    return Boolean(
      resolveInitialSelectionOffsets(
        formattedPlainText,
        selectionPopover.activeAnnotation.selectedText
      )
    );
  }, [
    selectionPopover.activeAnnotation,
    selectionPopover.isFellowOnly,
    formattedPlainText,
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

  const handlePrevPageWithTargetDismiss = useCallback(() => {
    dismissAnnotationTarget();
    handlePrevPage();
  }, [dismissAnnotationTarget, handlePrevPage]);

  const handleNextPageWithTargetDismiss = useCallback(() => {
    dismissAnnotationTarget();
    handleNextPage();
  }, [dismissAnnotationTarget, handleNextPage]);

  const handleSelectChapterWithTargetDismiss = useCallback(
    (index: number) => {
      dismissAnnotationTarget();
      handleSelectChapter(index);
    },
    [dismissAnnotationTarget, handleSelectChapter]
  );

  const handlePageJumpWithTargetDismiss = useCallback(
    (targetPage: number) => {
      dismissAnnotationTarget();
      handlePageJump(targetPage);
    },
    [dismissAnnotationTarget, handlePageJump]
  );

  const handleRestartWithTargetDismiss = useCallback(() => {
    dismissAnnotationTarget();
    handleRestart();
  }, [dismissAnnotationTarget, handleRestart]);

  useReaderKeyboardShortcuts({
    onToggleSearch: handleToggleSearchShortcut,
    onNextPage: handleNextPageWithTargetDismiss,
    onPrevPage: handlePrevPageWithTargetDismiss,
  });

  const handleSelectSearchMatch = useCallback((chapterIndex: number, page: number) => {
    dismissAnnotationTarget();
    jumpTo(chapterIndex, page);
    closeDrawer();
  }, [dismissAnnotationTarget, closeDrawer, jumpTo]);

  const isPrevDisabled = activeChapterIndex === 0 && currentChapterPage === 1;
  const isNextDisabled =
    chaptersWithPagination.length > 0 &&
    activeChapterIndex === chaptersWithPagination.length - 1 &&
    currentChapterPage === activeChapterPageCount;

  const isAtEnd = isNextDisabled && chaptersWithPagination.length > 0;

  const activeTheme = getReaderTheme(theme);

  // Active reading content aligned 1:1 with ReaderSurface display prose
  const textToRead = useMemo(() => {
    if (isRichMode) {
      return (
        richPagination?.chaptersWithPagination[activeChapterIndex]?.pages?.[
          Math.max(0, currentChapterPage - 1)
        ] ?? rawPageText
      );
    }
    return formattedPlainText;
  }, [
    isRichMode,
    richPagination,
    activeChapterIndex,
    currentChapterPage,
    rawPageText,
    formattedPlainText,
  ]);
  const speechLanguage = resolvedIdentity.languages?.[0] || 'en';

  const handleFontSizeChange = useMemo(
    () => createSyncedPreferenceSetter(setFontSize),
    [setFontSize]
  );
  const handleLineHeightChange = useMemo(
    () => createSyncedPreferenceSetter(setLineHeight),
    [setLineHeight]
  );
  const handleFontFamilyChange = useMemo(
    () => createSyncedPreferenceSetter(setFontFamily),
    [setFontFamily]
  );
  const handleThemeChange = useMemo(
    () => createSyncedPreferenceSetter(setTheme),
    [setTheme]
  );
  const handleBrightnessChange = useMemo(
    () => createSyncedPreferenceSetter(setBrightness),
    [setBrightness]
  );
  const handleReadingModeChange = useMemo(
    () => createSyncedPreferenceSetter(setReadingMode),
    [setReadingMode]
  );
  const handleColumnWidthChange = useMemo(
    () => createSyncedPreferenceSetter(setColumnWidth),
    [setColumnWidth]
  );
  const handlePageTransitionChange = useMemo(
    () => createSyncedPreferenceSetter(setPageTransition),
    [setPageTransition]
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

  const handleOpenSpeech = useCallback(() => {
    setIsImmersiveBarsHidden(false);
  }, []);

  const handleBookmarkJump = useCallback(() => {
    setBookmarkJumpNonce((n) => n + 1);
  }, []);

  const {
    speech,
    isSpeechOpen,
    remoteBookmarkPage,
    highlightedSentence,
    handleRegisterViewportMetricsGetter,
    handleToggleSpeech,
    handlePlaySpeech,
    handleJumpToBookmarkAndSpeak,
    handleCloseSpeech,
  } = useReaderSpeechOrchestrator({
    textToRead,
    bookTitle,
    bookAuthor,
    speechLanguage,
    speechRate,
    speechVoiceURI,
    speechAutoPageAdvance,
    speechHighlightEnabled,
    readingMode,
    isRichMode,
    isNextDisabled,
    activeChapterIndex,
    currentChapterPage,
    bookmarkRow,
    bookmarkText,
    resolvedPinnedBookmark,
    onRateChange: handleSpeechRateChange,
    onVoiceChange: handleSpeechVoiceChange,
    onNextPage: handleNextPageWithTargetDismiss,
    onPreviousPage: handlePrevPageWithTargetDismiss,
    closeDrawer,
    jumpTo,
    onOpenSpeech: handleOpenSpeech,
    onBookmarkJump: handleBookmarkJump,
  });

  const areBarsHidden =
    isImmersiveBarsHidden && !activeDrawer && !isSpeechOpen && !selectionPopover.isOpen;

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

  // Idle pre-warming of lazy-loaded reader drawer chunks when online so offline transitions succeed cleanly
  useEffect(() => {
    if (isOffline || typeof window === 'undefined') return;
    const isIdleSupported = typeof window.requestIdleCallback === 'function';
    const idleId = isIdleSupported
      ? window.requestIdleCallback(() => {
          void preloadReaderDrawers();
        })
      : window.setTimeout(() => {
          void preloadReaderDrawers();
        }, 1500);
    return () => {
      if (isIdleSupported && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      } else {
        window.clearTimeout(idleId);
      }
    };
  }, [isOffline]);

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
        onRestart={handleRestartWithTargetDismiss}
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
        primaryGenreHub={primaryGenreHub}
        primaryAuthorHub={resolvedAuthorHubForReader}
        collectionLinks={collectionLinks}
        ssrTranslations={mergedTranslationsForDiscovery}
        relatedBooks={relatedBooks}
        onPreviousPage={handlePrevPageWithTargetDismiss}
        onNextPage={handleNextPageWithTargetDismiss}
        onFontSizeChange={handleFontSizeChange}
        onTapSurface={handleTapReaderSurface}
        isSpeechOpen={isSpeechOpen}
        highlightedSentence={highlightedSentence}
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
        onPrevPage={handlePrevPageWithTargetDismiss}
        onNextPage={handleNextPageWithTargetDismiss}
        onPageJump={handlePageJumpWithTargetDismiss}
        isPrevDisabled={isPrevDisabled}
        isNextDisabled={isNextDisabled}
        readingMode={readingMode}
        theme={theme}
        currentChapterIndex={activeChapterIndex}
        totalChapters={chaptersWithPagination.length || 1}
        onSelectChapter={handleSelectChapterWithTargetDismiss}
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

      <ReaderOverlaysHost
        activeDrawer={activeDrawer}
        isControlsOpen={isControlsOpen}
        isTocOpen={isTocOpen}
        isSearchOpen={isSearchOpen}
        isTranslationsOpen={isTranslationsOpen}
        isSpeechOpen={isSpeechOpen}
        isAnnotationsOpen={isAnnotationsOpen}
        isCompletionModalOpen={isCompletionModalOpen}
        isExitModalOpen={isExitModalOpen}
        closeDrawer={closeDrawer}
        fontSize={fontSize}
        lineHeight={lineHeight}
        fontFamily={fontFamily}
        theme={theme}
        brightness={brightness}
        readingMode={readingMode}
        columnWidth={columnWidth}
        pageTransition={pageTransition}
        onFontSizeChange={handleFontSizeChange}
        onLineHeightChange={handleLineHeightChange}
        onFontFamilyChange={handleFontFamilyChange}
        onThemeChange={handleThemeChange}
        onBrightnessChange={handleBrightnessChange}
        onReadingModeChange={handleReadingModeChange}
        onColumnWidthChange={handleColumnWidthChange}
        onPageTransitionChange={handlePageTransitionChange}
        hasCustomDefaults={Boolean(customDefaults)}
        isAtReaderCustomDefaults={isAtReaderCustomDefaults}
        isAtReaderFactoryDefaults={isAtReaderFactoryDefaults}
        performanceTier={performanceTier}
        onRevertToCustomDefaults={() => {
          resetReaderAppearanceToDefaults('custom');
        }}
        onResetToFactoryDefaults={() => {
          resetReaderAppearanceToDefaults('factory', { tier: performanceTier });
        }}
        exitBookmarkReminderEnabled={exitBookmarkReminderEnabled}
        onExitBookmarkReminderChange={handleExitBookmarkReminderChange}
        chaptersWithPagination={chaptersWithPagination}
        activeChapterIndex={activeChapterIndex}
        bookTitle={bookTitle}
        onSelectChapter={handleSelectChapterWithTargetDismiss}
        onSelectSearchMatch={handleSelectSearchMatch}
        translations={translations}
        isTranslationsLoading={isTranslationsLoading}
        onSelectTranslation={(targetBookId) => {
          router.replace(ROUTES.READ(targetBookId));
        }}
        speech={speech}
        onPlaySpeech={handlePlaySpeech}
        onCloseSpeech={handleCloseSpeech}
        remoteBookmarkPage={remoteBookmarkPage}
        onStartFromRemoteBookmark={handleJumpToBookmarkAndSpeak}
        currentChapterPage={currentChapterPage}
        activeChapterPageCount={activeChapterPageCount}
        currentGlobalPage={currentGlobalPage}
        isPrevDisabled={isPrevDisabled}
        isNextDisabled={isNextDisabled}
        selectionPopover={selectionPopover}
        canAdjustActivePopoverSelection={canAdjustActivePopoverSelection}
        onSelectColor={handleSelectColor}
        onSaveNote={handleSaveNote}
        onDeletePopoverAnnotation={handleDeleteAnnotation}
        onStartAdjustingSelection={startAdjustingSelection}
        onDismissSelectionPopover={dismissSelectionPopover}
        bookAnnotations={bookAnnotations}
        bookFellowAnnotations={bookFellowAnnotations}
        resolvedPinnedBookmark={resolvedPinnedBookmark}
        isViewingPinnedBookmarkPage={isViewingPinnedBookmarkPage}
        onJumpToBookmark={() => {
          if (!resolvedPinnedBookmark) return;
          dismissAnnotationTarget();
          jumpTo(resolvedPinnedBookmark.chapterIndex, resolvedPinnedBookmark.chapterPage);
          setBookmarkJumpNonce((n) => n + 1);
          closeDrawer();
        }}
        onClearBookmark={() => setBookmarkRow(0)}
        hasActiveSymposium={Boolean(activeSymposium)}
        symposiumCompanion={symposiumCompanion}
        furthestReadPosition={furthestReadPosition}
        spoilerShieldEnabled={spoilerShieldEnabled}
        onToggleSpoilerShield={handleSpoilerShieldChange}
        onJumpToAnnotation={handleJumpToAnnotation}
        onDeleteAnnotationById={(id) => deleteAnnotation(id, user?.id)}
        onUpdateAnnotationNote={(id, note) => updateAnnotationNote(id, note, user?.id)}
        onSaveFellowAnnotation={async (fellow, noteText, color) => {
          await saveNewBookAnnotation({
            chapterIndex: fellow.chapterIndex,
            chapterPage: fellow.chapterPage,
            selectedText: fellow.selectedText,
            color: color || 'yellow',
            note: noteText,
          });
        }}
        annotationToDelete={annotationToDelete}
        onCloseDeleteModal={() => setAnnotationToDelete(null)}
        onConfirmDeleteAnnotation={async () => {
          if (annotationToDelete) {
            await deleteAnnotation(annotationToDelete.id, user?.id);
            setAnnotationToDelete(null);
          }
        }}
        onDismissCompletionModal={dismissCompletionModal}
        bookRating={bookRating ?? null}
        onRateChange={(newRating) => setBookRating(numericId, newRating, user?.id)}
        onOpenBookshelf={() => {
          router.push(ROUTES.BOOKSHELF);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        }}
        onCloseExitModal={closeExitModal}
        onConfirmExitWithoutSaving={handleConfirmExitWithoutSaving}
        onConfirmBookmarkAndExit={handleConfirmBookmarkAndExit}
        isUnderThreshold={isUnderThreshold}
      />

    </div>
  );
}

export function BookReaderClient({
  initialBook = null,
  primaryGenreHub = null,
  primaryAuthorHub = null,
  collectionLinks = [],
  ssrTranslations = [],
  relatedBooks = [],
}: BookReaderClientProps) {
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
  const resolvedGenreHub: ReaderPrimaryGenreLink | null =
    primaryGenreHub ||
    (initialIdentity
      ? (() => {
          const hub = resolvePrimaryGenreHubForBook(
            initialIdentity.subjects,
            initialIdentity.bookshelves
          );
          return hub ? { slug: hub.slug, label: hub.label } : null;
        })()
      : null);
  const resolvedAuthorHub: ReaderPrimaryAuthorLink | null =
    primaryAuthorHub ||
    (initialIdentity
      ? (() => {
          const match = resolveVerifiedAuthorHub(initialIdentity.authors);
          return match ? { slug: match.slug, name: match.name } : null;
        })()
      : null);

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
            primaryGenreHub={resolvedGenreHub}
            primaryAuthorHub={resolvedAuthorHub}
            collectionLinks={collectionLinks}
            translations={ssrTranslations}
            relatedBooks={relatedBooks}
          />
        </div>
      }
    >
      <BookReaderContent
        key={readerKey}
        initialBook={initialBook}
        primaryGenreHub={resolvedGenreHub}
        primaryAuthorHub={resolvedAuthorHub}
        collectionLinks={collectionLinks}
        ssrTranslations={ssrTranslations}
        relatedBooks={relatedBooks}
      />
    </React.Suspense>
  );
}
