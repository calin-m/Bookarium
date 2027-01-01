'use client';

/**
 * @module src/hooks/reader/useReaderSession
 * @scope Headless Reader session controller managing chapter pagination state, chapter-aligned odd/even dual-page spread coordinates (`spreadLeftPage`, `spreadRightPage`, `maxVisibleChapterPage`, `currentGlobalRightPage`, `maxVisibleGlobalPage`, `rightPageText`, `bookmarkSide`), `bookmarkText`-first reflow-resilient auto-resume, Page-2+ resume vs. Page-3+ engagement thresholds (`hasMeaningfulReadingPosition`, `isEngagedReadingPosition`), bidirectional page navigation (`pageTurnDirection`, `pageTurnCount`), monotonic session `furthestReadPosition` high-water tracking, read-only adjacent page previews (`prevPagePreview`, `nextPagePreview`), active `pinnedBookmark` inspection, unified auto-dismissed resume notices, and cancellation-safe coordinate persistence — delegating pure coordinate math and persistence dedup to `src/lib/reader-session-coordinates.ts`.
 * @invariant Restore saved positions via `resolveSavedCoordinateForChapters` (`resolveReflowedChapterPage`) when `bookmarkText` shifts pages across font/viewport reflows, guard async `restoreReadingPositionFromCloud` resolutions and restore microtasks behind unmount `isMountedRef` and `hasUserModifiedSessionRef` (plus `.catch(() => {})`) while cleaning unified `resumeNoticeTimerRef` timers on dismissal/unmount, step chapter-aligned `±2` spreads in dual-page mode without altering underlying chapter pagination, credit `maxVisibleChapterPage` / `maxVisibleGlobalPage` to `furthestReadPosition` and `volumeProgress`, expose immutable `pinnedBookmark` coordinates (`PinnedBookmarkCoordinate`) visible on either spread leaf while preserving them across passive page turns, derive read-only `prevPagePreview`/`nextPagePreview` slices purely in memory via `resolveAdjacentPagePreviews` without mutating `readingPositions` or `pageTurnCount`, clamp out-of-bounds chapter/page indices safely, increment navigation-only `pageTurnCount` cleanly across forward/backward jumps without firing on mount restore or layout reflow healing, and separate layout adjustments (`isLayoutSync`) from user navigation/bookmark mutations (`hasUserModifiedSessionRef`, including `jumpTo`).
 * @rationale Delegating pure phrase-anchored coordinate resolution, spread alignment, preview slicing, and persistence dedup to `src/lib/reader-session-coordinates.ts` keeps React hook state, timer lifecycles, and Zustand synchronization concise while preserving race-free cloud restores and Spoiler Shield tracking.
 * @adr ADR-003, ADR-014, ADR-058, ADR-068, ADR-070, ADR-080, ADR-096
 */

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useReaderStore, type BookReadingPosition } from '@/stores/useReaderStore';
import {
  hasMeaningfulReadingPosition,
  isEngagedReadingPosition,
  type BookPositionMetadata,
} from '@/lib/reader-cloud-sync';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { ReadingStatus } from '@/types/book.types';
import { type ChapterSection } from '@/lib/gutenberg-parser';
import { resolveReflowedChapterPage } from '@/lib/reader-annotator';
import { useHasMounted } from '@/hooks/useHasMounted';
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
  type ResumeNotice,
  type ReaderAdjacentPagePreview,
  type ReadingCoordinate,
  type PinnedBookmarkCoordinate,
  type RestoredPositionSnapshot,
} from '@/lib/reader-session-coordinates';

export type {
  ResumeNotice,
  ReaderAdjacentPagePreview,
  ReadingCoordinate,
  PinnedBookmarkCoordinate,
};

export interface UseReaderSessionOptions {
  numericId: number;
  hasMounted?: boolean;
  chaptersWithPagination: ChapterSection[];
  totalVolumePages: number;
  fontSize: number;
  readingMode: 'paginated' | 'scroll';
  isSpreadActive?: boolean;
  readingStatus?: ReadingStatus | null;
  initialPosition?: { chapterIndex: number; chapterPage: number } | null;
  bookMetadata?: BookPositionMetadata;
}

