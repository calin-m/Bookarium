/**
 * @module src/lib/reader-session-coordinates
 * @scope Pure zero-React, zero-Zustand Reader coordinate resolution and persistence-decision helpers (`maxReadingCoordinate`, `resolveSavedCoordinateForChapters`, `buildResumeNoticeFromResolved`, `shouldAdoptIncomingReadingPosition`, `resolveChapterPages`, `resolveAdjacentPagePreviews`, `alignPageToSpreadStart`, `resolveSpreadPair`, `computeVolumeProgress`, `computeNextPinnedBookmark`, `computePageTurnDirection`, `resolvePageJumpTarget`, `evaluateReadingPositionPersistence`) plus shared session coordinate types (`ResumeNotice`, `ReaderAdjacentPagePreview`, `ReadingCoordinate`, `PinnedBookmarkCoordinate`, `SpreadPair`).
 * @invariant Resolve saved positions via `resolveReflowedChapterPage` when `bookmarkText` shifts pages across font/viewport reflows; clamp out-of-bounds chapter/page indices cleanly; snap chapter-aligned odd/even spread coordinates deterministically (`alignPageToSpreadStart`, `resolveSpreadPair`) without altering virtual page boundaries; evaluate timestamp + `bookmarkText`-enrichment adoption deterministically without mutating refs; derive read-only `prevPagePreview`/`nextPagePreview` slices purely in memory; and compute exact persistence dedup payloads preserving `lastReadAt` on unchanged restores so `useReaderSession.ts` remains a thin React effect/store adapter.
 * @rationale Moving pure coordinate math, spread alignment, preview slicing, bookmark state transitions, and persistence deduplication out of `useReaderSession.ts` decouples business rules from React hooks/Zustand stores and enables comprehensive unit testing with zero hook rendering overhead.
 * @adr ADR-003, ADR-014, ADR-058, ADR-068, ADR-070, ADR-080, ADR-096
 */

import {
  getCharsPerPage,
  paginateChapterContent,
  type ChapterSection,
} from '@/lib/gutenberg-parser';
import { resolveReflowedChapterPage } from '@/lib/reader-annotator';
import type { BookPositionMetadata } from '@/lib/reader-cloud-sync';

export interface ResumeNotice {
  chapterTitle: string;
  page: number;
  row?: number;
}

export interface ReaderAdjacentPagePreview {
  chapterIndex: number;
  chapterPage: number;
  chapter?: ChapterSection;
  text: string;
}

export interface ReadingCoordinate {
  chapterIndex: number;
  chapterPage: number;
}

export interface PinnedBookmarkCoordinate {
  chapterIndex: number;
  chapterPage: number;
  globalPage: number;
  bookmarkRow: number;
  bookmarkText?: string;
  lastReadAt?: string;
}

export interface RestoredPositionSnapshot {
  chapterIndex: number;
  chapterPage: number;
  bookmarkRow: number;
  bookmarkText?: string;
  lastReadAt?: string;
}

export interface SavedPositionInput {
  chapterIndex: number;
  chapterPage: number;
  globalPage?: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  lastReadAt?: string;
}

export interface ResolvedSavedCoordinate {
  clampedChap: number;
  clampedPage: number;
  savedGlobalPage: number;
  savedRow: number;
  savedText?: string;
  targetChap: ChapterSection;
}

/**
 * Returns the lexicographically furthest reading coordinate (`chapterIndex`, then `chapterPage`).
 */
export function maxReadingCoordinate(
  a: ReadingCoordinate,
  b: ReadingCoordinate
): ReadingCoordinate {
  if (a.chapterIndex > b.chapterIndex) return a;
  if (a.chapterIndex < b.chapterIndex) return b;
  return a.chapterPage >= b.chapterPage ? a : b;
}

/**
 * Clamps a saved position to valid chapter/page bounds and relocates it via
 * `resolveReflowedChapterPage` when `bookmarkText` shifts pages across reflows.
 */
export function resolveSavedCoordinateForChapters(
  pos: SavedPositionInput,
  chaptersWithPagination: ChapterSection[]
): ResolvedSavedCoordinate {
  const clampedChap = Math.min(Math.max(0, pos.chapterIndex), chaptersWithPagination.length - 1);
  const targetChap = chaptersWithPagination[clampedChap];
  const savedText = pos.bookmarkText?.trim() || undefined;
  const initialPage = Math.min(Math.max(1, pos.chapterPage), targetChap.pageCount);
  const clampedPage =
    resolveReflowedChapterPage(targetChap.pages, savedText, initialPage) ?? initialPage;
  const savedRow = Math.max(0, pos.bookmarkRow ?? (savedText ? 1 : 0));
  const savedGlobalPage =
    clampedPage !== pos.chapterPage
      ? targetChap.startPageNumber + (clampedPage - 1)
      : pos.globalPage || targetChap.startPageNumber + (clampedPage - 1);

  return {
    clampedChap,
    clampedPage,
    savedGlobalPage,
    savedRow,
    savedText,
    targetChap,
  };
}

