import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ReaderAnnotationsDrawer } from './ReaderAnnotationsDrawer';
import type { Annotation } from '@/stores/useAnnotationStore';

describe('ReaderAnnotationsDrawer', () => {
  const mockAnnotations: Annotation[] = [
    {
      id: 'ann-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'It is a truth universally acknowledged...',
      color: 'yellow',
      note: 'Famous opening quote',
      createdAt: '2026-09-03T10:00:00Z',
      updatedAt: '2026-09-03T10:00:00Z',
    },
    {
      id: 'ann-2',
      bookId: 1342,
      chapterIndex: 2,
      chapterPage: 3,
      selectedText: 'She is tolerable, but not handsome enough to tempt me.',
      color: 'rose',
      createdAt: '2026-09-03T10:05:00Z',
      updatedAt: '2026-09-03T10:05:00Z',
    },
  ];

  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    annotations: mockAnnotations,
    bookTitle: 'Pride and Prejudice',
    onJumpToAnnotation: vi.fn(),
    onDeleteAnnotation: vi.fn(),
    onUpdateNote: vi.fn(),
  };

  it('renders annotations list with quotes and section pills', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    expect(screen.getByTestId('annotations-drawer-panel')).toBeInTheDocument();
    expect(screen.getByText(/Highlights & Notes \(2\)/)).toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-2')).toBeInTheDocument();
    expect(screen.getByText('Famous opening quote')).toBeInTheDocument();
    expect(screen.getByText(/Sec 1 · Page 1/)).toBeInTheDocument();
  });

  it('renders empty state when there are no annotations', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} annotations={[]} />);

    expect(screen.getByTestId('annotations-empty-state')).toBeInTheDocument();
    expect(screen.getByText('No Highlights Yet')).toBeInTheDocument();
  });

  it('filters annotations by color tab', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    expect(screen.getByTestId('filter-color-sky')).toBeInTheDocument();
    expect(screen.getByTestId('filter-color-lavender')).toBeInTheDocument();
    expect(screen.getByTestId('filter-color-indigo')).toBeInTheDocument();

    // Click Yellow filter
    fireEvent.click(screen.getByTestId('filter-color-yellow'));
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-ann-2')).not.toBeInTheDocument();

    // Click Rose filter
    fireEvent.click(screen.getByTestId('filter-color-rose'));
    expect(screen.queryByTestId('annotation-item-ann-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-2')).toBeInTheDocument();
  });

  it('filters annotations by search input', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    const searchInput = screen.getByTestId('annotations-search-input');
    fireEvent.change(searchInput, { target: { value: 'tolerable' } });

    expect(screen.queryByTestId('annotation-item-ann-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-2')).toBeInTheDocument();
  });

  it('calls onJumpToAnnotation and closes drawer when jump button is clicked', () => {
    const onJumpToAnnotation = vi.fn();
    const onClose = vi.fn();

    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        onJumpToAnnotation={onJumpToAnnotation}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByTestId('annotation-jump-btn-ann-1'));
    expect(onJumpToAnnotation).toHaveBeenCalledWith(0, 1, 'ann-1');
    expect(onClose).toHaveBeenCalled();

    // Also clicking blockquote triggers jump
    fireEvent.click(screen.getAllByTestId('annotation-quote-text')[0]);
    expect(onJumpToAnnotation).toHaveBeenCalledWith(0, 1, 'ann-1');
  });

  it('allows editing an annotation note', () => {
    const onUpdateNote = vi.fn();
    render(<ReaderAnnotationsDrawer {...defaultProps} onUpdateNote={onUpdateNote} />);

    fireEvent.click(screen.getByTestId('annotation-edit-btn-ann-1'));

    const textarea = screen.getByTestId('annotation-edit-textarea');
    fireEvent.change(textarea, { target: { value: 'Updated analysis note' } });

    fireEvent.click(screen.getByTestId('annotation-save-edit-btn'));
    expect(onUpdateNote).toHaveBeenCalledWith('ann-1', 'Updated analysis note');
  });

  it('shows confirmation modal and calls onDeleteAnnotation when confirmed', () => {
    const onDeleteAnnotation = vi.fn();
    render(<ReaderAnnotationsDrawer {...defaultProps} onDeleteAnnotation={onDeleteAnnotation} />);

    fireEvent.click(screen.getByTestId('annotation-delete-btn-ann-1'));

    const dialog = screen.getByTestId('delete-single-note-dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Delete Highlight?')).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: /Delete Highlight/i });
    fireEvent.click(confirmBtn);

    expect(onDeleteAnnotation).toHaveBeenCalledWith('ann-1');
  });

  it('cancels deletion when clicking cancel in modal', () => {
    const onDeleteAnnotation = vi.fn();
    render(<ReaderAnnotationsDrawer {...defaultProps} onDeleteAnnotation={onDeleteAnnotation} />);

    fireEvent.click(screen.getByTestId('annotation-delete-btn-ann-1'));

    expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    expect(screen.queryByTestId('delete-single-note-dialog')).not.toBeInTheDocument();
    expect(onDeleteAnnotation).not.toHaveBeenCalled();
  });

  it('translates vertical wheel scroll to horizontal scroll on color filter tags', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    const colorTabs = screen.getByTestId('annotations-color-tabs');
    expect(colorTabs).toBeInTheDocument();

    colorTabs.scrollLeft = 0;

    const wheelDownEvent = new WheelEvent('wheel', {
      deltaY: 100,
      deltaX: 0,
      cancelable: true,
      bubbles: true,
    });
    colorTabs.dispatchEvent(wheelDownEvent);

    expect(colorTabs.scrollLeft).toBe(100);
    expect(wheelDownEvent.defaultPrevented).toBe(true);

    const wheelUpEvent = new WheelEvent('wheel', {
      deltaY: -50,
      deltaX: 0,
      cancelable: true,
      bubbles: true,
    });
    colorTabs.dispatchEvent(wheelUpEvent);

    expect(colorTabs.scrollLeft).toBe(50);
    expect(wheelUpEvent.defaultPrevented).toBe(true);
  });

  it('allows click-and-drag grab-to-scroll on color filter tabs and suppresses accidental filter selection on drag', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    const colorTabs = screen.getByTestId('annotations-color-tabs');
    expect(colorTabs).toHaveClass('cursor-grab', 'select-none');

    colorTabs.scrollLeft = 0;
    const mintPill = screen.getByTestId('filter-color-mint');

    // 1. Mouse down on mint pill
    fireEvent.mouseDown(mintPill, { clientX: 200, button: 0 });

    // 2. Drag by 60px
    fireEvent.mouseMove(window, { clientX: 140 });
    expect(colorTabs.scrollLeft).toBe(60);

    // 3. Mouse up & click
    fireEvent.mouseUp(window, { clientX: 140 });
    fireEvent.click(mintPill);

    // Filter was NOT triggered by drag release: all items remain visible
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-2')).toBeInTheDocument();

    // 4. Normal stationary click on yellow pill filters immediately
    fireEvent.click(screen.getByTestId('filter-color-yellow'));
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-ann-2')).not.toBeInTheDocument();
  });

  it('renders a vertically scrollable list container with sticky non-compressible controls', () => {
    render(<ReaderAnnotationsDrawer {...defaultProps} />);

    const listContainer = screen.getByTestId('annotations-list-container');
    expect(listContainer).toBeInTheDocument();
    expect(listContainer.className).toContain('overflow-y-auto');
    expect(listContainer.className).toContain('min-h-0');
    expect(listContainer.className).toContain('flex-1');

    const colorTabs = screen.getByTestId('annotations-color-tabs');
    expect(colorTabs.className).toContain('shrink-0');

    const searchInput = screen.getByTestId('annotations-search-input');
    const searchContainer = searchInput.parentElement;
    expect(searchContainer?.className).toContain('shrink-0');
  });

  it('renders progressive-disclosure Symposium source filter and Spoiler Shield when fellowAnnotations exist', () => {
    const fellowAnnotations = [
      {
        id: 'fellow-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Early chapter fellow note',
        color: 'amber' as const,
        note: 'Fellow note in Sec 1',
        createdAt: '2026-10-15T10:00:00Z',
        updatedAt: '2026-10-15T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato of Athens',
      },
      {
        id: 'fellow-2',
        bookId: 1342,
        chapterIndex: 5,
        chapterPage: 1,
        selectedText: 'Future chapter spoiler note',
        color: 'amber' as const,
        note: 'Spoiler from Sec 6',
        createdAt: '2026-10-15T10:05:00Z',
        updatedAt: '2026-10-15T10:05:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato of Athens',
      },
    ];

    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        fellowAnnotations={fellowAnnotations}
        activeChapterIndex={2}
      />
    );

    expect(screen.getByTestId('drawer-symposium-filter-bar')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-source-fellows')).toHaveTextContent('Plato of Athens (1)');
    expect(screen.getByTestId('drawer-fellow-badge-fellow-1')).toHaveTextContent('Plato of Athens (@plato)');
    expect(screen.getByTestId('drawer-spoiler-shield-btn')).toHaveTextContent('Ch. 1–3');

    // Spoiler Shield is ON by default -> fellow-1 (chapter 0 <= 2) is shown, fellow-2 (chapter 5 > 2) is hidden
    expect(screen.getByTestId('annotation-item-fellow-1')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-fellow-2')).not.toBeInTheDocument();

    // Toggle Spoiler Shield OFF -> fellow-2 appears
    fireEvent.click(screen.getByTestId('drawer-spoiler-shield-btn'));
    expect(screen.getByTestId('annotation-item-fellow-2')).toBeInTheDocument();

    // Filter by Fellows only
    fireEvent.click(screen.getByTestId('drawer-source-fellows'));
    expect(screen.queryByTestId('annotation-item-ann-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-fellow-1')).toBeInTheDocument();
  });

  it('merges overlapping own and fellow annotations into a unified item with both badges and reflections in All mode', () => {
    const overlappingFellow = [
      {
        id: 'fellow-overlap-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged',
        color: 'rose' as const,
        note: 'Fellow thought on truth',
        createdAt: '2026-10-15T10:00:00Z',
        updatedAt: '2026-10-15T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
    ];

    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        fellowAnnotations={overlappingFellow}
        activeChapterIndex={0}
      />
    );

    // There should only be 2 total rendered cards (ann-1 paired with fellow-overlap-1, plus ann-2)
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-ann-2')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-fellow-overlap-1')).not.toBeInTheDocument();

    // Paired fellow badge and paired fellow reflection note inside ann-1 card
    expect(screen.getByTestId('drawer-fellow-badge-fellow-overlap-1')).toHaveTextContent('Plato (@plato)');
    expect(screen.getByTestId('drawer-paired-fellow-note-fellow-overlap-1')).toHaveTextContent('Fellow thought on truth');
    expect(screen.getByText('Famous opening quote')).toBeInTheDocument();
  });

  it('renders Save to My Notes and + Add My Note buttons on standalone fellow annotation and invokes onSaveFellowAnnotation', () => {
    const onSaveFellowAnnotationMock = vi.fn().mockResolvedValue(undefined);
    const standaloneFellow = [
      {
        id: 'fellow-standalone-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Unique fellow highlighted passage',
        color: 'mint' as const,
        note: 'Fellow commentary on passage',
        createdAt: '2026-10-15T10:00:00Z',
        updatedAt: '2026-10-15T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
    ];

    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        annotations={[]}
        fellowAnnotations={standaloneFellow}
        onSaveFellowAnnotation={onSaveFellowAnnotationMock}
        activeChapterIndex={0}
      />
    );

    const saveBtn = screen.getByTestId('drawer-save-fellow-note-btn-fellow-standalone-1');
    const replyBtn = screen.getByTestId('drawer-reply-fellow-note-btn-fellow-standalone-1');

    expect(saveBtn).toHaveTextContent('Save Highlight');
    expect(replyBtn).toHaveTextContent('+ Add Note');

    // 1-Click Save to My Notes
    fireEvent.click(saveBtn);
    expect(onSaveFellowAnnotationMock).toHaveBeenCalledWith(standaloneFellow[0]);

    // Click + Add My Note to open reply textarea
    fireEvent.click(replyBtn);
    expect(screen.getByTestId('drawer-reply-textarea-fellow-standalone-1')).toBeInTheDocument();
  });

  it('renders In My Notes badge and Edit My Note when fellow annotation matches existing personal annotation in Fellows tab', () => {
    const ownWithNote = [
      {
        id: 'own-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged',
        color: 'yellow' as const,
        note: 'My existing reflection',
        createdAt: '2026-10-15T09:00:00Z',
        updatedAt: '2026-10-15T09:00:00Z',
      },
    ];

    const fellowMatching = [
      {
        id: 'fellow-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged',
        color: 'amber' as const,
        note: 'Fellow thought',
        createdAt: '2026-10-15T10:00:00Z',
        updatedAt: '2026-10-15T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
    ];

    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        annotations={ownWithNote}
        fellowAnnotations={fellowMatching}
        onSaveFellowAnnotation={vi.fn()}
        marginaliaSourceFilter="fellows"
        activeChapterIndex={0}
      />
    );

    // Save to My Notes should NOT be rendered; In My Notes badge should be shown instead
    expect(screen.queryByTestId('drawer-save-fellow-note-btn-fellow-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('drawer-fellow-saved-badge-fellow-1')).toHaveTextContent('In My Notebook');

    // Because own note already exists, button says Edit Note
    const editBtn = screen.getByTestId('drawer-reply-fellow-note-btn-fellow-1');
    expect(editBtn).toHaveTextContent('Edit Note');

    // Clicking Edit My Note pre-fills textarea with existing personal reflection
    fireEvent.click(editBtn);
    const textarea = screen.getByTestId('drawer-reply-textarea-fellow-1') as HTMLTextAreaElement;
    expect(textarea.value).toBe('My existing reflection');
  });

  it('renders pinned bookmark card, filters exclusively via Bookmark pill, hides in Fellows tab, and supports jump & clear', () => {
    const onJumpToBookmark = vi.fn();
    const onClearBookmark = vi.fn();
    const onClose = vi.fn();
    const sampleBookmark = {
      chapterIndex: 1,
      chapterPage: 4,
      bookmarkRow: 5,
      bookmarkText: 'A pinned line in the silk margin.',
      chapterTitle: 'Chapter II',
    };

    const { rerender } = render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        onClose={onClose}
        pinnedBookmark={sampleBookmark}
        isViewingPinnedBookmarkPage={true}
        onJumpToBookmark={onJumpToBookmark}
        onClearBookmark={onClearBookmark}
      />
    );

    // Header keeps annotation count unchanged while bookmark card renders pinned first with proprietary leather-brown badge
    expect(screen.getByText(/Highlights & Notes \(2\)/)).toBeInTheDocument();
    expect(screen.getByTestId('filter-color-bookmark')).toHaveTextContent('Bookmark(1)');
    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-badge')).toHaveTextContent('Bookmark');
    expect(screen.getByTestId('drawer-bookmark-badge')).toHaveClass('bg-primary-100', 'text-primary-900');
    expect(screen.getByTestId('drawer-bookmark-active-badge')).toHaveTextContent('On this page');
    expect(screen.getByText(/Sec 2 · Page 4 · Line 6/)).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-quote-text')).toHaveTextContent(
      'A pinned line in the silk margin.'
    );

    // Bookmark filter isolates only the bookmark card without triggering empty state
    fireEvent.click(screen.getByTestId('filter-color-bookmark'));
    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-ann-1')).toBeNull();
    expect(screen.queryByTestId('annotation-item-ann-2')).toBeNull();
    expect(screen.queryByTestId('annotations-empty-state')).toBeNull();

    // Selecting Yellow hides the bookmark card and reveals matching highlights
    fireEvent.click(screen.getByTestId('filter-color-yellow'));
    expect(screen.queryByTestId('drawer-bookmark-item')).toBeNull();
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();

    // Returning to Bookmark filter then clicking Jump triggers onJumpToBookmark & closes drawer
    fireEvent.click(screen.getByTestId('filter-color-bookmark'));
    fireEvent.click(screen.getByTestId('drawer-bookmark-jump-btn'));
    expect(onJumpToBookmark).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking quote text also triggers jump
    fireEvent.click(screen.getByTestId('drawer-bookmark-quote-text'));
    expect(onJumpToBookmark).toHaveBeenCalledTimes(2);

    // Clicking Clear opens confirmation modal first; canceling keeps bookmark intact; confirming invokes onClearBookmark
    fireEvent.click(screen.getByTestId('drawer-bookmark-clear-btn'));
    expect(screen.getByText('Remove Silk Bookmark?')).toBeInTheDocument();
    expect(screen.getByTestId('delete-single-note-dialog')).toHaveTextContent(
      'Sec 2 · Page 4 · Line 6'
    );
    expect(onClearBookmark).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('delete-single-note-dialog')).toBeNull();
    expect(onClearBookmark).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('drawer-bookmark-clear-btn'));
    fireEvent.click(screen.getByTestId('confirm-clear-bookmark-btn'));
    expect(onClearBookmark).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('delete-single-note-dialog')).toBeNull();

    // Search filters bookmark cleanly
    fireEvent.click(screen.getByTestId('filter-color-all'));
    const searchInput = screen.getByTestId('annotations-search-input');
    fireEvent.change(searchInput, { target: { value: 'silk margin' } });
    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-ann-1')).toBeNull();
    fireEvent.change(searchInput, { target: { value: '' } });

    // Symposium Fellows tab hides both bookmark card & bookmark filter pill and falls back to highlights
    rerender(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        hasActiveSymposium={true}
        marginaliaSourceFilter="fellows"
        pinnedBookmark={sampleBookmark}
        onJumpToBookmark={onJumpToBookmark}
        onClearBookmark={onClearBookmark}
      />
    );
    expect(screen.queryByTestId('filter-color-bookmark')).toBeNull();
    expect(screen.queryByTestId('drawer-bookmark-item')).toBeNull();

    // Clearing pinnedBookmark resets any active bookmark filter seamlessly back to highlights
    rerender(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        pinnedBookmark={null}
        onJumpToBookmark={onJumpToBookmark}
        onClearBookmark={onClearBookmark}
      />
    );
    expect(screen.queryByTestId('filter-color-bookmark')).toBeNull();
    expect(screen.getByTestId('annotation-item-ann-1')).toBeInTheDocument();
  });

  it('renders bookmark chapter fallback and suppresses empty state when annotations list is empty', () => {
    render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        annotations={[]}
        pinnedBookmark={{
          chapterIndex: 2,
          chapterPage: 1,
          bookmarkRow: 0,
          chapterTitle: 'Chapter III: The Letter',
        }}
        isViewingPinnedBookmarkPage={false}
        onJumpToBookmark={vi.fn()}
      />
    );

    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.queryByTestId('drawer-bookmark-active-badge')).toBeNull();
    expect(screen.getByTestId('drawer-bookmark-chapter-fallback')).toHaveTextContent(
      'Pinned in Chapter III: The Letter'
    );
    expect(screen.queryByTestId('annotations-empty-state')).toBeNull();
  });

  it('enforces page-level Spoiler Shield progression with furthest-page high-water retention without requiring a bookmark', () => {
    const fellowNotes = [
      {
        id: 'fellow-ch1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 5,
        selectedText: 'Prior chapter insight',
        color: 'amber' as const,
        note: 'From chapter 1',
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
      {
        id: 'fellow-ch2-p3',
        bookId: 1342,
        chapterIndex: 1,
        chapterPage: 3,
        selectedText: 'Same chapter page 3 insight',
        color: 'amber' as const,
        note: 'Unlocked by high-water page 3',
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
      {
        id: 'fellow-ch2-p4',
        bookId: 1342,
        chapterIndex: 1,
        chapterPage: 4,
        selectedText: 'Ahead on same chapter page 4',
        color: 'amber' as const,
        note: 'Page 4 spoiler',
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        isFellow: true as const,
        fellowUsername: 'plato',
        fellowDisplayName: 'Plato',
      },
    ];

    const { rerender } = render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        activeChapterIndex={1}
        activeChapterPage={2}
        furthestChapterIndex={1}
        furthestChapterPage={3}
        spoilerShieldEnabled={true}
        fellowAnnotations={fellowNotes}
      />
    );

    expect(screen.getByTestId('drawer-spoiler-shield-btn')).toHaveTextContent('Ch. 1–2 · p.3');
    expect(screen.getByTestId('annotation-item-fellow-ch1')).toBeInTheDocument();
    expect(screen.getByTestId('annotation-item-fellow-ch2-p3')).toBeInTheDocument();
    expect(screen.queryByTestId('annotation-item-fellow-ch2-p4')).not.toBeInTheDocument();

    // Flipping forward to Page 4 unlocks fellow-ch2-p4 immediately
    rerender(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        activeChapterIndex={1}
        activeChapterPage={4}
        furthestChapterIndex={1}
        furthestChapterPage={4}
        spoilerShieldEnabled={true}
        fellowAnnotations={fellowNotes}
      />
    );
    expect(screen.getByTestId('drawer-spoiler-shield-btn')).toHaveTextContent('Ch. 1–2 · p.4');
    expect(screen.getByTestId('annotation-item-fellow-ch2-p4')).toBeInTheDocument();
  });

  it('Batch D (F-09.4): renders manual companion refresh button when callback is supplied and honors loading state', () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        hasActiveSymposium={true}
        onRefreshFellowAnnotations={onRefresh}
        isRefreshingFellowAnnotations={false}
      />
    );

    const refreshBtn = screen.getByTestId('drawer-refresh-fellows-btn');
    expect(refreshBtn).toBeEnabled();
    fireEvent.click(refreshBtn);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <ReaderAnnotationsDrawer
        {...defaultProps}
        hasActiveSymposium={true}
        onRefreshFellowAnnotations={onRefresh}
        isRefreshingFellowAnnotations={true}
      />
    );
    expect(screen.getByTestId('drawer-refresh-fellows-btn')).toBeDisabled();
  });
});

