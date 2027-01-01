'use client';

/**
 * @module src/hooks/reader/useReaderSurfaceAnnotations
 * @scope Monotonic Spoiler Shield filtering (`resolveSpoilerShieldBoundary` + `isFellowAnnotationVisibleUnderShield`) across active single/dual-page spreads and adjacent curl sheets, one-shot `appliedUrlAnnotationIdRef` + `jumpToRef` URL annotation deep-linking dismissed cleanly on page turns (`dismissAnnotationTarget`), pinned bookmark reflow resolution across left or right spread leaves, and unified jump handling for `BookReaderClient.tsx`.
 * @adr ADR-019, ADR-068, ADR-080, ADR-096
 */

import { useMemo, useCallback, useEffect, useRef } from 'react';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import type { ChapterSection } from '@/lib/gutenberg-parser';
import type { PinnedBookmarkCoordinate, ReadingCoordinate, ReaderAdjacentPagePreview } from './useReaderSession';
import type { DrawerPinnedBookmark } from '@/components/reader/ReaderAnnotationsDrawer';
import {
  isFellowAnnotationVisibleUnderShield,
  pairOverlappingAnnotations,
  resolveSpoilerShieldBoundary,
  type AnyAnnotation,
} from '@/lib/reader-annotator';

export interface UseReaderSurfaceAnnotationsParams {
  bookAnnotations: Annotation[];
  bookFellowAnnotations: FellowAnnotation[];
  spoilerShieldEnabled: boolean;
  activeChapterIndex: number;
  currentChapterPage: number;
  spreadRightChapterPage?: number | null;
  furthestReadPosition: ReadingCoordinate;
  prevPagePreview: ReaderAdjacentPagePreview | null;
  nextPagePreview: ReaderAdjacentPagePreview | null;
  pinnedBookmark: PinnedBookmarkCoordinate | null;
  chaptersWithPagination: ChapterSection[];
  resolveReflowedAnnotationPage: (
    chapterIndex: number,
    fallbackPage: number,
    selectedText: string
  ) => number;
  urlAnnotationId: string | null;
  allAnnotations: Annotation[];
  jumpTo: (chapterIndex: number, page: number) => void;
  closeDrawer: () => void;
  setActiveAnnotationTargetId: (id: string | null) => void;
}

/**
 * Coordinates Focus Reader surface annotation filtering under the shared monotonic Spoiler Shield
 * (including adjacent 3D curl sheet previews), one-shot URL annotation deep-linking (`appliedUrlAnnotationIdRef`),
 * pinned bookmark reflow coordinates, and unified personal + fellow drawer jump handlers.
 */
