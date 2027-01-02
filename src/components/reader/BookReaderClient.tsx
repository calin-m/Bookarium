'use client';

/**
 * @module src/components/reader/BookReaderClient
 * @scope Interactive unabridged book reader workspace (`BookReaderClient`) orchestrating plain-text (`useBookContent`) and `.epub`/`.html.zip` archive (`useRichBookArchive`) reading, optional responsive dual-page open-book spreads (`useSpreadViewport` >= `1024px`), URL coordinate resolution, synced appearance/speech preferences, and delegation to `useReaderSpeechOrchestrator` (bookmark/viewport-aware Read Aloud) and `ReaderOverlaysHost` (lazy `next/dynamic` secondary drawer/modal orchestration + re-exported `preloadReaderDrawers`).
 * @invariant Guard persisted store hydration behind `useHasMounted` for zero SSR mismatch, derive numeric book IDs deterministically from URL path/params or `initialBook` (gating SSR `initialBook`, `ssrTranslations`, hub links, and `relatedBooks` strictly on `initialBook?.id === numericId` and syncing `document.title` when an offline cached shell opens a different book ID), mount `key={readerKey}` cleanly across edition switches (post-mount preferring `pathnameBookId`), route `.epub`/`.html.zip` volumes (including unshelved offline IndexedDB `archiveBlob` records via `getOfflineBookRecord` format probing ahead of `useBookContent`) through `useRichBookArchive` + `buildPaginatedRichChapters` synchronous typography pagination, flatten all chapter blocks and full `activeChapter.content` in `readingMode === 'scroll'` for rich editions, activate `isSpreadActive` strictly when `hasMounted && readingMode === 'paginated' && pageLayout === 'spread' && isSpreadViewport` without mutating stored `pageLayout` on narrow viewports, share memoized `formatReaderDisplayContent` passes across plain-text `textToRead`, spread TTS offset splitting, and `canAdjustActivePopoverSelection` (checking left or right visible leaf), mirror preference mutations locally before scheduling debounced cloud sync (`createSyncedPreferenceSetter` / `schedulePreferencesCloudSync`), delegate Read Aloud anchoring and remote `"Bookmark p. X"` jumps to `useReaderSpeechOrchestrator`, and delegate all 11 secondary `next/dynamic` drawers/modals (passing `isRichMode`, `pageLayout`, `isSpreadViewport`, and `isSpreadActive` to `ReaderControls`) with open-latch mounting to `ReaderOverlaysHost` while keeping `preloadReaderDrawers()` re-exported for online idle and offline download pre-warming.
 * @rationale Isolating stateful reader orchestration from static SSR metadata shells and delegating Read Aloud and secondary overlay trees keeps the primary reader workspace focused while preserving offline PWA drawer availability and dual-page spread coordinate parity.
 * @adr ADR-012, ADR-016, ADR-018, ADR-058, ADR-068, ADR-089, ADR-090, ADR-096
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useBookContent } from '@/hooks/queries/useBookContent';
import { useRichBookArchive } from '@/hooks/queries/useRichBookArchive';
import { buildPaginatedRichChapters } from '@/lib/epub/epub-reader';
import type { BookSearchMatch } from '@/lib/in-book-search';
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
  isPlaceholderTitle,
  isPlaceholderAuthor,
} from '@/lib/book-metadata';
import { getOfflineBookRecord } from '@/lib/offline-storage';
import { useHasMounted } from '@/hooks/useHasMounted';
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
import { useSpreadViewport } from '@/hooks/reader/useSpreadViewport';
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
import type { BookContentFormat, CatalogBook } from '@/types/book.types';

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
  const isMatchingInitialBook = Boolean(initialBook && initialBook.id === numericId);
  const effectiveInitialBook = isMatchingInitialBook ? initialBook : null;
  const effectivePrimaryGenreHub = isMatchingInitialBook ? primaryGenreHub : null;
  const effectivePrimaryAuthorHub = isMatchingInitialBook ? primaryAuthorHub : null;
  const effectiveCollectionLinks = useMemo(
    () => (isMatchingInitialBook ? collectionLinks : []),
    [isMatchingInitialBook, collectionLinks]
  );
  const effectiveSsrTranslations = useMemo(
    () => (isMatchingInitialBook ? ssrTranslations : []),
    [isMatchingInitialBook, ssrTranslations]
  );
  const effectiveRelatedBooks = useMemo(
    () => (isMatchingInitialBook ? relatedBooks : []),
    [isMatchingInitialBook, relatedBooks]
  );

  const urlChapter = searchParams.get('chapter');
  const urlPage = searchParams.get('page');
  const urlAnnotationId = searchParams.get('annotationId');
  const [activeAnnotationTargetId, setActiveAnnotationTargetId] = useState<string | null>(null);
  const [dismissedUrlAnnotationId, setDismissedUrlAnnotationId] = useState<string | null>(null);
  const [bookmarkJumpNonce, setBookmarkJumpNonce] = useState(0);
  const targetAnnotationId =
    activeAnnotationTargetId ||
    (urlAnnotationId && urlAnnotationId !== dismissedUrlAnnotationId ? urlAnnotationId : null);

  const [sharedQuoteText, setSharedQuoteText] = useState<string | null>(null);
  const [searchScrollTarget, setSearchScrollTarget] = useState<{
    chapterIndex: number;
    page: number;
    query: string;
    nonce: number;
  } | null>(null);
  const [pendingFragmentTarget, setPendingFragmentTarget] = useState<{
    chapterIndex: number;
    page: number;
    targetId: string;
    nonce: number;
  } | null>(null);

  const dismissAnnotationTarget = useCallback(() => {
    setActiveAnnotationTargetId(null);
    setSearchScrollTarget(null);
    setPendingFragmentTarget(null);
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
    pageLayout,
    setFontSize,
    setLineHeight,
    setFontFamily,
    setTheme,
    setBrightness,
    setReadingMode,
    setColumnWidth,
    setPageTransition,
    setPageLayout,
  } = useHydratedReaderAppearance();
  const isSpreadViewport = useSpreadViewport();
  const isSpreadActive =
    hasMounted &&
    readingMode === 'paginated' &&
    pageLayout === 'spread' &&
    isSpreadViewport;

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
    singleKeyShortcutsEnabled,
    setSingleKeyShortcutsEnabled,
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
      singleKeyShortcutsEnabled: s.singleKeyShortcutsEnabled,
      setSingleKeyShortcutsEnabled: s.setSingleKeyShortcutsEnabled,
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
      pageLayout,
      pageTransition,
    }),
    [
      theme,
      fontFamily,
      fontSize,
      lineHeight,
      brightness,
      readingMode,
      columnWidth,
      pageLayout,
      pageTransition,
    ]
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
  const [isRefreshingFellowAnnotations, setIsRefreshingFellowAnnotations] = useState(false);

  const handleRefreshFellowAnnotations = useCallback(async () => {
    if (!user?.id || isOffline || numericId <= 0) return;
    setIsRefreshingFellowAnnotations(true);
    try {
      await Promise.all([
        fetchFellowshipData(user.id, { minSyncIntervalMs: 5_000 }),
        fetchFellowAnnotationsForBook(numericId, user.id, undefined, { minSyncIntervalMs: 5_000 }),
      ]);
      enrichFellowAnnotations();
    } finally {
      setIsRefreshingFellowAnnotations(false);
    }
  }, [
    user?.id,
    isOffline,
    numericId,
    fetchFellowshipData,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
  ]);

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

  const { savedBooks, favoriteBooks, recentBooks } = useBookshelfStore(
    useShallow((s) => ({
      savedBooks: s.savedBooks,
      favoriteBooks: s.favoriteBooks,
      recentBooks: s.recentBooks,
    }))
  );
  const localShelfBookFormat = useMemo<BookContentFormat | undefined>(() => {
    if (numericId <= 0) return undefined;
    return (
      favoriteBooks.find((b) => b.id === numericId)?.content_format ??
      savedBooks.find((b) => b.id === numericId)?.content_format ??
      recentBooks.find((b) => b.id === numericId)?.content_format
    );
  }, [numericId, favoriteBooks, savedBooks, recentBooks]);

  const syncKnownFormat: BookContentFormat | undefined =
    effectiveInitialBook?.content_format ??
    localShelfBookFormat ??
    (currentBook?.id === numericId
      ? ('content_format' in currentBook && currentBook.content_format
          ? currentBook.content_format
          : 'contentFormat' in currentBook && currentBook.contentFormat
            ? currentBook.contentFormat
            : undefined)
      : undefined);

  const [offlineProbeResult, setOfflineProbeResult] = useState<{
    bookId: number;
    contentFormat?: BookContentFormat;
  } | null>(null);

  useEffect(() => {
    if (
      !isOffline ||
      numericId <= 0 ||
      syncKnownFormat ||
      typeof getOfflineBookRecord !== 'function'
    ) {
      return;
    }
    let cancelled = false;
    void Promise.resolve(getOfflineBookRecord(numericId))
      .then((record) => {
        if (!cancelled) {
          setOfflineProbeResult({
            bookId: numericId,
            contentFormat: record && record.bookId === numericId ? record.contentFormat : undefined,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOfflineProbeResult({ bookId: numericId, contentFormat: undefined });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOffline, numericId, syncKnownFormat]);

  const isOfflineProbePending = Boolean(
    isOffline &&
      numericId > 0 &&
      !syncKnownFormat &&
      typeof getOfflineBookRecord === 'function' &&
      offlineProbeResult?.bookId !== numericId
  );
  const probedOfflineFormat =
    offlineProbeResult?.bookId === numericId ? offlineProbeResult.contentFormat : undefined;
  const knownFormat = syncKnownFormat ?? probedOfflineFormat;
  const isKnownNonTxtFormat = Boolean(knownFormat && knownFormat !== 'txt');

  // Queries
  const { data: contentText, isLoading: isContentLoading, isError: isContentError, error: contentError, refetch } = useBookContent(undefined, numericId, {
    enabled: !isKnownNonTxtFormat && !isOfflineProbePending,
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
    initialBook: effectiveInitialBook,
    contentText,
    isOffline,
  });

  // Update document.title when an offline cached shell opens a different book ID
  useEffect(() => {
    if (
      hasMounted &&
      !isMatchingInitialBook &&
      bookTitle &&
      !isPlaceholderTitle(bookTitle) &&
      typeof document !== 'undefined'
    ) {
      const authorSuffix =
        bookAuthor && !isPlaceholderAuthor(bookAuthor) ? ` by ${bookAuthor}` : '';
      document.title = `${bookTitle}${authorSuffix} | Bookarium`;
    }
  }, [hasMounted, isMatchingInitialBook, bookTitle, bookAuthor]);

  // Language & International Translations (hydrated from SSR when present; client fetch deferred until drawer open)
  const { translations, isLoading: isTranslationsLoading } = useBookTranslations(
    bookTitle,
    bookAuthor,
    numericId,
    resolvedIdentity.languages,
    !isOffline &&
      (isTranslationsOpen || hasOpenedTranslations) &&
      effectiveSsrTranslations.length === 0,
    effectiveSsrTranslations
  );

  const mergedTranslationsForDiscovery = useMemo<ReaderSsrTranslationItem[]>(() => {
    const byId = new Map<number, ReaderSsrTranslationItem>();
    for (const item of effectiveSsrTranslations) {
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
  }, [effectiveSsrTranslations, translations, numericId]);

  const resolvedGenreHubForReader = useMemo<ReaderPrimaryGenreLink | null>(() => {
    if (effectivePrimaryGenreHub) return effectivePrimaryGenreHub;
    const hub = resolvePrimaryGenreHubForBook(
      resolvedIdentity.subjects,
      resolvedIdentity.bookshelves
    );
    return hub ? { slug: hub.slug, label: hub.label } : null;
  }, [effectivePrimaryGenreHub, resolvedIdentity.subjects, resolvedIdentity.bookshelves]);

  const resolvedAuthorHubForReader = useMemo<ReaderPrimaryAuthorLink | null>(() => {
    if (effectivePrimaryAuthorHub) return effectivePrimaryAuthorHub;
    const match = resolveVerifiedAuthorHub(resolvedIdentity.authors);
    return match ? { slug: match.slug, name: match.name } : null;
  }, [effectivePrimaryAuthorHub, resolvedIdentity.authors]);

  // Parse Chapters and Volume Spread via Web Worker (plain text) or sanitized EPUB/HTML-ZIP AST
  const resolvedEffectiveFormat =
    contentFormat !== 'txt' ? contentFormat : (knownFormat ?? contentFormat);
  const richArchiveFormat =
    resolvedEffectiveFormat === 'epub' || resolvedEffectiveFormat === 'html_zip'
      ? resolvedEffectiveFormat
      : null;
  const {
    data: richArchive,
    isLoading: isRichLoading,
    isError: isRichError,
    error: richError,
    refetch: refetchRich,
  } = useRichBookArchive(numericId, richArchiveFormat);

  const isRichMode = Boolean(richArchiveFormat);

  const {
    chaptersWithPagination: textChapters,
    totalVolumePages: textTotalPages,
    isProcessing: isTextWorkerProcessing,
  } = useGutenbergParserWorker(isRichMode ? undefined : contentText, fontSize);

  const richPagination = useMemo(
    () => (richArchive ? buildPaginatedRichChapters(richArchive.chapters, fontSize) : null),
    [richArchive, fontSize]
  );

  const chaptersWithPagination = useMemo(
    () => (isRichMode ? (richPagination?.chaptersWithPagination ?? []) : textChapters),
    [isRichMode, richPagination, textChapters]
  );
  const totalVolumePages = isRichMode ? (richPagination?.totalVolumePages ?? 1) : textTotalPages;

  const effectiveIsLoading = isOfflineProbePending
    ? true
    : isRichMode
      ? isRichLoading
      : isContentLoading || (Boolean(contentText) && isTextWorkerProcessing && textChapters.length === 0);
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
    spreadLeftPage,
    spreadRightPage,
    currentPageText,
    rightPageText,
    bookmarkSide,
    prevPagePreview,
    nextPagePreview,
    currentGlobalPage,
    currentGlobalRightPage,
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
    isSpreadActive,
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
    currentChapterPage: spreadLeftPage,
    spreadRightChapterPage: isSpreadActive ? spreadRightPage : null,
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
    currentChapterPage: spreadLeftPage,
    visibleRightChapterPage: isSpreadActive ? spreadRightPage : null,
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
        spreadLeftPage,
        readingMode,
        hasTitleOrAuthor
      ),
    [
      rawPageText,
      activeChapter,
      activeChapterIndex,
      spreadLeftPage,
      readingMode,
      hasTitleOrAuthor,
    ]
  );

  const formattedRightPlainText = useMemo(
    () =>
      !isSpreadActive || spreadRightPage === null || !rightPageText
        ? ''
        : formatReaderDisplayContent(
            rightPageText,
            activeChapter,
            activeChapterIndex,
            spreadRightPage,
            readingMode,
            hasTitleOrAuthor
          ),
    [
      isSpreadActive,
      spreadRightPage,
      rightPageText,
      activeChapter,
      activeChapterIndex,
      readingMode,
      hasTitleOrAuthor,
    ]
  );

  // Compute exact visible surface text so split-page highlights safely skip Adjust Mode when partial
  const canAdjustActivePopoverSelection = useMemo(() => {
    if (!selectionPopover.activeAnnotation || selectionPopover.isFellowOnly) {
      return false;
    }
    const visibleLeftText = isRichMode ? rawPageText : formattedPlainText;
    if (
      resolveInitialSelectionOffsets(
        visibleLeftText,
        selectionPopover.activeAnnotation.selectedText
      )
    ) {
      return true;
    }
    if (isSpreadActive && spreadRightPage !== null) {
      const visibleRightText = isRichMode ? rightPageText : formattedRightPlainText;
      return Boolean(
        resolveInitialSelectionOffsets(
          visibleRightText,
          selectionPopover.activeAnnotation.selectedText
        )
      );
    }
    return false;
  }, [
    selectionPopover.activeAnnotation,
    selectionPopover.isFellowOnly,
    isRichMode,
    rawPageText,
    formattedPlainText,
    isSpreadActive,
    spreadRightPage,
    rightPageText,
    formattedRightPlainText,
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

  const handleSelectSearchMatch = useCallback((chapterIndex: number, page: number) => {
    dismissAnnotationTarget();
    jumpTo(chapterIndex, page);
    closeDrawer();
  }, [dismissAnnotationTarget, closeDrawer, jumpTo]);

  const handleSelectSearchMatchDetail = useCallback(
    (match: BookSearchMatch, query: string) => {
      if (readingMode !== 'scroll') return;
      const trimmed = query.trim();
      if (!trimmed) return;
      setSearchScrollTarget({
        chapterIndex: match.chapterIndex,
        page: match.chapterPage,
        query: trimmed,
        nonce: Date.now(),
      });
    },
    [readingMode]
  );

  const handleNavigateFragment = useCallback(
    (targetId: string, targetDocPath?: string) => {
      if (!richPagination) return;
      const locations = richPagination.fragmentLocations;
      const normalizedId = targetId.startsWith('epub-') ? targetId : `epub-${targetId}`;
      const currentDocPath = richArchive?.chapters[activeChapterIndex]?.sourceDocPath;
      const targetLocation =
        (targetDocPath ? locations[`${targetDocPath}#${normalizedId}`] : undefined) ||
        (currentDocPath ? locations[`${currentDocPath}#${normalizedId}`] : undefined) ||
        locations[normalizedId] ||
        (targetDocPath ? locations[targetDocPath] : undefined);
      if (!targetLocation) return;
      dismissAnnotationTarget();
      jumpTo(targetLocation.chapterIndex, targetLocation.page);
      setPendingFragmentTarget({
        chapterIndex: targetLocation.chapterIndex,
        page: targetLocation.page,
        targetId: normalizedId,
        nonce: Date.now(),
      });
    },
    [richPagination, richArchive, activeChapterIndex, dismissAnnotationTarget, jumpTo]
  );

  const isPrevDisabled = activeChapterIndex === 0 && spreadLeftPage === 1;
  const isNextDisabled =
    chaptersWithPagination.length > 0 &&
    activeChapterIndex === chaptersWithPagination.length - 1 &&
    (isSpreadActive
      ? spreadLeftPage + 1 >= activeChapterPageCount
      : currentChapterPage === activeChapterPageCount);

  const isAtEnd = isNextDisabled && chaptersWithPagination.length > 0;

  const activeTheme = getReaderTheme(theme);

  const activeRichNodes = useMemo(() => {
    if (!isRichMode) return undefined;
    if (readingMode === 'scroll') {
      return (
        richArchive?.chapters[activeChapterIndex]?.blocks.flatMap((block) => block.nodes) ?? []
      );
    }
    return richPagination?.richPagesByChapter[activeChapterIndex]?.[
      Math.max(0, spreadLeftPage - 1)
    ];
  }, [isRichMode, readingMode, richArchive, richPagination, activeChapterIndex, spreadLeftPage]);

  const activeRightRichNodes = useMemo(() => {
    if (!isRichMode || !isSpreadActive || spreadRightPage === null) return undefined;
    return richPagination?.richPagesByChapter[activeChapterIndex]?.[
      Math.max(0, spreadRightPage - 1)
    ];
  }, [isRichMode, isSpreadActive, spreadRightPage, richPagination, activeChapterIndex]);

  // Active reading content aligned 1:1 with ReaderSurface display prose
  const leftDisplayText = useMemo(() => {
    if (isRichMode) {
      if (readingMode === 'scroll') {
        return activeChapter?.content ?? rawPageText;
      }
      return (
        richPagination?.chaptersWithPagination[activeChapterIndex]?.pages?.[
          Math.max(0, spreadLeftPage - 1)
        ] ?? rawPageText
      );
    }
    return formattedPlainText;
  }, [
    isRichMode,
    readingMode,
    activeChapter,
    richPagination,
    activeChapterIndex,
    spreadLeftPage,
    rawPageText,
    formattedPlainText,
  ]);

  const rightDisplayText = useMemo(() => {
    if (!isSpreadActive || spreadRightPage === null) return '';
    if (isRichMode) {
      return (
        richPagination?.chaptersWithPagination[activeChapterIndex]?.pages?.[
          Math.max(0, spreadRightPage - 1)
        ] ?? rightPageText
      );
    }
    return formattedRightPlainText;
  }, [
    isSpreadActive,
    spreadRightPage,
    isRichMode,
    richPagination,
    activeChapterIndex,
    rightPageText,
    formattedRightPlainText,
  ]);

  const textToRead = useMemo(() => {
    if (isSpreadActive && rightDisplayText) {
      return `${leftDisplayText}\n\n${rightDisplayText}`;
    }
    return leftDisplayText;
  }, [isSpreadActive, leftDisplayText, rightDisplayText]);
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
  const handlePageLayoutChange = useMemo(
    () => createSyncedPreferenceSetter(setPageLayout),
    [setPageLayout]
  );
  const handleSpeechRateChange = useMemo(
    () => createSyncedPreferenceSetter(setSpeechRate),
    [setSpeechRate]
  );
  const handleSpeechVoiceChange = setSpeechVoiceURI;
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
    currentChapterPage: spreadLeftPage,
    visibleRightChapterPage: isSpreadActive ? spreadRightPage : null,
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

  const isSpeechOnRightLeaf = Boolean(
    isSpreadActive &&
      rightDisplayText &&
      highlightedSentence &&
      speech.currentSentenceSpan &&
      speech.currentSentenceSpan.start >= leftDisplayText.length + 2
  );
  const leftHighlightedSentence = isSpeechOnRightLeaf ? undefined : highlightedSentence;
  const rightHighlightedSentence = isSpeechOnRightLeaf ? highlightedSentence : undefined;
  const leftHighlightedSentenceOffsetRatio = !isSpeechOnRightLeaf && highlightedSentence
    ? isSpreadActive && rightDisplayText && speech.currentSentenceSpan
      ? speech.currentSentenceSpan.start / Math.max(1, leftDisplayText.length)
      : speech.currentSentenceOffsetRatio
    : undefined;
  const rightHighlightedSentenceOffsetRatio = isSpeechOnRightLeaf && speech.currentSentenceSpan
    ? Math.max(0, speech.currentSentenceSpan.start - (leftDisplayText.length + 2)) /
      Math.max(1, rightDisplayText.length)
    : undefined;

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
    if (adjustingAnnotation) {
      cancelAdjustingSelection();
    }
    if (isSpeechOpen) {
      handleCloseSpeech();
    }
  }, [
    closeDrawer,
    dismissSelectionPopover,
    adjustingAnnotation,
    cancelAdjustingSelection,
    isSpeechOpen,
    handleCloseSpeech,
  ]);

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
    isAnyDrawerOpen: Boolean(
      activeDrawer || selectionPopover.isOpen || adjustingAnnotation || isSpeechOpen
    ),
    closeAllDrawers: handleCloseAllDrawers,
    areBarsHidden,
    onRestoreBars: () => setIsImmersiveBarsHidden(false),
    setReadingStatus,
    setBookmarkRow,
    bookMetadata: positionBookMetadata,
  });

  useReaderKeyboardShortcuts({
    onToggleSearch: handleToggleSearchShortcut,
    onNextPage: handleNextPageWithTargetDismiss,
    onPrevPage: handlePrevPageWithTargetDismiss,
    isPaginationEnabled: readingMode === 'paginated',
    isSearchOpen,
    isSlashShortcutEnabled: singleKeyShortcutsEnabled,
    isOverlayActive: Boolean(
      activeDrawer ||
        selectionPopover.isOpen ||
        adjustingAnnotation ||
        isCompletionModalOpen ||
        isExitModalOpen ||
        sharedQuoteText ||
        annotationToDelete
    ),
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
        isSpreadActive={isSpreadActive}
        pageTransition={pageTransition}
        pageTurnDirection={pageTurnDirection}
        pageTurnCount={pageTurnCount}
        chapter={activeChapter}
        currentPageText={currentPageText}
        rightPageText={isSpreadActive ? rightPageText : ''}
        rightChapterPage={isSpreadActive ? spreadRightPage : null}
        leftGlobalPage={currentGlobalPage}
        rightGlobalPage={isSpreadActive ? currentGlobalRightPage : null}
        bookmarkSide={bookmarkSide}
        prevPagePreview={prevPagePreview}
        nextPagePreview={nextPagePreview}
        prevPageAnnotations={prevPageAnnotations}
        nextPageAnnotations={nextPageAnnotations}
        prevPageBookmarkRow={prevPageBookmarkRow}
        chapterPage={spreadLeftPage}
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
        contentFormat={resolvedEffectiveFormat}
        richPageNodes={activeRichNodes}
        rightRichPageNodes={activeRightRichNodes}
        richCurrentDocPath={richArchive?.chapters[activeChapterIndex]?.sourceDocPath}
        onNavigateFragment={handleNavigateFragment}
        pendingFragmentTarget={pendingFragmentTarget}
        searchScrollTarget={searchScrollTarget}
        suppressChapterBanner={
          isRichMode &&
          Boolean(richArchive?.chapters[activeChapterIndex]?.startsWithHeading) &&
          (readingMode === 'scroll' || spreadLeftPage === 1)
        }
        bookSubjects={loadingSubjects}
        openingHook={loadingOpeningHook}
        primaryGenreHub={resolvedGenreHubForReader}
        primaryAuthorHub={resolvedAuthorHubForReader}
        collectionLinks={effectiveCollectionLinks}
        ssrTranslations={mergedTranslationsForDiscovery}
        relatedBooks={effectiveRelatedBooks}
        onPreviousPage={handlePrevPageWithTargetDismiss}
        onNextPage={handleNextPageWithTargetDismiss}
        onFontSizeChange={handleFontSizeChange}
        onTapSurface={handleTapReaderSurface}
        isSpeechOpen={isSpeechOpen}
        highlightedSentence={leftHighlightedSentence}
        highlightedSentenceOffsetRatio={leftHighlightedSentenceOffsetRatio}
        rightHighlightedSentence={rightHighlightedSentence}
        rightHighlightedSentenceOffsetRatio={rightHighlightedSentenceOffsetRatio}
        onRegisterViewportMetricsGetter={handleRegisterViewportMetricsGetter}
        annotations={activeSurfaceAnnotations}
        rightAnnotations={activeSurfaceAnnotations}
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
        spreadRightGlobalPage={isSpreadActive ? currentGlobalRightPage : null}
        totalBookPages={totalVolumePages}
        chapterTitle={activeChapter?.displayTitle || activeChapter?.title || 'Volume'}
        chapterPage={spreadLeftPage}
        spreadRightChapterPage={isSpreadActive ? spreadRightPage : null}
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
        pageLayout={pageLayout}
        isSpreadViewport={isSpreadViewport}
        isSpreadActive={isSpreadActive}
        isRichMode={isRichMode}
        bookLanguage={speechLanguage}
        onFontSizeChange={handleFontSizeChange}
        onLineHeightChange={handleLineHeightChange}
        onFontFamilyChange={handleFontFamilyChange}
        onThemeChange={handleThemeChange}
        onBrightnessChange={handleBrightnessChange}
        onReadingModeChange={handleReadingModeChange}
        onColumnWidthChange={handleColumnWidthChange}
        onPageTransitionChange={handlePageTransitionChange}
        onPageLayoutChange={handlePageLayoutChange}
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
        singleKeyShortcutsEnabled={singleKeyShortcutsEnabled}
        onSingleKeyShortcutsChange={setSingleKeyShortcutsEnabled}
        chaptersWithPagination={chaptersWithPagination}
        activeChapterIndex={activeChapterIndex}
        bookTitle={bookTitle}
        bookId={numericId}
        bookAuthor={bookAuthor}
        onSelectChapter={handleSelectChapterWithTargetDismiss}
        onSelectSearchMatch={handleSelectSearchMatch}
        onSelectSearchMatchDetail={handleSelectSearchMatchDetail}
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
        sharedQuoteText={sharedQuoteText}
        onShareQuote={(quote) => setSharedQuoteText(quote)}
        onCloseQuoteShareModal={() => setSharedQuoteText(null)}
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
        onRefreshFellowAnnotations={
          user?.id && !isOffline ? handleRefreshFellowAnnotations : undefined
        }
        isRefreshingFellowAnnotations={isRefreshingFellowAnnotations}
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

      {areBarsHidden && (
        <button
          type="button"
          data-testid="restore-reader-bars-btn"
          aria-label="Show reader controls"
          onClick={() => setIsImmersiveBarsHidden(false)}
          className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] left-1/2 -translate-x-1/2 z-[10000] px-3 py-1.5 rounded-full bg-card/80 hover:bg-card focus-visible:bg-card text-foreground border border-border shadow-md backdrop-blur-sm text-[11px] font-mono font-semibold opacity-60 hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
        >
          Show Reader Bars
        </button>
      )}

      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="reader-page-live-status"
      >
        {activeChapter
          ? readingMode === 'paginated'
            ? isSpreadActive && spreadRightPage !== null
              ? `${activeChapter.title || `Section ${activeChapterIndex + 1}`}, Pages ${spreadLeftPage}–${spreadRightPage} of ${activeChapterPageCount}`
              : `${activeChapter.title || `Section ${activeChapterIndex + 1}`}, Page ${spreadLeftPage} of ${activeChapterPageCount}`
            : `${activeChapter.title || `Section ${activeChapterIndex + 1}`}, Section ${activeChapterIndex + 1} of ${chaptersWithPagination.length}`
          : ''}
      </span>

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
  const hasMounted = useHasMounted();
  const params = useParams();
  const rawId = params?.id;
  const paramId = typeof rawId === 'string' ? rawId : Array.isArray(rawId) ? rawId[0] : '';
  const pathnameBookId =
    hasMounted && typeof window !== 'undefined'
      ? window.location.pathname.split('?')[0].match(/^\/read\/(\d+)(?:\/|$)/)?.[1] || ''
      : '';
  const readerKey =
    pathnameBookId || paramId || (initialBook?.id ? String(initialBook.id) : 'reader');
  const activeFallbackBookId = parseInt(pathnameBookId || paramId || '', 10) || initialBook?.id || 0;
  const isFallbackMatchingInitialBook = Boolean(
    initialBook && activeFallbackBookId > 0 && initialBook.id === activeFallbackBookId
  );
  const effectiveFallbackBook = isFallbackMatchingInitialBook ? initialBook : null;

  const initialIdentity = effectiveFallbackBook
    ? resolveBookMetadata({
        id: effectiveFallbackBook.id,
        booksData: { count: 1, next: null, previous: null, results: [effectiveFallbackBook] },
      })
    : null;
  const fallbackTags = initialIdentity
    ? resolveBookTags(initialIdentity.subjects, initialIdentity.bookshelves).primaryDesktop
    : [];
  const fallbackHook = effectiveFallbackBook
    ? truncateTextAtWordBoundary(
        resolveBookOpeningSnippet(effectiveFallbackBook.id, effectiveFallbackBook),
        160
      )
    : '';
  const resolvedGenreHub: ReaderPrimaryGenreLink | null = isFallbackMatchingInitialBook
    ? primaryGenreHub ||
      (initialIdentity
        ? (() => {
            const hub = resolvePrimaryGenreHubForBook(
              initialIdentity.subjects,
              initialIdentity.bookshelves
            );
            return hub ? { slug: hub.slug, label: hub.label } : null;
          })()
        : null)
    : null;
  const resolvedAuthorHub: ReaderPrimaryAuthorLink | null = isFallbackMatchingInitialBook
    ? primaryAuthorHub ||
      (initialIdentity
        ? (() => {
            const match = resolveVerifiedAuthorHub(initialIdentity.authors);
            return match ? { slug: match.slug, name: match.name } : null;
          })()
        : null)
    : null;
  const fallbackCollectionLinks = isFallbackMatchingInitialBook ? collectionLinks : [];
  const fallbackSsrTranslations = isFallbackMatchingInitialBook ? ssrTranslations : [];
  const fallbackRelatedBooks = isFallbackMatchingInitialBook ? relatedBooks : [];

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
            collectionLinks={fallbackCollectionLinks}
            translations={fallbackSsrTranslations}
            relatedBooks={fallbackRelatedBooks}
          />
        </div>
      }
    >
      <BookReaderContent
        key={readerKey}
        initialBook={effectiveFallbackBook}
        primaryGenreHub={resolvedGenreHub}
        primaryAuthorHub={resolvedAuthorHub}
        collectionLinks={fallbackCollectionLinks}
        ssrTranslations={fallbackSsrTranslations}
        relatedBooks={fallbackRelatedBooks}
      />
    </React.Suspense>
  );
}
