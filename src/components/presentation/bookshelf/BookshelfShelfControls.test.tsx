import React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookshelfShelfControls } from './BookshelfShelfControls';
import { DOWNLOADED_SHELF_ID, FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { mockBooks } from '@/mocks/handlers';

describe('BookshelfShelfControls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.getState().clearBookshelf();
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
  });

  it('renders guest General count, always-visible Favorites pill, conditional Downloaded pill in exact order, and omits Guest Mode', () => {
    useBookshelfStore.setState({
      savedBooks: mockBooks.slice(0, 2),
      cloudBookshelves: [],
      activeBookshelfId: null,
    });

    render(
      <BookshelfShelfControls
        books={mockBooks.slice(0, 2)}
        totalBooksCount={12}
        favoritesCount={0}
        downloadedCount={3}
      />
    );

    expect(screen.queryByText('Guest Mode')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sign In$/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'General' })).toHaveTextContent('General(12)');

    const strip = screen.getByTestId('bookshelf-shelves-strip');
    const pills = within(strip).getAllByRole('button');
    expect(pills.map((btn) => btn.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'General(12)',
      'Favorites(0)',
      'Downloaded(3)',
    ]);

    fireEvent.click(screen.getByTestId('favorites-shelf-pill'));
    expect(useBookshelfStore.getState().activeBookshelfId).toBe(FAVORITES_SHELF_ID);

    fireEvent.click(screen.getByTestId('downloaded-shelf-pill'));
    expect(useBookshelfStore.getState().activeBookshelfId).toBe(DOWNLOADED_SHELF_ID);

    fireEvent.click(screen.getByRole('button', { name: 'General' }));
    expect(useBookshelfStore.getState().activeBookshelfId).toBeNull();
  });

  it('omits Downloaded pill when downloadedCount is 0 while keeping Favorites pill visible', () => {
    render(
      <BookshelfShelfControls
        books={[]}
        totalBooksCount={0}
        favoritesCount={2}
        downloadedCount={0}
      />
    );

    const favPill = screen.getByTestId('favorites-shelf-pill');
    expect(favPill).toHaveTextContent('Favorites(2)');
    expect(screen.queryByTestId('downloaded-shelf-pill')).toBeNull();
  });

  it('renders signed-in custom shelves, private badge, Favorites pill without edit/delete controls, and handles CRUD modals', async () => {
    const createMock = vi.fn().mockResolvedValue({ id: 'shelf-new', name: 'Poetry', is_public: true });
    const updateMock = vi.fn().mockResolvedValue(true);
    const deleteMock = vi.fn().mockResolvedValue(true);
    const onModalOpenChange = vi.fn();

    useAuthStore.setState({ user: { id: 'user-1', email: 'scholar@example.com' } as never });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, is_public: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, is_public: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: FAVORITES_SHELF_ID,
      createCloudBookshelf: createMock,
      updateCloudBookshelf: updateMock,
      deleteCloudBookshelf: deleteMock,
    });

    render(
      <BookshelfShelfControls
        books={mockBooks.slice(0, 1)}
        totalBooksCount={4}
        favoritesCount={1}
        downloadedCount={1}
        onModalOpenChange={onModalOpenChange}
      />
    );

    expect(screen.getByTestId('private-shelf-badge')).toBeInTheDocument();
    // Viewing Favorites virtual shelf never exposes Rename/Delete buttons
    expect(screen.queryByLabelText(/Rename/i)).toBeNull();
    expect(screen.queryByLabelText(/Delete/i)).toBeNull();

    // Switch to custom shelf and rename it
    fireEvent.click(screen.getByRole('button', { name: /Philosophy/i }));
    expect(useBookshelfStore.getState().activeBookshelfId).toBe('shelf-2');

    const renameBtn = screen.getByLabelText('Rename Philosophy');
    fireEvent.click(renameBtn);
    expect(onModalOpenChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Rename Bookshelf')).not.toBeInTheDocument();

    fireEvent.click(renameBtn);
    fireEvent.change(screen.getByPlaceholderText('Shelf Name'), {
      target: { value: 'Greek Philosophy' },
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Save'));
    });
    expect(updateMock).toHaveBeenCalledWith('shelf-2', 'Greek Philosophy', 'user-1', false);

    // Delete custom shelf
    fireEvent.click(screen.getByLabelText('Delete Philosophy'));
    expect(screen.getByText('Delete Bookshelf')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Shelf' }));
    });
    expect(deleteMock).toHaveBeenCalledWith('shelf-2', 'user-1');

    // Open create modal, close to reset, then reopen and submit
    fireEvent.click(screen.getByRole('button', { name: 'Create New Shelf' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Philosophy & Logic'), {
      target: { value: 'Draft Name' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: 'Create New Shelf' }));
    const resetInput = screen.getByPlaceholderText('e.g. Philosophy & Logic') as HTMLInputElement;
    expect(resetInput.value).toBe('');
    fireEvent.change(resetInput, { target: { value: 'Poetry' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Create Shelf'));
    });
    expect(createMock).toHaveBeenCalledWith('Poetry', 'user-1', true);
    expect(useBookshelfStore.getState().activeBookshelfId).toBe('shelf-new');
  });

  it('displays All Restricted status badge when every book on shelf is copyright-protected in visitor country', () => {
    useJurisdictionStore.setState({ country: 'RO' });
    const restrictedBook = {
      ...mockBooks[0],
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
    };

    render(
      <BookshelfShelfControls
        books={[restrictedBook]}
        totalBooksCount={1}
        favoritesCount={0}
        downloadedCount={0}
      />
    );

    const notice = screen.getByTestId('all-restricted-offline-notice');
    expect(within(notice).getByText('All Restricted in RO')).toBeInTheDocument();
  });
});
