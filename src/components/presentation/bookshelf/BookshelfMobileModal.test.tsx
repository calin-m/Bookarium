import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { BookshelfMobileModal } from './BookshelfMobileModal';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { CatalogBook } from '@/mocks/handlers';

const mockBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane (1775-1817)', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
};

describe('BookshelfMobileModal Component', () => {
  it('returns null when selectedMobileBook is null', () => {
    const { container } = render(
      <BookshelfMobileModal
        selectedMobileBook={null}
        isClosingMobileSheet={false}
        onClose={vi.fn()}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('renders modal with formatted author names and triggers actions', () => {
    const handleClose = vi.fn();
    const handleBookClick = vi.fn();
    const handleDownload = vi.fn();
    const handleSave = vi.fn();
    const handleFavorite = vi.fn();

    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        isClosingMobileSheet={false}
        onClose={handleClose}
        readingProgress={25}
        isSaved={false}
        isFavorite={false}
        onToggleSave={handleSave}
        onToggleFavorite={handleFavorite}
        onBookClick={handleBookClick}
        onDownloadClick={handleDownload}
      />
    );

    const titleEl = screen.getByRole('heading', { name: 'Pride and Prejudice' });
    expect(titleEl).toHaveClass('line-clamp-4');
    const titleLink = screen.getByRole('link', { name: 'Pride and Prejudice' });
    expect(titleLink).toHaveAttribute('href', '/compendium?book=1342');
    const authorEl = screen.getByRole('link', { name: 'Jane Austen' });
    expect(authorEl).toBeInTheDocument();
    expect(authorEl).toHaveAttribute('href', '/compendium?author=Austen%2C%20Jane%20(1775-1817)');
    expect(authorEl.parentElement).toHaveClass('line-clamp-2');
    const copyMeta = screen.getByTestId(`mobile-modal-copy-meta-${mockBook.id}`);
    expect(copyMeta).toHaveAttribute('data-tooltip', 'Pride and Prejudice — by Jane Austen');
    expect(screen.getByText(/25% read/i)).toBeInTheDocument();

    const readBtn = screen.getByRole('button', { name: `Read ${mockBook.title}` });
    fireEvent.click(readBtn);
    expect(handleBookClick).toHaveBeenCalledWith(mockBook);
    expect(handleClose).toHaveBeenCalledTimes(1);

    const downloadBtn = screen.getByLabelText('Download Pride and Prejudice');
    fireEvent.click(downloadBtn);
    expect(handleDownload).toHaveBeenCalledWith(mockBook);

    const saveBtn = screen.getByLabelText('Save to bookshelf');
    fireEvent.click(saveBtn);
    expect(handleSave).toHaveBeenCalledWith(mockBook);

    const likeBtn = screen.getByLabelText('Add to favorites');
    fireEvent.click(likeBtn);
    expect(handleFavorite).toHaveBeenCalledWith(mockBook);
  });

  it('renders offline indicator and fires onToggleOffline', () => {
    const handleToggleOffline = vi.fn();
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        isClosingMobileSheet={false}
        onClose={vi.fn()}
        isSaved={false}
        isFavorite={false}
        isOffline={true}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onToggleOffline={handleToggleOffline}
      />
    );

    expect(screen.getByText('Downloaded')).toBeInTheDocument();
    const offlineBtn = screen.getByLabelText('Remove offline copy');
    fireEvent.click(offlineBtn);
    expect(handleToggleOffline).toHaveBeenCalledWith(mockBook);
  });

  it('renders rating and reading status controls and handles interactions', () => {
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        isClosingMobileSheet={false}
        onClose={vi.fn()}
        isSaved={true}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
      />
    );

    expect(screen.getByText('My Rating')).toBeInTheDocument();
    expect(screen.getByText('Reading Status')).toBeInTheDocument();

    const star4 = screen.getByRole('radio', { name: 'Rate 4 of 5 stars' });
    fireEvent.click(star4);
    expect(useBookshelfStore.getState().bookRatings[mockBook.id]).toBe(4);
    expect(screen.getByRole('radio', { name: 'Rate 4 of 5 stars' })).toHaveAttribute('aria-checked', 'true');

    const finishedBtn = screen.getByRole('radio', { name: 'Finished' });
    fireEvent.click(finishedBtn);
    expect(useBookshelfStore.getState().bookStatuses[mockBook.id]).toBe('finished');
    expect(screen.getByRole('radio', { name: 'Finished' })).toHaveAttribute('aria-checked', 'true');
  });

  it('calls onClose when clicking the backdrop or pressing Escape', () => {
    const handleClose = vi.fn();
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={handleClose}
      />
    );

    const backdrop = screen.getByTestId('mobile-sheet-backdrop');
    expect(backdrop).toHaveClass('bg-transparent');
    fireEvent.click(backdrop);
    expect(handleClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(2);
  });

  it('hides personal curation section when activeView is catalog', () => {
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        activeView="catalog"
      />
    );

    expect(screen.queryByTestId('mobile-curation-section')).not.toBeInTheDocument();
    expect(screen.queryByText('My Rating')).not.toBeInTheDocument();
  });

  it('shows personal curation section when activeView is bookshelf', () => {
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        activeView="bookshelf"
      />
    );

    expect(screen.getByTestId('mobile-curation-section')).toBeInTheDocument();
    expect(screen.getByText('My Rating')).toBeInTheDocument();
  });

  it('renders regional copyright notice banner and disables read and offline actions for restricted books', async () => {
    const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
    act(() => {
      useJurisdictionStore.setState({ country: 'RO' });
    });

    const restrictedBook: CatalogBook = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha (1890-1976)', birth_year: 1890, death_year: 1976 }],
      translators: [],
      subjects: ['Detective and mystery stories'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 25000,
    };

    render(
      <BookshelfMobileModal
        selectedMobileBook={restrictedBook}
        onClose={vi.fn()}
      />
    );

    // Header badge shows Protected (RO)
    expect(screen.getByTestId('mobile-restricted-badge-863')).toBeInTheDocument();
    expect(screen.getByText('Protected (RO)')).toBeInTheDocument();

    // Regional copyright notice banner is displayed
    const notice = screen.getByTestId('mobile-restricted-notice');
    expect(notice).toBeInTheDocument();
    expect(notice).toHaveTextContent(/restricted in ro/i);

    // Read button is disabled
    const readBtn = screen.getByRole('button', { name: `${restrictedBook.title} is restricted in RO` });
    expect(readBtn).toBeDisabled();

    // Offline button is disabled
    const offlineBtn = screen.getByRole('button', { name: `Offline storage unavailable for ${restrictedBook.title}` });
    expect(offlineBtn).toBeDisabled();

    act(() => {
      useJurisdictionStore.setState({ country: 'US' });
    });
  });

  it('disables offline toggle and shows loading state when isDownloadingOffline is true', () => {
    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        isOffline={false}
        isDownloadingOffline={true}
        onToggleOffline={vi.fn()}
      />
    );

    const downloadingBtn = screen.getByRole('button', { name: 'Downloading for offline reading' });
    expect(downloadingBtn).toBeDisabled();
  });

  it('disables Read Volume and Save for offline reading when network is offline and book is not cached, but keeps them enabled when cached', async () => {
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    const { rerender } = render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        isOffline={false}
        onToggleOffline={vi.fn()}
      />
    );

    const offlineReadBtn = screen.getByRole('button', { name: `Read ${mockBook.title} (Unavailable offline)` });
    expect(offlineReadBtn).toBeDisabled();
    expect(offlineReadBtn).toHaveTextContent('Offline');

    const saveOfflineBtn = screen.getByRole('button', { name: 'Save for offline reading' });
    expect(saveOfflineBtn).toBeDisabled();

    const downloadBtn = screen.getByRole('button', { name: `Download ${mockBook.title}` });
    expect(downloadBtn).toBeDisabled();

    expect(screen.getByTestId(`mobile-offline-unavailable-badge-${mockBook.id}`)).toHaveTextContent('Not Downloaded');
    expect(screen.getByTestId('mobile-offline-unavailable-notice')).toHaveTextContent('Unavailable Offline');

    rerender(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        isOffline={true}
        onToggleOffline={vi.fn()}
      />
    );

    const activeReadBtn = screen.getByRole('button', { name: `Read ${mockBook.title}` });
    expect(activeReadBtn).not.toBeDisabled();

    const removeOfflineBtn = screen.getByRole('button', { name: 'Remove offline copy' });
    expect(removeOfflineBtn).not.toBeDisabled();

    const activeDownloadBtn = screen.getByRole('button', { name: `Download ${mockBook.title}` });
    expect(activeDownloadBtn).not.toBeDisabled();
    expect(screen.queryByTestId('mobile-offline-unavailable-notice')).not.toBeInTheDocument();

    networkSpy.mockRestore();
  });

  it('opens confirmation modals when removing from bookshelf or favorites and supports cancel and confirm', () => {
    const handleToggleSave = vi.fn();
    const handleToggleFavorite = vi.fn();
    const handleClose = vi.fn();

    render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={handleClose}
        isSaved={true}
        isFavorite={true}
        onToggleSave={handleToggleSave}
        onToggleFavorite={handleToggleFavorite}
      />
    );

    const removeShelfBtn = screen.getByRole('button', { name: 'Remove from bookshelf' });
    fireEvent.click(removeShelfBtn);
    expect(handleToggleSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('remove-bookshelf-dialog')).toBeInTheDocument();

    // Cancel keeps modal closed and does not call handleToggleSave
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(handleToggleSave).not.toHaveBeenCalled();

    // Reopen and confirm bookshelf removal
    fireEvent.click(removeShelfBtn);
    fireEvent.click(screen.getByRole('button', { name: /Remove from Shelf/i }));
    expect(handleToggleSave).toHaveBeenCalledWith(mockBook);

    // Favorite removal confirmation
    const removeFavBtn = screen.getByRole('button', { name: 'Remove from favorites' });
    fireEvent.click(removeFavBtn);
    expect(handleToggleFavorite).not.toHaveBeenCalled();
    expect(screen.getByTestId('remove-favorite-dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Remove Favorite/i }));
    expect(handleToggleFavorite).toHaveBeenCalledWith(mockBook);
  });

  it('clears pending removal when switching to a different selected book ID', () => {
    const secondBook: CatalogBook = { ...mockBook, id: 1343, title: 'Emma' };
    const { rerender } = render(
      <BookshelfMobileModal
        selectedMobileBook={mockBook}
        onClose={vi.fn()}
        isSaved={true}
        onToggleSave={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove from bookshelf' }));
    expect(screen.getByTestId('remove-bookshelf-dialog')).toBeInTheDocument();

    rerender(
      <BookshelfMobileModal
        selectedMobileBook={{ ...mockBook }}
        onClose={vi.fn()}
        isSaved={true}
        onToggleSave={vi.fn()}
      />
    );
    expect(screen.getByTestId('remove-bookshelf-dialog')).toBeInTheDocument();

    rerender(
      <BookshelfMobileModal
        selectedMobileBook={secondBook}
        onClose={vi.fn()}
        isSaved={true}
        onToggleSave={vi.fn()}
      />
    );
    expect(screen.queryByTestId('remove-bookshelf-dialog')).not.toBeInTheDocument();

    // Clicking the unified Title + Author block copies the book link without closing the modal
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const copyBlock = screen.getByTestId(`mobile-modal-copy-meta-${secondBook.id}`);
    expect(copyBlock).toHaveAttribute('data-copy-book-id', String(secondBook.id));
    fireEvent.click(copyBlock);
    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`/read/${secondBook.id}$`))
    );
    expect(screen.getByTestId(`copy-book-link-indicator-${secondBook.id}`)).toHaveTextContent(
      'Copied!'
    );
  });

  it('renders ShelfBookCoverPreview, format badge, and amber Symposium invite trigger', async () => {
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-mob-1',
            book_id: mockBook.id,
            book_title: mockBook.title,
            host_id: 'u1',
            host_username: 'host_u',
            host_display_name: 'Host U',
            fellow_id: 'u2',
            fellow_username: 'mary_s',
            fellow_display_name: 'Mary Shelley',
            status: 'pending',
            host_chapter: 0,
            host_progress: 0,
            fellow_chapter: 0,
            fellow_progress: 0,
            created_at: '',
            updated_at: '',
          },
        ],
      });
    });

    const handleClose = vi.fn();
    const handleInviteSymposium = vi.fn();
    const { rerender } = render(
      <BookshelfMobileModal
        selectedMobileBook={{ ...mockBook, content_format: 'html_zip' }}
        onClose={handleClose}
        onInviteSymposiumClick={handleInviteSymposium}
      />
    );

    expect(screen.getByTestId(`shelf-cover-preview-${mockBook.id}`)).toBeInTheDocument();
    expect(screen.getByText('HTML')).toBeInTheDocument();

    const symBtn = screen.getByTestId('mobile-modal-invite-symposium-btn');
    expect(symBtn).toHaveAttribute('data-symposium-state', 'pending');
    expect(symBtn).toHaveClass('border-amber-500/40', 'bg-amber-500/10');
    fireEvent.click(symBtn);
    expect(handleClose).toHaveBeenCalledTimes(1);
    expect(handleInviteSymposium).toHaveBeenCalledTimes(1);

    // Plain TXT volumes omit the redundant TXT badge pill
    rerender(
      <BookshelfMobileModal
        selectedMobileBook={{ ...mockBook, content_format: 'txt' }}
        onClose={handleClose}
        onInviteSymposiumClick={handleInviteSymposium}
      />
    );
    expect(screen.queryByText('HTML')).not.toBeInTheDocument();
    expect(screen.queryByText('TXT')).not.toBeInTheDocument();

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
    });
  });
});