export function useReaderSurfaceAnnotations({
  bookAnnotations,
  bookFellowAnnotations,
  spoilerShieldEnabled,
  activeChapterIndex,
  currentChapterPage,
  spreadRightChapterPage = null,
  furthestReadPosition,
  prevPagePreview,
  nextPagePreview,
  pinnedBookmark,
  chaptersWithPagination,
  resolveReflowedAnnotationPage,
  urlAnnotationId,
  allAnnotations,
  jumpTo,
  closeDrawer,
  setActiveAnnotationTargetId,
}: UseReaderSurfaceAnnotationsParams) {
  const appliedUrlAnnotationIdRef = useRef<string | null>(null);
  const jumpToRef = useRef(jumpTo);
  useEffect(() => {
    jumpToRef.current = jumpTo;
  }, [jumpTo]);

  // Handle URL annotation navigation once per urlAnnotationId once chapters are populated
  useEffect(() => {
    if (!urlAnnotationId) {
      appliedUrlAnnotationIdRef.current = null;
      return;
    }
    if (appliedUrlAnnotationIdRef.current === urlAnnotationId || chaptersWithPagination.length === 0) {
      return;
    }
    const ann = allAnnotations.find((a) => a.id === urlAnnotationId);
    if (!ann) return;

    appliedUrlAnnotationIdRef.current = urlAnnotationId;
    const targetPage = resolveReflowedAnnotationPage(
      ann.chapterIndex,
      ann.chapterPage,
      ann.selectedText
    );
    jumpToRef.current(ann.chapterIndex, targetPage);
  }, [urlAnnotationId, chaptersWithPagination.length, allAnnotations, resolveReflowedAnnotationPage]);

  const resolveAnnotationsForCoordinate = useCallback(
    (targetChapterIndex: number, targetChapterPage: number): AnyAnnotation[] => {
      const boundary = resolveSpoilerShieldBoundary({
        activeChapterIndex: targetChapterIndex,
        activeChapterPage: targetChapterPage,
        furthestChapterIndex: furthestReadPosition.chapterIndex,
        furthestChapterPage: furthestReadPosition.chapterPage,
      });
      const own = bookAnnotations.filter((a) => a.chapterIndex === targetChapterIndex);
      const fellow = bookFellowAnnotations.filter(
        (a) =>
          a.chapterIndex === targetChapterIndex &&
          isFellowAnnotationVisibleUnderShield(a, boundary, spoilerShieldEnabled)
      );
      return [...own, ...fellow];
    },
    [
      bookAnnotations,
      bookFellowAnnotations,
      spoilerShieldEnabled,
      furthestReadPosition.chapterIndex,
      furthestReadPosition.chapterPage,
    ]
  );

  const activeChapterAnnotations = useMemo(() => {
    return bookAnnotations.filter((a) => a.chapterIndex === activeChapterIndex);
  }, [bookAnnotations, activeChapterIndex]);

  const effectiveSpoilerPage =
    spreadRightChapterPage != null
      ? Math.max(currentChapterPage, spreadRightChapterPage)
      : currentChapterPage;

  const activeChapterFellowAnnotations = useMemo(() => {
    const boundary = resolveSpoilerShieldBoundary({
      activeChapterIndex,
      activeChapterPage: effectiveSpoilerPage,
      furthestChapterIndex: furthestReadPosition.chapterIndex,
      furthestChapterPage: furthestReadPosition.chapterPage,
    });
    return bookFellowAnnotations.filter(
      (a) =>
        a.chapterIndex === activeChapterIndex &&
        isFellowAnnotationVisibleUnderShield(a, boundary, spoilerShieldEnabled)
    );
  }, [
    bookFellowAnnotations,
    activeChapterIndex,
    effectiveSpoilerPage,
    furthestReadPosition.chapterIndex,
    furthestReadPosition.chapterPage,
    spoilerShieldEnabled,
  ]);

  const activeSurfaceAnnotations = useMemo(
    () => [...activeChapterAnnotations, ...activeChapterFellowAnnotations],
    [activeChapterAnnotations, activeChapterFellowAnnotations]
  );

  const prevPageAnnotations = useMemo(
    () =>
      prevPagePreview
        ? resolveAnnotationsForCoordinate(
            prevPagePreview.chapterIndex,
            prevPagePreview.chapterPage
          )
        : undefined,
    [prevPagePreview, resolveAnnotationsForCoordinate]
  );

  const nextPageAnnotations = useMemo(
    () =>
      nextPagePreview
        ? resolveAnnotationsForCoordinate(
            nextPagePreview.chapterIndex,
            nextPagePreview.chapterPage
          )
        : undefined,
    [nextPagePreview, resolveAnnotationsForCoordinate]
  );

  const prevPageBookmarkRow = useMemo(() => {
    if (
      !prevPagePreview ||
      !pinnedBookmark ||
      pinnedBookmark.bookmarkRow <= 0 ||
      prevPagePreview.chapterIndex !== pinnedBookmark.chapterIndex ||
      prevPagePreview.chapterPage !== pinnedBookmark.chapterPage
    ) {
      return undefined;
    }
    return pinnedBookmark.bookmarkRow;
  }, [prevPagePreview, pinnedBookmark]);

  const totalUnifiedAnnotationsCount = useMemo(() => {
    return pairOverlappingAnnotations(bookAnnotations, bookFellowAnnotations).length;
  }, [bookAnnotations, bookFellowAnnotations]);

  const resolvedPinnedBookmark = useMemo<DrawerPinnedBookmark | null>(() => {
    if (!pinnedBookmark) return null;
    const clampedChapterIndex =
      chaptersWithPagination.length > 0
        ? Math.max(0, Math.min(pinnedBookmark.chapterIndex, chaptersWithPagination.length - 1))
        : pinnedBookmark.chapterIndex;
    const targetChapter = chaptersWithPagination[clampedChapterIndex];
    const resolvedPage = pinnedBookmark.bookmarkText
      ? resolveReflowedAnnotationPage(
          clampedChapterIndex,
          pinnedBookmark.chapterPage,
          pinnedBookmark.bookmarkText
        )
      : Math.max(1, Math.min(pinnedBookmark.chapterPage, targetChapter?.pages?.length || 1));

    return {
      chapterIndex: clampedChapterIndex,
      chapterPage: resolvedPage,
      bookmarkRow: pinnedBookmark.bookmarkRow,
      bookmarkText: pinnedBookmark.bookmarkText,
      chapterTitle: targetChapter?.displayTitle || targetChapter?.title,
    };
  }, [pinnedBookmark, chaptersWithPagination, resolveReflowedAnnotationPage]);

  const isViewingPinnedBookmarkPage = Boolean(
    resolvedPinnedBookmark &&
      activeChapterIndex === resolvedPinnedBookmark.chapterIndex &&
      (currentChapterPage === resolvedPinnedBookmark.chapterPage ||
        (spreadRightChapterPage != null &&
          spreadRightChapterPage === resolvedPinnedBookmark.chapterPage))
  );

  const handleJumpToAnnotation = useCallback(
    (chapterIdx: number, page: number, annotationId?: string) => {
      let targetPage = page;
      if (annotationId) {
        const ann =
          bookAnnotations.find((a) => a.id === annotationId) ||
          bookFellowAnnotations.find((a) => a.id === annotationId);
        if (ann) {
          targetPage = resolveReflowedAnnotationPage(chapterIdx, page, ann.selectedText);
        }
        setActiveAnnotationTargetId(annotationId);
      }
      jumpTo(chapterIdx, targetPage);
      closeDrawer();
    },
    [
      bookAnnotations,
      bookFellowAnnotations,
      resolveReflowedAnnotationPage,
      setActiveAnnotationTargetId,
      jumpTo,
      closeDrawer,
    ]
  );

  return {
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
  };
}
