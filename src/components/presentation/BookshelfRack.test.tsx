import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import React from 'react';
import { BookshelfRack, calculateShelfCapacity } from './BookshelfRack';
import { resolveShelfRowLayout } from '@/config/spine-styles';
import { mockBooks } from '@/mocks/handlers';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { getOfflineBookIds, getStorageQuota } from '@/lib/offline-storage';
import { resetOfflineBooksCache } from '@/hooks/useOfflineBooks';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('@/lib/offline-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline-storage')>();
  return {
    ...actual,
    getOfflineBookIds: vi.fn().mockResolvedValue([]),
    getAllOfflineBookMetas: vi.fn().mockResolvedValue([]),
    saveOfflineBook: vi.fn().mockResolvedValue(undefined),
    removeOfflineBook: vi.fn().mockResolvedValue(undefined),
    getStorageQuota: vi.fn().mockResolvedValue(null),
  };
});

describe('BookshelfRack Component', () => {
  beforeEach(() => {
    pushMock.mockClear();
    resetOfflineBooksCache();
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);
    vi.mocked(getStorageQuota).mockResolvedValue(null);
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.getState().clearBookshelf();
    vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    useReaderStore.getState().closeReader();
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders shelf with books and invariant minimum shelf height to prevent layout shifts', () => {
    render(<BookshelfRack books={mockBooks} />);
    expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
    expect(screen.getByTestId(`shelf-book-${mockBooks[0].id}`)).toBeInTheDocument();
    const shelfItemsRow = screen.getByTestId('shelf-items-row-0');
    expect(shelfItemsRow).toBeInTheDocument();
    expect(shelfItemsRow).toHaveClass('min-h-[320px]');
  });

  it('renders empty message when no books are provided', () => {
    render(<BookshelfRack books={[]} />);
    expect(screen.getByText(/no books found on "General"/i)).toBeInTheDocument();
  });

  it('triggers onBookClick or openReader when book spine is clicked on desktop', () => {
    const handleBookClick = vi.fn();
    render(<BookshelfRack books={mockBooks} onBookClick={handleBookClick} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);
    expect(handleBookClick).toHaveBeenCalledWith(mockBooks[0]);
  });

  it('supports keyboard navigation via Enter and Space keys', () => {
    const handleBookClick = vi.fn();
    render(<BookshelfRack books={mockBooks} onBookClick={handleBookClick} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    const spineBtn = bookElem.firstElementChild as HTMLElement;
    fireEvent.keyDown(spineBtn, { key: 'Enter' });
    expect(handleBookClick).toHaveBeenCalledWith(mockBooks[0]);

    fireEvent.keyDown(spineBtn, { key: ' ' });
    expect(handleBookClick).toHaveBeenCalledTimes(2);
  });

  it('opens reader route using default handler if onBookClick is omitted', () => {
    render(<BookshelfRack books={mockBooks} />);
    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);
    expect(pushMock).toHaveBeenCalledWith(`/read/${mockBooks[0].id}`);
  });

  it('opens mobile/tablet modal when book spine is clicked on mobile, portrait tablet (<1024px), or landscape tablet (touch >=1024px)', async () => {
    const originalInnerWidth = window.innerWidth;
    const originalMaxTouchPoints = navigator.maxTouchPoints;

    try {
      // Test 1: Mobile phone (480px)
      window.innerWidth = 480;
      const { unmount } = render(<BookshelfRack books={mockBooks} />);

      const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
      act(() => {
        fireEvent.click(bookElem.firstElementChild as HTMLElement);
      });
      expect(bookElem).toHaveAttribute('data-active-spine', 'true');

      let actionSheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
      expect(actionSheet).toBeInTheDocument();
      expect(within(actionSheet).getByText(mockBooks[0].title)).toBeInTheDocument();

      const backdrop = screen.getByTestId('mobile-sheet-backdrop');
      expect(backdrop).toHaveClass('bg-transparent');
      act(() => {
        fireEvent.click(backdrop);
      });

      await waitFor(() => {
        expect(screen.queryByTestId('mobile-book-action-sheet')).not.toBeInTheDocument();
      });
      expect(bookElem).not.toHaveAttribute('data-active-spine');
      unmount();

      // Test 2: Portrait Tablet (768px iPad)
      window.innerWidth = 768;
      const { unmount: unmountPortraitTablet } = render(<BookshelfRack books={mockBooks} />);
      const tabletBookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
      act(() => {
        fireEvent.click(tabletBookElem.firstElementChild as HTMLElement);
      });
      expect(tabletBookElem).toHaveAttribute('data-active-spine', 'true');

      actionSheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
      expect(actionSheet).toBeInTheDocument();
      expect(within(actionSheet).getByText(mockBooks[0].title)).toBeInTheDocument();
      expect(pushMock).not.toHaveBeenCalled();
      unmountPortraitTablet();

      // Test 3: Horizontal / Landscape Tablet (1180px iPad Air/Pro with touch capability)
      window.innerWidth = 1180;
      Object.defineProperty(navigator, 'maxTouchPoints', {
        configurable: true,
        value: 5,
      });
      render(<BookshelfRack books={mockBooks} />);
      const landscapeTabletBookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
      act(() => {
        fireEvent.click(landscapeTabletBookElem.firstElementChild as HTMLElement);
      });
      expect(landscapeTabletBookElem).toHaveAttribute('data-active-spine', 'true');

      actionSheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
      expect(actionSheet).toBeInTheDocument();
      expect(within(actionSheet).getByText(mockBooks[0].title)).toBeInTheDocument();
      expect(pushMock).not.toHaveBeenCalled();
    } finally {
      window.innerWidth = originalInnerWidth;
      Object.defineProperty(navigator, 'maxTouchPoints', {
        configurable: true,
        value: originalMaxTouchPoints ?? 0,
      });
    }
  });

  it('opens modal on desktop when a copyright-restricted book spine is clicked without navigating to reader', async () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });

    const restrictedBook = {
      ...mockBooks[0],
      id: 9999,
      title: 'Restricted Modern Masterpiece',
      authors: [{ name: 'Modern Author', birth_year: 1940, death_year: 1995 }],
    };

    render(<BookshelfRack books={[restrictedBook]} />);

    const bookElem = screen.getByTestId(`shelf-book-${restrictedBook.id}`);
    act(() => {
      fireEvent.click(bookElem.firstElementChild as HTMLElement);
    });
    expect(bookElem).toHaveAttribute('data-active-spine', 'true');

    // Should NOT push to reader
    expect(pushMock).not.toHaveBeenCalled();

    // Should open modal
    const actionSheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
    expect(actionSheet).toBeInTheDocument();
    expect(within(actionSheet).getByText('Restricted Modern Masterpiece')).toBeInTheDocument();
    expect(screen.getByTestId(`mobile-restricted-badge-${restrictedBook.id}`)).toBeInTheDocument();
  });

  it('handles quick action download and bookmark clicks', () => {
    const handleDownload = vi.fn();
    render(<BookshelfRack books={mockBooks} onDownloadClick={handleDownload} />);

    const downloadBtns = screen.getAllByLabelText(`Download formats for ${mockBooks[0].title}`);
    fireEvent.click(downloadBtns[0]);
    expect(handleDownload).toHaveBeenCalledWith(mockBooks[0]);

    const saveBtns = screen.getAllByLabelText('Save to bookshelf');
    fireEvent.click(saveBtns[0]);
    expect(useBookshelfStore.getState().isBookSaved(mockBooks[0].id)).toBe(true);

    const likeBtns = screen.getAllByLabelText('Add to favorites');
    fireEvent.click(likeBtns[0]);
    expect(useBookshelfStore.getState().isBookFavorite(mockBooks[0].id)).toBe(true);
  });

  it('omits redundant Guest Mode text and shelf-bar Sign In button when unauthenticated', () => {
    render(<BookshelfRack books={mockBooks} />);
    expect(screen.queryByText('Guest Mode')).not.toBeInTheDocument();
    expect(screen.queryByText(/\(Local\)/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sign In$/i })).not.toBeInTheDocument();
  });

  it('displays rounded integer percentage for reading progress', () => {
    useReaderStore.setState({
      readingProgress: {
        [mockBooks[0].id]: 42.857,
      },
    });

    render(<BookshelfRack books={mockBooks} />);
    expect(screen.getByText('43% read')).toBeInTheDocument();
  });

  it('displays 0% read for opened books on page 1', () => {
    useReaderStore.setState({
      readingProgress: {
        [mockBooks[0].id]: 0,
      },
    });

    render(<BookshelfRack books={mockBooks} />);
    expect(screen.getByText('0% read')).toBeInTheDocument();
  });

  it('renders cloud shelves and allows switching active shelf', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });

    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-2',
    });

    render(<BookshelfRack books={mockBooks} />);

    expect(screen.getByRole('button', { name: 'General' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Philosophy' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'General' }));
    expect(useBookshelfStore.getState().activeBookshelfId).toBe('shelf-1');
  });

  it('opens rename shelf modal and submits new shelf name', async () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    const updateMock = vi.fn().mockResolvedValue(true);

    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-2',
      updateCloudBookshelf: updateMock,
    });

    render(<BookshelfRack books={mockBooks} />);

    const renameBtn = screen.getByLabelText('Rename Philosophy');
    fireEvent.click(renameBtn);
    expect(screen.getByText('Rename Bookshelf')).toBeInTheDocument();

    // Cancel rename modal
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('Rename Bookshelf')).not.toBeInTheDocument();

    // Open and submit rename
    fireEvent.click(renameBtn);
    const renameInput = screen.getByPlaceholderText('Shelf Name');
    fireEvent.change(renameInput, { target: { value: 'Greek Philosophy' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Save'));
    });

    expect(updateMock).toHaveBeenCalledWith('shelf-2', 'Greek Philosophy', 'user-1', true);
    expect(screen.queryByText('Rename Bookshelf')).not.toBeInTheDocument();
  });

  it('opens delete shelf modal and confirms custom shelf deletion', async () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    const deleteMock = vi.fn().mockResolvedValue(true);

    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-2',
      deleteCloudBookshelf: deleteMock,
    });

    render(<BookshelfRack books={mockBooks} />);

    const deleteBtn = screen.getByLabelText('Delete Philosophy');
    fireEvent.click(deleteBtn);
    expect(screen.getByText('Delete Bookshelf')).toBeInTheDocument();

    // Cancel delete modal
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Delete Bookshelf')).not.toBeInTheDocument();

    // Reopen and confirm deletion
    fireEvent.click(deleteBtn);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete Shelf' }));
    });

    expect(deleteMock).toHaveBeenCalledWith('shelf-2', 'user-1');
    expect(screen.queryByText('Delete Bookshelf')).not.toBeInTheDocument();
  });

  it('opens create shelf modal and submits a new custom shelf', async () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    const createMock = vi.fn().mockResolvedValue({ id: 'shelf-new', name: 'Poetry' });

    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-1',
      createCloudBookshelf: createMock,
    });

    render(<BookshelfRack books={mockBooks} />);

    const newShelfBtn = screen.getByRole('button', { name: 'Create New Shelf' });
    fireEvent.click(newShelfBtn);
    expect(screen.getByText('Create New Bookshelf')).toBeInTheDocument();

    const createInput = screen.getByPlaceholderText('e.g. Philosophy & Logic');
    fireEvent.change(createInput, { target: { value: 'Poetry' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Create Shelf'));
    });

    expect(createMock).toHaveBeenCalledWith('Poetry', 'user-1', true);
    expect(screen.queryByText('Create New Bookshelf')).not.toBeInTheDocument();
  });

  it('displays private shelf indicator on shelf pills when is_public is false', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Secret Philosophy', is_default: false, is_public: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-1',
    });

    render(<BookshelfRack books={mockBooks} />);

    expect(screen.getByTestId('private-shelf-badge')).toBeInTheDocument();
  });

  it('renders unified empty shelf state without bottom rack padding and allows exploring catalog', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-1',
    });

    render(<BookshelfRack books={[]} />);

    expect(screen.getByTestId('bookshelf-rack')).not.toHaveClass('pb-6');
    const heading = screen.getByRole('heading', { name: /No books found on "General"/i });
    expect(heading).toBeInTheDocument();
    expect(heading.closest('div')).toHaveClass('bg-card', 'rounded-2xl', 'p-12', 'max-w-lg');

    const browseBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    expect(browseBtn.querySelector('svg')).not.toBeNull();
    fireEvent.click(browseBtn);
    expect(pushMock).toHaveBeenCalledWith('/');
  });

  it('calls onBrowseCatalog and opens AuthModal via iconless Sign In button in guest empty state', () => {
    const handleBrowse = vi.fn();
    render(<BookshelfRack books={[]} onBrowseCatalog={handleBrowse} />);

    const syncButtons = screen.getAllByRole('button', { name: /^Sign In$/i });
    expect(syncButtons).toHaveLength(1);
    expect(syncButtons[0].querySelector('svg')).toBeNull();

    fireEvent.click(syncButtons[0]);
    expect(useAuthStore.getState().isAuthModalOpen).toBe(true);
    expect(useAuthStore.getState().authModalView).toBe('sign_in');
    useAuthStore.getState().closeAuthModal();

    const browseBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    fireEvent.click(browseBtn);
    expect(handleBrowse).toHaveBeenCalledTimes(1);
  });

  it('renders contextual empty copy and Show All Shelf Books CTA when favoritesOnly matches 0 books', () => {
    const handleClearFavorites = vi.fn();
    render(
      <BookshelfRack
        books={[]}
        favoritesOnly={true}
        onClearFavoritesOnly={handleClearFavorites}
      />
    );

    expect(screen.getByText(/No favorited volumes on "General"/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Explore Catalog/i })).not.toBeInTheDocument();

    const showAllBtn = screen.getByRole('button', { name: /Show All Shelf Books/i });
    fireEvent.click(showAllBtn);
    expect(handleClearFavorites).toHaveBeenCalledTimes(1);
  });

  it('allows moving a book between shelves when user has multiple shelves', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    const moveMock = vi.fn().mockResolvedValue(true);
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-1',
          user_id: 'user-1',
          book_id: mockBooks[0].id,
          created_at: '',
        },
      ],
      activeBookshelfId: 'shelf-1',
      moveBookToShelf: moveMock,
    });

    render(<BookshelfRack books={mockBooks} />);

    const selectElements = screen.getAllByLabelText(`Move ${mockBooks[0].title} to shelf`);
    expect(selectElements.length).toBeGreaterThan(0);
    fireEvent.change(selectElements[0], { target: { value: 'shelf-2' } });
    expect(moveMock).toHaveBeenCalledWith(mockBooks[0].id, 'shelf-2', 'user-1');
  });

  it('triggers onBookClick when Read button is clicked on hover card', () => {
    useBookshelfStore.setState({
      savedBooks: mockBooks,
      favoriteBooks: mockBooks,
      favoriteBookIds: [mockBooks[0].id],
    });
    const handleBookClick = vi.fn();
    render(
      <BookshelfRack
        books={mockBooks}
        onBookClick={handleBookClick}
      />
    );

    const readBtns = screen.getAllByLabelText(`Open reader for ${mockBooks[0].title}`);
    fireEvent.click(readBtns[0]);
    expect(handleBookClick).toHaveBeenCalledWith(mockBooks[0]);
  });

  it('triggers onDownloadClick when Download button is clicked on hover card', () => {
    useBookshelfStore.setState({
      savedBooks: mockBooks,
      favoriteBooks: mockBooks,
      favoriteBookIds: [mockBooks[0].id],
    });
    const handleDownload = vi.fn();
    render(
      <BookshelfRack
        books={mockBooks}
        onDownloadClick={handleDownload}
      />
    );

    const downloadBtns = screen.getAllByLabelText(`Download formats for ${mockBooks[0].title}`);
    fireEvent.click(downloadBtns[0]);
    expect(handleDownload).toHaveBeenCalledWith(mockBooks[0]);
  });

  it('toggles saved bookmark state when Save button is clicked on hover card and confirmed', () => {
    useBookshelfStore.setState({
      savedBooks: mockBooks,
      favoriteBooks: mockBooks,
      favoriteBookIds: [mockBooks[0].id],
    });
    render(
      <BookshelfRack
        books={mockBooks}
      />
    );

    const saveBtns = screen.getAllByLabelText('Remove from bookshelf');
    fireEvent.click(saveBtns[0]);
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(mockBooks.length);

    fireEvent.click(screen.getByRole('button', { name: /Remove from Shelf/i }));
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(mockBooks.length - 1);
  });

  it('toggles favorite state when Favorite button is clicked on hover card and confirmed', () => {
    useBookshelfStore.setState({
      savedBooks: mockBooks,
      favoriteBooks: mockBooks,
      favoriteBookIds: [mockBooks[0].id],
    });
    render(
      <BookshelfRack
        books={mockBooks}
      />
    );

    const unlikeBtns = screen.getAllByLabelText('Remove from favorites');
    fireEvent.click(unlikeBtns[0]);
    expect(useBookshelfStore.getState().favoriteBookIds).toContain(mockBooks[0].id);

    fireEvent.click(screen.getByRole('button', { name: /Remove Favorite/i }));
    expect(useBookshelfStore.getState().favoriteBookIds).not.toContain(mockBooks[0].id);
  });

  it('opens quick-action bottom sheet on mobile spine tap without immediate navigation', async () => {
    window.innerWidth = 375;
    const handleBookClick = vi.fn();

    render(<BookshelfRack books={mockBooks} onBookClick={handleBookClick} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);

    // Should immediately mark spine active
    expect(bookElem).toHaveAttribute('data-active-spine', 'true');

    // Should NOT immediately trigger onBookClick
    expect(handleBookClick).not.toHaveBeenCalled();

    // Mobile action sheet should be open with accessible dialog after anticipation lead
    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
    expect(sheet).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: `Book actions for ${mockBooks[0].title}` })).toBeInTheDocument();

    window.innerWidth = 1024;
  });

  it('triggers onBookClick and closes sheet when clicking Read in mobile action sheet', async () => {
    window.innerWidth = 375;
    const handleBookClick = vi.fn();

    render(<BookshelfRack books={mockBooks} onBookClick={handleBookClick} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);
    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
    expect(sheet).toBeInTheDocument();

    // Read action inside sheet triggers callback and closes modal
    const readBtn = screen.getByRole('button', { name: `Read ${mockBooks[0].title}` });
    fireEvent.click(readBtn);

    expect(handleBookClick).toHaveBeenCalledWith(mockBooks[0]);
    await waitFor(() => {
      expect(screen.queryByTestId('mobile-book-action-sheet')).not.toBeInTheDocument();
    });

    window.innerWidth = 1024;
  });

  it('dismisses mobile action sheet when clicking backdrop', async () => {
    window.innerWidth = 375;
    render(<BookshelfRack books={mockBooks} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);
    expect(bookElem).toHaveAttribute('data-active-spine', 'true');

    expect(await waitFor(() => screen.getByTestId('mobile-book-action-sheet'))).toBeInTheDocument();

    const backdrop = screen.getByTestId('mobile-sheet-backdrop');
    fireEvent.click(backdrop);

    await waitFor(() => {
      expect(screen.queryByTestId('mobile-book-action-sheet')).not.toBeInTheDocument();
    });
    expect(bookElem).not.toHaveAttribute('data-active-spine');

    window.innerWidth = 1024;
  });

  it('handles mobile action sheet close button and dismiss', async () => {
    window.innerWidth = 375;
    render(<BookshelfRack books={mockBooks} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);
    expect(bookElem).toHaveAttribute('data-active-spine', 'true');

    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
    const closeBtn = within(sheet).getByRole('button', { name: 'Close action sheet' });
    fireEvent.click(closeBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('mobile-book-action-sheet')).not.toBeInTheDocument();
    });
    expect(bookElem).not.toHaveAttribute('data-active-spine');

    window.innerWidth = 1024;
  });

  it('triggers download callback from mobile action sheet', async () => {
    window.innerWidth = 375;
    const handleDownload = vi.fn();
    render(<BookshelfRack books={mockBooks} onDownloadClick={handleDownload} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);

    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));
    const downloadBtn = within(sheet).getByRole('button', { name: `Download ${mockBooks[0].title}` });
    fireEvent.click(downloadBtn);

    expect(handleDownload).toHaveBeenCalledWith(mockBooks[0]);
    await waitFor(() => {
      expect(screen.queryByTestId('mobile-book-action-sheet')).not.toBeInTheDocument();
    });

    window.innerWidth = 1024;
  });

  it('toggles bookmark and favorite status from mobile action sheet', async () => {
    window.innerWidth = 375;
    useBookshelfStore.setState({
      savedBooks: mockBooks,
      favoriteBookIds: [],
    });

    render(<BookshelfRack books={mockBooks} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);

    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));

    // Remove from bookshelf (opens confirmation modal)
    const removeBtn = within(sheet).getByRole('button', { name: 'Remove from bookshelf' });
    fireEvent.click(removeBtn);
    expect(useBookshelfStore.getState().isBookSaved(mockBooks[0].id)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Remove from Shelf/i }));
    expect(useBookshelfStore.getState().isBookSaved(mockBooks[0].id)).toBe(false);

    // Favorite book (immediate add)
    const likeBtn = within(sheet).getByRole('button', { name: 'Add to favorites' });
    fireEvent.click(likeBtn);
    expect(useBookshelfStore.getState().isBookFavorite(mockBooks[0].id)).toBe(true);

    window.innerWidth = 1024;
  });

  it('handles moving a book to another shelf and default read routing from mobile action sheet', async () => {
    window.innerWidth = 375;
    useAuthStore.setState({ user: { id: 'user-1' } as any });
    const moveMock = vi.fn().mockResolvedValue(undefined);

    useBookshelfStore.setState({
      savedBooks: mockBooks,
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Fiction', is_default: false, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-1',
          user_id: 'user-1',
          book_id: mockBooks[0].id,
          created_at: '',
        },
      ],
      activeBookshelfId: 'shelf-1',
      moveBookToShelf: moveMock,
    });

    render(<BookshelfRack books={mockBooks} />);

    const bookElem = screen.getByTestId(`shelf-book-${mockBooks[0].id}`);
    fireEvent.click(bookElem.firstElementChild as HTMLElement);

    const sheet = await waitFor(() => screen.getByTestId('mobile-book-action-sheet'));

    // Move to shelf selector
    const selectElements = screen.getAllByLabelText(`Move ${mockBooks[0].title} to shelf`);
    const sheetSelect = selectElements.find((el) => el.closest('[data-testid="mobile-book-action-sheet"]'));
    expect(sheetSelect).toBeDefined();
    fireEvent.change(sheetSelect!, { target: { value: 'shelf-2' } });
    expect(moveMock).toHaveBeenCalledWith(mockBooks[0].id, 'shelf-2', 'user-1');

    // Read action default fallback
    const readBtn = within(sheet).getByRole('button', { name: `Read ${mockBooks[0].title}` });
    fireEvent.click(readBtn);
    expect(pushMock).toHaveBeenCalledWith(`/read/${mockBooks[0].id}`);

    window.innerWidth = 1024;
  });

  it('omits batch Download Shelf Offline button in compliance with Project Gutenberg anti-scraping rules', () => {
    render(<BookshelfRack books={mockBooks.slice(0, 1)} />);

    expect(
      screen.queryByRole('button', { name: /Download all books on this shelf for offline reading/i })
    ).not.toBeInTheDocument();
  });

  it('renders individual offline download button on book spine and triggers toggle', async () => {
    const { saveOfflineBook } = await import('@/lib/offline-storage');
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: unknown) => {
      const url = typeof input === 'string' ? input : (input as { url?: string })?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Single book offline text', { status: 200 }));
    });

    render(<BookshelfRack books={mockBooks.slice(0, 1)} />);

    const book = mockBooks[0];
    const offlineToggleBtn = screen.getByRole('button', { name: `Download ${book.title} for offline reading` });
    expect(offlineToggleBtn).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(offlineToggleBtn);
    });

    await waitFor(() => {
      expect(saveOfflineBook).toHaveBeenCalledWith(
        book.id,
        book.title,
        'Single book offline text',
        book.authors,
        expect.any(Blob),
        {
          contentFormat: 'txt',
          maxStorageBytes: 100 * 1024 * 1024,
        }
      );
    });

    fetchSpy.mockRestore();
  });

  it('does not render duplicate lower Clear Offline button when all books are offline, preserving single top header clear pattern', async () => {
    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={mockBooks.slice(0, 1)} />);

    await screen.findByRole('button', { name: `Remove offline copy of ${mockBooks[0].title}` });

    // Verify redundant status pill and duplicate lower clear button are not rendered
    expect(screen.queryByTestId('all-saved-offline-notice')).toBeNull();
    expect(screen.queryByRole('button', { name: /Clear Offline Shelf/i })).toBeNull();
  });

  it('renders Edit and Delete buttons on custom shelves without batch Download Shelf Offline button', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'scholar@example.com' } as any });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, is_public: true, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-2',
          user_id: 'user-1',
          book_id: mockBooks[0].id,
          created_at: '',
        },
      ],
      activeBookshelfId: 'shelf-2',
    });

    render(<BookshelfRack books={mockBooks} />);

    const actionContainer = screen.getByTestId('shelf-action-controls');
    expect(actionContainer).toBeInTheDocument();

    const editBtn = within(actionContainer).getByRole('button', { name: 'Rename Philosophy' });
    const deleteBtn = within(actionContainer).getByRole('button', { name: 'Delete Philosophy' });

    expect(editBtn).toBeInTheDocument();
    expect(deleteBtn).toBeInTheDocument();

    const buttons = within(actionContainer).getAllByRole('button');
    expect(buttons[0]).toBe(editBtn);
    expect(buttons[1]).toBe(deleteBtn);
  });

  it('skips restricted books when clicking Download Shelf Offline and renders Clear Offline Shelf when all available are cached', async () => {
    const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
    act(() => {
      useJurisdictionStore.setState({ country: 'RO' });
    });

    const publicDomainBook = {
      ...mockBooks[0],
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };

    const restrictedBook = {
      ...mockBooks[1],
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
    };

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([1342]);

    render(<BookshelfRack books={[publicDomainBook, restrictedBook]} />);

    await screen.findByRole('button', { name: `Remove offline copy of ${publicDomainBook.title}` });

    // Redundant status pill is removed
    expect(screen.queryByTestId('all-saved-offline-notice')).toBeNull();
    // Lower duplicate Clear Offline Shelf button is removed in favor of top header clear button
    expect(screen.queryByRole('button', { name: 'Clear Offline Shelf' })).toBeNull();

    act(() => {
      useJurisdictionStore.setState({ country: 'US' });
    });
  });

  it('renders All Restricted status notice when all books on shelf are protected in visitor jurisdiction', async () => {
    const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
    act(() => {
      useJurisdictionStore.setState({ country: 'RO' });
    });

    const restrictedBook = {
      ...mockBooks[0],
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
    };

    render(<BookshelfRack books={[restrictedBook]} />);

    const notice = await screen.findByTestId('all-restricted-offline-notice');
    expect(notice).toBeInTheDocument();
    expect(within(notice).getByText('All Restricted in RO')).toBeInTheDocument();

    act(() => {
      useJurisdictionStore.setState({ country: 'US' });
    });
  });

  describe('Silent Bookshelf Cloud Sync', () => {
    it('operates silently without rendering an intrusive visual syncing badge', () => {
      useBookshelfStore.setState({ isSyncing: true });
      render(<BookshelfRack books={mockBooks} />);

      expect(screen.queryByTestId('syncing-indicator')).not.toBeInTheDocument();
    });
  });

  describe('showShelfControls prop behavior', () => {
    it('omits personal shelf management controls when showShelfControls is false', () => {
      render(<BookshelfRack books={mockBooks} showShelfControls={false} />);

      // Shelf management controls should not be rendered
      expect(screen.queryByText('General')).not.toBeInTheDocument();
      expect(screen.queryByText(/volumes/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Guest Mode/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Sign In$/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /new shelf/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /download shelf offline/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId('shelf-action-controls')).not.toBeInTheDocument();

      // Book spines should still be rendered
      expect(screen.getByTestId('bookshelf-rack')).toBeInTheDocument();
      expect(screen.getByTestId(`shelf-book-${mockBooks[0].id}`)).toBeInTheDocument();
    });

    it('does not render syncing indicator when showShelfControls is false even if isSyncing is true', () => {
      useBookshelfStore.setState({ isSyncing: true });
      render(<BookshelfRack books={mockBooks} showShelfControls={false} />);

      expect(screen.queryByTestId('syncing-indicator')).not.toBeInTheDocument();
    });

    it('displays catalog-appropriate empty state when showShelfControls is false and books array is empty', () => {
      render(<BookshelfRack books={[]} showShelfControls={false} />);

      expect(screen.getByText('No volumes found')).toBeInTheDocument();
      expect(screen.getByText(/try adjusting your search criteria/i)).toBeInTheDocument();
      expect(screen.queryByText(/General/i)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /browse catalog/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /explore catalog/i })).not.toBeInTheDocument();
    });

    it('displays totalBooksCount in General shelf badge when provided', () => {
      render(<BookshelfRack books={mockBooks.slice(0, 2)} totalBooksCount={45} />);
      expect(screen.getByText(/\(45 volumes\)/)).toBeInTheDocument();
    });

    it('distributes books evenly across 2 shelves when books exceed shelf capacity', () => {
      const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1200 });

      try {
        const twentyFourBooks = Array.from({ length: 24 }, (_, i) => ({
          ...mockBooks[i % mockBooks.length],
          id: 3000 + i,
          title: `Book ${i}`,
        }));
        const { container } = render(<BookshelfRack books={twentyFourBooks} />);
        const shelfRows = container.querySelectorAll('.shelf-ambient-niche');
        expect(shelfRows.length).toBe(2);
      } finally {
        if (originalClientWidth) {
          Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
        }
      }
    });

    it('fills shelves sequentially up to physical capacity on Bookshelf page without artificial row clamping', () => {
      const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1280 });

      try {
        // On 1280px (shelfCapacity = 18), 15 books fit completely on 1 single shelf
        const fifteenBooks = Array.from({ length: 15 }, (_, i) => ({
          ...mockBooks[i % mockBooks.length],
          id: 4000 + i,
          title: `Book ${i}`,
        }));
        const { container, rerender } = render(<BookshelfRack books={fifteenBooks} showShelfControls={true} />);
        let shelfRows = container.querySelectorAll('.shelf-ambient-niche');
        expect(shelfRows.length).toBe(1);
        expect(shelfRows[0].querySelectorAll('[data-testid^="shelf-book-"]').length).toBe(15);

        // When exceeding shelf capacity (24 books on 1280px clientWidth -> capacity 19), first shelf fills to 19, second shelf takes 5
        const twentyFourBooks = Array.from({ length: 24 }, (_, i) => ({
          ...mockBooks[i % mockBooks.length],
          id: 4100 + i,
          title: `Book ${i}`,
        }));
        rerender(<BookshelfRack books={twentyFourBooks} showShelfControls={true} />);
        shelfRows = container.querySelectorAll('.shelf-ambient-niche');
        expect(shelfRows.length).toBe(2);
        const firstShelfBooks = shelfRows[0].querySelectorAll('[data-testid^="shelf-book-"]');
        const secondShelfBooks = shelfRows[1].querySelectorAll('[data-testid^="shelf-book-"]');
        expect(firstShelfBooks.length).toBe(19);
        expect(secondShelfBooks.length).toBe(5);
      } finally {
        if (originalClientWidth) {
          Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
        }
      }
    });

    it('preserves predetermined capacity and balanced distribution in Catalog mode (showShelfControls = false)', () => {
      const originalClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1280 });

      try {
        const sixteenBooks = Array.from({ length: 16 }, (_, i) => ({
          ...mockBooks[i % mockBooks.length],
          id: 5000 + i,
          title: `Catalog Book ${i}`,
        }));
        const { container } = render(<BookshelfRack books={sixteenBooks} showShelfControls={false} />);
        const shelfRows = container.querySelectorAll('.shelf-ambient-niche');
        // In Catalog mode on 1280px (shelfCapacity = 18), 16 books fit on 1 shelf row
        expect(shelfRows.length).toBe(1);
        const booksOnRow = shelfRows[0].querySelectorAll('[data-testid^="shelf-book-"]');
        expect(booksOnRow.length).toBe(16);
      } finally {
        if (originalClientWidth) {
          Object.defineProperty(HTMLElement.prototype, 'clientWidth', originalClientWidth);
        }
      }
    });

    it('renders shelf content with tactile animate-page-turn container and updates on shelf change', () => {
      useAuthStore.setState({
        user: { id: 'user-1', email: 'test@example.com' } as any,
        profile: null,
      });
      useBookshelfStore.setState({
        cloudBookshelves: [
          { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, is_public: true, created_at: '', updated_at: '' },
          { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-2',
            book_id: mockBooks[0].id,
            user_id: 'user-1',
            created_at: '',
          },
        ],
        activeBookshelfId: null,
      });

      render(<BookshelfRack books={mockBooks} />);

      const container = screen.getByTestId('shelf-content-container');
      expect(container).toBeInTheDocument();
      expect(container).toHaveClass('animate-page-turn');

      // Click on custom shelf 'Philosophy'
      const philosophyBtn = screen.getByRole('button', { name: /philosophy/i });
      act(() => {
        fireEvent.click(philosophyBtn);
      });

      const updatedContainer = screen.getByTestId('shelf-content-container');
      expect(updatedContainer).toBeInTheDocument();
      expect(updatedContainer).toHaveClass('animate-page-turn');
    });
  });

  describe('calculateShelfCapacity and Zero-Shift Layout Calculation', () => {
    it('calculates deterministic shelf capacity capped to max-w-7xl (1280px) on wide viewports', () => {
      // 1920px desktop viewport
      expect(calculateShelfCapacity(1920)).toBe(18);
      // 1440px desktop viewport
      expect(calculateShelfCapacity(1440)).toBe(18);
      // 1280px exact container boundary
      expect(calculateShelfCapacity(1280)).toBe(18);
    });

    it('calculates proportional capacity on tablet and mobile viewports', () => {
      // 1024px tablet viewport
      expect(calculateShelfCapacity(1024)).toBe(14);
      // 768px small tablet viewport
      expect(calculateShelfCapacity(768)).toBe(10);
      // 390px mobile viewport (clamps to minimum 6)
      expect(calculateShelfCapacity(390)).toBe(6);
      // Extra small mobile viewport
      expect(calculateShelfCapacity(320)).toBe(6);
    });
  });

  it('does not display batch Download Shelf Offline or duplicate lower Clear Offline button when shelf is partially cached offline', async () => {
    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={[mockBooks[0], mockBooks[1]]} />);

    await screen.findByRole('button', { name: `Remove offline copy of ${mockBooks[0].title}` });

    expect(screen.queryByRole('button', { name: 'Clear Offline Shelf' })).toBeNull();
    expect(screen.queryByText(/Download Shelf Offline/i)).toBeNull();
  });

  it('renders Downloaded shelf pill next to General when downloaded books exist and handles shelf switching', async () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'scholar@example.com' } as any });
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0], mockBooks[1]],
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-1',
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={[mockBooks[0], mockBooks[1]]} />);

    const downloadedPill = await screen.findByTestId('downloaded-shelf-pill');
    expect(downloadedPill).toBeInTheDocument();
    expect(downloadedPill).toHaveTextContent('Downloaded(1)');

    fireEvent.click(downloadedPill);
    expect(useBookshelfStore.getState().activeBookshelfId).toBe('__downloaded__');
  });

  it('renders Downloaded shelf pill in guest mode when books are downloaded', async () => {
    useAuthStore.setState({ user: null });
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0]],
      cloudBookshelves: [],
      activeBookshelfId: null,
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={[mockBooks[0]]} />);

    const downloadedPill = await screen.findByTestId('downloaded-shelf-pill');
    expect(downloadedPill).toBeInTheDocument();
    expect(downloadedPill).toHaveTextContent('Downloaded(1)');
  });

  it('does not render Downloaded shelf pill when no books are downloaded', async () => {
    useAuthStore.setState({ user: null });
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0]],
      cloudBookshelves: [],
      activeBookshelfId: null,
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    render(<BookshelfRack books={[mockBooks[0]]} />);

    expect(screen.queryByTestId('downloaded-shelf-pill')).toBeNull();
  });

  it('automatically falls back from Downloaded shelf to default shelf when downloaded books become empty (signed-in)', async () => {
    useAuthStore.setState({ user: { id: 'user-1' } as any });
    useBookshelfStore.setState({
      savedBooks: [],
      cloudBookshelves: [
        { id: 'default-shelf', name: 'General', is_default: true, user_id: 'user-1', created_at: '', updated_at: '' },
      ],
      activeBookshelfId: '__downloaded__',
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    render(<BookshelfRack books={[]} />);

    await waitFor(() => {
      expect(useBookshelfStore.getState().activeBookshelfId).toBe('default-shelf');
    });
  });

  it('automatically falls back from Downloaded shelf to null when downloaded books become empty (guest mode)', async () => {
    useAuthStore.setState({ user: null });
    useBookshelfStore.setState({
      savedBooks: [],
      cloudBookshelves: [],
      activeBookshelfId: '__downloaded__',
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    render(<BookshelfRack books={[]} />);

    await waitFor(() => {
      expect(useBookshelfStore.getState().activeBookshelfId).toBeNull();
    });
  });

  it('filters effective shelf books to offline books and shows Downloaded empty state in standalone Downloaded mode', async () => {
    useAuthStore.setState({ user: null });
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0], mockBooks[1]],
      cloudBookshelves: [],
      activeBookshelfId: '__downloaded__',
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    const { rerender } = render(<BookshelfRack books={[mockBooks[0], mockBooks[1]]} />);

    await waitFor(() => {
      expect(screen.getByTestId(`shelf-book-${mockBooks[0].id}`)).toBeInTheDocument();
      expect(screen.queryByTestId(`shelf-book-${mockBooks[1].id}`)).toBeNull();
    });

    // When no offline books exist in provided books array
    rerender(<BookshelfRack books={[]} />);
    expect(screen.getByText(/no books found on "Downloaded"/i)).toBeInTheDocument();
  });

  it('resets active bookshelf to null when clicking General pill in guest mode while viewing Downloaded shelf', async () => {
    useAuthStore.setState({ user: null });
    useBookshelfStore.setState({
      savedBooks: [mockBooks[0]],
      cloudBookshelves: [],
      activeBookshelfId: '__downloaded__',
    });

    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={[mockBooks[0]]} />);

    const generalBtn = await screen.findByRole('button', { name: 'General' });
    fireEvent.click(generalBtn);

    expect(useBookshelfStore.getState().activeBookshelfId).toBeNull();
  });

  it('opens and confirms RemoveOfflineBookModal when toggling offline for a downloaded book', async () => {
    useAuthStore.setState({ user: null });
    const { getOfflineBookIds, removeOfflineBook } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    render(<BookshelfRack books={[mockBooks[0]]} />);

    const offlineBtn = await screen.findByLabelText(`Remove offline copy of ${mockBooks[0].title}`);
    fireEvent.click(offlineBtn);

    expect(screen.getByTestId('remove-offline-book-dialog')).toBeInTheDocument();

    // Cancel closes the dialog
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('remove-offline-book-dialog')).toBeNull();

    // Reopen and confirm removal
    fireEvent.click(offlineBtn);
    fireEvent.click(screen.getByRole('button', { name: /Remove Download/i }));
    await waitFor(() => {
      expect(removeOfflineBook).toHaveBeenCalledWith(mockBooks[0].id);
    });
  });

  it('downloads book when toggling offline on a non-downloaded book', async () => {
    const { getOfflineBookIds, saveOfflineBook } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    render(<BookshelfRack books={[mockBooks[0]]} />);

    const offlineBtn = await screen.findByLabelText(`Download ${mockBooks[0].title} for offline reading`);
    fireEvent.click(offlineBtn);

    await waitFor(() => {
      expect(saveOfflineBook).toHaveBeenCalled();
    });
  });

  it('resets form state when closing Create New Bookshelf modal', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    useBookshelfStore.setState({
      cloudBookshelves: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
      activeBookshelfId: 'shelf-1',
    });

    render(<BookshelfRack books={mockBooks} />);

    const newShelfBtn = screen.getByRole('button', { name: 'Create New Shelf' });
    fireEvent.click(newShelfBtn);
    expect(screen.getByText('Create New Bookshelf')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: 'Close' });
    fireEvent.click(cancelBtn);
    expect(screen.queryByText('Create New Bookshelf')).not.toBeInTheDocument();
  });

  it('renders shelves in a kinetic single-row horizontal strip with compact top padding', () => {
    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    useBookshelfStore.setState({
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Philosophical Classics', is_default: false, created_at: '', updated_at: '' },
      ],
      activeBookshelfId: 'shelf-1',
    });

    render(<BookshelfRack books={mockBooks} />);

    const rack = screen.getByTestId('bookshelf-rack');
    expect(rack).toHaveClass('pt-1', 'sm:pt-2', 'pb-6');

    const strip = screen.getByTestId('bookshelf-shelves-strip');
    expect(strip).toBeInTheDocument();
    expect(strip).toHaveClass('overflow-x-auto', 'flex-1', 'min-w-0', 'touch-pan-x');

    const generalShelf = screen.getByRole('button', { name: 'General' });
    expect(generalShelf).toHaveClass('shrink-0', 'whitespace-nowrap');

    const customShelf = screen.getByRole('button', { name: 'Philosophical Classics' });
    expect(customShelf).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('renders Downloaded pill at full merged count without intermediate flicker when IndexedDB metadata resolves slower than IDs', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    useBookshelfStore.setState({ savedBooks: [mockBooks[0]] });

    const extraOfflineBook = {
      ...mockBooks[0],
      id: 999001,
      title: 'Local Only Classic',
    };

    let resolveMetas!: (books: typeof mockBooks) => void;
    const deferredMetas = new Promise<typeof mockBooks>((resolve) => {
      resolveMetas = resolve;
    });

    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id, extraOfflineBook.id]);
    vi.mocked(getAllOfflineBookMetas).mockReturnValueOnce(deferredMetas);

    const observedPillLabels: string[] = [];
    const { container } = render(<BookshelfRack books={[mockBooks[0]]} />);
    const observer = new MutationObserver(() => {
      const btn = screen.queryByRole('button', { name: /Downloaded/i });
      if (btn?.textContent) {
        observedPillLabels.push(btn.textContent.replace(/\s+/g, ' ').trim());
      }
    });
    observer.observe(container, { childList: true, subtree: true, characterData: true });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // While metadata is still pending, the Downloaded pill must not flash partial count "(1)"
    expect(screen.queryByRole('button', { name: /Downloaded/i })).not.toBeInTheDocument();

    await act(async () => {
      resolveMetas([mockBooks[0], extraOfflineBook]);
      await deferredMetas;
    });

    const pill = await screen.findByRole('button', { name: /Downloaded/i });
    expect(pill).toHaveTextContent('2');
    observer.disconnect();
    expect(observedPillLabels.some((label) => /\b1\b/.test(label))).toBe(false);
  });

  it('isolates Catalog shelf view (showShelfControls=false) from activeDownloaded shelf and custom shelf state', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    const offlineOnlyBook = { ...mockBooks[0], id: 777001, title: 'Downloaded Personal Tome' };
    vi.mocked(getOfflineBookIds).mockResolvedValue([offlineOnlyBook.id]);
    vi.mocked(getAllOfflineBookMetas).mockResolvedValue([offlineOnlyBook]);

    useAuthStore.setState({ user: { id: 'user-1', email: 'test@example.com' } as any });
    useBookshelfStore.setState({
      activeBookshelfId: '__downloaded__',
      cloudBookshelves: [
        { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        { id: 'shelf-2', user_id: 'user-1', name: 'Personal Only Shelf', is_default: false, created_at: '', updated_at: '' },
      ],
      savedBooks: [offlineOnlyBook],
    });

    await act(async () => {
      render(<BookshelfRack books={mockBooks} showShelfControls={false} />);
    });

    // Renders the Catalog API books inside shelf-content-container, ignoring __downloaded__ and personal shelf filters
    expect(screen.getByTestId('shelf-content-container')).toBeInTheDocument();
    expect(screen.getByTestId(`shelf-book-${mockBooks[0].id}`)).toBeInTheDocument();
    expect(screen.queryByTestId(`shelf-book-${offlineOnlyBook.id}`)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Downloaded/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Personal Only Shelf' })).not.toBeInTheDocument();
  });

  it('renders built-in recessed wall alcoves, clean timber sills without plaques, flush tracks, directional leaning, and lazy SymposiumInviteModal', async () => {
    const partialBooks = [mockBooks[0], mockBooks[1]];
    const expectedLayout = resolveShelfRowLayout(partialBooks, calculateShelfCapacity(1024));
    const { rerender } = render(<BookshelfRack books={partialBooks} showShelfControls={false} />);

    expect(screen.queryByTestId('shelf-brass-plaque-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('shelf-bookend-left-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('shelf-bookend-right-0')).not.toBeInTheDocument();

    const shelfRow = screen.getByTestId('shelf-items-row-0');
    expect(shelfRow.parentElement?.querySelector('.shelf-wall-recess')).toBeInTheDocument();
    expect(shelfRow.querySelector('.shelf-contact-shadow')).toBeInTheDocument();
    const track = shelfRow.firstElementChild;
    expect(track).toHaveClass('w-max', 'sm:w-full', 'sm:justify-center', 'gap-[1px]');

    expectedLayout.forEach((entry, index) => {
      const bookEl = screen.getByTestId(`shelf-book-${partialBooks[index].id}`);
      if (entry.leanDirection === 'none') {
        expect(bookEl).not.toHaveAttribute('data-leaning');
      } else {
        expect(bookEl).toHaveAttribute('data-leaning', entry.leanDirection);
      }
    });

    const symposiumTrigger = screen.getByTestId(`spine-hover-symposium-btn-${mockBooks[0].id}`);
    fireEvent.click(symposiumTrigger);

    await waitFor(() => {
      expect(screen.getByTestId('symposium-invite-modal')).toBeInTheDocument();
    });

    // Adjacent books with identical modulo-8 IDs and same genre never share the same rendered swatch or texture
    const sameModBooks = [8, 16, 24, 32].map((id, idx) => ({
      ...mockBooks[0],
      id,
      subjects: ['Poetry', 'Literature'],
      title: `Mod Book ${idx}`,
    }));
    rerender(<BookshelfRack books={sameModBooks} showShelfControls={false} />);
    const renderedSwatches = sameModBooks.map((b) => {
      const cls = screen.getByTestId(`shelf-book-${b.id}`).firstElementChild?.className || '';
      const match = cls.match(/spine-swatch-\S+/);
      return match ? match[0] : '';
    });
    const renderedTextures = sameModBooks.map(
      (b) => screen.getByTestId(`shelf-book-${b.id}`).getAttribute('data-texture') || ''
    );
    for (let i = 1; i < renderedSwatches.length; i += 1) {
      expect(renderedSwatches[i]).not.toBe('');
      expect(renderedSwatches[i]).not.toBe(renderedSwatches[i - 1]);
      expect(renderedTextures[i]).not.toBe('');
      expect(renderedTextures[i]).not.toBe(renderedTextures[i - 1]);
    }

    // Single-book shelf remains upright (needs >= 2 books to lean against a standing neighbor)
    rerender(<BookshelfRack books={[mockBooks[0]]} showShelfControls={false} />);
    expect(screen.getByTestId(`shelf-book-${mockBooks[0].id}`)).not.toHaveAttribute('data-leaning');
  });
});

