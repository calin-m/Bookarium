import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { BookshelfHeaderBar } from './BookshelfHeaderBar';

const shelves: Bookshelf[] = [
  { id: 'gen', user_id: 'u1', name: 'General', is_default: true, is_public: true, created_at: '2026-01-01', updated_at: '2026-01-01' },
  { id: 'priv', user_id: 'u1', name: 'Quiet Reads', is_default: false, is_public: false, created_at: '2026-01-02', updated_at: '2026-01-02' },
];
const items: BookshelfItem[] = [
  { bookshelf_id: 'priv', user_id: 'u1', book_id: 1342, created_at: '2026-01-02' },
];

describe('BookshelfHeaderBar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders guest General pill, Downloaded pill, and all-restricted status badge', () => {
    const onSelectShelf = vi.fn();

    render(
      <BookshelfHeaderBar
        user={null}
        cloudBookshelves={[]}
        cloudBookshelfItems={[]}
        favoritesShelfId="__favorites__"
        favoritesCount={4}
        downloadedShelfId="__downloaded__"
        downloadedCount={3}
        totalBooksCount={12}
        booksCount={5}
        isViewingFavorites={false}
        isViewingDownloaded={false}
        effectiveShelfBooksCount={2}
        hasOnlyRestrictedBooks={true}
        country="US"
        onSelectShelf={onSelectShelf}
        onOpenCreateShelf={vi.fn()}
        onStartEditShelf={vi.fn()}
        onStartDeleteShelf={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'General' })).toHaveTextContent('General(12)');
    expect(screen.getByRole('button', { name: 'General' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('favorites-shelf-pill')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('all-restricted-offline-notice')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'General' }));
    expect(onSelectShelf).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
    expect(onSelectShelf).toHaveBeenCalledWith('__favorites__');

    fireEvent.click(screen.getByTestId('downloaded-shelf-pill'));
    expect(onSelectShelf).toHaveBeenCalledWith('__downloaded__');
  });

  it('renders authenticated custom shelves, private indicator, New Shelf button, and rename/delete controls', () => {
    const onSelectShelf = vi.fn();
    const onOpenCreateShelf = vi.fn();
    const onStartEditShelf = vi.fn();
    const onStartDeleteShelf = vi.fn();

    render(
      <BookshelfHeaderBar
        user={{ id: 'u1' } as unknown as User}
        cloudBookshelves={shelves}
        cloudBookshelfItems={items}
        activeBookshelfId="priv"
        favoritesShelfId="__favorites__"
        favoritesCount={0}
        downloadedShelfId="__downloaded__"
        downloadedCount={2}
        booksCount={4}
        activeShelf={shelves[1]}
        isViewingFavorites={false}
        isViewingDownloaded={false}
        effectiveShelfBooksCount={1}
        hasOnlyRestrictedBooks={false}
        country="US"
        onSelectShelf={onSelectShelf}
        onOpenCreateShelf={onOpenCreateShelf}
        onStartEditShelf={onStartEditShelf}
        onStartDeleteShelf={onStartDeleteShelf}
      />
    );

    expect(screen.getByTestId('private-shelf-badge')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Create New Shelf' }));
    expect(onOpenCreateShelf).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Rename Quiet Reads' }));
    expect(onStartEditShelf).toHaveBeenCalledWith(shelves[1]);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Quiet Reads' }));
    expect(onStartDeleteShelf).toHaveBeenCalledWith('priv');

    fireEvent.click(screen.getByRole('button', { name: /General/i }));
    expect(onSelectShelf).toHaveBeenCalledWith('gen');
  });
});
