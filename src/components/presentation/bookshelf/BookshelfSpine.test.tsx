import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BookshelfSpine } from './BookshelfSpine';
import type { CatalogBook } from '@/mocks/handlers';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';

const mockBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction', 'Sisters -- Fiction'],
  bookshelves: ['Best Books Ever'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {
    'text/html': 'https://www.gutenberg.org/ebooks/1342.html.images',
    'application/epub+zip': 'https://www.gutenberg.org/ebooks/1342.epub3.images',
    'image/jpeg': 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
  },
  download_count: 50000,
};

describe('BookshelfSpine Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
  });

  it('renders spine title, author, and handles keyboard interaction', () => {
    const handleSpineClick = vi.fn();
    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        readingProgress={50}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={handleSpineClick}
      />
    );

    expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThan(0);
    expect(screen.getByText('Austen')).toBeInTheDocument();

    const spineOuter = screen.getByTestId('shelf-book-1342');
    const spineButton = spineOuter.firstElementChild as HTMLElement;
    expect(spineOuter).not.toHaveAttribute('role');
    expect(spineButton).toHaveAttribute('role', 'button');
    expect(spineButton).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(spineButton, { key: 'Enter' });
    expect(handleSpineClick).toHaveBeenCalledWith(mockBook);

    fireEvent.keyDown(spineButton, { key: ' ' });
    expect(handleSpineClick).toHaveBeenCalledTimes(2);
  });

  it('triggers quick actions from desktop hover card', () => {
    const handleBookClick = vi.fn();
    const handleDownload = vi.fn();
    const handleToggleSave = vi.fn();
    const handleToggleFavorite = vi.fn();

    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        readingProgress={75}
        isSaved={true}
        isFavorite={true}
        onToggleSave={handleToggleSave}
        onToggleFavorite={handleToggleFavorite}
        onSpineClick={vi.fn()}
        onBookClick={handleBookClick}
        onDownloadClick={handleDownload}
      />
    );

    expect(screen.getByText('75% read')).toBeInTheDocument();

    const hoverCard = screen.getByText('75% read').closest('div.absolute') as HTMLElement;
    expect(hoverCard).toHaveClass('hidden', 'lg:group-hover:flex', 'lg:group-focus-within:flex');
    const spineButton = screen.getByTestId('shelf-book-1342').firstElementChild as HTMLElement;
    expect(spineButton.contains(hoverCard)).toBe(false);

    const readBtn = screen.getByLabelText('Open reader for Pride and Prejudice');
    fireEvent.click(readBtn);
    expect(handleBookClick).toHaveBeenCalledWith(mockBook);

    const downloadBtn = screen.getByLabelText('Download formats for Pride and Prejudice');
    fireEvent.click(downloadBtn);
    expect(handleDownload).toHaveBeenCalledWith(mockBook);

    const saveBtn = screen.getByLabelText('Remove from bookshelf');
    fireEvent.click(saveBtn);
    expect(handleToggleSave).not.toHaveBeenCalled();
    expect(screen.getByTestId('remove-bookshelf-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(handleToggleSave).not.toHaveBeenCalled();

    fireEvent.click(saveBtn);
    fireEvent.click(screen.getByRole('button', { name: /Remove from Shelf/i }));
    expect(handleToggleSave).toHaveBeenCalledWith(mockBook);

    const likeBtn = screen.getByLabelText('Remove from favorites');
    fireEvent.click(likeBtn);
    expect(handleToggleFavorite).not.toHaveBeenCalled();
    expect(screen.getByTestId('remove-favorite-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Remove Favorite/i }));
    expect(handleToggleFavorite).toHaveBeenCalledWith(mockBook);
  });

  it('renders offline indicator and fires onToggleOffline, onToggleSave, and onToggleFavorite when not saved/favorited', () => {
    const handleToggleOffline = vi.fn();
    const handleToggleSave = vi.fn();
    const handleToggleFavorite = vi.fn();
    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={false}
        isFavorite={false}
        isOffline={true}
        onToggleSave={handleToggleSave}
        onToggleFavorite={handleToggleFavorite}
        onToggleOffline={handleToggleOffline}
        onSpineClick={vi.fn()}
      />
    );

    // Redundant top Downloaded pill is removed; offline action is consolidated into bottom 4-state button
    expect(screen.queryByTitle(/Downloaded for offline reading — Click to remove/i)).toBeNull();
    const offlineBtn = screen.getByLabelText(`Remove offline copy of ${mockBook.title}`);
    expect(offlineBtn).toBeInTheDocument();
    expect(offlineBtn).toHaveClass('flex', 'items-center', 'justify-center');
    fireEvent.click(offlineBtn);
    expect(handleToggleOffline).toHaveBeenCalledWith(mockBook);

    // Immediate add when not saved / not favorite
    fireEvent.click(screen.getByLabelText('Save to bookshelf'));
    expect(handleToggleSave).toHaveBeenCalledWith(mockBook);

    fireEvent.click(screen.getByLabelText('Add to favorites'));
    expect(handleToggleFavorite).toHaveBeenCalledWith(mockBook);
  });

  it('renders cursor-following portal tooltip on hover card button hover', () => {
    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={false}
        isFavorite={false}
        isOffline={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
      />
    );

    const saveBtn = screen.getByLabelText('Save to bookshelf');
    const hoverCard = saveBtn.closest('div.absolute') as HTMLElement;

    // Simulate mouse move to establish cursor position
    fireEvent.mouseMove(hoverCard, { clientX: 200, clientY: 300 });

    // Hover save button
    fireEvent.mouseEnter(saveBtn);

    expect(screen.getByTestId(`spine-tooltip-${mockBook.id}`)).toBeInTheDocument();
    expect(screen.getByText('Save to Bookshelf')).toBeInTheDocument();

    // Hover offline button
    const offlineBtn = screen.getByLabelText(`Download ${mockBook.title} for offline reading`);
    fireEvent.mouseEnter(offlineBtn);
    expect(screen.getByText('Save for Offline Reading')).toBeInTheDocument();

    // Leave button
    fireEvent.mouseLeave(offlineBtn);
    expect(screen.queryByTestId(`spine-tooltip-${mockBook.id}`)).not.toBeInTheDocument();
  });

  it('renders muted spine, restriction badge, banner, and disabled buttons for copyright-protected books', async () => {
    const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
    act(() => {
      useJurisdictionStore.setState({ country: 'RO' });
    });

    const restrictedBook: CatalogBook = {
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
      download_count: 25000,
    };

    render(
      <BookshelfSpine
        book={restrictedBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={false}
        isOffline={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
      />
    );

    // Spine shows regional restriction badge
    expect(screen.getByTestId('spine-restricted-badge-863')).toBeInTheDocument();
    expect(screen.getByText('RO')).toBeInTheDocument();

    // Hover card shows Protected (RO) and restriction banner
    expect(screen.getByTestId('spine-card-restricted-863')).toBeInTheDocument();
    expect(screen.getByTestId('spine-restricted-banner-863')).toBeInTheDocument();

    // Read button is disabled
    const restrictedReadBtn = screen.getByRole('button', { name: `${restrictedBook.title} is restricted in RO` });
    expect(restrictedReadBtn).toBeDisabled();

    // Offline button is disabled
    const restrictedOfflineBtn = screen.getByRole('button', { name: `Offline storage unavailable for ${restrictedBook.title}` });
    expect(restrictedOfflineBtn).toBeDisabled();

    act(() => {
      useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
    });
  });

  it('renders embossed 5-star spine stamp, multi-shelf Move to Shelf selector, full tooltip matrix, and router fallback', async () => {
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    const { useReaderStore } = await import('@/stores/useReaderStore');
    act(() => {
      useBookshelfStore.setState({ bookRatings: { 1342: 5 } });
    });

    const onMoveBookToShelf = vi.fn().mockResolvedValue(true);
    const onSpineClick = vi.fn();
    const anonymousBook: CatalogBook = {
      ...mockBook,
      authors: [],
    };

    render(
      <BookshelfSpine
        book={anonymousBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={true}
        isOffline={true}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={onSpineClick}
        cloudBookshelves={[
          { id: 'shelf-def', user_id: 'u1', name: 'General', is_default: true, is_public: false, created_at: '', updated_at: '' },
          { id: 'shelf-regency', user_id: 'u1', name: 'Regency Classics', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ]}
        cloudBookshelfItems={[
          { bookshelf_id: 'shelf-def', user_id: 'u1', book_id: 1342, created_at: '' },
        ]}
        userId="u1"
        onMoveBookToShelf={onMoveBookToShelf}
      />
    );

    // Anonymous author fallback
    expect(screen.getAllByText('Anonymous').length).toBeGreaterThan(0);

    // Embossed gold 5-star stamp on spine
    expect(screen.getByTitle('Rated 5/5 stars')).toBeInTheDocument();

    // Spine click on cloth spine button
    const spineButton = screen.getByTestId('shelf-book-1342').firstElementChild as HTMLElement;
    fireEvent.click(spineButton);
    expect(onSpineClick).toHaveBeenCalledWith(anonymousBook);

    // Hover Read, Download, Favorite, Bookshelf, Offline buttons to cover all tooltipContent branches
    const readBtn = screen.getByLabelText('Open reader for Pride and Prejudice');
    const hoverCard = readBtn.closest('div.absolute') as HTMLElement;
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(readBtn);
    expect(screen.getByText('Open Reader')).toBeInTheDocument();
    fireEvent.mouseLeave(readBtn);

    const offlineBtn = screen.getByLabelText(`Remove offline copy of ${mockBook.title}`);
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(offlineBtn);
    expect(screen.getByText('Remove Offline Copy')).toBeInTheDocument();
    fireEvent.mouseLeave(offlineBtn);

    const downloadBtn = screen.getByLabelText('Download formats for Pride and Prejudice');
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(downloadBtn);
    expect(screen.getByText('Download Formats (TXT, HTML, EPUB, Offline)')).toBeInTheDocument();
    fireEvent.mouseLeave(downloadBtn);

    const saveBtn = screen.getByLabelText('Remove from bookshelf');
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(saveBtn);
    expect(screen.getByText('Remove from Bookshelf')).toBeInTheDocument();
    fireEvent.mouseLeave(saveBtn);

    const favBtn = screen.getByLabelText('Remove from favorites');
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(favBtn);
    expect(screen.getByText('Remove from Favorites')).toBeInTheDocument();
    fireEvent.mouseLeave(favBtn);

    // Click Read when onBookClick is omitted -> opens reader store and pushes route
    fireEvent.click(readBtn);
    expect(useReaderStore.getState().currentBook?.id).toBe(1342);

    // Change Move to Shelf select value
    const shelfSelect = screen.getByLabelText('Move Pride and Prejudice to shelf');
    fireEvent.change(shelfSelect, { target: { value: 'shelf-regency' } });
    expect(onMoveBookToShelf).toHaveBeenCalledWith(1342, 'shelf-regency', 'u1');
  });

  it('renders loading spinner and disables offline toggle when isDownloadingOffline is true', () => {
    const { rerender } = render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={false}
        isOffline={false}
        isDownloadingOffline={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onToggleOffline={vi.fn()}
        onSpineClick={vi.fn()}
      />
    );

    const offlineBtn = screen.getByLabelText(`Download ${mockBook.title} for offline reading`);
    const hoverCard = offlineBtn.closest('div.absolute') as HTMLElement;
    fireEvent.mouseMove(hoverCard, { clientX: 150, clientY: 200 });
    fireEvent.mouseEnter(offlineBtn);
    expect(screen.getByText('Save for Offline Reading')).toBeInTheDocument();

    rerender(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={false}
        isOffline={false}
        isDownloadingOffline={true}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onToggleOffline={vi.fn()}
        onSpineClick={vi.fn()}
      />
    );

    const downloadingBtn = screen.getByLabelText(`Downloading ${mockBook.title} for offline reading`);
    expect(downloadingBtn).toBeDisabled();
    expect(screen.getByText('Saving for Offline...')).toBeInTheDocument();
  });

  it('disables Read and Save for offline reading on hover card when network is offline and book is not cached', async () => {
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={false}
        isOffline={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onToggleOffline={vi.fn()}
        onSpineClick={vi.fn()}
      />
    );

    const offlineReadBtn = screen.getByRole('button', {
      name: `Open reader for ${mockBook.title} (Unavailable offline)`,
    });
    expect(offlineReadBtn).toBeDisabled();
    expect(offlineReadBtn).toHaveTextContent('Offline');

    const saveOfflineBtn = screen.getByRole('button', {
      name: `Download ${mockBook.title} for offline reading`,
    });
    expect(saveOfflineBtn).toBeDisabled();

    const downloadFormatsBtn = screen.getByRole('button', {
      name: `Download formats for ${mockBook.title}`,
    });
    expect(downloadFormatsBtn).toBeDisabled();

    expect(screen.getByTestId(`spine-offline-unavailable-badge-${mockBook.id}`)).toHaveTextContent('OFF');
    expect(screen.getByTestId(`spine-card-offline-unavailable-${mockBook.id}`)).toHaveTextContent('Not Downloaded');
    expect(screen.getByTestId(`spine-offline-unavailable-banner-${mockBook.id}`)).toHaveTextContent('Unavailable Offline');

    networkSpy.mockRestore();
  });

  it('copies book share link when clicking unified Title + Author block without triggering spine or book navigation, and supports interactive star rating', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const onSpineClick = vi.fn();
    const onBookClick = vi.fn();

    render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={true}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={onSpineClick}
        onBookClick={onBookClick}
      />
    );

    const copyBlock = screen.getByTestId(`spine-copy-meta-${mockBook.id}`);
    expect(copyBlock).toHaveAttribute(
      'data-tooltip',
      'Pride and Prejudice — by Jane Austen'
    );

    fireEvent.click(copyBlock);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId(`copy-book-link-indicator-${mockBook.id}`)).toHaveTextContent(
      'Copied!'
    );
    expect(onSpineClick).not.toHaveBeenCalled();
    expect(onBookClick).not.toHaveBeenCalled();

    // Interactive rating inside hover card updates bookshelf store without bubbling
    const star4 = screen.getByRole('radio', { name: 'Rate 4 of 5 stars' });
    fireEvent.click(star4);
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    expect(useBookshelfStore.getState().bookRatings[1342]).toBe(4);
    expect(onSpineClick).not.toHaveBeenCalled();
  });

  it('applies physical drawn-out classes when isActive is true, and resting classes when false', () => {
    const { rerender } = render(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        isActive={false}
      />
    );

    const restingSpine = screen.getByTestId(`shelf-book-${mockBook.id}`);
    expect(restingSpine).not.toHaveAttribute('data-active-spine');
    expect(restingSpine).toHaveClass('hover:z-50');

    const innerRestingSpine = restingSpine.firstElementChild;
    expect(innerRestingSpine).toHaveClass('translate-y-0', 'scale-100', 'shadow-sm');
    expect(innerRestingSpine).not.toHaveClass('-translate-y-3.5');

    // Rerender with isActive=true (drawn out on touch / selection)
    rerender(
      <BookshelfSpine
        book={mockBook}
        bookIndex={0}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        isActive={true}
      />
    );

    const activeSpine = screen.getByTestId(`shelf-book-${mockBook.id}`);
    expect(activeSpine).toHaveAttribute('data-active-spine', 'true');
    expect(activeSpine).toHaveClass('z-30');

    const innerActiveSpine = activeSpine.firstElementChild;
    expect(innerActiveSpine).toHaveClass(
      '-translate-y-1',
      'scale-[1.07]',
      'z-30'
    );
    expect(innerActiveSpine).not.toHaveClass('-translate-y-3.5', 'ring-2', 'ring-primary/50', 'brightness-105');
  });

  it('renders fine-press binding archetype, top-to-bottom typography, board bevel, debossed groove, silk ribbon, progress bar, micro-dots, lazy cover, and Symposium trigger', async () => {
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    const { useReaderStore } = await import('@/stores/useReaderStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');

    act(() => {
      useBookshelfStore.setState({ bookStatuses: { [mockBook.id]: 'currently_reading' } });
      useReaderStore.setState({
        readingPositions: {
          [mockBook.id]: {
            chapterIndex: 2,
            chapterPage: 1,
            globalPage: 5,
            bookmarkRow: 4,
            bookmarkText: 'It is a truth universally acknowledged',
            lastReadAt: '2026-12-08T00:00:00Z',
          },
        },
      });
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-spine-1',
            book_id: mockBook.id,
            book_title: mockBook.title,
            host_id: 'u1',
            host_username: 'host_u',
            host_display_name: 'Host U',
            fellow_id: 'u2',
            fellow_username: 'shelley',
            fellow_display_name: 'Mary Shelley',
            status: 'active',
            host_chapter: 1,
            host_progress: 35,
            fellow_chapter: 1,
            fellow_progress: 30,
            created_at: '',
            updated_at: '',
          },
        ],
      });
    });

    const handleInviteSymposium = vi.fn();
    render(
      <BookshelfSpine
        book={{ ...mockBook, content_format: 'epub' }}
        bookIndex={0}
        rowLength={6}
        readingProgress={42}
        isSaved={true}
        isFavorite={true}
        isOffline={true}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        onInviteSymposiumClick={handleInviteSymposium}
      />
    );

    const spineEl = screen.getByTestId(`shelf-book-${mockBook.id}`);
    expect(spineEl).toHaveAttribute('data-archetype');
    expect(spineEl.querySelector('.spine-crown-bevel')).toBeInTheDocument();
    expect(spineEl.querySelector('.book-spine-groove')).toBeInTheDocument();
    const titleSpan = spineEl.firstElementChild?.querySelector('span.font-serif');
    expect(titleSpan).toHaveTextContent(mockBook.title);
    expect(titleSpan).toHaveClass('[writing-mode:vertical-rl]');
    expect(titleSpan).not.toHaveClass('rotate-180');
    expect(screen.getByTestId(`spine-bookmark-ribbon-${mockBook.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`spine-progress-bar-${mockBook.id}`)).toHaveStyle({ width: '42%' });
    expect(screen.getByTestId(`spine-offline-dot-${mockBook.id}`)).toHaveClass(
      'w-[5px]',
      'h-[5px]',
      'ring-1'
    );
    expect(screen.getByTestId(`spine-favorite-dot-${mockBook.id}`)).toHaveClass(
      'w-[5px]',
      'h-[5px]',
      'ring-1'
    );
    expect(screen.getByTestId(`spine-symposium-badge-${mockBook.id}`)).toBeInTheDocument();

    // Resting spine stays zero-network until hovered or focused
    expect(screen.queryByTestId(`shelf-cover-preview-${mockBook.id}`)).not.toBeInTheDocument();
    fireEvent.mouseEnter(spineEl);
    expect(screen.getByTestId(`shelf-cover-preview-${mockBook.id}`)).toBeInTheDocument();

    const hoverCard = screen.getByTestId(`spine-hover-card-${mockBook.id}`);
    expect(hoverCard).toHaveClass('left-0', 'translate-x-0');
    expect(screen.getByText('EPUB')).toBeInTheDocument();
    expect(screen.getByText('Reading')).toBeInTheDocument();

    const symposiumBtn = screen.getByTestId(`spine-hover-symposium-btn-${mockBook.id}`);
    expect(symposiumBtn).toHaveAttribute('data-symposium-state', 'active');
    fireEvent.click(symposiumBtn);
    expect(handleInviteSymposium).toHaveBeenCalledTimes(1);

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
      useBookshelfStore.getState().clearBookshelf();
      useReaderStore.getState().closeReader();
    });
  });

  it('renders 3D board depth slivers, genre textures, angle-preserving hover lift, directional leans, and omits TXT badge', () => {
    const baseSpec = {
      palette: {
        name: 'oatmeal-sand',
        swatchClass: 'spine-swatch-sand',
        isLightSurface: true,
        accent: '#b07b47',
      },
      archetype: 'classic-rule' as const,
      genreFamily: 'poetry-literature' as const,
      materialTexture: 'laid-paper' as const,
      textureClass: 'spine-texture-laid-paper',
      textureOffsetPx: 8,
      heightPx: 264,
      widthPx: 54,
      titleLines: 1 as const,
      titleScale: 'folio' as const,
      formatBadgeLabel: null,
    };

    const neighborBook: CatalogBook = { ...mockBook, id: 2, title: 'Leaning End Volume', content_format: 'txt' };
    const { rerender } = render(
      <BookshelfSpine
        book={neighborBook}
        bookIndex={1}
        spec={baseSpec}
        readingProgress={35}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        hasTallerLeftNeighbor={true}
        isTallerThanRightNeighbor={true}
        isTallerThanLeftNeighbor={true}
        leanDirection="none"
        microTiltDeg={0.5}
        toneVarianceFilter="brightness(0.96) saturate(0.97)"
        isActive={false}
      />
    );

    const standingOuter = screen.getByTestId('shelf-book-2');
    expect(standingOuter).not.toHaveAttribute('data-leaning');
    expect(standingOuter).toHaveAttribute('data-texture', 'laid-paper');
    expect(standingOuter.querySelector('.spine-neighbor-shadow')).toBeInTheDocument();
    expect(standingOuter.querySelector('.spine-board-edge')).toBeInTheDocument();
    expect(standingOuter.querySelector('.spine-board-edge-left')).toBeInTheDocument();
    expect(standingOuter.querySelector('.spine-woven-headband')).toBeInTheDocument();
    const textureOverlay = standingOuter.querySelector('.spine-texture-laid-paper') as HTMLElement;
    expect(textureOverlay).toBeInTheDocument();
    expect(textureOverlay.style.backgroundPosition).toBe('8px 16px');
    expect(screen.queryByText('TXT')).not.toBeInTheDocument();

    const standingInner = standingOuter.firstElementChild as HTMLElement;
    expect(standingInner).toHaveClass('lg:group-hover:-translate-y-1', 'lg:group-hover:scale-[1.07]');
    expect(standingInner).not.toHaveClass('lg:group-hover:rotate-0');
    expect(standingInner.style.getPropertyValue('--spine-lean-deg')).toBe('0.5deg');
    expect(standingInner.style.filter).toContain('brightness(0.96)');
    expect(standingInner.querySelector('span.font-serif')).toHaveClass('sm:text-[14px]');

    rerender(
      <BookshelfSpine
        book={neighborBook}
        bookIndex={1}
        spec={{
          ...baseSpec,
          archetype: 'quarter-bound',
          materialTexture: 'leather',
          textureClass: 'spine-texture-leather',
          titleScale: 'pocket',
        }}
        readingProgress={35}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        hasTallerLeftNeighbor={true}
        isTallerThanLeftNeighbor={true}
        leanDirection="left"
        leanDegrees={7}
        leanGapPx={28}
        isActive={false}
      />
    );

    const leftLeanOuter = screen.getByTestId('shelf-book-2');
    expect(leftLeanOuter).toHaveAttribute('data-leaning', 'left');
    expect(leftLeanOuter).toHaveAttribute('data-texture', 'leather');
    expect(leftLeanOuter.style.getPropertyValue('--spine-lean-ml')).toBe('28px');
    expect(leftLeanOuter.style.getPropertyValue('--spine-lean-mr')).toBe('');
    const leftLeanInner = leftLeanOuter.firstElementChild as HTMLElement;
    expect(leftLeanInner).toHaveClass('origin-bottom-left', 'spine-lean-body');
    expect(leftLeanInner).not.toHaveClass('lg:group-hover:rotate-0');
    expect(leftLeanInner.style.getPropertyValue('--spine-lean-deg')).toBe('-7deg');
    expect(leftLeanInner.querySelector('.spine-quarter-band')).toBeInTheDocument();
    expect(leftLeanInner.querySelector('.spine-texture-leather')).toBeInTheDocument();
    expect(leftLeanInner.querySelector('.spine-neighbor-shadow')).not.toBeInTheDocument();
    expect(leftLeanInner.querySelector('.spine-board-edge-left')).not.toBeInTheDocument();
    expect(leftLeanInner.querySelector('span.font-serif')).toHaveClass('sm:text-[11.5px]');
    // Casual partial progress without placed bookmark or active status renders progress line only
    expect(screen.getByTestId('spine-progress-bar-2')).toHaveStyle({ width: '35%' });
    expect(screen.queryByTestId('spine-bookmark-ribbon-2')).not.toBeInTheDocument();

    rerender(
      <BookshelfSpine
        book={neighborBook}
        bookIndex={0}
        spec={baseSpec}
        readingProgress={35}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        isTallerThanRightNeighbor={true}
        leanDirection="right"
        leanDegrees={6}
        leanGapPx={24}
        isActive={false}
      />
    );

    const rightLeanOuter = screen.getByTestId('shelf-book-2');
    expect(rightLeanOuter).toHaveAttribute('data-leaning', 'right');
    expect(rightLeanOuter.style.getPropertyValue('--spine-lean-mr')).toBe('24px');
    const rightLeanInner = rightLeanOuter.firstElementChild as HTMLElement;
    expect(rightLeanInner).toHaveClass('origin-bottom-right');
    expect(rightLeanInner.style.getPropertyValue('--spine-lean-deg')).toBe('6deg');
    expect(rightLeanInner.querySelector('.spine-board-edge')).not.toBeInTheDocument();

    rerender(
      <BookshelfSpine
        book={neighborBook}
        bookIndex={1}
        spec={baseSpec}
        readingProgress={35}
        isSaved={false}
        isFavorite={false}
        onToggleSave={vi.fn()}
        onToggleFavorite={vi.fn()}
        onSpineClick={vi.fn()}
        leanDirection="left"
        leanDegrees={7}
        leanGapPx={28}
        isActive={true}
      />
    );

    const activeInner = screen.getByTestId('shelf-book-2').firstElementChild as HTMLElement;
    expect(activeInner).toHaveClass('rotate-0', '-translate-y-1', 'scale-[1.07]');
    expect(activeInner.style.getPropertyValue('--spine-lean-deg')).toBe('0deg');
    expect(screen.getByTestId('shelf-book-2')).toHaveClass('focus-within:z-50');
  });

  it('supports ArrowRight, ArrowLeft, Enter, Space, and Escape keyboard navigation across sibling spines', () => {
    const onSpineClick = vi.fn();
    const bookTwo: CatalogBook = { ...mockBook, id: 84, title: 'Frankenstein' };

    render(
      <div data-testid="shelf-items-row-0">
        <BookshelfSpine
          book={mockBook}
          bookIndex={0}
          isSaved={true}
          isFavorite={false}
          isOffline={false}
          onToggleSave={vi.fn()}
          onToggleFavorite={vi.fn()}
          onSpineClick={onSpineClick}
        />
        <BookshelfSpine
          book={bookTwo}
          bookIndex={1}
          isSaved={true}
          isFavorite={false}
          isOffline={false}
          onToggleSave={vi.fn()}
          onToggleFavorite={vi.fn()}
          onSpineClick={onSpineClick}
        />
      </div>
    );

    const triggers = Array.from(
      screen.getByTestId('shelf-items-row-0').querySelectorAll<HTMLElement>('[data-spine-trigger="true"]')
    );
    expect(triggers).toHaveLength(2);

    act(() => {
      triggers[0].focus();
    });
    fireEvent.keyDown(triggers[0], { key: 'ArrowRight' });
    expect(document.activeElement).toBe(triggers[1]);

    fireEvent.keyDown(triggers[1], { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(triggers[0]);

    fireEvent.keyDown(triggers[0], { key: 'Enter' });
    fireEvent.keyDown(triggers[0], { key: ' ' });
    expect(onSpineClick).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(triggers[0], { key: 'Escape' });
    expect(document.activeElement).not.toBe(triggers[0]);
  });
});
