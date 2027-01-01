import { useState, useCallback } from 'react';

/**
 * @module src/hooks/reader/useReaderAnnotationActions
 * @scope Encapsulated Focus Reader text-selection popover state (`selectionPopover` tracking `activeAnnotation`, `fellowAnnotation`, `isFellowOnly`, and owning spread leaf `targetChapterPage`), Save-gated interactive highlight selection boundary editing (`adjustingAnnotation`, `startAdjustingSelection`, `cancelAdjustingSelection`, `commitAdjustedSelection`), and highlight/note CRUD handlers (`src/components/reader/BookReaderClient.tsx`).
 * @adr ADR-019, ADR-068, ADR-096
 */
import {
  areAnnotationsOverlapping,
  findCanonicalTextSpan,
} from '@/lib/reader-annotator';
import type {
  Annotation,
  FellowAnnotation,
  HighlightColor,
} from '@/stores/useAnnotationStore';

export interface SelectionPopoverState {
  isOpen: boolean;
  selectedText: string;
  position: { top: number; left: number; bottom?: number } | null;
  activeAnnotation: Annotation | null;
  fellowAnnotation: FellowAnnotation | null;
  isFellowOnly: boolean;
  targetChapterPage?: number;
}

export interface UseReaderAnnotationActionsOptions {
  numericId: number;
  bookTitle: string;
  bookAuthor: string;
  userId?: string;
  activeChapterIndex: number;
  currentChapterPage: number;
  visibleRightChapterPage?: number | null;
  activeChapterAnnotations: Annotation[];
  activeChapterFellowAnnotations: FellowAnnotation[];
  addAnnotation: (
    payload: {
      bookId: number;
      bookTitle: string;
      bookAuthor: string;
      chapterIndex: number;
      chapterPage: number;
      selectedText: string;
      color: HighlightColor;
      note?: string;
    },
    userId?: string
  ) => Promise<Annotation> | Annotation;
  updateAnnotationColor: (
    id: string,
    color: HighlightColor,
    userId?: string
  ) => Promise<unknown> | unknown;
  updateAnnotationNote: (
    id: string,
    note: string,
    userId?: string
  ) => Promise<unknown> | unknown;
  updateAnnotationSelection?: (
    id: string,
    selectedText: string,
    chapterPage?: number,
    userId?: string
  ) => Promise<unknown> | unknown;
}

/**
 * Encapsulates reader text-selection popover state, overlapping fellow/own annotation matching,
 * interactive highlight selection boundary adjustment state, and highlight/note CRUD handlers
 * for `src/app/read/[id]/page.tsx`.
 */