/**
 * Formats a user-facing `ResumeNotice` from a resolved saved coordinate.
 */
export function buildResumeNoticeFromResolved(
  resolved: Pick<ResolvedSavedCoordinate, 'clampedChap' | 'savedGlobalPage' | 'savedRow' | 'targetChap'>
): ResumeNotice {
  return {
    chapterTitle:
      resolved.targetChap.displayTitle ||
      resolved.targetChap.title ||
      (resolved.clampedChap > 0 ? `Chapter ${resolved.clampedChap}` : 'Start'),
    page: resolved.savedGlobalPage,
    ...(resolved.savedRow > 0 ? { row: resolved.savedRow + 1 } : {}),
  };
}

/**
 * Determines whether an incoming cloud/store reading position should replace the current baseline
 * (either strictly newer timestamp or equal/newer timestamp adding previously missing `bookmarkText`).
 */
export function shouldAdoptIncomingReadingPosition(input: {
  hasCurrent: boolean;
  currentLastReadAt?: string;
  currentBookmarkText?: string;
  incomingLastReadAt?: string;
  incomingBookmarkText?: string;
  incomingIsMeaningful?: boolean;
}): boolean {
  const {
    hasCurrent,
    currentLastReadAt,
    currentBookmarkText,
    incomingLastReadAt,
    incomingBookmarkText,
    incomingIsMeaningful = true,
  } = input;

  const incomingTime = incomingLastReadAt ? new Date(incomingLastReadAt).getTime() : 0;
  const currentTime = currentLastReadAt ? new Date(currentLastReadAt).getTime() : 0;
  const isIncomingNewer = !hasCurrent ? incomingIsMeaningful : incomingTime > currentTime;
  const isBookmarkTextEnriched =
    hasCurrent &&
    incomingTime >= currentTime &&
    !currentBookmarkText &&
    Boolean(incomingBookmarkText);

  return isIncomingNewer || isBookmarkTextEnriched;
}

/**
 * Returns pre-paginated `chap.pages` when available, otherwise paginates `chap.content`.
 */
export function resolveChapterPages(
  chap: ChapterSection | undefined,
  fontSize: number
): string[] {
  if (!chap?.content) return [];
  return chap.pages || paginateChapterContent(chap.content, getCharsPerPage(fontSize));
}

/**
 * Derives read-only previous and next page preview slices for tactile page-curl scrubbing.
 */
export function resolveAdjacentPagePreviews(input: {
  readingMode: 'paginated' | 'scroll';
  chaptersWithPagination: ChapterSection[];
  activeChapterIndex: number;
  currentChapterPage: number;
  activeChapter: ChapterSection | undefined;
  activeChapterPageCount: number;
  fontSize: number;
}): {
  prevPagePreview: ReaderAdjacentPagePreview | null;
  nextPagePreview: ReaderAdjacentPagePreview | null;
} {
  const {
    readingMode,
    chaptersWithPagination,
    activeChapterIndex,
    currentChapterPage,
    activeChapter,
    activeChapterPageCount,
    fontSize,
  } = input;

  if (readingMode !== 'paginated' || chaptersWithPagination.length === 0) {
    return { prevPagePreview: null, nextPagePreview: null };
  }

  let prevPagePreview: ReaderAdjacentPagePreview | null = null;
  if (currentChapterPage > 1 && activeChapter) {
    const pages = resolveChapterPages(activeChapter, fontSize);
    prevPagePreview = {
      chapterIndex: activeChapterIndex,
      chapterPage: currentChapterPage - 1,
      chapter: activeChapter,
      text: pages[currentChapterPage - 2] || '',
    };
  } else if (activeChapterIndex > 0) {
    const prevChap = chaptersWithPagination[activeChapterIndex - 1];
    const pages = resolveChapterPages(prevChap, fontSize);
    const prevPageCount = prevChap?.pageCount || pages.length || 1;
    prevPagePreview = {
      chapterIndex: activeChapterIndex - 1,
      chapterPage: prevPageCount,
      chapter: prevChap,
      text: pages[prevPageCount - 1] || pages[pages.length - 1] || '',
    };
  }

  let nextPagePreview: ReaderAdjacentPagePreview | null = null;
  if (currentChapterPage < activeChapterPageCount && activeChapter) {
    const pages = resolveChapterPages(activeChapter, fontSize);
    nextPagePreview = {
      chapterIndex: activeChapterIndex,
      chapterPage: currentChapterPage + 1,
      chapter: activeChapter,
      text: pages[currentChapterPage] || '',
    };
  } else if (activeChapterIndex < chaptersWithPagination.length - 1) {
    const nextChap = chaptersWithPagination[activeChapterIndex + 1];
    const pages = resolveChapterPages(nextChap, fontSize);
    nextPagePreview = {
      chapterIndex: activeChapterIndex + 1,
      chapterPage: 1,
      chapter: nextChap,
      text: pages[0] || '',
    };
  }

  return { prevPagePreview, nextPagePreview };
}

