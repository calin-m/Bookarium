import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { BookCard } from './BookCard';
import { mockBooks } from '@/mocks/handlers';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import {
  clearCoverPaletteCache,
  MAX_AURA_INTENSITY,
  MIN_AURA_INTENSITY,
  SAMPLE_GRID_SIZE,
} from '@/lib/cover-palette';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('BookCard component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCoverPaletteCache();
    useBookshelfStore.getState().clearBookshelf();
    useReaderStore.setState({ isOpen: false, currentBook: null });
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
  });

  it('should render book title, author, and formats with invariant title budget', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const titleEl = screen.getByText('Pride and Prejudice');
    expect(titleEl).toBeInTheDocument();
    expect(titleEl.closest('h3')).toHaveClass('min-h-[2.1rem]', 'sm:min-h-[2.75rem]');
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
    expect(screen.getByText(/65\.4k reads/i)).toBeInTheDocument();
  });

  it('should render multiple separate subject tag pills in the card body', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    expect(screen.getAllByText('Classics').length).toBeGreaterThan(0);
    expect(screen.getByText('Romance')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /more topics/i }).length).toBeGreaterThan(0);
  });

  it('should open unabridged topics popover when clicking +N button', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const overflowBtn = screen.getAllByRole('button', { name: /more topics/i })[0];
    fireEvent.click(overflowBtn);

    expect(screen.getByText(/All Topics/i)).toBeInTheDocument();
    expect(screen.getByText('Courtship')).toBeInTheDocument();
    expect(screen.getByText('Domestic Fiction')).toBeInTheDocument();
  });

  it('should render link to /read/[id] when clicking Read button', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const readLink = screen.getByRole('link', { name: /Read Pride and Prejudice/i });
    expect(readLink).toHaveAttribute('href', `/read/${book.id}`);
  });

  it('should toggle favorite and bookmark state on button clicks', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const likeBtn = screen.getByLabelText('Add to favorites');
    fireEvent.click(likeBtn);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);

    const unlikeBtn = screen.getByLabelText('Remove from favorites');
    expect(unlikeBtn).toBeInTheDocument();

    const bookmarkBtn = screen.getByLabelText('Save to bookshelf');
    expect(bookmarkBtn.querySelector('svg')).toHaveClass('w-3.5', 'h-3.5');
    expect(bookmarkBtn.querySelector('svg')).not.toHaveClass('fill-current');
    fireEvent.click(bookmarkBtn);
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(true);
  });

  it('should call onDownloadClick when clicking Formats button', () => {
    const handleDownload = vi.fn();
    const book = mockBooks[0];
    render(<BookCard book={book} onDownloadClick={handleDownload} />);

    const downloadBtn = screen.getByRole('button', { name: /Download options for/i });
    fireEvent.click(downloadBtn);
    expect(handleDownload).toHaveBeenCalledWith(book);
  });

  it('should call onPreviewClick when clicking book cover visual on desktop', () => {
    const handlePreview = vi.fn();
    const book = mockBooks[0];
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });

    try {
      render(<BookCard book={book} onPreviewClick={handlePreview} />);

      const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
      fireEvent.click(coverVisual);
      expect(handlePreview).toHaveBeenCalledWith(book, expect.any(Object));
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('should call onPreviewClick on mobile when clicking book cover visual in catalog view', () => {
    const handlePreview = vi.fn();
    const book = mockBooks[0];
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 768 });

    try {
      render(<BookCard book={book} onPreviewClick={handlePreview} activeView="catalog" />);

      const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
      fireEvent.click(coverVisual);

      expect(handlePreview).toHaveBeenCalledWith(book, expect.any(Object));
      expect(mockPush).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('should navigate to /read/[id] on mobile when onPreviewClick is omitted', () => {
    const book = mockBooks[0];
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 768 });

    try {
      render(<BookCard book={book} activeView="catalog" />);

      const coverImg = screen.getByAltText(`Cover of ${book.title}`);
      fireEvent.click(coverImg);

      expect(mockPush).toHaveBeenCalledWith(`/read/${book.id}`);
      expect(useReaderStore.getState().currentBook?.id).toBe(book.id);
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('should call onPreviewClick on mobile when activeView is favorites', () => {
    const handlePreview = vi.fn();
    const book = mockBooks[0];
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 768 });

    try {
      render(<BookCard book={book} onPreviewClick={handlePreview} activeView="bookshelf" />);

      const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
      fireEvent.click(coverVisual);

      expect(handlePreview).toHaveBeenCalledWith(book, expect.any(Object));
      expect(mockPush).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    }
  });

  it('applies responsive active styling (desktop hide, mobile highlight) when isPreviewActive is true', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} isPreviewActive={true} />);
    const card = screen.getByTestId(`book-card-${book.id}`);
    expect(card).toHaveClass('lg:opacity-0');
    expect(card).toHaveClass('max-lg:opacity-100');
    expect(card).toHaveClass('max-lg:ring-2');
  });

  it('should render cursor tooltip on hover when onPreviewClick is provided', () => {
    vi.useFakeTimers();
    const book = mockBooks[0];
    render(<BookCard book={book} onPreviewClick={vi.fn()} />);

    const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
    fireEvent.mouseEnter(coverVisual);
    fireEvent.mouseMove(coverVisual, { clientX: 100, clientY: 100 });

    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(screen.getByText(/Click to preview quotes/i)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('routes Gutenberg cover URLs through /api/books/content and renders dark typographic fallback immediately on cover error', async () => {
    const book = {
      ...mockBooks[0],
      formats: {
        ...mockBooks[0].formats,
        'image/jpeg': 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
      },
    };
    render(<BookCard book={book} onPreviewClick={vi.fn()} />);

    const coverImg = screen.getByAltText(`Cover of ${book.title}`);
    expect(coverImg).toHaveAttribute(
      'src',
      `/covers/${book.id}.jpg`
    );

    await act(async () => {
      fireEvent.error(coverImg);
    });

    expect(screen.getByText(/Public Domain/i)).toBeInTheDocument();
    expect(screen.getAllByText(book.title).length).toBeGreaterThanOrEqual(1);
  });

  it('falls back to offline IndexedDB cover blob when image error occurs while offline', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const getCoverSpy = vi.spyOn(offlineStorage, 'getOfflineBookCover').mockResolvedValue(new Blob(['fake-img'], { type: 'image/jpeg' }));
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-bookcard-cover-url');

    const book = mockBooks[0];
    render(<BookCard book={book} isOffline={true} onPreviewClick={vi.fn()} />);

    const coverImg = screen.getByAltText(`Cover of ${book.title}`);
    await act(async () => {
      fireEvent.error(coverImg);
    });

    expect(getCoverSpy).toHaveBeenCalledWith(book.id);
    expect(createUrlSpy).toHaveBeenCalled();
    expect(coverImg).toHaveAttribute('src', 'blob:test-bookcard-cover-url');

    getCoverSpy.mockRestore();
    createUrlSpy.mockRestore();
  });

  it('triggers background local cover warming when online mirror image loads', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const warmSpy = vi.spyOn(offlineStorage, 'warmCoverCache').mockImplementation(() => {});

    const book = mockBooks[0];
    render(<BookCard book={book} onPreviewClick={vi.fn()} />);

    const coverImg = screen.getByAltText(`Cover of ${book.title}`);
    fireEvent.load(coverImg);
    expect(warmSpy).toHaveBeenCalledWith(book.id);

    warmSpy.mockRestore();
  });

  it('triggers preview on Enter or Space key press on cover', () => {
    const handlePreview = vi.fn();
    const book = mockBooks[0];
    render(<BookCard book={book} onPreviewClick={handlePreview} />);

    const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
    fireEvent.keyDown(coverVisual, { key: 'Enter' });
    expect(handlePreview).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(coverVisual, { key: ' ' });
    expect(handlePreview).toHaveBeenCalledTimes(2);
  });

  it('updates cursor tooltip to Add to Favorites and Add to Bookshelf when hovering action buttons', () => {
    vi.useFakeTimers();
    const book = mockBooks[0];
    render(<BookCard book={book} onPreviewClick={vi.fn()} />);

    const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
    fireEvent.mouseEnter(coverVisual);
    fireEvent.mouseMove(coverVisual, { clientX: 100, clientY: 100 });

    const likeButton = screen.getByRole('button', { name: /Add to favorites/i });
    fireEvent.mouseEnter(likeButton);

    expect(screen.getByText(/Add to Favorites/i)).toBeInTheDocument();

    const saveButton = screen.getByRole('button', { name: /Save to bookshelf/i });
    fireEvent.mouseEnter(saveButton);

    expect(screen.getByText(/Add to Bookshelf/i)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('opens confirmation modal when removing from favorites and removes only when confirmed', () => {
    const book = mockBooks[0];
    useBookshelfStore.getState().toggleFavoriteBook(book);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);

    render(<BookCard book={book} activeView="bookshelf" />);

    const removeBtn = screen.getByRole('button', { name: /Remove from favorites/i });

    // Click 1: opens confirmation modal, does NOT remove yet
    fireEvent.click(removeBtn);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);
    expect(screen.getByTestId('remove-favorite-dialog')).toBeInTheDocument();

    // Confirm removal in modal
    fireEvent.click(screen.getByRole('button', { name: /Remove Favorite/i }));
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(false);
    expect(screen.queryByTestId('remove-favorite-dialog')).not.toBeInTheDocument();
  });

  it('cancels favorite removal when Cancel is clicked in confirmation modal', () => {
    const book = mockBooks[0];
    useBookshelfStore.getState().toggleFavoriteBook(book);

    render(<BookCard book={book} activeView="bookshelf" />);

    const removeBtn = screen.getByRole('button', { name: /Remove from favorites/i });
    fireEvent.click(removeBtn);

    expect(screen.getByTestId('remove-favorite-dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('remove-favorite-dialog')).not.toBeInTheDocument();
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);
  });

  it('opens confirmation modal when removing from bookshelf and supports cancel or confirm', () => {
    const book = mockBooks[0];
    useBookshelfStore.getState().toggleSaveBook(book);
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(true);

    render(<BookCard book={book} />);

    const removeShelfBtn = screen.getByRole('button', { name: /Remove from bookshelf/i });
    fireEvent.click(removeShelfBtn);
    expect(screen.getByTestId('remove-bookshelf-dialog')).toBeInTheDocument();
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(true);

    // Cancel keeps book saved
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(true);

    // Reopen and confirm removal
    fireEvent.click(removeShelfBtn);
    fireEvent.click(screen.getByRole('button', { name: /Remove from Shelf/i }));
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(false);
  });

  it('renders Protected (GB) badge and disabled Restricted button when book is protected in UK', () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });

    const christieBook: any = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      subjects: ['Detective and mystery stories'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 500,
    };

    render(<BookCard book={christieBook} />);

    expect(screen.getByText('Protected (GB)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Read The Mysterious Affair at Styles/i })).not.toBeInTheDocument();
    const restrictedBtn = screen.getByRole('button', { name: /is restricted in GB/i });
    expect(restrictedBtn).toBeDisabled();
    expect(restrictedBtn).toHaveTextContent('Restricted');

    // Get button should also be disabled
    const getBtn = screen.getByRole('button', { name: /Download unavailable for The Mysterious Affair at Styles in GB/i });
    expect(getBtn).toBeDisabled();
  });

  it('isolates tooltips and disables rating click when a book is restricted on favorites/bookshelf views', () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('MX');
    });

    const fitzgeraldBook: any = {
      id: 64317,
      title: 'The Great Gatsby',
      authors: [{ name: 'Fitzgerald, F. Scott', birth_year: 1896, death_year: 1940 }],
      translators: [],
      subjects: ['Rich people -- Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 12000,
    };

    const handlePreview = vi.fn();

    const { rerender } = render(
      <BookCard
        book={fitzgeraldBook}
        activeView="bookshelf"
        onPreviewClick={handlePreview}
      />
    );

    // On favorites view with restricted book, "Click to rate or change reading status" should NOT be present
    expect(screen.queryByTitle('Click to rate or change reading status')).not.toBeInTheDocument();

    // The Protected (MX) badge must display the legal evaluation tooltip
    const protectedBadge = screen.getByText('Protected (MX)');
    expect(protectedBadge).toBeInTheDocument();
    expect(protectedBadge).toHaveAttribute(
      'title',
      expect.stringMatching(/Deceased in 1940\. Protected under Life \+ 100/i)
    );

    // Clicking the reads element should NOT trigger handleCoverClick/onPreviewClick
    const readsElement = screen.getByText(/12k reads/i);
    fireEvent.click(readsElement);
    expect(handlePreview).not.toHaveBeenCalled();

    // In contrast, an available book on favorites view DOES have "Click to rate or change reading status"
    act(() => {
      useJurisdictionStore.getState().setCountry('US');
    });

    rerender(
      <BookCard
        book={fitzgeraldBook}
        activeView="bookshelf"
        onPreviewClick={handlePreview}
      />
    );

    expect(screen.getByTitle('Click to rate or change reading status')).toBeInTheDocument();
  });

  it('applies opacity and grayscale to cover image when book is restricted', () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });

    const restrictedBookWithCover: any = {
      id: 864,
      title: 'Restricted Title With Cover',
      authors: [{ name: 'Modern Author', birth_year: 1940, death_year: 1995 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {
        'image/jpeg': 'https://example.com/cover.jpg',
      },
      download_count: 100,
    };

    render(<BookCard book={restrictedBookWithCover} />);

    const coverImg = screen.getByAltText('Cover of Restricted Title With Cover');
    expect(coverImg.className).toContain('opacity-80');
    expect(coverImg.className).toContain('grayscale');
    expect(coverImg.className).toContain('contrast-[1.05]');
    expect(coverImg.className).not.toContain('grayscale-[35%]');
  });

  it('opens unconstrained popover when clicking +N tag and invokes onTopicClick', () => {
    const onTopicClick = vi.fn();
    const bookWithManyTags: any = {
      id: 999,
      title: 'Multigenre Masterpiece',
      authors: [{ name: 'Polymath, Author', birth_year: 1800, death_year: 1860 }],
      translators: [],
      subjects: [
        'Science fiction',
        'Gothic fiction',
        'Detective and mystery stories',
        'Courtship -- Fiction',
        'Philosophy',
      ],
      bookshelves: ['Precursors of Science Fiction', 'Romantic Fiction', 'Category: British Literature'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 1200,
    };

    render(<BookCard book={bookWithManyTags} onTopicClick={onTopicClick} />);

    // Click on the +N overflow button
    const plusButtons = screen.getAllByRole('button', { name: /more topics for Multigenre Masterpiece/i });
    expect(plusButtons.length).toBeGreaterThan(0);
    fireEvent.click(plusButtons[0]);

    // Popover is open
    expect(screen.getByText(/All Topics/i)).toBeInTheDocument();

    // Verify unconstrained container class
    const popoverHeading = screen.getByText(/All Topics/i);
    const popoverContainer = popoverHeading.closest('.space-y-1\\.5') || popoverHeading.parentElement?.parentElement;
    const tagList = popoverContainer?.querySelector('.overflow-y-auto');
    expect(tagList?.className).toContain('max-h-[min(320px,65vh)]');

    // Verify Category: prefix was stripped
    expect(screen.getByText('British Literature')).toBeInTheDocument();

    // Click a semantic button topic inside the popover
    const topicTag = screen.getByRole('button', { name: 'British Literature' });
    fireEvent.click(topicTag);
    expect(onTopicClick).toHaveBeenCalledWith('British Literature');

    // Popover closes after selecting a topic
    expect(screen.queryByText(/All Topics/i)).not.toBeInTheDocument();

    // Reopen popover using desktop button if available and close with close button
    if (plusButtons.length > 1) {
      fireEvent.click(plusButtons[1]);
    } else {
      fireEvent.click(plusButtons[0]);
    }
    expect(screen.getByText(/All Topics/i)).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: /Close topic list/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByText(/All Topics/i)).not.toBeInTheDocument();

    // Reopen and close via outside pointerdown
    fireEvent.click(plusButtons[0]);
    expect(screen.getByText(/All Topics/i)).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText(/All Topics/i)).not.toBeInTheDocument();
  });

  it('enforces min-w-0 on card root and inner metadata flex column to prevent mobile grid blowout', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const card = screen.getByTestId(`book-card-${book.id}`);
    expect(card).toHaveClass('min-w-0');

    const title = screen.getByText('Pride and Prejudice');
    const metadataColumn = title.closest('.min-w-0');
    expect(metadataColumn).toBeInTheDocument();
  });

  it('preserves neutral editorial card border, shadow-booksaw elevation, and clean topic badges without orange hover borders', () => {
    const book = mockBooks[0];
    render(<BookCard book={book} onPreviewClick={vi.fn()} onTopicClick={vi.fn()} />);

    const card = screen.getByTestId(`book-card-${book.id}`);
    expect(card).toHaveClass('border-border', 'shadow-booksaw', 'hover:shadow-booksaw-hover');
    expect(card).not.toHaveClass('shadow-xs', 'hover:border-primary/50');

    const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
    expect(coverVisual).toHaveClass('border-b', 'border-border', 'bg-muted', 'dark:bg-secondary/30');

    const likeBtn = screen.getByLabelText('Add to favorites');
    expect(likeBtn).toHaveClass('bg-card', 'border', 'border-border');

    const saveBtn = screen.getByLabelText('Save to bookshelf');
    expect(saveBtn).toHaveClass('bg-card', 'border', 'border-border');

    const topicBadges = screen.getAllByText('Classics');
    expect(topicBadges.length).toBeGreaterThan(0);
    for (const badge of topicBadges) {
      expect(badge).toHaveClass('border-border', 'text-foreground', 'hover:text-primary');
      expect(badge).not.toHaveClass('group-hover:border-primary/60', 'hover:bg-primary/10', 'bg-muted/40');
    }

    const overflowBtn = screen.getAllByRole('button', { name: /more topics/i })[0];
    fireEvent.click(overflowBtn);
    const popoverTag = screen.getByText('Courtship');
    expect(popoverTag).toHaveClass('border-border', 'hover:bg-muted/80', 'hover:text-primary');
    expect(popoverTag).not.toHaveClass('hover:border-primary');
  });

  it('renders interactive #ID pill instead of reading status badges, handles direct tag clicks, restricted cover clicks, and favorite/bookshelf tooltips', () => {
    const book = mockBooks[0];
    const onPreviewClick = vi.fn();
    const onDownloadClick = vi.fn();
    const onTopicClick = vi.fn();

    // Seed saved, favorite, 5-star rating, and reading status
    useBookshelfStore.getState().toggleSaveBook(book);
    useBookshelfStore.getState().toggleFavoriteBook(book);
    useBookshelfStore.setState({
      bookRatings: { [book.id]: 5 },
      bookStatuses: { [book.id]: 'currently_reading' },
    });

    const { rerender } = render(
      <BookCard
        book={book}
        activeView="bookshelf"
        onPreviewClick={onPreviewClick}
        onDownloadClick={onDownloadClick}
        onTopicClick={onTopicClick}
      />
    );

    const copyIdBtn = screen.getByTestId(`book-card-copy-id-${book.id}`);
    expect(copyIdBtn).toHaveTextContent(`#${book.id}`);
    expect(copyIdBtn).toHaveClass('shrink-0', 'whitespace-nowrap');
    expect(screen.queryByText('📖 Reading')).not.toBeInTheDocument();
    expect(screen.queryByText('Public Domain')).not.toBeInTheDocument();

    // Verify reading status updates never swap #ID back to legacy status pills
    act(() => {
      useBookshelfStore.setState({ bookStatuses: { [book.id]: 'finished' } });
    });
    rerender(
      <BookCard
        book={book}
        activeView="bookshelf"
        onPreviewClick={onPreviewClick}
        onDownloadClick={onDownloadClick}
        onTopicClick={onTopicClick}
      />
    );
    expect(screen.queryByText('✓ Finished')).not.toBeInTheDocument();
    expect(screen.getByTestId(`book-card-copy-id-${book.id}`)).toHaveTextContent(`#${book.id}`);

    act(() => {
      useBookshelfStore.setState({ bookStatuses: { [book.id]: 'want_to_read' } });
    });
    rerender(
      <BookCard
        book={book}
        activeView="bookshelf"
        onPreviewClick={onPreviewClick}
        onDownloadClick={onDownloadClick}
        onTopicClick={onTopicClick}
      />
    );
    expect(screen.queryByText('🔖 Want to Read')).not.toBeInTheDocument();
    expect(screen.getByTestId(`book-card-copy-id-${book.id}`)).toHaveTextContent(`#${book.id}`);
    expect(screen.getByText('5/5')).toBeInTheDocument();

    // Click primary tag badge directly
    const primaryTags = screen.getAllByText('Classics');
    fireEvent.click(primaryTags[0]);
    expect(onTopicClick).toHaveBeenCalledWith('Classics');
    if (primaryTags[1]) {
      fireEvent.click(primaryTags[1]);
    }

    // Hover favorite & bookshelf buttons when saved & favorited
    const coverVisual = screen.getByLabelText(`Click to preview quotes for ${book.title}`);
    fireEvent.mouseMove(coverVisual, { clientX: 120, clientY: 160 });

    const favBtn = screen.getByRole('button', { name: /Remove from favorites/i });
    fireEvent.mouseEnter(favBtn);
    expect(screen.getByText('Remove from Favorites')).toBeInTheDocument();
    fireEvent.mouseLeave(favBtn);

    // Hover bookshelf button when saved -> 'Remove from Bookshelf'
    fireEvent.mouseMove(coverVisual, { clientX: 120, clientY: 160 });
    const saveBtn = screen.getByRole('button', { name: /Remove from bookshelf/i });
    fireEvent.mouseEnter(saveBtn);
    expect(screen.getByText('Remove from Bookshelf')).toBeInTheDocument();
    fireEvent.mouseLeave(saveBtn);

    // Restricted book cover click with onPreviewClick vs fallback to onDownloadClick
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });
    const restrictedBook = {
      ...book,
      id: 865,
      authors: [{ name: 'Modern, Author', birth_year: 1930, death_year: 1995 }],
    };
    rerender(
      <BookCard
        book={restrictedBook}
        onPreviewClick={onPreviewClick}
        onDownloadClick={onDownloadClick}
      />
    );
    fireEvent.click(screen.getByLabelText(`Click to preview quotes for ${restrictedBook.title}`));
    expect(onPreviewClick).toHaveBeenCalledWith(restrictedBook, expect.any(Object));

    rerender(<BookCard book={restrictedBook} onDownloadClick={onDownloadClick} />);
    const cardEl = screen.getByTestId('book-card-865');
    const coverTrigger = cardEl.firstElementChild?.querySelector('button') as HTMLButtonElement;
    expect(coverTrigger).not.toBeNull();
    fireEvent.click(coverTrigger);
    expect(onDownloadClick).toHaveBeenCalledWith(restrictedBook);
  });

  it('renders interactive Downloaded badge on cover when isOffline is true and handles click', () => {
    const book = mockBooks[0];
    const handleRemoveOffline = vi.fn();
    const { rerender } = render(
      <BookCard book={book} isOffline={false} onRemoveOfflineClick={handleRemoveOffline} />
    );
    expect(screen.queryByTestId(`book-card-offline-badge-${book.id}`)).not.toBeInTheDocument();

    rerender(<BookCard book={book} isOffline={true} onRemoveOfflineClick={handleRemoveOffline} />);
    const badge = screen.getByTestId(`book-card-offline-badge-${book.id}`);
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Downloaded');
    expect(badge).toHaveTextContent('Remove');
    expect(badge.querySelector('span.group-hover\\:hidden')).toHaveTextContent('Downloaded');
    expect(badge.querySelector('span.group-hover\\:inline')).toHaveTextContent('Remove');
    expect(badge).toHaveClass('group-hover:text-destructive');

    fireEvent.click(badge);
    expect(handleRemoveOffline).toHaveBeenCalledWith(book);
  });

  it('dims cover, shows Not Downloaded status, and disables Read and Get buttons when network is offline and book is not cached, while keeping them active when cached', async () => {
    const book = mockBooks[0];
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    const { rerender } = render(<BookCard book={book} isOffline={false} />);
    const offlineReadBtn = screen.getByRole('button', { name: `Read ${book.title} (Unavailable offline)` });
    expect(offlineReadBtn).toBeDisabled();
    expect(offlineReadBtn).toHaveTextContent('Offline');

    const offlineGetBtn = screen.getByRole('button', { name: `Download unavailable for ${book.title} (Offline)` });
    expect(offlineGetBtn).toBeDisabled();

    expect(screen.getByTestId(`book-card-unavailable-offline-${book.id}`)).toHaveTextContent('Not Downloaded');
    expect(screen.queryByTestId(`book-card-copy-id-${book.id}`)).not.toBeInTheDocument();
    const coverImg = screen.getByAltText(`Cover of ${book.title}`);
    expect(coverImg).toHaveClass('opacity-65', 'grayscale-[35%]');

    rerender(<BookCard book={book} isOffline={true} />);
    const activeReadLink = screen.getByRole('link', { name: `Read ${book.title}` });
    expect(activeReadLink).toHaveAttribute('href', `/read/${book.id}`);
    expect(activeReadLink).toHaveAttribute('title', `Read ${book.title} in Focus Reader`);
    const activeGetBtn = screen.getByRole('button', { name: `Download options for ${book.title}` });
    expect(activeGetBtn).not.toBeDisabled();
    expect(activeGetBtn).toHaveAttribute('title', 'Download options (TXT, HTML, EPUB, Offline)');
    expect(screen.queryByTestId(`book-card-unavailable-offline-${book.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`book-card-copy-id-${book.id}`)).toHaveTextContent(`#${book.id}`);

    networkSpy.mockRestore();
  });

  it('separates clickable Title (/compendium?book=:id), clickable Author (/compendium?author=...), and standalone Copy Link button', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const book = mockBooks[0];
    render(<BookCard book={book} />);

    const titleLink = screen.getByRole('link', { name: 'Pride and Prejudice' });
    expect(titleLink).toHaveAttribute('href', `/compendium?book=${book.id}`);

    const readLink = screen.getByRole('link', { name: `Read ${book.title}` });
    expect(readLink).toHaveAttribute('href', `/read/${book.id}`);

    const authorLink = screen.getByRole('link', { name: 'Jane Austen' });
    expect(authorLink).toHaveAttribute('href', '/compendium?author=Austen%2C%20Jane');

    const copyBtn = screen.getByTestId(`book-card-copy-meta-${book.id}`);
    expect(copyBtn).toHaveAttribute('data-copy-book-id', String(book.id));
    expect(copyBtn).toHaveAttribute(
      'data-tooltip',
      'Pride and Prejudice — by Jane Austen'
    );

    fireEvent.click(copyBtn);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId(`copy-book-link-indicator-${book.id}`)).toHaveTextContent(
      'Copied!'
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('copies #ID pill on click across catalog and favorites without opening preview, and reverts feedback after 1800ms', () => {
    vi.useFakeTimers();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const book = mockBooks[0];
    const handlePreview = vi.fn();

    render(<BookCard book={book} activeView="bookshelf" onPreviewClick={handlePreview} />);

    const copyIdBtn = screen.getByTestId(`book-card-copy-id-${book.id}`);
    expect(copyIdBtn).toHaveAttribute('aria-label', `Copy book ID #${book.id}`);
    expect(copyIdBtn).toHaveAttribute('title', `Copy #${book.id} to search by ID`);
    expect(copyIdBtn).toHaveTextContent(`#${book.id}`);

    fireEvent.click(copyIdBtn);
    expect(writeTextMock).toHaveBeenCalledWith(`#${book.id}`);
    expect(copyIdBtn).toHaveTextContent('Copied');
    expect(copyIdBtn).toHaveAttribute('aria-label', `Copied #${book.id}`);
    expect(handlePreview).not.toHaveBeenCalled();

    // Clicking the left interactive reads/rating trigger on Favorites opens preview without copying ID
    const readsTrigger = screen.getByTitle('Click to rate or change reading status');
    fireEvent.click(readsTrigger);
    expect(handlePreview).toHaveBeenCalledWith(book, expect.any(Object));
    expect(writeTextMock).toHaveBeenCalledTimes(1);

    // Reverting after 1800ms restores #ID display
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(copyIdBtn).toHaveTextContent(`#${book.id}`);
    expect(copyIdBtn).toHaveAttribute('aria-label', `Copy book ID #${book.id}`);

    vi.useRealTimers();
  });

  it('extracts stage halo and metadata top-spill CSS variables on image load and suppresses them when blocked or failed', async () => {
    const book = mockBooks[0];
    const pixelBuf = new Uint8ClampedArray(SAMPLE_GRID_SIZE * SAMPLE_GRID_SIZE * 4);
    for (let i = 0; i < SAMPLE_GRID_SIZE * SAMPLE_GRID_SIZE; i += 1) {
      const o = i * 4;
      const isPrimary = i < 160;
      pixelBuf[o] = isPrimary ? 185 : 30;
      pixelBuf[o + 1] = isPrimary ? 28 : 64;
      pixelBuf[o + 2] = isPrimary ? 28 : 175;
      pixelBuf[o + 3] = 255;
    }

    const offlineStorage = await import('@/lib/offline-storage');
    const networkModule = await import('@/hooks/useNetworkStatus');
    const getCoverSpy = vi.spyOn(offlineStorage, 'getOfflineBookCover').mockResolvedValue(null);
    const warmSpy = vi.spyOn(offlineStorage, 'warmCoverCache').mockImplementation(() => {});
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: true,
      isOffline: false,
    });
    const ctxSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: pixelBuf })),
    } as unknown as CanvasRenderingContext2D);

    try {
      let utils!: ReturnType<typeof render>;
      await act(async () => {
        utils = render(<BookCard book={book} isOffline={true} activeView="catalog" />);
      });
      const { rerender, unmount } = utils;

      const cardEl = screen.getByTestId(`book-card-${book.id}`);
      const coverAura = screen.getByTestId('book-card-cover-aura');
      const coverAuraFill = screen.getByTestId('book-card-cover-aura-fill');
      const metaSpill = screen.getByTestId('book-card-meta-spill');
      const metaSpillFill = screen.getByTestId('book-card-meta-spill-fill');

      expect(coverAura).toHaveAttribute('aria-hidden', 'true');
      expect(coverAura).toHaveClass('opacity-0', 'z-0');
      expect(coverAuraFill).toHaveClass('book-card-cover-halo');
      expect(coverAuraFill.style.opacity).toBe('0');
      expect(metaSpill).toHaveClass('opacity-0', 'z-0', 'overflow-hidden');
      expect(metaSpillFill).toHaveClass('book-card-meta-spill');
      expect(metaSpillFill.style.opacity).toBe('0');

      const img = screen.getByAltText(`Cover of ${book.title}`) as HTMLImageElement;
      Object.defineProperty(img, 'complete', { value: true, configurable: true });
      Object.defineProperty(img, 'naturalWidth', { value: 200, configurable: true });
      Object.defineProperty(img, 'naturalHeight', { value: 300, configurable: true });

      await act(async () => {
        fireEvent.load(img);
      });

      expect(warmSpy).toHaveBeenCalledWith(book.id);
      expect(coverAura).toHaveClass('opacity-100');
      expect(metaSpill).toHaveClass('opacity-100');
      expect(cardEl.style.getPropertyValue('--bookmark-cover-light-primary')).toMatch(
        /^#[0-9a-f]{6}$/
      );
      expect(cardEl.style.getPropertyValue('--bookmark-cover-light-secondary')).toMatch(
        /^#[0-9a-f]{6}$/
      );
      expect(cardEl.style.getPropertyValue('--bookmark-cover-dark-primary')).toMatch(
        /^#[0-9a-f]{6}$/
      );
      expect(cardEl.style.getPropertyValue('--bookmark-cover-dark-secondary')).toMatch(
        /^#[0-9a-f]{6}$/
      );
      expect(Number(coverAuraFill.style.opacity)).toBeGreaterThanOrEqual(MIN_AURA_INTENSITY);
      expect(Number(coverAuraFill.style.opacity)).toBeLessThanOrEqual(MAX_AURA_INTENSITY);
      expect(metaSpillFill.style.opacity).toBe(coverAuraFill.style.opacity);

      // Suppress when unavailable offline
      networkSpy.mockReturnValue({ isOnline: false, isOffline: true });
      await act(async () => {
        rerender(<BookCard book={book} isOffline={false} activeView="bookshelf" />);
      });
      expect(coverAura).toHaveClass('opacity-0');
      expect(metaSpill).toHaveClass('opacity-0');
      expect(cardEl.style.getPropertyValue('--bookmark-cover-light-primary')).toBe('transparent');

      networkSpy.mockReturnValue({ isOnline: true, isOffline: false });
      await act(async () => {
        rerender(<BookCard book={{ ...book }} isOffline={false} activeView="bookshelf" />);
      });
      expect(coverAura).toHaveClass('opacity-100');
      expect(metaSpill).toHaveClass('opacity-100');

      // Suppress when legally restricted under non-US jurisdiction
      await act(async () => {
        useJurisdictionStore.getState().setCountry('RO');
        rerender(
          <BookCard
            book={{
              ...book,
              authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
            }}
            isOffline={true}
            activeView="bookshelf"
          />
        );
      });
      expect(screen.getByTestId('book-card-cover-aura')).toHaveClass('opacity-0');
      expect(screen.getByTestId('book-card-meta-spill')).toHaveClass('opacity-0');

      // Synchronous LRU restoration on remount
      unmount();
      useJurisdictionStore.getState().setCountry('US');
      await act(async () => {
        render(<BookCard book={book} isOffline={true} activeView="catalog" />);
      });
      expect(screen.getByTestId('book-card-cover-aura')).toHaveClass('opacity-100');
      expect(screen.getByTestId('book-card-meta-spill')).toHaveClass('opacity-100');

      // Monochrome B&W cover keeps both layers suppressed cleanly
      clearCoverPaletteCache();
      pixelBuf.fill(240);
      const monoImg = screen.getByAltText(`Cover of ${book.title}`) as HTMLImageElement;
      Object.defineProperty(monoImg, 'complete', { value: true, configurable: true });
      Object.defineProperty(monoImg, 'naturalWidth', { value: 200, configurable: true });
      await act(async () => {
        fireEvent.load(monoImg);
      });
      expect(screen.getByTestId('book-card-cover-aura')).toHaveClass('opacity-0');
      expect(screen.getByTestId('book-card-meta-spill')).toHaveClass('opacity-0');

      // Image error keeps both layers suppressed cleanly
      await act(async () => {
        fireEvent.error(monoImg);
      });
      expect(screen.getByTestId('book-card-cover-aura')).toHaveClass('opacity-0');
      expect(screen.getByTestId('book-card-meta-spill')).toHaveClass('opacity-0');
    } finally {
      ctxSpy.mockRestore();
      getCoverSpy.mockRestore();
      networkSpy.mockRestore();
      warmSpy.mockRestore();
    }
  });

  it('keeps overlay actions outside the cover button, renders keyboard topic buttons, and closes tag popover on Escape', () => {
    const book = mockBooks[0];
    const handleTopicClick = vi.fn();
    render(
      <BookCard
        book={book}
        isOffline={true}
        onPreviewClick={vi.fn()}
        onTopicClick={handleTopicClick}
      />
    );

    // Cover trigger button is a sibling of overlay buttons (no invalid nested interactive controls)
    const coverBtn = screen.getByRole('button', { name: `Click to preview quotes for ${book.title}` });
    const offlineBtn = screen.getByTestId(`book-card-offline-badge-${book.id}`);
    const favBtn = screen.getByRole('button', { name: /Add to favorites/i });
    expect(coverBtn.contains(offlineBtn)).toBe(false);
    expect(coverBtn.contains(favBtn)).toBe(false);

    // Interactive topic tags are native <button type="button"> elements
    const topicBtns = screen.getAllByRole('button', { name: 'Classics' });
    expect(topicBtns.length).toBeGreaterThan(0);

    // +N overflow button exposes ARIA expanded state and dismisses cleanly on Escape
    const overflowBtn = screen.getAllByRole('button', { name: /more topics/i })[0];
    expect(overflowBtn).toHaveAttribute('aria-haspopup', 'true');
    expect(overflowBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(overflowBtn);
    expect(overflowBtn).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: /All topics for/i });
    expect(dialog).toBeInTheDocument();
    expect(overflowBtn).toHaveAttribute('aria-controls', dialog.id);
    expect(screen.getByText(/All Topics \(/i)).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(overflowBtn).toHaveAttribute('aria-expanded', 'false');
    expect(overflowBtn).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('dialog', { name: /All topics for/i })).not.toBeInTheDocument();
  });
});