export function useReaderAnnotationActions({
  numericId,
  bookTitle,
  bookAuthor,
  userId,
  activeChapterIndex,
  currentChapterPage,
  visibleRightChapterPage = null,
  activeChapterAnnotations,
  activeChapterFellowAnnotations,
  addAnnotation,
  updateAnnotationColor,
  updateAnnotationNote,
  updateAnnotationSelection,
}: UseReaderAnnotationActionsOptions) {
  const [annotationToDelete, setAnnotationToDelete] =
    useState<Annotation | null>(null);
  const [adjustingSession, setAdjustingSession] = useState<{
    annotation: Annotation;
    chapterIndex: number;
    chapterPage: number;
  } | null>(null);
  const [selectionPopover, setSelectionPopover] =
    useState<SelectionPopoverState>({
      isOpen: false,
      selectedText: '',
      position: null,
      activeAnnotation: null,
      fellowAnnotation: null,
      isFellowOnly: false,
    });

  const isVisibleChapterPage = (page: number) =>
    page === currentChapterPage ||
    (visibleRightChapterPage != null && page === visibleRightChapterPage);

  const adjustingAnnotation =
    adjustingSession &&
    adjustingSession.chapterIndex === activeChapterIndex &&
    isVisibleChapterPage(adjustingSession.chapterPage) &&
    activeChapterAnnotations.some((a) => a.id === adjustingSession.annotation.id)
      ? adjustingSession.annotation
      : null;

  const dismissSelectionPopover = useCallback(() => {
    setSelectionPopover((prev) =>
      prev.isOpen ? { ...prev, isOpen: false } : prev
    );
  }, []);

  const startAdjustingSelection = useCallback(
    (annotation?: Annotation | null) => {
      const target = annotation || selectionPopover.activeAnnotation;
      if (!target) return;
      setAdjustingSession({
        annotation: target,
        chapterIndex: activeChapterIndex,
        chapterPage: selectionPopover.targetChapterPage ?? target.chapterPage ?? currentChapterPage,
      });
      setSelectionPopover((prev) => ({ ...prev, isOpen: false }));
      if (typeof window !== 'undefined') {
        window.getSelection()?.removeAllRanges();
      }
    },
    [
      selectionPopover.activeAnnotation,
      selectionPopover.targetChapterPage,
      activeChapterIndex,
      currentChapterPage,
    ]
  );

  const cancelAdjustingSelection = useCallback(() => {
    setAdjustingSession(null);
  }, []);

  const commitAdjustedSelection = useCallback(
    async (selectedText: string) => {
      const target = adjustingAnnotation;
      const targetPage = adjustingSession?.chapterPage ?? currentChapterPage;
      setAdjustingSession(null);
      if (!target || !updateAnnotationSelection) return;
      await updateAnnotationSelection(
        target.id,
        selectedText,
        targetPage,
        userId
      );
    },
    [adjustingAnnotation, adjustingSession, updateAnnotationSelection, currentChapterPage, userId]
  );

  const handleTextSelected = useCallback(
    (selection: {
      text: string;
      position: { top: number; left: number; bottom?: number };
      chapterPage?: number;
    }) => {
      const trimmed = selection.text.trim();
      const matchesPassage = (a: { selectedText: string }) => {
        const candidate = a.selectedText.trim();
        return (
          candidate.includes(trimmed) ||
          trimmed.includes(candidate) ||
          findCanonicalTextSpan(candidate, trimmed) !== null ||
          findCanonicalTextSpan(trimmed, candidate) !== null
        );
      };
      const ownMatch = activeChapterAnnotations.find(matchesPassage) || null;
      const fellowMatch =
        activeChapterFellowAnnotations.find(matchesPassage) || null;
      setSelectionPopover({
        isOpen: true,
        selectedText: selection.text,
        position: selection.position,
        activeAnnotation: ownMatch,
        fellowAnnotation: fellowMatch,
        isFellowOnly: false,
        targetChapterPage: selection.chapterPage ?? ownMatch?.chapterPage ?? currentChapterPage,
      });
    },
    [activeChapterAnnotations, activeChapterFellowAnnotations, currentChapterPage]
  );

  const handleSelectAnnotation = useCallback(
    (
      annotation: Annotation | FellowAnnotation,
      position?: { top: number; left: number; bottom?: number },
      overlappingFellow?: FellowAnnotation
    ) => {
      if (typeof window === 'undefined') return;
      const isFellowClicked =
        'isFellow' in annotation && annotation.isFellow === true;
      const ownAnn = isFellowClicked
        ? activeChapterAnnotations.find((a) =>
            areAnnotationsOverlapping(a, annotation)
          ) || null
        : (annotation as Annotation);
      const fellowAnn = isFellowClicked
        ? (annotation as FellowAnnotation)
        : overlappingFellow ||
          activeChapterFellowAnnotations.find((fa) =>
            areAnnotationsOverlapping(annotation, fa)
          ) ||
          null;
      setSelectionPopover({
        isOpen: true,
        selectedText: annotation.selectedText,
        position: position || { top: 140, left: window.innerWidth / 2 },
        activeAnnotation: ownAnn,
        fellowAnnotation: fellowAnn,
        isFellowOnly: Boolean(fellowAnn && !ownAnn),
        targetChapterPage: ownAnn?.chapterPage ?? annotation.chapterPage ?? currentChapterPage,
      });
    },
    [activeChapterAnnotations, activeChapterFellowAnnotations, currentChapterPage]
  );

  const saveNewBookAnnotation = useCallback(
    async (params: {
      chapterIndex: number;
      chapterPage: number;
      selectedText: string;
      color: HighlightColor;
      note?: string;
    }) => {
      return await addAnnotation(
        {
          bookId: numericId,
          bookTitle,
          bookAuthor,
          ...params,
        },
        userId
      );
    },
    [addAnnotation, numericId, bookTitle, bookAuthor, userId]
  );

  const handleSelectColor = useCallback(
    async (color: HighlightColor) => {
      if (selectionPopover.activeAnnotation) {
        await updateAnnotationColor(
          selectionPopover.activeAnnotation.id,
          color,
          userId
        );
      } else {
        await saveNewBookAnnotation({
          chapterIndex: activeChapterIndex,
          chapterPage: selectionPopover.targetChapterPage ?? currentChapterPage,
          selectedText: selectionPopover.selectedText,
          color,
        });
      }
      setSelectionPopover((prev) => ({ ...prev, isOpen: false }));
    },
    [
      selectionPopover.activeAnnotation,
      selectionPopover.selectedText,
      selectionPopover.targetChapterPage,
      activeChapterIndex,
      currentChapterPage,
      updateAnnotationColor,
      saveNewBookAnnotation,
      userId,
    ]
  );

  const handleSaveNote = useCallback(
    async (note: string) => {
      if (selectionPopover.activeAnnotation) {
        await updateAnnotationNote(
          selectionPopover.activeAnnotation.id,
          note,
          userId
        );
        setSelectionPopover((prev) => ({
          ...prev,
          activeAnnotation: prev.activeAnnotation
            ? { ...prev.activeAnnotation, note }
            : prev.activeAnnotation,
        }));
      } else {
        const created = await saveNewBookAnnotation({
          chapterIndex: activeChapterIndex,
          chapterPage: selectionPopover.targetChapterPage ?? currentChapterPage,
          selectedText: selectionPopover.selectedText,
          color: 'yellow',
          note,
        });
        if (created) {
          setSelectionPopover((prev) => ({
            ...prev,
            activeAnnotation: created,
            isFellowOnly: false,
          }));
        }
      }
    },
    [
      selectionPopover.activeAnnotation,
      selectionPopover.selectedText,
      selectionPopover.targetChapterPage,
      updateAnnotationNote,
      saveNewBookAnnotation,
      activeChapterIndex,
      currentChapterPage,
      userId,
    ]
  );

  const handleDeleteAnnotation = useCallback(() => {
    if (selectionPopover.activeAnnotation) {
      setAnnotationToDelete(selectionPopover.activeAnnotation);
    }
    setSelectionPopover((prev) => ({ ...prev, isOpen: false }));
  }, [selectionPopover.activeAnnotation]);

  return {
    annotationToDelete,
    setAnnotationToDelete,
    selectionPopover,
    setSelectionPopover,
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
  };
}