export interface SpreadPair {
  leftPage: number;
  rightPage: number | null;
  maxVisiblePage: number;
}

/**
 * Clamps `page` to `[1, Math.max(1, pageCount)]` and aligns even pages (`2k`) down to their
 * chapter-aligned odd spread start (`2k - 1`).
 */
export function alignPageToSpreadStart(page: number, pageCount: number): number {
  const safeCount = Math.max(1, pageCount);
  const clamped = Math.min(safeCount, Math.max(1, Math.floor(page)));
  return clamped % 2 === 0 ? Math.max(1, clamped - 1) : clamped;
}

/**
 * Resolves the visible `{ leftPage, rightPage, maxVisiblePage }` pair for single-page or
 * chapter-aligned odd/even dual-page spread rendering.
 */
export function resolveSpreadPair(
  chapterPage: number,
  chapterPageCount: number,
  isSpreadActive: boolean
): SpreadPair {
  const safeCount = Math.max(1, chapterPageCount);
  const clamped = Math.min(safeCount, Math.max(1, Math.floor(chapterPage)));
  if (!isSpreadActive) {
    return { leftPage: clamped, rightPage: null, maxVisiblePage: clamped };
  }
  const leftPage = alignPageToSpreadStart(clamped, safeCount);
  const rightPage = leftPage + 1 <= safeCount ? leftPage + 1 : null;
  return {
    leftPage,
    rightPage,
    maxVisiblePage: rightPage ?? leftPage,
  };
}

/**
 * Computes rounded integer volume reading progress percentage in `[0, 100]`.
 */
export function computeVolumeProgress(
  currentGlobalPage: number,
  totalVolumePages: number
): number {
  if (currentGlobalPage <= 1 || totalVolumePages <= 1) return 0;
  return Math.min(
    100,
    Math.max(0, Math.round(((currentGlobalPage - 1) / (totalVolumePages - 1)) * 100))
  );
}

/**
 * Computes the next `pinnedBookmark` state and `restoredPosition` snapshot for `setBookmarkRow`.
 */
