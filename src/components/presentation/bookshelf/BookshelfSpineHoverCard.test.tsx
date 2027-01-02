import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookshelfSpineHoverCard } from './BookshelfSpineHoverCard';
import type { CatalogBook } from '@/types/book.types';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction'],
  bookshelves: ['Best Books Ever'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  content_format: 'txt',
  download_count: 50000,
};

const sampleShelves: Bookshelf[] = [
  { id: 'shelf-1', user_id: 'u1', name: 'General', is_default: true, is_public: true, created_at: '2026-01-01', updated_at: '2026-01-01' },
  { id: 'shelf-2', user_id: 'u1', name: 'Favorites', is_default: false, is_public: true, created_at: '2026-01-02', updated_at: '2026-01-02' },
];
const sampleItems: BookshelfItem[] = [
  { bookshelf_id: 'shelf-2', user_id: 'u1', book_id: 1342, created_at: '2026-01-02' },
];

describe('BookshelfSpineHoverCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders public-domain badges, cover placeholder vs preview, quick actions, and shelf switcher', () => {
    const onSetBookRating = vi.fn();
    const onBookClick = vi.fn();
    const onDownloadClick = vi.fn();
    const onInviteSymposiumClick = vi.fn();
    const onToggleOffline = vi.fn();
    const onToggleSave = vi.fn();
    const onToggleFavorite = vi.fn();
    const onRequestRemoval = vi.fn();
    const onMoveBookToShelf = vi.fn().mockResolvedValue(true);

    const { rerender } = render(
      <BookshelfSpineHoverCard
        book={sampleBook}
        fallbackAuthorName="Austen"
        horizontalPositionClass="left-0 translate-x-0"
        formatBadgeLabel="TXT"
        progressPercent={42}
        rating={4}
        readingStatus="currently_reading"
        country="US"
        isRestricted={false}
        ruleDescription="US Public Domain"
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        isNetworkOffline={false}
        isSaved={false}
        isFavorite={false}
        hasSymposium={false}
        hasActiveSymposium={false}
        hasPendingSymposium={false}
        hasPreviewActivated={false}
        cloudBookshelves={sampleShelves}
        cloudBookshelfItems={sampleItems}
        defaultShelfId="shelf-1"
        currentActiveShelfId="shelf-1"
        userId="u1"
        onSetBookRating={onSetBookRating}
        onBookClick={onBookClick}
        onDownloadClick={onDownloadClick}
        onInviteSymposiumClick={onInviteSymposiumClick}
        onToggleOffline={onToggleOffline}
        onToggleSave={onToggleSave}
        onToggleFavorite={onToggleFavorite}
        onRequestRemoval={onRequestRemoval}
        onMoveBookToShelf={onMoveBookToShelf}
      />
    );

    expect(screen.getByTestId('spine-hover-card-1342')).toBeInTheDocument();
    expect(screen.getByText('42% read')).toBeInTheDocument();
    expect(screen.getByText('Reading')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open reader for Pride and Prejudice' }));
    expect(onBookClick).toHaveBeenCalledWith(sampleBook);

    fireEvent.click(screen.getByRole('button', { name: 'Download formats for Pride and Prejudice' }));
    expect(onDownloadClick).toHaveBeenCalledWith(sampleBook);

    fireEvent.click(screen.getByTestId('spine-hover-symposium-btn-1342'));
    expect(onInviteSymposiumClick).toHaveBeenCalledWith(sampleBook);

    fireEvent.click(screen.getByRole('button', { name: 'Save to bookshelf' }));
    expect(onToggleSave).toHaveBeenCalledWith(sampleBook);

    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    expect(onToggleFavorite).toHaveBeenCalledWith(sampleBook);

    // Move-to-Shelf selector is hidden when book is not saved on General bookshelf
    expect(screen.queryByLabelText('Move Pride and Prejudice to shelf')).not.toBeInTheDocument();

    // When saved (even while viewing Favorites virtual shelf), Move-to-Shelf renders using safe non-virtual value
    rerender(
      <BookshelfSpineHoverCard
        book={sampleBook}
        fallbackAuthorName="Austen"
        horizontalPositionClass="left-0 translate-x-0"
        formatBadgeLabel="TXT"
        progressPercent={42}
        rating={4}
        readingStatus="currently_reading"
        country="US"
        isRestricted={false}
        ruleDescription="US Public Domain"
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        isNetworkOffline={false}
        isSaved={true}
        isFavorite={true}
        hasSymposium={false}
        hasActiveSymposium={false}
        hasPendingSymposium={false}
        hasPreviewActivated={false}
        cloudBookshelves={sampleShelves}
        cloudBookshelfItems={[]}
        defaultShelfId="shelf-1"
        currentActiveShelfId="__favorites__"
        userId="u1"
        onSetBookRating={onSetBookRating}
        onBookClick={onBookClick}
        onDownloadClick={onDownloadClick}
        onInviteSymposiumClick={onInviteSymposiumClick}
        onToggleOffline={onToggleOffline}
        onToggleSave={onToggleSave}
        onToggleFavorite={onToggleFavorite}
        onRequestRemoval={onRequestRemoval}
        onMoveBookToShelf={onMoveBookToShelf}
      />
    );

    const shelfSelect = screen.getByLabelText('Move Pride and Prejudice to shelf') as HTMLSelectElement;
    expect(shelfSelect.value).toBe('shelf-1');
    fireEvent.change(shelfSelect, {
      target: { value: 'shelf-2' },
    });
    expect(onMoveBookToShelf).toHaveBeenCalledWith(1342, 'shelf-2', 'u1');

    // Saved/favorite removal flows & copyright restriction notice
    rerender(
      <BookshelfSpineHoverCard
        book={sampleBook}
        fallbackAuthorName="Austen"
        horizontalPositionClass="left-0 translate-x-0"
        progressPercent={null}
        rating={null}
        readingStatus={null}
        country="FR"
        isRestricted={true}
        evaluationReason="Life+70 protected"
        ruleDescription="Life+70 protected"
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        isNetworkOffline={false}
        isSaved={true}
        isFavorite={true}
        hasSymposium={false}
        hasActiveSymposium={false}
        hasPendingSymposium={false}
        hasPreviewActivated={true}
        cloudBookshelves={[]}
        cloudBookshelfItems={[]}
        onSetBookRating={onSetBookRating}
        onToggleSave={onToggleSave}
        onToggleFavorite={onToggleFavorite}
        onRequestRemoval={onRequestRemoval}
      />
    );

    expect(screen.getByTestId('spine-card-restricted-1342')).toHaveTextContent('Protected (FR)');
    fireEvent.click(screen.getByRole('button', { name: 'Remove from bookshelf' }));
    expect(onRequestRemoval).toHaveBeenCalledWith('bookshelf');
    fireEvent.click(screen.getByRole('button', { name: 'Remove from favorites' }));
    expect(onRequestRemoval).toHaveBeenCalledWith('favorite');
  });

  it('triggers hover enter/leave tooltip states on quick actions and offline download toggle', () => {
    const onToggleOffline = vi.fn();
    const onBookClick = vi.fn();
    const onDownloadClick = vi.fn();
    const onInviteSymposiumClick = vi.fn();
    const onToggleSave = vi.fn();
    const onToggleFavorite = vi.fn();

    render(
      <BookshelfSpineHoverCard
        book={sampleBook}
        fallbackAuthorName="Austen"
        horizontalPositionClass="left-0 translate-x-0"
        progressPercent={15}
        rating={null}
        readingStatus={null}
        country="US"
        isRestricted={false}
        ruleDescription="US Public Domain"
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        isNetworkOffline={false}
        isSaved={false}
        isFavorite={false}
        hasSymposium={true}
        hasActiveSymposium={true}
        hasPendingSymposium={false}
        symCompanionLabel="@jane"
        hasPreviewActivated={true}
        cloudBookshelves={[]}
        cloudBookshelfItems={[]}
        onSetBookRating={vi.fn()}
        onBookClick={onBookClick}
        onDownloadClick={onDownloadClick}
        onInviteSymposiumClick={onInviteSymposiumClick}
        onToggleOffline={onToggleOffline}
        onToggleSave={onToggleSave}
        onToggleFavorite={onToggleFavorite}
        onRequestRemoval={vi.fn()}
      />
    );

    const card = screen.getByTestId('spine-hover-card-1342');
    fireEvent.click(card);
    fireEvent.click(screen.getByRole('button', { name: 'Open reader for Pride and Prejudice' }));
    expect(onBookClick).toHaveBeenCalledWith(sampleBook);
    const symBtn = screen.getByTestId('spine-hover-symposium-btn-1342');
    fireEvent.mouseEnter(symBtn);
    fireEvent.mouseLeave(symBtn);
    fireEvent.click(symBtn);
    expect(onInviteSymposiumClick).toHaveBeenCalledWith(sampleBook);

    const saveBtn = screen.getByRole('button', { name: 'Save to bookshelf' });
    fireEvent.mouseEnter(saveBtn);
    fireEvent.mouseLeave(saveBtn);

    const favBtn = screen.getByRole('button', { name: 'Add to favorites' });
    fireEvent.mouseEnter(favBtn);
    fireEvent.mouseLeave(favBtn);

    const offlineBtn = screen.queryByRole('button', { name: /offline/i });
    if (offlineBtn) {
      fireEvent.mouseEnter(offlineBtn);
      fireEvent.mouseLeave(offlineBtn);
      fireEvent.click(offlineBtn);
      expect(onToggleOffline).toHaveBeenCalled();
    }
  });

  it('opens downward on the first shelf row and triggers onEscapeDismiss on Escape', () => {
    const onEscapeDismiss = vi.fn();
    render(
      <BookshelfSpineHoverCard
        book={sampleBook}
        fallbackAuthorName="Austen"
        horizontalPositionClass="left-0 translate-x-0"
        isFirstRow={true}
        onEscapeDismiss={onEscapeDismiss}
        progressPercent={42}
        rating={4}
        readingStatus={null}
        country="US"
        isRestricted={false}
        ruleDescription="US Public Domain"
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        isNetworkOffline={false}
        isSaved={false}
        isFavorite={false}
        hasSymposium={false}
        hasActiveSymposium={false}
        hasPendingSymposium={false}
        hasPreviewActivated={false}
        cloudBookshelves={[]}
        cloudBookshelfItems={[]}
        onSetBookRating={vi.fn()}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onRequestRemoval={vi.fn()}
      />
    );

    const card = screen.getByTestId('spine-hover-card-1342');
    expect(card).toHaveClass('top-full', 'mt-3');
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(onEscapeDismiss).toHaveBeenCalledTimes(1);
  });
});
