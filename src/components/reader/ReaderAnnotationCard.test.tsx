import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { Annotation, FellowAnnotation } from '@/stores/useAnnotationStore';
import type { DrawerDisplayItem } from './ReaderAnnotationsDrawer';
import { ReaderAnnotationCard } from './ReaderAnnotationCard';

const makeOwnItem = (overrides: Partial<DrawerDisplayItem> = {}): DrawerDisplayItem => ({
  id: 'own-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 2,
  selectedText: 'Call me Ishmael. Some years ago.',
  color: 'yellow',
  note: 'Opening line',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

const makeFellowItem = (overrides: Partial<FellowAnnotation> = {}): DrawerDisplayItem => ({
  id: 'fellow-1',
  bookId: 2701,
  chapterIndex: 0,
  chapterPage: 2,
  selectedText: 'Some years ago',
  color: 'amber',
  isFellow: true,
  fellowUsername: 'queequeg',
  fellowDisplayName: 'Queequeg',
  note: 'Fellow marginalia reflection',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('ReaderAnnotationCard', () => {
  it('renders personal card with paired fellow overlap highlight, note edit controls, delete trigger, and passage jump', () => {
    const pairedFellow = makeFellowItem({ id: 'fellow-pair' }) as FellowAnnotation;
    const item = makeOwnItem({ pairedFellowAnnotation: pairedFellow });
    const onChangeEditingNoteText = vi.fn();
    const onStartEdit = vi.fn();
    const onSaveEdit = vi.fn();
    const onCancelEdit = vi.fn();
    const onRequestDelete = vi.fn();
    const onJump = vi.fn();

    const { rerender } = render(
      <ReaderAnnotationCard
        item={item}
        isFellow={false}
        isEditingNote={false}
        editingNoteText=""
        onChangeEditingNoteText={onChangeEditingNoteText}
        onStartEdit={onStartEdit}
        onSaveEdit={onSaveEdit}
        onCancelEdit={onCancelEdit}
        onRequestDelete={onRequestDelete}
        onJump={onJump}
        isSavingFellow={false}
        savingFellowText=""
        onChangeSavingFellowText={vi.fn()}
        onStartReplyFellow={vi.fn()}
        onCancelReplyFellow={vi.fn()}
      />
    );

    expect(screen.getByText('Sec 1 · Page 2')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-fellow-badge-fellow-pair')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-fellow-badge-fellow-pair').querySelector('a')).toBeNull();
    expect(screen.getByTestId('shared-quote-overlap-span')).toHaveTextContent('Some years ago');
    expect(screen.getByTestId('annotation-note-text')).toHaveTextContent('Opening line');
    expect(screen.getByTestId('drawer-paired-fellow-note-fellow-pair')).toHaveTextContent(
      'Fellow marginalia reflection'
    );

    fireEvent.click(screen.getByTestId('annotation-edit-btn-own-1'));
    expect(onStartEdit).toHaveBeenCalledWith(item as Annotation);

    fireEvent.click(screen.getByTestId('annotation-delete-btn-own-1'));
    expect(onRequestDelete).toHaveBeenCalledWith(item as Annotation);

    fireEvent.click(screen.getByTestId('annotation-jump-btn-own-1'));
    expect(onJump).toHaveBeenCalledWith(item);

    // Inline note edit mode
    rerender(
      <ReaderAnnotationCard
        item={item}
        isFellow={false}
        isEditingNote
        editingNoteText="Updated insight"
        onChangeEditingNoteText={onChangeEditingNoteText}
        onStartEdit={onStartEdit}
        onSaveEdit={onSaveEdit}
        onCancelEdit={onCancelEdit}
        onRequestDelete={onRequestDelete}
        onJump={onJump}
        isSavingFellow={false}
        savingFellowText=""
        onChangeSavingFellowText={vi.fn()}
        onStartReplyFellow={vi.fn()}
        onCancelReplyFellow={vi.fn()}
      />
    );

    fireEvent.change(screen.getByTestId('annotation-edit-textarea'), {
      target: { value: 'Revised note' },
    });
    expect(onChangeEditingNoteText).toHaveBeenCalledWith('Revised note');

    fireEvent.click(screen.getByTestId('annotation-save-edit-btn'));
    expect(onSaveEdit).toHaveBeenCalledWith('own-1');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancelEdit).toHaveBeenCalledTimes(1);
  });

  it('supports standalone fellow save and reply workflows cleanly', async () => {
    const fellowItem = makeFellowItem({ fellowIsPublic: true });
    const onSaveFellowAnnotation = vi.fn().mockResolvedValue(undefined);
    const onStartReplyFellow = vi.fn();
    const onCancelReplyFellow = vi.fn();
    const onChangeSavingFellowText = vi.fn();

    const { rerender } = render(
      <ReaderAnnotationCard
        item={fellowItem}
        isFellow
        isEditingNote={false}
        editingNoteText=""
        onChangeEditingNoteText={vi.fn()}
        onStartEdit={vi.fn()}
        onSaveEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onRequestDelete={vi.fn()}
        onJump={vi.fn()}
        isSavingFellow={false}
        savingFellowText=""
        onChangeSavingFellowText={onChangeSavingFellowText}
        onStartReplyFellow={onStartReplyFellow}
        onCancelReplyFellow={onCancelReplyFellow}
        onSaveFellowAnnotation={onSaveFellowAnnotation}
      />
    );

    const badgeLink = screen.getByTestId('drawer-fellow-badge-fellow-1').querySelector('a');
    expect(badgeLink).toHaveAttribute('href', '/u/queequeg');
    expect(badgeLink).toHaveAttribute('target', '_blank');

    fireEvent.click(screen.getByTestId('drawer-save-fellow-note-btn-fellow-1'));
    await waitFor(() => {
      expect(onSaveFellowAnnotation).toHaveBeenCalledWith(fellowItem);
    });

    fireEvent.click(screen.getByTestId('drawer-reply-fellow-note-btn-fellow-1'));
    expect(onStartReplyFellow).toHaveBeenCalledWith(fellowItem);

    rerender(
      <ReaderAnnotationCard
        item={fellowItem}
        isFellow
        isEditingNote={false}
        editingNoteText=""
        onChangeEditingNoteText={vi.fn()}
        onStartEdit={vi.fn()}
        onSaveEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onRequestDelete={vi.fn()}
        onJump={vi.fn()}
        isSavingFellow
        savingFellowText="My personal takeaway"
        onChangeSavingFellowText={onChangeSavingFellowText}
        onStartReplyFellow={onStartReplyFellow}
        onCancelReplyFellow={onCancelReplyFellow}
        onSaveFellowAnnotation={onSaveFellowAnnotation}
      />
    );

    fireEvent.change(screen.getByTestId('drawer-reply-textarea-fellow-1'), {
      target: { value: 'Edited takeaway' },
    });
    expect(onChangeSavingFellowText).toHaveBeenCalledWith('Edited takeaway');

    fireEvent.click(screen.getByTestId('drawer-save-fellow-with-note-btn-fellow-1'));
    await waitFor(() => {
      expect(onSaveFellowAnnotation).toHaveBeenLastCalledWith(
        fellowItem,
        'My personal takeaway',
        undefined
      );
      expect(onCancelReplyFellow).toHaveBeenCalledTimes(1);
    });
  });

  it('applies notebook card tint, sepia surface tokens, keyboard quote activation, and copies formatted citations', () => {
    const item = makeOwnItem({ color: 'mint' });
    const onJump = vi.fn();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    render(
      <ReaderAnnotationCard
        item={item}
        isFellow={false}
        isEditingNote={false}
        editingNoteText=""
        onChangeEditingNoteText={vi.fn()}
        onStartEdit={vi.fn()}
        onSaveEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onRequestDelete={vi.fn()}
        onJump={onJump}
        isSavingFellow={false}
        savingFellowText=""
        onChangeSavingFellowText={vi.fn()}
        onStartReplyFellow={vi.fn()}
        onCancelReplyFellow={vi.fn()}
        theme="sepia"
        bookTitle="Moby Dick"
      />
    );

    const card = screen.getByTestId('annotation-item-own-1');
    expect(card).toHaveClass('notebook-card-tint', 'bg-[#332219]');
    expect(card.style.getPropertyValue('--notebook-card-tint')).toBe('#10b981');

    fireEvent.click(screen.getByTestId('annotation-copy-btn-own-1'));
    expect(writeTextMock).toHaveBeenCalledWith(
      '"Call me Ishmael. Some years ago."\n— Moby Dick (Section 1, Page 2)'
    );
    expect(screen.getByRole('button', { name: 'Citation copied' })).toBeInTheDocument();

    fireEvent.keyDown(screen.getByTestId('annotation-quote-text'), { key: 'Enter' });
    expect(onJump).toHaveBeenCalledWith(item);
  });
});
