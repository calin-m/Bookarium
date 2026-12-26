import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within, act } from '@testing-library/react';
import { BookmarkCard } from './BookmarkCard';
import type { ActiveReadingVolume } from '@/types/book.types';
import { useReaderStore } from '@/stores/useReaderStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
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

const mockVolume: ActiveReadingVolume = {
  book: {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: ['Austen, Jane'],
    subjects: ['Fiction'],
    languages: ['en'],
    coverUrl: 'https://example.com/cover.jpg',
    epubUrl: null,
    htmlUrl: null,
    txtUrl: null,
    downloadCount: 4000,
  },
  progressPercent: 45,
  lastReadAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(), // 30 mins ago
  chapterIndex: 3,
  chapterPage: 12,
  globalPage: 48,
  status: 'in_progress',
  bookmarksCount: 1,
};

describe('BookmarkCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCoverPaletteCache();
    useReaderStore.setState({ currentBook: null });
    useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
    useBookshelfStore.setState({
      savedBooks: [],
      favoriteBooks: [],
      favoriteBookIds: [],
    });
  });

  it('renders book metadata, formatted author names, unified copy tooltip, progress bar, and reading coordinates', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(<BookmarkCard volume={mockVolume} />);

    const titleEl = screen.getByText('Pride and Prejudice');
    expect(titleEl).toBeInTheDocument();
    expect(titleEl.closest('h3')).toHaveClass('min-h-[2.75rem]');
    // 'Austen, Jane' is formatted to 'Jane Austen' via formatAuthorNames
    const authorEl = screen.getByText('Jane Austen');
    expect(authorEl).toBeInTheDocument();

    const copyMeta = screen.getByTestId('bookmark-card-copy-meta-1342');
    expect(copyMeta).toHaveAttribute('data-copy-book-id', '1342');
    expect(copyMeta).toHaveAttribute('data-tooltip', 'Pride and Prejudice — by Jane Austen');

    fireEvent.click(copyMeta);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId('copy-book-link-indicator-1342')).toHaveTextContent('Copied!');

    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(screen.getByText(/Chapter 3 • Page 48/i)).toBeInTheDocument();

    const progressBar = screen.getByRole('progressbar');
    expect(progressBar).toHaveAttribute('aria-valuenow', '45');
    expect(progressBar).toHaveAttribute('aria-label', 'Pride and Prejudice reading progress');
  });

  it('triggers onResume callback and warms reader store when Resume button is clicked', () => {
    const handleResume = vi.fn();
    render(<BookmarkCard volume={mockVolume} onResume={handleResume} />);

    const resumeBtn = screen.getByRole('button', { name: /^Resume reading Pride and Prejudice$/i });
    fireEvent.click(resumeBtn);

    expect(handleResume).toHaveBeenCalledWith(1342);
    expect(useReaderStore.getState().currentBook?.id).toBe(1342);
  });

  it('links Title to Compendium while keeping Resume button for reading and cover clicks reserved for card activation', () => {
    const handleResume = vi.fn();
    const handleActivate = vi.fn();
    render(<BookmarkCard volume={mockVolume} onResume={handleResume} onActivate={handleActivate} />);

    const cover = screen.getByTestId('bookmark-card-cover');
    fireEvent.click(cover);
    expect(handleResume).not.toHaveBeenCalled();
    expect(handleActivate).toHaveBeenCalledWith(1342);

    handleActivate.mockClear();
    const titleLink = screen.getByRole('link', { name: 'Pride and Prejudice' });
    expect(titleLink).toHaveAttribute('href', '/compendium?book=1342');
    fireEvent.click(titleLink);
    expect(handleResume).not.toHaveBeenCalled();
    expect(handleActivate).not.toHaveBeenCalled();

    const authorLink = screen.getByRole('link', { name: 'Jane Austen' });
    expect(authorLink).toHaveAttribute('href', '/compendium?author=Austen%2C%20Jane');
    fireEvent.click(authorLink);
    expect(handleActivate).not.toHaveBeenCalled();

    const resumeBtn = screen.getByRole('button', { name: /^Resume reading Pride and Prejudice$/i });
    fireEvent.click(resumeBtn);
    expect(handleResume).toHaveBeenCalledWith(1342);
  });

  it('falls back to router.push when onResume is not provided', () => {
    render(<BookmarkCard volume={mockVolume} />);

    const resumeBtn = screen.getByRole('button', { name: /^Resume reading Pride and Prejudice$/i });
    fireEvent.click(resumeBtn);

    expect(mockPush).toHaveBeenCalledWith('/read/1342');
    expect(useReaderStore.getState().currentBook?.id).toBe(1342);
  });

  it('does not render redundant top offline badge and keeps top meta row focused on reading status', () => {
    const handleToggleOffline = vi.fn();
    render(
      <BookmarkCard
        volume={mockVolume}
        isOffline={true}
        onToggleOffline={handleToggleOffline}
      />
    );
    expect(screen.queryByTestId(`bookmark-card-offline-badge-${mockVolume.book.id}`)).not.toBeInTheDocument();
    expect(screen.getByText('In Progress')).toBeInTheDocument();
  });

  it('applies active styling, highlights title, and triggers onActivate on card click', () => {
    const handleActivate = vi.fn();
    const { rerender } = render(
      <BookmarkCard
        volume={mockVolume}
        isActive={false}
        onActivate={handleActivate}
      />
    );

    const article = screen.getByRole('article', { name: /Reading ledger entry for Pride and Prejudice/i });
    expect(article).toHaveAttribute('data-active', 'false');
    expect(article).toHaveClass('border-border');

    fireEvent.click(article);
    expect(handleActivate).toHaveBeenCalledWith(1342);

    rerender(
      <BookmarkCard
        volume={mockVolume}
        isActive={true}
        onActivate={handleActivate}
      />
    );
    expect(article).toHaveAttribute('data-active', 'true');
    expect(article).toHaveClass('border-primary/50', 'ring-2', 'ring-primary/50');

    const titleHeading = screen.getByRole('heading', { level: 3, name: 'Pride and Prejudice' });
    const titleLink = titleHeading.querySelector('a');
    expect(titleLink).toHaveClass('text-primary');
    expect(titleLink).toHaveAttribute('href', '/compendium?book=1342');
  });

  it('handles status changes from harmonized select dropdown', () => {
    const handleStatusChange = vi.fn();
    render(<BookmarkCard volume={mockVolume} onStatusChange={handleStatusChange} />);

    const select = screen.getByLabelText(/Change reading status for Pride and Prejudice/i);
    expect(screen.getByRole('option', { name: 'Reading' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Finished' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'On Hold' })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'completed' } });
    expect(handleStatusChange).toHaveBeenCalledWith(1342, 'completed');
  });

  it('triggers onClear when delete action is clicked', () => {
    const handleClear = vi.fn();
    render(<BookmarkCard volume={mockVolume} onClear={handleClear} />);

    const deleteBtn = screen.getByLabelText(/Remove Pride and Prejudice from reading ledger/i);
    fireEvent.click(deleteBtn);

    expect(handleClear).toHaveBeenCalledWith(1342);
  });

  it('renders fallback state when cover image triggers onError', () => {
    render(<BookmarkCard volume={mockVolume} />);
    const img = screen.getByAltText('Cover of Pride and Prejudice');
    fireEvent.error(img);

    const cover = screen.getByTestId('bookmark-card-cover');
    expect(within(cover).getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('falls back to offline IndexedDB cover blob when image errors while offline', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const getCoverSpy = vi.spyOn(offlineStorage, 'getOfflineBookCover').mockResolvedValue(new Blob(['fake-img'], { type: 'image/jpeg' }));
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test-cover-url');

    render(<BookmarkCard volume={mockVolume} isOffline={true} />);
    const img = screen.getByAltText('Cover of Pride and Prejudice');

    await act(async () => {
      fireEvent.error(img);
    });

    expect(getCoverSpy).toHaveBeenCalledWith(1342);
    expect(createUrlSpy).toHaveBeenCalled();
    expect(img).toHaveAttribute('src', 'blob:test-cover-url');

    getCoverSpy.mockRestore();
    createUrlSpy.mockRestore();
  });

  it('triggers background local cover warming when online cover image loads', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const warmSpy = vi.spyOn(offlineStorage, 'warmCoverCache').mockImplementation(() => {});

    render(<BookmarkCard volume={mockVolume} />);
    const img = screen.getByAltText('Cover of Pride and Prejudice');
    fireEvent.load(img);
    expect(warmSpy).toHaveBeenCalledWith(1342);

    warmSpy.mockRestore();
  });

  it('applies solid border and canonical booksaw shadow styling', () => {
    render(<BookmarkCard volume={mockVolume} />);
    const article = screen.getByRole('article', { name: /Reading ledger entry for Pride and Prejudice/i });
    expect(article).toHaveClass('border', 'border-border', 'shadow-booksaw');
  });

  it('rounds floating-point progress to the nearest integer and applies rounded-full pill styling', () => {
    const unroundedVolume: ActiveReadingVolume = {
      ...mockVolume,
      progressPercent: 0.5780346820809248,
    };
    render(<BookmarkCard volume={unroundedVolume} />);

    expect(screen.getByText('1%')).toBeInTheDocument();
    const progressBar = screen.getByRole('progressbar');
    expect(progressBar).toHaveAttribute('aria-valuenow', '1');

    const badge = screen.getByTestId('bookmark-card-status-badge');
    expect(badge).toHaveClass('rounded-full', 'border-border');
  });

  it('displays relative time formatted via canonical formatRelativeTime', () => {
    render(<BookmarkCard volume={mockVolume} />);
    expect(screen.getByText('30m ago')).toBeInTheDocument();
  });

  it('renders Start and global page coordinate when chapterIndex is 0', () => {
    const startVolume: ActiveReadingVolume = {
      ...mockVolume,
      chapterIndex: 0,
      chapterPage: 1,
      globalPage: 1,
    };
    render(<BookmarkCard volume={startVolume} />);
    expect(screen.getByText(/Start • Page 1/i)).toBeInTheDocument();
  });

  it('renders "Read Again" button with RotateCcw icon and accessible label when status is completed', () => {
    const completedVolume: ActiveReadingVolume = {
      ...mockVolume,
      status: 'completed',
      progressPercent: 100,
    };
    render(<BookmarkCard volume={completedVolume} />);

    expect(
      screen.getByRole('button', { name: /^Read Pride and Prejudice again from beginning$/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Read Again')).toBeInTheDocument();
  });

  it('renders Protected badge and disabled Restricted button when book is restricted under jurisdiction', () => {
    // Agatha Christie (died 1976), restricted in Romania (Life + 70 until 2047)
    useJurisdictionStore.setState({ country: 'RO', overrideCountry: 'RO' });

    const restrictedVolume: ActiveReadingVolume = {
      ...mockVolume,
      book: {
        ...mockVolume.book,
        id: 99999,
        title: 'The Mysterious Affair at Styles',
        authors: ['Christie, Agatha, 1890-1976'],
      },
    };

    const handleResume = vi.fn();
    render(<BookmarkCard volume={restrictedVolume} onResume={handleResume} />);

    expect(screen.getByText('Protected (RO)')).toBeInTheDocument();
    const restrictedBtn = screen.getByRole('button', {
      name: /Reading restricted for The Mysterious Affair at Styles in RO/i,
    });
    expect(restrictedBtn).toBeInTheDocument();
    expect(restrictedBtn).toBeDisabled();

    // Clicking restricted button or cover does not trigger resume
    fireEvent.click(restrictedBtn);
    expect(handleResume).not.toHaveBeenCalled();

    const cover = screen.getByTestId('bookmark-card-cover');
    fireEvent.click(cover);
    expect(handleResume).not.toHaveBeenCalled();

    // Cover image has full grayscale desaturation applied
    const img = screen.getByAltText('Cover of The Mysterious Affair at Styles');
    expect(img).toHaveClass('grayscale', 'opacity-80', 'contrast-[1.05]');
    expect(img).not.toHaveClass('grayscale-[35%]');

    // Title navigates to the Literary Compendium dossier even when reading is restricted
    const restrictedTitleLink = screen.getByRole('link', { name: 'The Mysterious Affair at Styles' });
    expect(restrictedTitleLink).toHaveAttribute('href', '/compendium?book=99999');
  });

  it('opens SymposiumInviteModal pre-populated with the volume when Invite Fellow to Symposium button is clicked', () => {
    render(<BookmarkCard volume={mockVolume} />);

    const symposiumBtn = screen.getByTestId('bookmark-card-invite-symposium-btn');
    expect(symposiumBtn).toBeInTheDocument();
    expect(symposiumBtn).toHaveAttribute('data-symposium-state', 'none');
    fireEvent.click(symposiumBtn);

    expect(screen.getByTestId('symposium-invite-modal')).toBeInTheDocument();
    expect(screen.getByText('Symposium Volume')).toBeInTheDocument();
  });

  it('highlights the Symposium button when an active or pending symposium exists for the book', async () => {
    const { act } = await import('@testing-library/react');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-bm-1',
            book_id: mockVolume.book.id,
            book_title: mockVolume.book.title,
            host_id: 'u1',
            host_username: 'me',
            host_display_name: 'Me',
            fellow_id: 'u2',
            fellow_username: 'shelley',
            fellow_display_name: 'Mary Shelley',
            host_chapter: 1,
            host_progress: 20,
            fellow_chapter: 2,
            fellow_progress: 35,
            status: 'active',
            created_at: '',
            updated_at: '',
          },
        ],
      });
    });

    render(<BookmarkCard volume={mockVolume} />);
    const symposiumBtn = screen.getByTestId('bookmark-card-invite-symposium-btn');
    expect(symposiumBtn).toHaveAttribute('data-symposium-state', 'active');
    expect(symposiumBtn).toHaveAttribute('title', 'In Symposium with Mary Shelley (@shelley)');
    expect(symposiumBtn).toHaveClass('border-amber-500/40', 'bg-amber-500/10');

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('renders interactive offline toggle button and handles save, remove, and downloading states', () => {
    const handleToggleOffline = vi.fn();

    const { rerender } = render(
      <BookmarkCard
        volume={mockVolume}
        isOffline={false}
        isDownloadingOffline={false}
        onToggleOffline={handleToggleOffline}
      />
    );

    const toggleBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    expect(toggleBtn).toHaveAttribute('aria-label', `Save ${mockVolume.book.title} for offline reading`);
    expect(toggleBtn).toHaveClass('hover:border-emerald-500/40', 'hover:text-emerald-600');
    fireEvent.click(toggleBtn);
    expect(handleToggleOffline).toHaveBeenCalledWith(mockVolume.book);

    rerender(
      <BookmarkCard
        volume={mockVolume}
        isOffline={false}
        isDownloadingOffline={true}
        onToggleOffline={handleToggleOffline}
      />
    );
    expect(screen.getByTestId('bookmark-card-offline-toggle-btn')).toBeDisabled();
    expect(screen.getByTestId('bookmark-card-offline-toggle-btn')).toHaveAttribute(
      'aria-label',
      `Downloading ${mockVolume.book.title} for offline reading`
    );

    rerender(
      <BookmarkCard
        volume={mockVolume}
        isOffline={true}
        isDownloadingOffline={false}
        onToggleOffline={handleToggleOffline}
      />
    );
    const offlineReadyBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    expect(offlineReadyBtn).toHaveAttribute(
      'aria-label',
      `Remove offline copy of ${mockVolume.book.title}`
    );
    expect(offlineReadyBtn).toHaveClass('border-emerald-500/40', 'text-emerald-600');
    expect(offlineReadyBtn).toHaveClass('hover:border-destructive/60', 'hover:text-destructive');
  });

  it('renders authentic notched bookmark ribbon marker matching reading status and hover interaction', () => {
    const { rerender } = render(<BookmarkCard volume={mockVolume} />);

    const ribbon = screen.getByTestId('bookmark-card-ribbon');
    expect(ribbon).toBeInTheDocument();
    expect(ribbon).toHaveClass(
      'right-[22px]',
      'sm:right-7',
      'w-4',
      'h-7',
      'text-primary',
      'origin-top',
      'group-hover:scale-y-110',
      'pointer-events-none'
    );
    expect(ribbon.querySelector('path')).toHaveAttribute('d', 'M0 0 H16 V28 L8 22 L0 28 Z');

    // Completed status -> emerald ribbon
    rerender(<BookmarkCard volume={{ ...mockVolume, status: 'completed' }} />);
    expect(screen.getByTestId('bookmark-card-ribbon')).toHaveClass('text-emerald-500');

    // On hold status -> amber ribbon
    rerender(<BookmarkCard volume={{ ...mockVolume, status: 'on_hold' }} />);
    expect(screen.getByTestId('bookmark-card-ribbon')).toHaveClass('text-amber-500');
  });

  it('triggers onActivate on click, and onDeactivate on mouseLeave on desktop and on blur', () => {
    const handleActivate = vi.fn();
    const handleDeactivate = vi.fn();
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });

    render(
      <BookmarkCard
        volume={mockVolume}
        isActive={true}
        onActivate={handleActivate}
        onDeactivate={handleDeactivate}
      />
    );

    const card = screen.getByRole('article');
    expect(card).toHaveAttribute('data-active', 'true');

    fireEvent.click(card);
    expect(handleActivate).toHaveBeenCalledWith(1342);

    fireEvent.mouseLeave(card);
    expect(handleDeactivate).toHaveBeenCalledWith(1342);

    fireEvent.blur(card);
    expect(handleDeactivate).toHaveBeenCalledTimes(2);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
  });

  it('displays exact bookmarked line coordinate when bookmarkRow is greater than 0', () => {
    render(<BookmarkCard volume={{ ...mockVolume, bookmarkRow: 8 }} />);
    expect(screen.getByText(/Chapter 3 • Page 48 • Line 9/i)).toBeInTheDocument();
  });

  it('disables Resume, Save for offline reading, and Symposium Invite when network is offline and book is not cached, but enables Resume and Remove when cached', async () => {
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    const handleToggleOffline = vi.fn();
    const { rerender } = render(
      <BookmarkCard
        volume={mockVolume}
        isOffline={false}
        onToggleOffline={handleToggleOffline}
      />
    );

    const offlineResumeBtn = screen.getByRole('button', {
      name: `Resume reading ${mockVolume.book.title} (Unavailable offline)`,
    });
    expect(offlineResumeBtn).toBeDisabled();
    expect(offlineResumeBtn).toHaveTextContent('Offline');

    const saveOfflineBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    expect(saveOfflineBtn).toBeDisabled();

    const symposiumBtn = screen.getByTestId('bookmark-card-invite-symposium-btn');
    expect(symposiumBtn).toBeDisabled();

    expect(screen.getByTestId(`bookmark-card-offline-overlay-${mockVolume.book.id}`)).toBeInTheDocument();
    expect(screen.getByTestId(`bookmark-card-unavailable-offline-badge-${mockVolume.book.id}`)).toHaveTextContent('Not Downloaded');
    expect(screen.getByAltText(`Cover of ${mockVolume.book.title}`)).toHaveClass('opacity-65', 'grayscale-[35%]');

    // When cached (isOffline: true), Resume and Remove are active even when network is offline
    rerender(
      <BookmarkCard
        volume={mockVolume}
        isOffline={true}
        onToggleOffline={handleToggleOffline}
      />
    );

    const activeResumeBtn = screen.getByRole('button', {
      name: `Resume reading ${mockVolume.book.title}`,
    });
    expect(activeResumeBtn).not.toBeDisabled();

    const removeOfflineBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    expect(removeOfflineBtn).not.toBeDisabled();
    expect(screen.queryByTestId(`bookmark-card-unavailable-offline-badge-${mockVolume.book.id}`)).not.toBeInTheDocument();

    networkSpy.mockRestore();
  });

  it('toggles Favorite and Bookshelf state via header action buttons with full metadata preservation and without triggering card activation', () => {
    const handleActivate = vi.fn();
    const volumeWithLifespans: ActiveReadingVolume = {
      ...mockVolume,
      book: {
        ...mockVolume.book,
        authorDetails: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      },
    };

    const handleSelectFormats = vi.fn();
    render(
      <BookmarkCard
        volume={volumeWithLifespans}
        onActivate={handleActivate}
        onSelectFormats={handleSelectFormats}
      />
    );

    const downloadBtn = screen.getByTestId('bookmark-card-download-btn');
    const favBtn = screen.getByTestId('bookmark-card-favorite-btn');
    const shelfBtn = screen.getByTestId('bookmark-card-bookshelf-btn');

    expect(downloadBtn).toHaveAttribute('aria-label', 'Download formats for Pride and Prejudice');
    fireEvent.click(downloadBtn);
    expect(handleActivate).not.toHaveBeenCalled();
    expect(handleSelectFormats).toHaveBeenCalledWith(volumeWithLifespans.book);

    expect(favBtn).toHaveAttribute('aria-label', 'Add to favorites');
    expect(shelfBtn).toHaveAttribute('aria-label', 'Save to bookshelf');

    // Toggle Favorite on
    fireEvent.click(favBtn);
    expect(handleActivate).not.toHaveBeenCalled();
    expect(useBookshelfStore.getState().isBookFavorite(1342)).toBe(true);
    expect(favBtn).toHaveAttribute('aria-label', 'Remove from favorites');
    expect(favBtn).toHaveClass('bg-destructive');

    // Toggle Bookshelf on and verify lifespan + cover preservation in savedBooks
    fireEvent.click(shelfBtn);
    expect(handleActivate).not.toHaveBeenCalled();
    expect(useBookshelfStore.getState().isBookSaved(1342)).toBe(true);
    expect(shelfBtn).toHaveAttribute('aria-label', 'Remove from bookshelf');
    expect(shelfBtn).toHaveClass('bg-primary');

    const savedBook = useBookshelfStore.getState().savedBooks.find((b) => b.id === 1342);
    expect(savedBook?.authors).toEqual([{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }]);
    expect(savedBook?.formats['image/jpeg']).toBe('https://example.com/cover.jpg');

    // Clicking Favorite when already active opens confirmation modal
    fireEvent.click(favBtn);
    expect(useBookshelfStore.getState().isBookFavorite(1342)).toBe(true);
    const favDialog = screen.getByTestId('remove-favorite-dialog');
    expect(favDialog).toBeInTheDocument();

    // Cancel keeps favorite active
    fireEvent.click(within(favDialog).getByRole('button', { name: /Cancel/i }));
    expect(useBookshelfStore.getState().isBookFavorite(1342)).toBe(true);

    // Re-open and confirm favorite removal
    fireEvent.click(favBtn);
    fireEvent.click(within(screen.getByTestId('remove-favorite-dialog')).getByRole('button', { name: /Remove Favorite/i }));
    expect(useBookshelfStore.getState().isBookFavorite(1342)).toBe(false);
    expect(favBtn).toHaveAttribute('aria-label', 'Add to favorites');

    // Clicking Bookshelf when already active opens confirmation modal
    fireEvent.click(shelfBtn);
    expect(useBookshelfStore.getState().isBookSaved(1342)).toBe(true);
    const shelfDialog = screen.getByTestId('remove-bookshelf-dialog');
    expect(shelfDialog).toBeInTheDocument();

    // Confirm bookshelf removal
    fireEvent.click(within(shelfDialog).getByRole('button', { name: /Remove from Shelf/i }));
    expect(useBookshelfStore.getState().isBookSaved(1342)).toBe(false);
    expect(shelfBtn).toHaveAttribute('aria-label', 'Save to bookshelf');
    expect(handleActivate).not.toHaveBeenCalled();
  });

  it('applies status-tinted border and focus ring to the status selector while keeping neutral text and 1080p compact footer sizing', () => {
    const onStatusChange = vi.fn();
    const onClear = vi.fn();
    const { rerender } = render(
      <BookmarkCard
        volume={mockVolume}
        onActivate={vi.fn()}
        onStatusChange={onStatusChange}
        onClear={onClear}
      />
    );

    const statusSelect = screen.getByRole('combobox', {
      name: /Change reading status for Pride and Prejudice/i,
    });
    const resumeBtn = screen.getByRole('button', {
      name: /Resume reading Pride and Prejudice/i,
    });
    const removeBtn = screen.getByRole('button', {
      name: /Remove Pride and Prejudice from reading ledger/i,
    });

    expect(statusSelect).toHaveClass(
      'h-7',
      'sm:h-8',
      'bg-background',
      'text-foreground',
      'text-[11px]',
      'sm:text-xs',
      'flex-1',
      'sm:flex-none',
      'min-w-[68px]',
      'max-w-[96px]',
      'border-primary/40',
      'focus:ring-primary'
    );
    expect(statusSelect).toHaveAttribute('title', 'Change reading status');
    expect(resumeBtn).toHaveClass(
      'h-7',
      'sm:h-8',
      'flex-[1.65]',
      'sm:flex-1',
      'min-w-0',
      'px-2',
      'sm:px-4',
      'text-[11px]',
      'sm:text-xs'
    );
    expect(resumeBtn).toHaveAttribute('title', 'Resume reading (Chapter 3 • Page 48)');
    expect(removeBtn).toHaveClass('h-7', 'w-7', 'sm:h-8', 'sm:w-8', 'shrink-0');

    rerender(
      <BookmarkCard
        volume={{
          ...mockVolume,
          status: 'completed',
          progressPercent: 100,
        }}
        onActivate={vi.fn()}
        onStatusChange={onStatusChange}
        onClear={onClear}
      />
    );
    expect(
      screen.getByRole('combobox', { name: /Change reading status for Pride and Prejudice/i })
    ).toHaveClass(
      'bg-background',
      'text-foreground',
      'border-emerald-500/40',
      'focus:ring-emerald-500'
    );

    rerender(
      <BookmarkCard
        volume={{
          ...mockVolume,
          status: 'on_hold',
        }}
        onActivate={vi.fn()}
        onStatusChange={onStatusChange}
        onClear={onClear}
      />
    );
    expect(
      screen.getByRole('combobox', { name: /Change reading status for Pride and Prejudice/i })
    ).toHaveClass(
      'bg-background',
      'text-foreground',
      'border-amber-500/40',
      'focus:ring-amber-500'
    );
  });

  it('renders the compact text-only status pill without icons or truncation popovers', () => {
    const handleActivate = vi.fn();

    render(<BookmarkCard volume={mockVolume} onActivate={handleActivate} />);

    const badge = screen.getByTestId('bookmark-card-status-badge');
    expect(badge).toHaveClass('whitespace-nowrap', 'text-[10px]', 'px-2', 'py-0.5', 'rounded-full');
    expect(badge).toHaveTextContent('In Progress');
    expect(badge.querySelector('svg')).toBeNull();
    expect(screen.queryByTestId('bookmark-card-status-indicator')).not.toBeInTheDocument();
  });

  it('routes Gutenberg coverUrl through same-origin /api/books/content and falls back cleanly on image error', async () => {
    render(
      <BookmarkCard
        volume={{
          ...mockVolume,
          book: {
            ...mockVolume.book,
            coverUrl: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
          },
        }}
      />
    );

    const img = screen.getByAltText('Cover of Pride and Prejudice');
    expect(img).toHaveAttribute('src', '/covers/1342.jpg');

    await act(async () => {
      fireEvent.error(img);
    });
    const cover = screen.getByTestId('bookmark-card-cover');
    expect(within(cover).getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('resolves same-origin R2 cover route when persisted bookmark coverUrl is null', async () => {
    render(
      <BookmarkCard
        volume={{
          ...mockVolume,
          book: {
            ...mockVolume.book,
            coverUrl: null,
          },
        }}
      />
    );

    const img = screen.getByAltText('Cover of Pride and Prejudice');
    expect(img).toHaveAttribute('src', '/covers/1342.jpg');

    await act(async () => {
      fireEvent.error(img);
    });
    const cover = screen.getByTestId('bookmark-card-cover');
    expect(within(cover).getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('extracts cover-biased aura CSS variables on image load and suppresses them on error, monochrome, restriction, and offline states', async () => {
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
        utils = render(<BookmarkCard volume={mockVolume} isOffline={true} />);
      });
      const { rerender, unmount } = utils;

      const aura = screen.getByTestId('bookmark-card-cover-aura');
      const auraFill = screen.getByTestId('bookmark-card-cover-aura-fill');
      expect(aura).toHaveAttribute('aria-hidden', 'true');
      expect(aura).toHaveClass('opacity-0', 'z-0');
      expect(auraFill).toHaveClass('bookmark-card-cover-aura');
      expect(auraFill.style.opacity).toBe('0');
      expect(screen.getByTestId('bookmark-card-ribbon')).toHaveClass('z-10');

      const img = screen.getByAltText('Cover of Pride and Prejudice') as HTMLImageElement;
      Object.defineProperty(img, 'complete', { value: true, configurable: true });
      Object.defineProperty(img, 'naturalWidth', { value: 200, configurable: true });
      Object.defineProperty(img, 'naturalHeight', { value: 300, configurable: true });

      await act(async () => {
        fireEvent.load(img);
      });
      expect(warmSpy).toHaveBeenCalledWith(1342);
      expect(aura).toHaveClass('opacity-100');
      expect(aura.style.getPropertyValue('--bookmark-cover-light-primary')).toMatch(/^#[0-9a-f]{6}$/);
      expect(aura.style.getPropertyValue('--bookmark-cover-light-secondary')).toMatch(/^#[0-9a-f]{6}$/);
      expect(aura.style.getPropertyValue('--bookmark-cover-dark-primary')).toMatch(/^#[0-9a-f]{6}$/);
      expect(aura.style.getPropertyValue('--bookmark-cover-dark-secondary')).toMatch(/^#[0-9a-f]{6}$/);
      expect(Number(auraFill.style.opacity)).toBeGreaterThanOrEqual(MIN_AURA_INTENSITY);
      expect(Number(auraFill.style.opacity)).toBeLessThanOrEqual(MAX_AURA_INTENSITY);

      // Suppress aura when unavailable offline or legally restricted
      networkSpy.mockReturnValue({ isOnline: false, isOffline: true });
      await act(async () => {
        rerender(<BookmarkCard volume={mockVolume} isOffline={false} />);
      });
      expect(aura).toHaveClass('opacity-0');
      expect(auraFill.style.opacity).toBe('0');
      expect(aura.style.getPropertyValue('--bookmark-cover-light-primary')).toBe('transparent');
      expect(aura.style.getPropertyValue('--bookmark-cover-dark-primary')).toBe('transparent');

      networkSpy.mockReturnValue({ isOnline: true, isOffline: false });
      await act(async () => {
        rerender(<BookmarkCard volume={mockVolume} isOffline={false} />);
      });
      expect(aura).toHaveClass('opacity-100');

      await act(async () => {
        useJurisdictionStore.setState({ country: 'RO', overrideCountry: 'RO' });
        rerender(
          <BookmarkCard
            volume={{
              ...mockVolume,
              book: {
                ...mockVolume.book,
                authors: ['Christie, Agatha, 1890-1976'],
              },
            }}
            isOffline={true}
          />
        );
      });
      expect(screen.getByTestId('bookmark-card-cover-aura')).toHaveClass('opacity-0');

      // Re-enable US jurisdiction -> LRU cache restores aura synchronously on remount without another load event
      unmount();
      useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
      await act(async () => {
        render(<BookmarkCard volume={mockVolume} isOffline={true} />);
      });
      const remountedAura = screen.getByTestId('bookmark-card-cover-aura');
      expect(remountedAura).toHaveClass('opacity-100');

      // Monochrome B&W cover keeps aura suppressed cleanly
      clearCoverPaletteCache();
      pixelBuf.fill(240);
      const monoImg = screen.getByAltText('Cover of Pride and Prejudice') as HTMLImageElement;
      Object.defineProperty(monoImg, 'complete', { value: true, configurable: true });
      Object.defineProperty(monoImg, 'naturalWidth', { value: 200, configurable: true });
      await act(async () => {
        fireEvent.load(monoImg);
      });
      expect(remountedAura).toHaveClass('opacity-0');

      // Image error suppresses aura cleanly
      await act(async () => {
        fireEvent.error(monoImg);
      });
      expect(remountedAura).toHaveClass('opacity-0');
    } finally {
      ctxSpy.mockRestore();
      getCoverSpy.mockRestore();
      networkSpy.mockRestore();
      warmSpy.mockRestore();
    }
  });
});