export interface UseReaderSessionReturn {
  activeChapterIndex: number;
  setActiveChapterIndex: React.Dispatch<React.SetStateAction<number>>;
  currentChapterPage: number;
  setCurrentChapterPage: React.Dispatch<React.SetStateAction<number>>;
  furthestReadPosition: ReadingCoordinate;
  pinnedBookmark: PinnedBookmarkCoordinate | null;
  bookmarkRow: number;
  bookmarkText?: string;
  setBookmarkRow: (
    row: number,
    bookmarkText?: string,
    options?: { isLayoutSync?: boolean; targetChapterPage?: number }
  ) => void;
  activeChapter: ChapterSection | undefined;
  activeChapterPageCount: number;
  spreadLeftPage: number;
  spreadRightPage: number | null;
  maxVisibleChapterPage: number;
  currentPageText: string;
  rightPageText: string;
  bookmarkSide: 'left' | 'right' | null;
  prevPagePreview: ReaderAdjacentPagePreview | null;
  nextPagePreview: ReaderAdjacentPagePreview | null;
  currentGlobalPage: number;
  currentGlobalRightPage: number | null;
  maxVisibleGlobalPage: number;
  volumeProgress: number;
  resumeNotice: ResumeNotice | null;
  dismissResumeNotice: () => void;
  handlePrevPage: () => void;
  handleNextPage: () => void;
  handleSelectChapter: (index: number) => void;
  handlePageJump: (targetPage: number) => void;
  jumpTo: (chapterIndex: number, page: number) => void;
  handleRestart: () => void;
  pageTurnDirection: 1 | -1;
  pageTurnCount: number;
}

/**
 * Headless reader session management hook.
 * Encapsulates chapter pagination, auto-resuming stored reading positions,
 * progress persistence, monotonic high-water tracking, and bidirectional page turning.
 */