export function computeNextPinnedBookmark(input: {
  prev: PinnedBookmarkCoordinate | null;
  restored: RestoredPositionSnapshot | null;
  row: number;
  nextBookmarkText?: string;
  isLayoutSync?: boolean;
  activeChapterIndex: number;
  currentChapterPage: number;
  currentGlobalPage: number;
  targetChapterPage?: number;
  targetGlobalPage?: number;
}): {
  clampedRow: number;
  nextPinned: PinnedBookmarkCoordinate | null;
  nextRestored: RestoredPositionSnapshot | null;
} {
  const {
    prev,
    restored,
    row,
    nextBookmarkText,
    isLayoutSync,
    activeChapterIndex,
    currentChapterPage,
    currentGlobalPage,
    targetChapterPage,
    targetGlobalPage,
  } = input;

  const effectiveChapterPage = targetChapterPage ?? currentChapterPage;
  const effectiveGlobalPage =
    targetGlobalPage ?? currentGlobalPage + (effectiveChapterPage - currentChapterPage);

  const clampedRow = Math.max(0, Math.round(row));
  if (clampedRow === 0) {
    return { clampedRow, nextPinned: null, nextRestored: null };
  }

  if (isLayoutSync) {
    const trimmed = nextBookmarkText?.trim();
    const resolvedText = trimmed && trimmed.length > 0 ? trimmed : undefined;
    const nextRestored = restored
      ? {
          ...restored,
          bookmarkRow: clampedRow,
          bookmarkText: resolvedText ?? restored.bookmarkText,
        }
      : null;
    const nextPinned: PinnedBookmarkCoordinate = {
      chapterIndex: prev?.chapterIndex ?? activeChapterIndex,
      chapterPage: prev?.chapterPage ?? effectiveChapterPage,
      globalPage: prev?.globalPage ?? effectiveGlobalPage,
      bookmarkRow: clampedRow,
      bookmarkText: resolvedText ?? prev?.bookmarkText,
      lastReadAt: prev?.lastReadAt ?? restored?.lastReadAt,
    };
    return { clampedRow, nextPinned, nextRestored };
  }

  if (nextBookmarkText !== undefined) {
    const trimmed = nextBookmarkText.trim();
    const resolvedText = trimmed.length > 0 ? trimmed : undefined;
    return {
      clampedRow,
      nextRestored: null,
      nextPinned: {
        chapterIndex: activeChapterIndex,
        chapterPage: effectiveChapterPage,
        globalPage: effectiveGlobalPage,
        bookmarkRow: clampedRow,
        bookmarkText: resolvedText,
      },
    };
  }

  const isSamePageAsPrev =
    Boolean(prev) &&
    prev!.chapterIndex === activeChapterIndex &&
    prev!.chapterPage === effectiveChapterPage;
  return {
    clampedRow,
    nextRestored: restored,
    nextPinned: {
      chapterIndex: activeChapterIndex,
      chapterPage: effectiveChapterPage,
      globalPage: effectiveGlobalPage,
      bookmarkRow: clampedRow,
      bookmarkText: isSamePageAsPrev ? prev?.bookmarkText : undefined,
      lastReadAt: isSamePageAsPrev ? prev?.lastReadAt : undefined,
    },
  };
}

/**
 * Returns `-1` when navigating backward or `1` when navigating forward across chapters/pages.
 */
export function computePageTurnDirection(
  fromChapterIndex: number,
  fromChapterPage: number,
  toChapterIndex: number,
  toChapterPage: number
): 1 | -1 {
  return toChapterIndex < fromChapterIndex ||
    (toChapterIndex === fromChapterIndex && toChapterPage < fromChapterPage)
    ? -1
    : 1;
}

/**
 * Maps a global 1-based `targetPage` to `{ chapterIndex, chapterPage }`, or `null` if out of range.
 */
export function resolvePageJumpTarget(
  chaptersWithPagination: ChapterSection[],
  targetPage: number
): ReadingCoordinate | null {
  let accumulatedPages = 0;
  for (let i = 0; i < chaptersWithPagination.length; i++) {
    const chap = chaptersWithPagination[i];
    if (targetPage <= accumulatedPages + chap.pageCount) {
      return {
        chapterIndex: i,
        chapterPage: Math.max(1, targetPage - accumulatedPages),
      };
    }
    accumulatedPages += chap.pageCount;
  }
  return null;
}

export interface ReadingPositionPersistencePayload {
  chapterIndex: number;
  chapterPage: number;
  globalPage: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  bookTitle?: string;
  bookAuthors?: string[];
  coverUrl?: string;
  lastReadAt: string;
}

/**
 * Evaluates whether the current active/pinned coordinate should be persisted to the store,
 * returning the updated `restoredPosition` snapshot and normalized save payload when dirty.
 */
