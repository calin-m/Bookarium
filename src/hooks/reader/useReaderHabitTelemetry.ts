'use client';

/**
 * @module src/hooks/reader/useReaderHabitTelemetry
 * @scope Focus Reader lifecycle telemetry hook coordinating book identity healing, canonical tab titles, reading status transitions, symposium progress sync, and immersion timing.
 * @invariant Self-heal sparse `readingPositions` unconditionally on metadata arrival (`enrichReadingPositions`), format client tab titles via `formatReaderDocumentTitle`, promote volumes to `'currently_reading'` only on genuine engagement (`>= page 3`, `chapter > 0`, bookmark, or saved position) and to `'finished'` on `isAtEnd`, persist dismissed Symposium companion milestone 25%-buckets (`25 | 50 | 75 | 100`) per session inside `useFellowshipStore.dismissedSymposiumMilestones` so dismissed notices stay quiet across remounts until the next bucket is crossed, flush pending debounced symposium progress via `flushPendingSymposiumProgress` on `pagehide` and unmount, and delegate immersion tracking to `useReadingTimer`.
 * @rationale Centralizing reader side-effects prevents phantom page-1 `'currently_reading'` pollution and ensures debounced symposium coordinates persist cleanly when leaving a volume.
 * @adr ADR-027, ADR-055, ADR-080, ADR-086
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import type { CatalogBook, CatalogResponse, ReadingStatus } from '@/types/book.types';
import {
  type ResolvedBookIdentity,
  isPlaceholderTitle,
  hasAuthorLifespans,
  formatReaderDocumentTitle,
} from '@/lib/book-metadata';
import {
  hasAuthenticPositionTitle,
  hasAuthenticPositionAuthors,
  isEngagedReadingPosition,
} from '@/lib/reader-cloud-sync';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useReaderStore } from '@/stores/useReaderStore';
import type { SymposiumSessionRow } from '@/types/database.types';
import { useReadingTimer } from '@/hooks/useReadingTimer';
import { buildR2BookFormats } from '@/lib/utils';

export interface UseReaderHabitTelemetryParams {
  numericId: number;
  userId?: string;
  isContentLoading: boolean;
  isContentError: boolean;
  contentText?: string;
  hasLoadedContent?: boolean;
  isPlayingTTS: boolean;
  isAtEnd: boolean;
  readingStatus?: ReadingStatus | null;
  setReadingStatus: (bookId: number, status: ReadingStatus, userId?: string) => void;
  symposiums: SymposiumSessionRow[];
  activeChapterIndex: number;
  currentChapterPage?: number;
  currentGlobalPage?: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  volumeProgress: number;
  syncSymposiumProgress: (
    bookId: number,
    chapterIndex: number,
    progress: number
  ) => void | Promise<void>;
  booksData?: CatalogResponse;
  resolvedIdentity: ResolvedBookIdentity;
  refetch: () => unknown;
  updateBookMetadata: (bookId: number, bookTitle: string, bookAuthor: string) => void;
}

export function useReaderHabitTelemetry({
  numericId,
  userId,
  isContentLoading,
  isContentError,
  contentText,
  hasLoadedContent,
  isPlayingTTS,
  isAtEnd,
  readingStatus,
  setReadingStatus,
  symposiums,
  activeChapterIndex,
  currentChapterPage = 1,
  currentGlobalPage = 1,
  bookmarkRow = 0,
  bookmarkText,
  volumeProgress,
  syncSymposiumProgress,
  booksData,
  resolvedIdentity,
  refetch,
  updateBookMetadata,
}: UseReaderHabitTelemetryParams) {
  // Auto-heal missing or placeholder metadata on any stored annotations for this volume
  useEffect(() => {
    if (numericId > 0 && resolvedIdentity.title && !isPlaceholderTitle(resolvedIdentity.title)) {
      updateBookMetadata(numericId, resolvedIdentity.title, resolvedIdentity.author);
    }
  }, [numericId, resolvedIdentity.title, resolvedIdentity.author, updateBookMetadata]);

  // Synchronize document.title with authentic resolved book identity for client transitions
  useEffect(() => {
    if (resolvedIdentity.title && !isPlaceholderTitle(resolvedIdentity.title)) {
      document.title = formatReaderDocumentTitle(
        resolvedIdentity.title,
        resolvedIdentity.displayAuthor
      );
    }
  }, [resolvedIdentity.title, resolvedIdentity.displayAuthor]);

  // Persist authentic resolved book identity into recentBooks and warm reader store
  const autoRetriedBookIdRef = useRef<number | null>(null);
  const initializedBookIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (numericId <= 0) return;

    const existingRecent = useBookshelfStore.getState().recentBooks.find((b) => b.id === numericId);
    const existingRecentHasLifespans = hasAuthorLifespans(existingRecent?.authors);
    const existingPosition = useReaderStore.getState().getReadingPosition(numericId);
    const existingPosNeedsMetadata = Boolean(
      existingPosition &&
        (!hasAuthenticPositionTitle(existingPosition.bookTitle) ||
          !hasAuthenticPositionAuthors(existingPosition.bookAuthors))
    );
    const resolvedHasLifespans = hasAuthorLifespans(resolvedIdentity.authors);

    const matchingApiBook = booksData?.results?.find((b) => b.id === numericId);
    if (matchingApiBook) {
      const apiBook = matchingApiBook;
      const apiBookHasLifespans = hasAuthorLifespans(apiBook.authors);
      const needsEnrichment =
        initializedBookIdRef.current !== numericId ||
        (!existingRecentHasLifespans && apiBookHasLifespans) ||
        existingPosNeedsMetadata;

      if (needsEnrichment) {
        initializedBookIdRef.current = numericId;
        useBookshelfStore.getState().addRecentBook(apiBook);
        useReaderStore.getState().openReader(apiBook);
        useBookshelfStore.getState().enrichSavedBooks([apiBook]);
        useReaderStore.getState().enrichReadingPositions([apiBook]);
      }
      if (isContentError && autoRetriedBookIdRef.current !== numericId && apiBookHasLifespans) {
        autoRetriedBookIdRef.current = numericId;
        void refetch();
      }
    } else if (
      resolvedIdentity.title &&
      !isPlaceholderTitle(resolvedIdentity.title) &&
      (!existingRecent ||
        isPlaceholderTitle(existingRecent.title) ||
        existingPosNeedsMetadata) &&
      (initializedBookIdRef.current !== numericId ||
        (resolvedHasLifespans && !existingRecentHasLifespans) ||
        existingPosNeedsMetadata)
    ) {
      initializedBookIdRef.current = numericId;
      const bookObj: CatalogBook = {
        id: numericId,
        title: resolvedIdentity.title,
        authors: resolvedIdentity.authors?.length
          ? resolvedIdentity.authors
          : resolvedIdentity.author
          ? [{ name: resolvedIdentity.author, birth_year: null, death_year: null }]
          : [],
        translators: resolvedIdentity.translators || [],
        subjects: resolvedIdentity.primarySubject ? [resolvedIdentity.primarySubject] : [],
        bookshelves: [],
        languages: resolvedIdentity.languages || ['en'],
        copyright: false,
        media_type: 'Text',
        formats: buildR2BookFormats(numericId),
        download_count: 0,
      };
      if (
        !existingRecent ||
        isPlaceholderTitle(existingRecent.title) ||
        (!existingRecentHasLifespans && resolvedHasLifespans)
      ) {
        useBookshelfStore.getState().addRecentBook(bookObj);
      }
      useReaderStore.getState().openReader(bookObj);
      useReaderStore.getState().enrichReadingPositions([bookObj]);
      if (resolvedHasLifespans) {
        useBookshelfStore.getState().enrichSavedBooks([bookObj]);
      }
    }
  }, [numericId, booksData, resolvedIdentity, isContentError, refetch]);

  // Active Symposium & Companion Progress Derivation
  const activeSymposium = useMemo(
    () =>
      symposiums.find(
        (s) => s.book_id === numericId && (s.status === 'active' || s.status === 'completed')
      ) || null,
    [symposiums, numericId]
  );

  const symposiumCompanion = useMemo(() => {
    if (!activeSymposium) return null;
    const isHost = userId ? activeSymposium.host_id === userId : true;
    const username = isHost
      ? activeSymposium.fellow_username || 'fellow'
      : activeSymposium.host_username || 'fellow';
    const displayName = isHost
      ? activeSymposium.fellow_display_name || username
      : activeSymposium.host_display_name || username;
    const progress = isHost
      ? activeSymposium.fellow_progress
      : activeSymposium.host_progress;
    const currentChapterIndex = isHost
      ? activeSymposium.fellow_chapter
      : activeSymposium.host_chapter;
    const isPublic = Boolean(
      isHost ? activeSymposium.fellow_is_public : activeSymposium.host_is_public
    );
    return { username, displayName, isPublic, progress, currentChapterIndex };
  }, [activeSymposium, userId]);

  const dismissedSymposiumMilestones = useFellowshipStore((s) => s.dismissedSymposiumMilestones);
  const recordDismissedMilestone = useFellowshipStore((s) => s.dismissSymposiumMilestone);
  const [localDismissedBucket, setLocalDismissedBucket] = useState(0);

  const companionMilestoneBucket =
    symposiumCompanion && symposiumCompanion.progress >= 25
      ? Math.min(100, Math.floor(symposiumCompanion.progress / 25) * 25)
      : 0;
  const persistedDismissedBucket = activeSymposium?.id
    ? (dismissedSymposiumMilestones[activeSymposium.id] ?? 0)
    : localDismissedBucket;

  const symposiumMilestoneNotice = useMemo(() => {
    if (!symposiumCompanion || companionMilestoneBucket < 25) return null;
    if (companionMilestoneBucket <= persistedDismissedBucket) return null;
    return {
      username: symposiumCompanion.username,
      displayName: symposiumCompanion.displayName,
      chapterIndex: symposiumCompanion.currentChapterIndex,
      progress: symposiumCompanion.progress,
    };
  }, [symposiumCompanion, companionMilestoneBucket, persistedDismissedBucket]);

  // Synchronize reading progress with active Literary Symposium session
  const activeSymposiumId = activeSymposium?.status === 'active' ? activeSymposium.id : undefined;
  useEffect(() => {
    if (activeSymposiumId && numericId > 0) {
      void syncSymposiumProgress(numericId, activeChapterIndex, volumeProgress);
    }
  }, [
    activeSymposiumId,
    numericId,
    volumeProgress,
    activeChapterIndex,
    syncSymposiumProgress,
  ]);

  // Flush any debounced symposium progress write on tab exit or reader unmount
  useEffect(() => {
    if (!activeSymposiumId || numericId <= 0) return;

    const flushSymposium = () => {
      void useFellowshipStore.getState().flushPendingSymposiumProgress(userId);
    };

    window.addEventListener('pagehide', flushSymposium);
    return () => {
      window.removeEventListener('pagehide', flushSymposium);
      flushSymposium();
    };
  }, [activeSymposiumId, numericId, userId]);

  const [isCompletionDismissed, setIsCompletionDismissed] = useState(false);
  const isCompletionModalOpen = isAtEnd && !isCompletionDismissed;

  const isContentReady = hasLoadedContent ?? Boolean(contentText);

  // Auto-transition to 'currently_reading' when reader genuinely engages (page >= 3, chapter > 0, bookmark placed, or saved position exists)
  useEffect(() => {
    if (numericId > 0 && !isContentLoading && isContentReady) {
      const isEngagedReading = isEngagedReadingPosition({
        currentGlobalPage,
        currentChapterPage,
        activeChapterIndex,
        hasBookmark: bookmarkRow > 0 || Boolean(bookmarkText),
        hasSavedPosition: Boolean(useReaderStore.getState().getReadingPosition(numericId)),
      });

      if (isEngagedReading && (!readingStatus || readingStatus === 'want_to_read')) {
        setReadingStatus(numericId, 'currently_reading', userId);
      }
    }
  }, [
    numericId,
    isContentLoading,
    isContentReady,
    currentGlobalPage,
    currentChapterPage,
    activeChapterIndex,
    bookmarkRow,
    bookmarkText,
    readingStatus,
    setReadingStatus,
    userId,
  ]);

  // Auto-update reading status to 'finished' when reaching the final page
  useEffect(() => {
    if (isAtEnd && readingStatus !== 'finished' && numericId > 0) {
      setReadingStatus(numericId, 'finished', userId);
    }
  }, [isAtEnd, readingStatus, numericId, userId, setReadingStatus]);

  // Idle-aware authentic reading & listening telemetry (Milestone 3 Habits & Streaks)
  useReadingTimer({
    bookId: numericId > 0 ? numericId : undefined,
    enabled: !isContentLoading && !isContentError && isContentReady,
    userId,
    isPlayingTTS,
  });

  return {
    activeSymposium,
    symposiumCompanion,
    symposiumMilestoneNotice,
    dismissSymposiumMilestone: () => {
      if (companionMilestoneBucket < 25) return;
      if (activeSymposium?.id) {
        recordDismissedMilestone(activeSymposium.id, companionMilestoneBucket);
      } else {
        setLocalDismissedBucket((prev) => Math.max(prev, companionMilestoneBucket));
      }
    },
    isCompletionModalOpen,
    dismissCompletionModal: () => setIsCompletionDismissed(true),
  };
}
