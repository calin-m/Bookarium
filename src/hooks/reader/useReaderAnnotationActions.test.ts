import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useReaderAnnotationActions } from './useReaderAnnotationActions';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';

const existingAnnotation: Annotation = {
  id: 'ann-1',
  bookId: 1342,
  bookTitle: 'Pride and Prejudice',
  bookAuthor: 'Jane Austen',
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'truth universally acknowledged',
  color: 'yellow',
  note: 'Initial note',
  createdAt: '2026-01-01T10:00:00Z',
  updatedAt: '2026-01-01T10:00:00Z',
};

const fellowAnnotation: FellowAnnotation = {
  id: 'fellow-1',
  userId: 'user-2',
  fellowUsername: 'shelley',
  fellowDisplayName: 'Mary Shelley',
  bookId: 1342,
  chapterIndex: 0,
  chapterPage: 1,
  selectedText: 'truth universally acknowledged',
  color: 'rose',
  note: 'Brilliant irony',
  createdAt: '2026-01-01T12:00:00Z',
  updatedAt: '2026-01-01T12:00:00Z',
  isFellow: true,
};

describe('useReaderAnnotationActions', () => {
  it('handles text selection, existing annotation matching, color/note saves, and deletion queueing', async () => {
    const addAnnotation = vi.fn().mockResolvedValue(existingAnnotation);
    const updateAnnotationColor = vi.fn().mockResolvedValue(true);
    const updateAnnotationNote = vi.fn().mockResolvedValue(true);

    const { result } = renderHook(() =>
      useReaderAnnotationActions({
        numericId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        userId: 'user-1',
        activeChapterIndex: 0,
        currentChapterPage: 1,
        activeChapterAnnotations: [existingAnnotation],
        activeChapterFellowAnnotations: [fellowAnnotation],
        addAnnotation,
        updateAnnotationColor,
        updateAnnotationNote,
      })
    );

    // Select a new passage that does not overlap
    act(() => {
      result.current.handleTextSelected({
        text: 'A brand new passage',
        position: { top: 100, left: 200 },
      });
    });

    expect(result.current.selectionPopover.isOpen).toBe(true);
    expect(result.current.selectionPopover.activeAnnotation).toBeNull();

    // Selecting a highlight color for new passage creates an annotation
    await act(async () => {
      await result.current.handleSelectColor('mint');
    });

    expect(addAnnotation).toHaveBeenCalledWith(
      {
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'A brand new passage',
        color: 'mint',
      },
      'user-1'
    );
    expect(result.current.selectionPopover.isOpen).toBe(false);

    // Clicking an existing annotation opens popover with both own and overlapping fellow marginalia
    act(() => {
      result.current.handleSelectAnnotation(existingAnnotation, {
        top: 150,
        left: 250,
      });
    });

    expect(result.current.selectionPopover.isOpen).toBe(true);
    expect(result.current.selectionPopover.activeAnnotation?.id).toBe('ann-1');
    expect(result.current.selectionPopover.fellowAnnotation?.id).toBe(
      'fellow-1'
    );

    // Saving a note updates the existing annotation and keeps the popover open
    await act(async () => {
      await result.current.handleSaveNote('Updated scholarly note');
    });

    expect(updateAnnotationNote).toHaveBeenCalledWith(
      'ann-1',
      'Updated scholarly note',
      'user-1'
    );
    expect(result.current.selectionPopover.isOpen).toBe(true);
    expect(result.current.selectionPopover.activeAnnotation?.note).toBe(
      'Updated scholarly note'
    );

    // Re-open and queue deletion
    act(() => {
      result.current.handleSelectAnnotation(existingAnnotation);
    });
    act(() => {
      result.current.handleDeleteAnnotation();
    });

    expect(result.current.annotationToDelete?.id).toBe('ann-1');
    expect(result.current.selectionPopover.isOpen).toBe(false);
  });

  it('starts, cancels, commits, and page-auto-resets interactive highlight selection adjustment mode', async () => {
    const updateAnnotationSelection = vi.fn().mockResolvedValue(true);

    const { result, rerender } = renderHook(
      ({ chapterPage }: { chapterPage: number }) =>
        useReaderAnnotationActions({
          numericId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          userId: 'user-1',
          activeChapterIndex: 0,
          currentChapterPage: chapterPage,
          activeChapterAnnotations: [existingAnnotation],
          activeChapterFellowAnnotations: [fellowAnnotation],
          addAnnotation: vi.fn().mockResolvedValue(existingAnnotation),
          updateAnnotationColor: vi.fn().mockResolvedValue(true),
          updateAnnotationNote: vi.fn().mockResolvedValue(true),
          updateAnnotationSelection,
        }),
      { initialProps: { chapterPage: 1 } }
    );

    act(() => {
      result.current.handleSelectAnnotation(existingAnnotation, { top: 120, left: 220 });
    });
    expect(result.current.selectionPopover.isOpen).toBe(true);

    // Entering adjust mode closes popover cleanly and targets existing annotation
    act(() => {
      result.current.startAdjustingSelection();
    });
    expect(result.current.selectionPopover.isOpen).toBe(false);
    expect(result.current.adjustingAnnotation?.id).toBe('ann-1');

    // Cancelling discards adjustment without invoking store mutation
    act(() => {
      result.current.cancelAdjustingSelection();
    });
    expect(result.current.adjustingAnnotation).toBeNull();
    expect(updateAnnotationSelection).not.toHaveBeenCalled();

    // Re-enter adjust mode and flip page -> auto-resets adjustingAnnotation without committing
    act(() => {
      result.current.startAdjustingSelection(existingAnnotation);
    });
    expect(result.current.adjustingAnnotation?.id).toBe('ann-1');
    rerender({ chapterPage: 2 });
    expect(result.current.adjustingAnnotation).toBeNull();

    // Re-enter on page 1 and commit resized text
    rerender({ chapterPage: 1 });
    act(() => {
      result.current.startAdjustingSelection(existingAnnotation);
    });
    await act(async () => {
      await result.current.commitAdjustedSelection(
        'It is a truth universally acknowledged, that a single man'
      );
    });

    expect(updateAnnotationSelection).toHaveBeenCalledWith(
      'ann-1',
      'It is a truth universally acknowledged, that a single man',
      1,
      'user-1'
    );
    expect(result.current.adjustingAnnotation).toBeNull();
  });

  it('persists right-leaf chapterPage on selection and keeps adjustingAnnotation active across spread leaves', async () => {
    const addAnnotation = vi.fn().mockImplementation((payload) =>
      Promise.resolve({
        id: 'ann-r2',
        ...payload,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      })
    );
    const rightAnn = {
      id: 'ann-r2',
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 2,
      selectedText: 'Right page quote text',
      color: 'yellow' as const,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const { result } = renderHook(() =>
      useReaderAnnotationActions({
        numericId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        userId: 'user-1',
        activeChapterIndex: 0,
        currentChapterPage: 1,
        visibleRightChapterPage: 2,
        activeChapterAnnotations: [rightAnn],
        activeChapterFellowAnnotations: [],
        addAnnotation,
        updateAnnotationColor: vi.fn().mockResolvedValue(true),
        updateAnnotationNote: vi.fn().mockResolvedValue(true),
        updateAnnotationSelection: vi.fn().mockResolvedValue(true),
      })
    );

    act(() => {
      result.current.handleTextSelected({
        text: 'Brand new right-leaf phrase',
        position: { top: 100, left: 600 },
        chapterPage: 2,
      });
    });

    await act(async () => {
      await result.current.handleSelectColor('mint');
    });
    expect(addAnnotation).toHaveBeenCalledWith(
      expect.objectContaining({
        chapterIndex: 0,
        chapterPage: 2,
        selectedText: 'Brand new right-leaf phrase',
        color: 'mint',
      }),
      'user-1'
    );

    act(() => {
      result.current.handleSelectAnnotation(rightAnn, { top: 120, left: 620 });
    });
    act(() => {
      result.current.startAdjustingSelection(rightAnn);
    });
    expect(result.current.adjustingAnnotation?.id).toBe('ann-r2');
  });
});