export function evaluateReadingPositionPersistence(input: {
  pinnedBookmark: PinnedBookmarkCoordinate | null;
  restored: RestoredPositionSnapshot | null;
  existingStored: SavedPositionInput | null | undefined;
  hasUserModifiedSession: boolean;
  activeChapterIndex: number;
  currentChapterPage: number;
  currentGlobalPage: number;
  bookMetadata: BookPositionMetadata | undefined;
  nowIso?: string;
}): {
  shouldPersist: boolean;
  nextRestoredSnapshot: RestoredPositionSnapshot | null;
  payload: ReadingPositionPersistencePayload | null;
} {
  const {
    pinnedBookmark,
    restored,
    existingStored,
    hasUserModifiedSession,
    activeChapterIndex,
    currentChapterPage,
    currentGlobalPage,
    bookMetadata,
    nowIso,
  } = input;

  if (pinnedBookmark) {
    const isSameAsRestored =
      Boolean(restored) &&
      restored!.chapterIndex === pinnedBookmark.chapterIndex &&
      restored!.chapterPage === pinnedBookmark.chapterPage &&
      restored!.bookmarkText === pinnedBookmark.bookmarkText;

    let nextRestoredSnapshot: RestoredPositionSnapshot | null = restored;

    if (isSameAsRestored) {
      if (restored!.bookmarkRow === pinnedBookmark.bookmarkRow) {
        if (
          existingStored &&
          existingStored.chapterIndex === pinnedBookmark.chapterIndex &&
          existingStored.chapterPage === pinnedBookmark.chapterPage &&
          (existingStored.bookmarkRow ?? 0) === pinnedBookmark.bookmarkRow &&
          existingStored.bookmarkText === pinnedBookmark.bookmarkText
        ) {
          return { shouldPersist: false, nextRestoredSnapshot, payload: null };
        }
        if (
          !hasUserModifiedSession &&
          existingStored &&
          existingStored.chapterIndex === pinnedBookmark.chapterIndex &&
          existingStored.chapterPage === pinnedBookmark.chapterPage &&
          existingStored.bookmarkText === pinnedBookmark.bookmarkText
        ) {
          return { shouldPersist: false, nextRestoredSnapshot, payload: null };
        }
      } else {
        nextRestoredSnapshot = {
          ...restored!,
          bookmarkRow: pinnedBookmark.bookmarkRow,
        };
        if (
          !hasUserModifiedSession &&
          existingStored &&
          existingStored.chapterIndex === pinnedBookmark.chapterIndex &&
          existingStored.chapterPage === pinnedBookmark.chapterPage &&
          existingStored.bookmarkText === pinnedBookmark.bookmarkText
        ) {
          return { shouldPersist: false, nextRestoredSnapshot, payload: null };
        }
      }
    } else {
      nextRestoredSnapshot = null;
    }

    if (
      existingStored &&
      existingStored.chapterIndex === pinnedBookmark.chapterIndex &&
      existingStored.chapterPage === pinnedBookmark.chapterPage &&
      (existingStored.bookmarkRow ?? 0) === pinnedBookmark.bookmarkRow &&
      existingStored.bookmarkText === pinnedBookmark.bookmarkText
    ) {
      return { shouldPersist: false, nextRestoredSnapshot, payload: null };
    }

    return {
      shouldPersist: true,
      nextRestoredSnapshot,
      payload: {
        chapterIndex: pinnedBookmark.chapterIndex,
        chapterPage: pinnedBookmark.chapterPage,
        globalPage: pinnedBookmark.globalPage,
        bookmarkRow: pinnedBookmark.bookmarkRow,
        ...(pinnedBookmark.bookmarkText ? { bookmarkText: pinnedBookmark.bookmarkText } : {}),
        ...(bookMetadata?.bookTitle ? { bookTitle: bookMetadata.bookTitle } : {}),
        ...(bookMetadata?.bookAuthors?.length ? { bookAuthors: bookMetadata.bookAuthors } : {}),
        ...(bookMetadata?.coverUrl ? { coverUrl: bookMetadata.coverUrl } : {}),
        lastReadAt:
          isSameAsRestored && nextRestoredSnapshot?.lastReadAt
            ? nextRestoredSnapshot.lastReadAt
            : (nowIso ?? new Date().toISOString()),
      },
    };
  }

  const isSamePageAsRestored =
    Boolean(restored) &&
    restored!.chapterIndex === activeChapterIndex &&
    restored!.chapterPage === currentChapterPage &&
    restored!.bookmarkRow === 0;

  if (
    isSamePageAsRestored &&
    existingStored &&
    existingStored.chapterIndex === activeChapterIndex &&
    existingStored.chapterPage === currentChapterPage &&
    !existingStored.bookmarkRow &&
    !existingStored.bookmarkText
  ) {
    return { shouldPersist: false, nextRestoredSnapshot: restored, payload: null };
  }

  const nextRestoredSnapshot = isSamePageAsRestored ? restored : null;
  return {
    shouldPersist: true,
    nextRestoredSnapshot,
    payload: {
      chapterIndex: activeChapterIndex,
      chapterPage: currentChapterPage,
      globalPage: currentGlobalPage,
      ...(bookMetadata?.bookTitle ? { bookTitle: bookMetadata.bookTitle } : {}),
      ...(bookMetadata?.bookAuthors?.length ? { bookAuthors: bookMetadata.bookAuthors } : {}),
      ...(bookMetadata?.coverUrl ? { coverUrl: bookMetadata.coverUrl } : {}),
      lastReadAt:
        isSamePageAsRestored && restored?.lastReadAt
          ? restored.lastReadAt
          : (nowIso ?? new Date().toISOString()),
    },
  };
}