export function useReaderSession({
  numericId,
  hasMounted,
  chaptersWithPagination,
  totalVolumePages,
  fontSize,
  readingMode,
  isSpreadActive = false,
  readingStatus,
  initialPosition,
  bookMetadata,
}: UseReaderSessionOptions): UseReaderSessionReturn {
  const setProgress = useReaderStore((s) => s.setProgress);
  const saveReadingPosition = useReaderStore((s) => s.saveReadingPosition);
  const clearReadingPosition = useReaderStore((s) => s.clearReadingPosition);
  const getReadingPosition = useReaderStore((s) => s.getReadingPosition);
  const storedPosition = useReaderStore((s) =>
    numericId > 0 ? s.readingPositions[numericId] : undefined
  );

  const internalHasMounted = useHasMounted();
  const isMounted = hasMounted ?? internalHasMounted;

  const [activeChapterIndex, setActiveChapterIndex] = useState(0);
  const [currentChapterPage, setCurrentChapterPage] = useState(1);
  const [sessionHighWater, setSessionHighWater] = useState<{
    bookId: number;
    coord: ReadingCoordinate;
  }>({
    bookId: numericId,
    coord: { chapterIndex: 0, chapterPage: 1 },
  });
  const [pageTurnDirection, setPageTurnDirection] = useState<1 | -1>(1);
  const [pageTurnCount, setPageTurnCount] = useState(0);
  const [pinnedBookmark, setPinnedBookmark] = useState<PinnedBookmarkCoordinate | null>(null);
  const [resumeNotice, setResumeNotice] = useState<ResumeNotice | null>(null);
  const isMountedRef = useRef(true);
  const resumeNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearResumeNoticeTimer = useCallback(() => {
    if (resumeNoticeTimerRef.current !== null) {
      clearTimeout(resumeNoticeTimerRef.current);
      resumeNoticeTimerRef.current = null;
    }
  }, []);
  const showResumeNotice = useCallback(
    (notice: ResumeNotice) => {
      clearResumeNoticeTimer();
      setResumeNotice(notice);
      resumeNoticeTimerRef.current = setTimeout(() => {
        resumeNoticeTimerRef.current = null;
        setResumeNotice(null);
      }, 4000);
    },
    [clearResumeNoticeTimer]
  );
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearResumeNoticeTimer();
    };
  }, [clearResumeNoticeTimer]);
  const hasRestoredPositionRef = useRef(false);
  const isRestoringPositionRef = useRef(false);
  const hasUserModifiedSessionRef = useRef(false);
  const restoredPositionRef = useRef<RestoredPositionSnapshot | null>(null);
  const bookMetadataRef = useRef<BookPositionMetadata | undefined>(bookMetadata);
  useEffect(() => {
    bookMetadataRef.current = bookMetadata;
  }, [bookMetadata]);

  const activeChapter = chaptersWithPagination[activeChapterIndex] || chaptersWithPagination[0];
  const activeChapterPageCount = activeChapter?.pageCount || 1;
  const effectiveSpreadActive = Boolean(isSpreadActive && readingMode === 'paginated');
  const spreadPair = resolveSpreadPair(
    currentChapterPage,
    activeChapterPageCount,
    effectiveSpreadActive
  );
  const spreadLeftPage = spreadPair.leftPage;
  const spreadRightPage = spreadPair.rightPage;
  const maxVisibleChapterPage = spreadPair.maxVisiblePage;

  const effectiveSessionBase: ReadingCoordinate =
    sessionHighWater.bookId === numericId
      ? sessionHighWater.coord
      : { chapterIndex: 0, chapterPage: 1 };
  const furthestReadPosition = maxReadingCoordinate(effectiveSessionBase, {
    chapterIndex: activeChapterIndex,
    chapterPage: maxVisibleChapterPage,
  });
  if (
    sessionHighWater.bookId !== numericId ||
    furthestReadPosition.chapterIndex !== effectiveSessionBase.chapterIndex ||
    furthestReadPosition.chapterPage !== effectiveSessionBase.chapterPage
  ) {
    setSessionHighWater({
      bookId: numericId,
      coord: furthestReadPosition,
    });
  }

  const currentGlobalPage = (activeChapter?.startPageNumber || 1) + (spreadLeftPage - 1);
  const currentGlobalRightPage =
    spreadRightPage !== null ? (activeChapter?.startPageNumber || 1) + (spreadRightPage - 1) : null;
  const maxVisibleGlobalPage = currentGlobalRightPage ?? currentGlobalPage;

  const isViewingLeftPinned = Boolean(
    pinnedBookmark &&
      pinnedBookmark.chapterIndex === activeChapterIndex &&
      pinnedBookmark.chapterPage === spreadLeftPage
  );
  const isViewingRightPinned = Boolean(
    pinnedBookmark &&
      pinnedBookmark.chapterIndex === activeChapterIndex &&
      spreadRightPage !== null &&
      pinnedBookmark.chapterPage === spreadRightPage
  );
  const isViewingPinnedPage = isViewingLeftPinned || isViewingRightPinned;
  const bookmarkSide: 'left' | 'right' | null = isViewingRightPinned
    ? 'right'
    : isViewingLeftPinned
      ? 'left'
      : null;
  const bookmarkRow = isViewingPinnedPage && pinnedBookmark ? pinnedBookmark.bookmarkRow : 0;
  const bookmarkText =
    isViewingPinnedPage && pinnedBookmark ? pinnedBookmark.bookmarkText : undefined;

  const setBookmarkRow = useCallback(
    (
      row: number,
      nextBookmarkText?: string,
      options?: { isLayoutSync?: boolean; targetChapterPage?: number }
    ) => {
      if (!options?.isLayoutSync) {
        hasUserModifiedSessionRef.current = true;
      }
      const clampedRow = Math.max(0, Math.round(row));
      const targetChapterPage = options?.targetChapterPage ?? spreadLeftPage;
      const targetGlobalPage =
        (activeChapter?.startPageNumber || 1) + (targetChapterPage - 1);
      if (clampedRow === 0) {
        restoredPositionRef.current = null;
        setPinnedBookmark(null);
      } else if (options?.isLayoutSync || nextBookmarkText !== undefined) {
        const result = computeNextPinnedBookmark({
          prev: pinnedBookmark,
          restored: restoredPositionRef.current,
          row,
          nextBookmarkText,
          isLayoutSync: options?.isLayoutSync,
          activeChapterIndex,
          currentChapterPage: spreadLeftPage,
          currentGlobalPage,
          targetChapterPage,
          targetGlobalPage,
        });
        restoredPositionRef.current = result.nextRestored;
        setPinnedBookmark((prev) =>
          computeNextPinnedBookmark({
            prev,
            restored: restoredPositionRef.current,
            row,
            nextBookmarkText,
            isLayoutSync: options?.isLayoutSync,
            activeChapterIndex,
            currentChapterPage: spreadLeftPage,
            currentGlobalPage,
            targetChapterPage,
            targetGlobalPage,
          }).nextPinned
        );
      } else {
        setPinnedBookmark((prev) =>
          computeNextPinnedBookmark({
            prev,
            restored: restoredPositionRef.current,
            row,
            nextBookmarkText,
            isLayoutSync: options?.isLayoutSync,
            activeChapterIndex,
            currentChapterPage: spreadLeftPage,
            currentGlobalPage,
            targetChapterPage,
            targetGlobalPage,
          }).nextPinned
        );
      }
      setResumeNotice((prev) =>
        prev && clampedRow > 0 ? { ...prev, row: clampedRow + 1 } : prev
      );
    },
    [activeChapter?.startPageNumber, activeChapterIndex, spreadLeftPage, currentGlobalPage, pinnedBookmark]
  );

  // Auto-Resume Position from Store or Cloud
  useEffect(() => {
    if (
      hasRestoredPositionRef.current ||
      !isMounted ||
      numericId <= 0 ||
      chaptersWithPagination.length === 0
    ) {
      return;
    }
    hasRestoredPositionRef.current = true;

    const resolveSavedCoordinate = (pos: {
      chapterIndex: number;
      chapterPage: number;
      globalPage?: number;
      bookmarkRow?: number;
      bookmarkText?: string;
      lastReadAt?: string;
    }) => resolveSavedCoordinateForChapters(pos, chaptersWithPagination);

    const restoreToPosition = (
      pos: {
        chapterIndex: number;
        chapterPage: number;
        globalPage?: number;
        bookmarkRow?: number;
        bookmarkText?: string;
        lastReadAt?: string;
      },
      seededPinnedOverride?: PinnedBookmarkCoordinate | null
    ) => {
      const resolved = resolveSavedCoordinate(pos);
      const { clampedChap, clampedPage, savedGlobalPage, savedRow, savedText } = resolved;

      const nextPinned: PinnedBookmarkCoordinate | null =
        seededPinnedOverride !== undefined
          ? seededPinnedOverride
          : savedRow > 0
            ? {
                chapterIndex: clampedChap,
                chapterPage: clampedPage,
                globalPage: savedGlobalPage,
                bookmarkRow: savedRow,
                bookmarkText: savedText,
                lastReadAt: pos.lastReadAt,
              }
            : null;

      isRestoringPositionRef.current = true;
      queueMicrotask(() => {
        if (!isMountedRef.current) return;
        isRestoringPositionRef.current = false;
        restoredPositionRef.current = nextPinned
          ? {
              chapterIndex: nextPinned.chapterIndex,
              chapterPage: nextPinned.chapterPage,
              bookmarkRow: nextPinned.bookmarkRow,
              bookmarkText: nextPinned.bookmarkText,
              lastReadAt: nextPinned.lastReadAt,
            }
          : {
              chapterIndex: clampedChap,
              chapterPage: clampedPage,
              bookmarkRow: 0,
              bookmarkText: undefined,
              lastReadAt: pos.lastReadAt,
            };
        setActiveChapterIndex(clampedChap);
        setCurrentChapterPage(clampedPage);
        setPinnedBookmark(nextPinned);
        showResumeNotice(buildResumeNoticeFromResolved(resolved));
      });
    };

    // Direct initial position override (e.g. navigation from Notebook or URL params)
    if (initialPosition) {
      let existingPinned: PinnedBookmarkCoordinate | null = null;
      const existingPos = getReadingPosition(numericId);
      if (existingPos) {
        const resolvedExisting = resolveSavedCoordinate(existingPos);
        if (readingStatus !== 'finished') {
          const existingCoord: ReadingCoordinate = {
            chapterIndex: resolvedExisting.clampedChap,
            chapterPage: resolvedExisting.clampedPage,
          };
          setSessionHighWater((prev) => {
            const baseCoord =
              prev.bookId === numericId ? prev.coord : { chapterIndex: 0, chapterPage: 1 };
            return {
              bookId: numericId,
              coord: maxReadingCoordinate(baseCoord, existingCoord),
            };
          });
        }
        if ((existingPos.bookmarkRow ?? 0) > 0 || Boolean(existingPos.bookmarkText)) {
          if (resolvedExisting.savedRow > 0) {
            existingPinned = {
              chapterIndex: resolvedExisting.clampedChap,
              chapterPage: resolvedExisting.clampedPage,
              globalPage: resolvedExisting.savedGlobalPage,
              bookmarkRow: resolvedExisting.savedRow,
              bookmarkText: resolvedExisting.savedText,
              lastReadAt: existingPos.lastReadAt,
            };
          }
        }
      }
      restoreToPosition(initialPosition, existingPinned);
      return;
    }

    // When volume is completed/finished, start fresh from Chapter 0, Page 1 with archival completion notice
    if (readingStatus === 'finished') {
      isRestoringPositionRef.current = true;
      queueMicrotask(() => {
        if (!isMountedRef.current) return;
        isRestoringPositionRef.current = false;
        restoredPositionRef.current = null;
        setActiveChapterIndex(0);
        setCurrentChapterPage(1);
        setSessionHighWater({
          bookId: numericId,
          coord: { chapterIndex: 0, chapterPage: 1 },
        });
        setPinnedBookmark(null);
        showResumeNotice({
          chapterTitle: 'Completed Volume (100%)',
          page: 1,
        });
      });

      return;
    }

    const applyPosition = (savedPos: BookReadingPosition) => {
      if (hasMeaningfulReadingPosition(savedPos)) {
        restoreToPosition(savedPos);
      }
    };

    const localPos = getReadingPosition(numericId);
    if (localPos) {
      applyPosition(localPos);
    }

    const currentUserId = useAuthStore.getState().user?.id;
    if (currentUserId) {
      useReaderStore
        .getState()
        .restoreReadingPositionFromCloud(numericId, currentUserId)
        .then((remotePos) => {
          if (!isMountedRef.current || hasUserModifiedSessionRef.current || !remotePos) return;
          if (
            shouldAdoptIncomingReadingPosition({
              hasCurrent: Boolean(localPos),
              currentLastReadAt: localPos?.lastReadAt,
              currentBookmarkText: localPos?.bookmarkText,
              incomingLastReadAt: remotePos.lastReadAt,
              incomingBookmarkText: remotePos.bookmarkText,
            })
          ) {
            applyPosition(remotePos);
          }
        })
        .catch(() => {});
    }
  }, [
    isMounted,
    numericId,
    chaptersWithPagination,
    getReadingPosition,
    readingStatus,
    initialPosition,
    showResumeNotice,
  ]);

  // Adopt newer cross-device position when syncWithCloud updates the store prior to user navigation
  useEffect(() => {
    if (
      !hasRestoredPositionRef.current ||
      isRestoringPositionRef.current ||
      hasUserModifiedSessionRef.current ||
      !storedPosition ||
      readingStatus === 'finished' ||
      initialPosition ||
      chaptersWithPagination.length === 0
    ) {
      return;
    }
    const currentRestored = restoredPositionRef.current;
    const hasMeaningfulStoredPosition = hasMeaningfulReadingPosition(storedPosition);
    if (!currentRestored && !hasMeaningfulStoredPosition) return;

    if (
      shouldAdoptIncomingReadingPosition({
        hasCurrent: Boolean(currentRestored),
        currentLastReadAt: currentRestored?.lastReadAt ?? pinnedBookmark?.lastReadAt,
        currentBookmarkText: currentRestored?.bookmarkText,
        incomingLastReadAt: storedPosition.lastReadAt,
        incomingBookmarkText: storedPosition.bookmarkText,
        incomingIsMeaningful: hasMeaningfulStoredPosition,
      })
    ) {
      const resolved = resolveSavedCoordinateForChapters(storedPosition, chaptersWithPagination);
      const { clampedChap, clampedPage, savedGlobalPage, savedRow, savedText } = resolved;

      restoredPositionRef.current = {
        chapterIndex: clampedChap,
        chapterPage: clampedPage,
        bookmarkRow: savedRow,
        bookmarkText: savedRow > 0 ? savedText : undefined,
        lastReadAt: storedPosition.lastReadAt,
      };
      queueMicrotask(() => {
        if (!isMountedRef.current || hasUserModifiedSessionRef.current) return;
        setActiveChapterIndex(clampedChap);
        setCurrentChapterPage(clampedPage);
        setPinnedBookmark(
          savedRow > 0
            ? {
                chapterIndex: clampedChap,
                chapterPage: clampedPage,
                globalPage: savedGlobalPage,
                bookmarkRow: savedRow,
                bookmarkText: savedText,
                lastReadAt: storedPosition.lastReadAt,
              }
            : null
        );
        showResumeNotice(buildResumeNoticeFromResolved(resolved));
      });
    }
  }, [
    storedPosition,
    readingStatus,
    initialPosition,
    chaptersWithPagination,
    pinnedBookmark?.lastReadAt,
    showResumeNotice,
  ]);

  // Retrieve Current Page Text for Paginated Mode
  const currentPageText = useMemo(() => {
    if (!activeChapter?.content) return '';
    if (readingMode === 'scroll') return activeChapter.content;

    const pages = resolveChapterPages(activeChapter, fontSize);
    return pages[spreadLeftPage - 1] || pages[0] || '';
  }, [activeChapter, spreadLeftPage, fontSize, readingMode]);

  const rightPageText = useMemo(() => {
    if (!effectiveSpreadActive || spreadRightPage === null || !activeChapter?.content) {
      return '';
    }
    const pages = resolveChapterPages(activeChapter, fontSize);
    return pages[spreadRightPage - 1] || '';
  }, [effectiveSpreadActive, spreadRightPage, activeChapter, fontSize]);

  // Read-only adjacent page slices for uncommitted tactile curl scrubbing
  const { prevPagePreview, nextPagePreview } = useMemo(
    () =>
      resolveAdjacentPagePreviews({
        readingMode,
        chaptersWithPagination,
        activeChapterIndex,
        currentChapterPage,
        activeChapter,
        activeChapterPageCount,
        fontSize,
      }),
    [
      readingMode,
      chaptersWithPagination,
      activeChapterIndex,
      currentChapterPage,
      activeChapter,
      activeChapterPageCount,
      fontSize,
    ]
  );

  // Follow bookmarkText across page boundaries when fontSize re-paginates the active chapter
  useEffect(() => {
    if (
      readingMode !== 'paginated' ||
      !pinnedBookmark ||
      pinnedBookmark.bookmarkRow <= 0 ||
      !pinnedBookmark.bookmarkText ||
      pinnedBookmark.chapterIndex !== activeChapterIndex ||
      !activeChapter?.content
    ) {
      return;
    }
    const pages = resolveChapterPages(activeChapter, fontSize);
    const resolvedPage = resolveReflowedChapterPage(
      pages,
      pinnedBookmark.bookmarkText,
      pinnedBookmark.chapterPage
    );
    if (resolvedPage !== null && resolvedPage !== pinnedBookmark.chapterPage) {
      const resolvedGlobal = (activeChapter.startPageNumber || 1) + (resolvedPage - 1);
      const wasOnPinnedPage = currentChapterPage === pinnedBookmark.chapterPage;
      if (!hasUserModifiedSessionRef.current && restoredPositionRef.current) {
        restoredPositionRef.current = {
          ...restoredPositionRef.current,
          chapterPage: resolvedPage,
        };
      }
      queueMicrotask(() => {
        setPinnedBookmark((prev) =>
          prev
            ? { ...prev, chapterPage: resolvedPage, globalPage: resolvedGlobal }
            : null
        );
        if (wasOnPinnedPage && resolvedPage !== currentChapterPage) {
          setCurrentChapterPage(resolvedPage);
        }
      });
    }
  }, [readingMode, pinnedBookmark, activeChapterIndex, activeChapter, fontSize, currentChapterPage]);

  // Global Page & Progress Calculations
  const volumeProgress = computeVolumeProgress(maxVisibleGlobalPage, totalVolumePages);

  // Sync Progress & Exact Position to Store (Gated by Page-3+ or Bookmark Engagement)
  useEffect(() => {
    if (numericId > 0 && totalVolumePages > 0) {
      const isEngagedReading =
        readingStatus === 'finished' ||
        isEngagedReadingPosition({
          currentGlobalPage: maxVisibleGlobalPage,
          currentChapterPage: maxVisibleChapterPage,
          activeChapterIndex,
          hasBookmark: Boolean(pinnedBookmark),
          hasSavedPosition: Boolean(getReadingPosition(numericId)),
        });

      if (isEngagedReading) {
        if (readingStatus !== 'finished') {
          if (!pinnedBookmark || maxVisibleGlobalPage >= pinnedBookmark.globalPage) {
            setProgress(numericId, volumeProgress);
          }
        }
        if (hasRestoredPositionRef.current && !isRestoringPositionRef.current) {
          const currentUserId = useAuthStore.getState().user?.id;
          const existingStored = getReadingPosition(numericId);
          const decision = evaluateReadingPositionPersistence({
            pinnedBookmark,
            restored: restoredPositionRef.current,
            existingStored,
            hasUserModifiedSession: hasUserModifiedSessionRef.current,
            activeChapterIndex,
            currentChapterPage: spreadLeftPage,
            currentGlobalPage,
            bookMetadata: bookMetadataRef.current,
          });
          restoredPositionRef.current = decision.nextRestoredSnapshot;
          if (decision.shouldPersist && decision.payload) {
            saveReadingPosition(numericId, decision.payload, currentUserId);
          }
        }
      }
    }
  }, [
    numericId,
    readingStatus,
    volumeProgress,
    totalVolumePages,
    activeChapterIndex,
    spreadLeftPage,
    maxVisibleChapterPage,
    currentGlobalPage,
    maxVisibleGlobalPage,
    pinnedBookmark,
    setProgress,
    saveReadingPosition,
    getReadingPosition,
  ]);

  // Navigation Handlers
  const handlePrevPage = useCallback(() => {
    hasUserModifiedSessionRef.current = true;
    const step = effectiveSpreadActive ? 2 : 1;
    if (spreadLeftPage > step) {
      setPageTurnDirection(-1);
      setPageTurnCount((c) => c + 1);
      setCurrentChapterPage(spreadLeftPage - step);
    } else if (effectiveSpreadActive && spreadLeftPage > 1) {
      setPageTurnDirection(-1);
      setPageTurnCount((c) => c + 1);
      setCurrentChapterPage(1);
    } else if (activeChapterIndex > 0) {
      const prevChapterIndex = activeChapterIndex - 1;
      const prevChapter = chaptersWithPagination[prevChapterIndex];
      const prevCount = prevChapter ? prevChapter.pageCount : 1;
      setPageTurnDirection(-1);
      setPageTurnCount((c) => c + 1);
      setActiveChapterIndex(prevChapterIndex);
      setCurrentChapterPage(
        effectiveSpreadActive ? alignPageToSpreadStart(prevCount, prevCount) : prevCount
      );
    }
  }, [effectiveSpreadActive, spreadLeftPage, activeChapterIndex, chaptersWithPagination]);

  const handleNextPage = useCallback(() => {
    hasUserModifiedSessionRef.current = true;
    const nextPageInChapter = spreadLeftPage + (effectiveSpreadActive ? 2 : 1);
    if (nextPageInChapter <= activeChapterPageCount) {
      setPageTurnDirection(1);
      setPageTurnCount((c) => c + 1);
      setCurrentChapterPage(nextPageInChapter);
    } else if (activeChapterIndex < chaptersWithPagination.length - 1) {
      setPageTurnDirection(1);
      setPageTurnCount((c) => c + 1);
      setActiveChapterIndex((idx) => idx + 1);
      setCurrentChapterPage(1);
    }
  }, [
    effectiveSpreadActive,
    spreadLeftPage,
    activeChapterPageCount,
    activeChapterIndex,
    chaptersWithPagination.length,
  ]);

  const handleSelectChapter = useCallback((index: number) => {
    hasUserModifiedSessionRef.current = true;
    if (index !== activeChapterIndex || currentChapterPage !== 1) {
      setPageTurnDirection(index < activeChapterIndex ? -1 : 1);
      setPageTurnCount((c) => c + 1);
    }
    setActiveChapterIndex(index);
    setCurrentChapterPage(1);
  }, [activeChapterIndex, currentChapterPage]);

  const handleRestart = useCallback(() => {
    hasUserModifiedSessionRef.current = true;
    if (activeChapterIndex !== 0 || currentChapterPage !== 1) {
      setPageTurnDirection(-1);
      setPageTurnCount((c) => c + 1);
    }
    setActiveChapterIndex(0);
    setCurrentChapterPage(1);
    setSessionHighWater({
      bookId: numericId,
      coord: { chapterIndex: 0, chapterPage: 1 },
    });
    setPinnedBookmark(null);
    setResumeNotice(null);
      if (numericId > 0) {
        const currentUserId = useAuthStore.getState().user?.id;
        useBookshelfStore
          .getState()
          .setReadingStatus(numericId, 'currently_reading', currentUserId);
        void clearReadingPosition(numericId, currentUserId);
        setProgress(numericId, 0);
      }
  }, [numericId, clearReadingPosition, setProgress, activeChapterIndex, currentChapterPage]);

  const handlePageJump = useCallback(
    (targetPage: number) => {
      hasUserModifiedSessionRef.current = true;
      const target = resolvePageJumpTarget(chaptersWithPagination, targetPage);
      if (!target) return;
      if (target.chapterIndex !== activeChapterIndex || target.chapterPage !== currentChapterPage) {
        setPageTurnDirection(
          computePageTurnDirection(
            activeChapterIndex,
            currentChapterPage,
            target.chapterIndex,
            target.chapterPage
          )
        );
        setPageTurnCount((c) => c + 1);
      }
      setActiveChapterIndex(target.chapterIndex);
      setCurrentChapterPage(target.chapterPage);
    },
    [chaptersWithPagination, activeChapterIndex, currentChapterPage]
  );

  const dismissResumeNotice = useCallback(() => {
    clearResumeNoticeTimer();
    setResumeNotice(null);
  }, [clearResumeNoticeTimer]);

  const jumpTo = useCallback(
    (chapterIndex: number, page: number) => {
      hasUserModifiedSessionRef.current = true;
      if (chapterIndex !== activeChapterIndex || page !== currentChapterPage) {
        setPageTurnDirection(
          computePageTurnDirection(activeChapterIndex, currentChapterPage, chapterIndex, page)
        );
        setPageTurnCount((c) => c + 1);
      }
      setActiveChapterIndex(chapterIndex);
      setCurrentChapterPage(page);
    },
    [activeChapterIndex, currentChapterPage]
  );

  return {
    activeChapterIndex,
    setActiveChapterIndex,
    currentChapterPage,
    setCurrentChapterPage,
    furthestReadPosition,
    pinnedBookmark,
    bookmarkRow,
    bookmarkText,
    setBookmarkRow,
    activeChapter,
    activeChapterPageCount,
    spreadLeftPage,
    spreadRightPage,
    maxVisibleChapterPage,
    currentPageText,
    rightPageText,
    bookmarkSide,
    prevPagePreview,
    nextPagePreview,
    currentGlobalPage,
    currentGlobalRightPage,
    maxVisibleGlobalPage,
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
  };
}
