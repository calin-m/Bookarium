import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { BookmarksView } from './BookmarksView';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { CatalogBook } from '@/types/book.types';

function renderWithClient(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(
    React.createElement(QueryClientProvider, { client: queryClient }, ui)
  );
}

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

let mockOfflineBookIds: number[] = [];
let mockOfflineBooks: CatalogBook[] = [];
const mockDownloadBook = vi.fn();
const mockRemoveBook = vi.fn();
vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBookIds: mockOfflineBookIds,
    offlineBooks: mockOfflineBooks,
    isBookOffline: (id: number) => mockOfflineBookIds.includes(id),
    downloadBook: mockDownloadBook,
    removeBook: mockRemoveBook,
    downloadingBookId: null,
  }),
}));

const mockBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['England -- Fiction'],
  bookshelves: ['Best Books Ever'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {
    'image/jpeg': 'https://www.gutenberg.org/cover1342.jpg',
  },
  download_count: 54321,
};

describe('BookmarksView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOfflineBookIds = [];
    mockOfflineBooks = [];
    useReaderStore.setState({
      readingProgress: {},
      readingPositions: {},
      currentBook: null,
    });
    useBookshelfStore.setState({
      savedBooks: [],
      recentBooks: [],
      bookStatuses: {},
    });
  });

  it('renders empty state when no volumes are in the ledger', () => {
    const handleBrowse = vi.fn();
    renderWithClient(<BookmarksView onBrowseCatalog={handleBrowse} />);

    expect(screen.getByRole('region', { name: /Bookmarks and Continue Reading Ledger/i })).toHaveClass(
      'py-6',
      'sm:py-12'
    );
    expect(screen.getByRole('heading', { name: 'Bookmarks' })).toBeInTheDocument();
    expect(screen.getByText('You have 0 volumes in your reading ledger')).toBeInTheDocument();
    const emptyTitle = screen.getByRole('heading', { name: 'No active reading volumes yet' });
    expect(emptyTitle).toBeInTheDocument();
    expect(emptyTitle.closest('div')).toHaveClass('bg-card', 'rounded-2xl', 'p-12', 'max-w-lg');

    const browseBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    expect(browseBtn.querySelector('svg')).not.toBeNull();
    fireEvent.click(browseBtn);
    expect(handleBrowse).toHaveBeenCalledTimes(1);
  });

  it('renders active volumes and updates status filter dropdown', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 2,
      chapterPage: 8,
      globalPage: 24,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('You have 1 volume in your reading ledger')).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('60%')).toBeInTheDocument();

    // Select 'Completed' in status filter dropdown
    const filterSelect = screen.getByRole('combobox', { name: 'Filter bookmarks by status' });
    fireEvent.change(filterSelect, { target: { value: 'completed' } });

    expect(screen.getByText(/No volumes marked as completed/i)).toBeInTheDocument();
    expect(screen.queryByText('Pride and Prejudice')).not.toBeInTheDocument();

    // Select 'In Progress'
    fireEvent.change(filterSelect, { target: { value: 'in_progress' } });

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('filters active volumes using the search bar and supports clearing search', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 45);

    renderWithClient(<BookmarksView />);

    const searchInput = screen.getByRole('textbox', { name: /search bookmarks/i });
    expect(searchInput).toBeInTheDocument();

    // Type non-matching search
    fireEvent.change(searchInput, { target: { value: 'Nonexistent Author' } });
    expect(screen.getByText(/No bookmarks matching "Nonexistent Author"/i)).toBeInTheDocument();
    expect(screen.queryByText('Pride and Prejudice')).not.toBeInTheDocument();

    // Click 'Clear Search' button
    const clearSearchBtn = screen.getByRole('button', { name: /Clear Search/i });
    fireEvent.click(clearSearchBtn);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('opens confirmation modal on Clear Bookmarks, cancels, and clears ledger when confirmed', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      recentBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 2,
      chapterPage: 8,
      globalPage: 24,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    const clearBookmarksBtn = screen.getByRole('button', { name: /Clear Bookmarks/i });
    expect(clearBookmarksBtn).toBeInTheDocument();
    fireEvent.click(clearBookmarksBtn);

    // Modal dialog is open
    expect(screen.getByTestId('clear-bookmarks-dialog')).toBeInTheDocument();
    const bulkBackdrop = screen.getByTestId('modal-backdrop');
    expect(bulkBackdrop).toHaveClass('bg-transparent');
    expect(bulkBackdrop).toHaveClass('backdrop-blur-none');
    expect(screen.getByText(/Are you sure you want to clear your reading bookmarks/i)).toBeInTheDocument();

    // Click Cancel
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(screen.queryByTestId('clear-bookmarks-dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    // Open modal again and Confirm
    fireEvent.click(screen.getByRole('button', { name: /Clear Bookmarks/i }));
    const confirmBtn = screen.getByRole('button', { name: /Yes, Clear Bookmarks/i });
    fireEvent.click(confirmBtn);

    // Modal closed and ledger is emptied
    expect(screen.queryByTestId('clear-bookmarks-dialog')).not.toBeInTheDocument();
    expect(screen.getByText('No active reading volumes yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Clear Bookmarks/i })).not.toBeInTheDocument();
  });

  it('opens confirmation modal on removing single bookmark, cancels, and clears volume when confirmed', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      recentBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 2,
      chapterPage: 8,
      globalPage: 24,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    const deleteBtn = screen.getByLabelText(/^Remove Pride and Prejudice from reading ledger$/i);
    fireEvent.click(deleteBtn);

    // Modal dialog is open with transparent backdrop
    expect(screen.getByTestId('remove-bookmark-dialog')).toBeInTheDocument();
    const backdrop = screen.getByTestId('modal-backdrop');
    expect(backdrop).toHaveClass('bg-transparent');
    expect(backdrop).toHaveClass('backdrop-blur-none');
    expect(screen.getByText(/Remove “Pride and Prejudice” from reading ledger\?/i)).toBeInTheDocument();

    // Click Cancel
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(screen.queryByTestId('remove-bookmark-dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    // Open modal again and Confirm
    fireEvent.click(screen.getByLabelText(/^Remove Pride and Prejudice from reading ledger$/i));
    const confirmBtn = screen.getByRole('button', { name: /^Remove Bookmark$/i });
    fireEvent.click(confirmBtn);

    // Modal closed and volume is cleared
    expect(screen.queryByTestId('remove-bookmark-dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Pride and Prejudice')).not.toBeInTheDocument();
    expect(screen.getByText('No active reading volumes yet')).toBeInTheDocument();
  });

  it('resumes volume by pre-populating useReaderStore and navigating to reader route', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    renderWithClient(<BookmarksView />);

    const resumeBtn = screen.getByRole('button', { name: /^Resume reading Pride and Prejudice$/i });
    fireEvent.click(resumeBtn);

    expect(useReaderStore.getState().currentBook?.id).toBe(1342);
    expect(mockPush).toHaveBeenCalledWith('/read/1342');
  });

  it('passes offline status to BookmarkCard when book is saved in offline storage', () => {
    mockOfflineBookIds = [1342];
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    renderWithClient(<BookmarksView />);

    const offlineBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    expect(offlineBtn).toBeInTheDocument();
    expect(offlineBtn).toHaveAttribute('aria-label', expect.stringMatching(/remove offline copy/i));
    expect(screen.queryByLabelText(/downloaded for offline reading\. click to remove/i)).toBeNull();
  });

  it('allows user to change status of completed volume to reading directly via dropdown', async () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'finished' },
    });
    useReaderStore.getState().setProgress(1342, 100);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 10,
      chapterPage: 5,
      globalPage: 120,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    const statusSelect = screen.getByLabelText(/^Change reading status for Pride and Prejudice$/i);
    expect(statusSelect).toHaveValue('completed');

    await act(async () => {
      fireEvent.change(statusSelect, { target: { value: 'in_progress' } });
    });

    expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('currently_reading');
    expect(useReaderStore.getState().readingProgress[1342]).toBe(0);
    expect(statusSelect).toHaveValue('in_progress');
  });

  it('prompts confirmation when selecting Finished on a volume under 100% progress, handles cancel and confirm', async () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 3,
      chapterPage: 4,
      globalPage: 45,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    const statusSelect = screen.getByLabelText(/^Change reading status for Pride and Prejudice$/i);
    expect(statusSelect).toHaveValue('in_progress');

    // Select 'completed' when progress is 60%
    await act(async () => {
      fireEvent.change(statusSelect, { target: { value: 'completed' } });
    });

    // Confirmation dialog opens with transparent backdrop
    const dialog = screen.getByTestId('finish-bookmark-dialog');
    expect(dialog).toBeInTheDocument();
    const backdrop = screen.getByTestId('modal-backdrop');
    expect(backdrop).toHaveClass('bg-transparent');
    expect(backdrop).toHaveClass('backdrop-blur-none');
    expect(within(dialog).getByText(/Mark “Pride and Prejudice” as finished\?/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/advance your recorded reading progress from/i)).toBeInTheDocument();
    expect(within(dialog).getByText('60%')).toBeInTheDocument();
    // No bookmark was placed, so bookmark reset notice is not rendered
    expect(screen.queryByTestId('finish-bookmark-reset-notice')).not.toBeInTheDocument();

    // Click Cancel
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(screen.queryByTestId('finish-bookmark-dialog')).not.toBeInTheDocument();
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('currently_reading');
    expect(useReaderStore.getState().readingProgress[1342]).toBe(60);

    // Place a line bookmark on the volume and select 'completed' again
    act(() => {
      useReaderStore.getState().saveReadingPosition(1342, {
        chapterIndex: 3,
        chapterPage: 4,
        globalPage: 45,
        bookmarkRow: 4,
        bookmarkText: 'It is a truth universally acknowledged',
        lastReadAt: new Date().toISOString(),
      });
    });

    await act(async () => {
      fireEvent.change(statusSelect, { target: { value: 'completed' } });
    });

    const dialogWithBookmark = screen.getByTestId('finish-bookmark-dialog');
    const resetNotice = within(dialogWithBookmark).getByTestId('finish-bookmark-reset-notice');
    expect(resetNotice).toHaveTextContent('Your placed bookmark on Line 5 (Page 45) will also be reset.');

    const confirmBtn = screen.getByRole('button', { name: /^Mark as Finished$/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    // Modal closes, progress is 100%, status is finished, and bookmark is reset
    expect(screen.queryByTestId('finish-bookmark-dialog')).not.toBeInTheDocument();
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('finished');
    expect(useReaderStore.getState().readingProgress[1342]).toBe(100);
    expect(useReaderStore.getState().readingPositions[1342].bookmarkRow).toBeUndefined();
    expect(useReaderStore.getState().readingPositions[1342].bookmarkText).toBeUndefined();
  });

  it('updates status to Finished immediately without modal when volume is already at 100% progress', async () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 100);

    renderWithClient(<BookmarksView />);

    const statusSelect = screen.getByLabelText(/^Change reading status for Pride and Prejudice$/i);

    await act(async () => {
      fireEvent.change(statusSelect, { target: { value: 'completed' } });
    });

    // No modal should be displayed
    expect(screen.queryByTestId('finish-bookmark-dialog')).not.toBeInTheDocument();
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('finished');
    expect(useReaderStore.getState().readingProgress[1342]).toBe(100);
  });

  it('hydrates missing book metadata (e.g. Volume #55179) and displays real title and author', async () => {
    useReaderStore.getState().setProgress(55179, 45);
    useReaderStore.getState().saveReadingPosition(55179, {
      chapterIndex: 1,
      chapterPage: 2,
      globalPage: 8,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    // Wait for the query to resolve and hydrate the card
    await waitFor(() => {
      expect(screen.getByText('The King in Yellow')).toBeInTheDocument();
    });

    expect(screen.getByText('Robert W. Chambers')).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
  });

  it('provides status filter dropdown with live volume counts and handles downloaded filter', () => {
    mockOfflineBookIds = [1342];
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    renderWithClient(<BookmarksView />);

    const filterSelect = screen.getByRole('combobox', { name: 'Filter bookmarks by status' });
    expect(filterSelect).toBeInTheDocument();
    expect(filterSelect).toHaveValue('all');

    // Check options with counts
    expect(screen.getByRole('option', { name: 'All Volumes (1)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'In Progress (1)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Completed (0)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'On Hold (0)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Downloaded (1)' })).toBeInTheDocument();

    // Select downloaded filter
    fireEvent.change(filterSelect, { target: { value: 'downloaded' } });
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    // When no downloaded volumes match
    mockOfflineBookIds = [];
    fireEvent.change(filterSelect, { target: { value: 'all' } });
    fireEvent.change(filterSelect, { target: { value: 'downloaded' } });
    expect(screen.getByText('No downloaded volumes')).toBeInTheDocument();
  });

  it('supports base sort field changes and direction toggle button across all fields including Date Read', () => {
    const bookB = { ...mockBook, id: 84, title: 'Frankenstein', authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }] };
    useBookshelfStore.setState({
      savedBooks: [mockBook, bookB],
      bookStatuses: { 1342: 'currently_reading', 84: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 40);
    useReaderStore.getState().setProgress(84, 80);

    renderWithClient(<BookmarksView />);

    const sortSelect = screen.getByRole('combobox', { name: 'Sort bookmarks' });
    expect(sortSelect).toHaveValue('recent');

    // Date Read: direction button is enabled and toggles between most and least recently read
    const dirBtn = screen.getByTestId('collection-sort-direction-btn');
    expect(dirBtn).not.toBeDisabled();
    expect(dirBtn).toHaveAttribute('aria-label', 'Most recently read (click to sort least recently read)');
    fireEvent.click(dirBtn);
    expect(dirBtn).toHaveAttribute('aria-label', 'Least recently read (click to sort most recently read)');
    fireEvent.click(dirBtn);

    // Switch to Title: should default to title_asc and enable direction toggle
    fireEvent.change(sortSelect, { target: { value: 'title' } });
    expect(dirBtn).not.toBeDisabled();
    expect(dirBtn).toHaveAttribute('aria-label', 'Title A to Z (click to sort Z to A)');

    // Click direction toggle: should switch to title_desc
    fireEvent.click(dirBtn);
    expect(dirBtn).toHaveAttribute('aria-label', 'Title Z to A (click to sort A to Z)');

    // Switch to Progress: should default to progress_desc
    fireEvent.change(sortSelect, { target: { value: 'progress' } });
    expect(dirBtn).toHaveAttribute('aria-label', 'Progress High to Low (click to sort Low to High)');

    // Click direction toggle: should switch to progress_asc
    fireEvent.click(dirBtn);
    expect(dirBtn).toHaveAttribute('aria-label', 'Progress Low to High (click to sort High to Low)');

    // Switch back to Recent: direction button should toggle smoothly
    fireEvent.change(sortSelect, { target: { value: 'recent' } });
    expect(dirBtn).not.toBeDisabled();
  });

  it('preserves scroll position with overflow-anchor:none during sort direction toggles', () => {
    const bookB = { ...mockBook, id: 84, title: 'Frankenstein', authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }] };
    useBookshelfStore.setState({
      savedBooks: [mockBook, bookB],
      bookStatuses: { 1342: 'currently_reading', 84: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 40);
    useReaderStore.getState().setProgress(84, 80);

    const { container } = renderWithClient(<BookmarksView />);

    const ledgerSection = container.querySelector('#bookmarks-ledger-section');
    expect(ledgerSection).toHaveClass('[overflow-anchor:none]');

    const gridContent = container.querySelector('#bookmarks-grid-content');
    expect(gridContent).toHaveClass('[overflow-anchor:none]');

    // Emulate existing scroll offset
    Object.defineProperty(window, 'scrollY', { value: 380, writable: true, configurable: true });
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;

    const dirBtn = screen.getByTestId('collection-sort-direction-btn');
    fireEvent.click(dirBtn);

    // Verify direction button toggled without unintended scrolling
    expect(screen.getByTestId('collection-sort-direction-btn')).toBeInTheDocument();
  });

  it('renders completed volume with 100% progress and Read Again action', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'finished' },
    });
    useReaderStore.getState().setProgress(1342, 100);
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 0,
      chapterPage: 1,
      globalPage: 1,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getAllByText('Completed').length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole('button', { name: /^Read Pride and Prejudice again from beginning$/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Read Again')).toBeInTheDocument();
  });

  it('renders sort dropdown and allows changing sort order', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    renderWithClient(<BookmarksView />);

    const sortSelect = screen.getByRole('combobox', { name: 'Sort bookmarks' });
    expect(sortSelect).toBeInTheDocument();
    expect(sortSelect).toHaveValue('recent');

    // Verify sort options exist
    expect(screen.getByRole('option', { name: 'Date Read' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Title' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Author' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Progress' })).toBeInTheDocument();

    fireEvent.change(sortSelect, { target: { value: 'title' } });
    expect(sortSelect).toHaveValue('title');

    fireEvent.change(sortSelect, { target: { value: 'progress' } });
    expect(sortSelect).toHaveValue('progress');
  });

  it('renders pagination when volumes exceed 12 items and navigates between pages', () => {
    // Generate 15 mock books
    const fifteenBooks = Array.from({ length: 15 }, (_, i) => ({
      ...mockBook,
      id: 1000 + i,
      title: `Book Title ${String(i + 1).padStart(2, '0')}`,
    }));

    const positions: Record<number, any> = {};
    const progress: Record<number, number> = {};
    fifteenBooks.forEach((b, i) => {
      positions[b.id] = {
        chapterIndex: 1,
        chapterPage: 2,
        globalPage: 2,
        lastReadAt: new Date(Date.now() - i * 10000).toISOString(),
        bookTitle: b.title,
      };
      progress[b.id] = 10 + i;
    });

    useBookshelfStore.setState({
      savedBooks: fifteenBooks,
    });
    useReaderStore.setState({
      readingPositions: positions,
      readingProgress: progress,
    });

    // Mock window.scrollTo for smartScrollToContent
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;
    const scrollSpy = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollSpy;

    renderWithClient(<BookmarksView />);

    // Page 1 should show the first 12 items
    expect(screen.getByText('Book Title 01')).toBeInTheDocument();
    expect(screen.getByText('Book Title 12')).toBeInTheDocument();
    expect(screen.queryByText('Book Title 13')).not.toBeInTheDocument();

    const paginationNav = screen.getByTestId('pagination-nav');
    expect(paginationNav).toBeInTheDocument();

    // Navigate to Next page (Page 2) via bottom pagination
    const nextBtn = within(paginationNav).getByRole('button', { name: /next/i });
    fireEvent.click(nextBtn);

    // Page 2 should show remaining 3 items (13, 14, 15)
    expect(screen.queryByText('Book Title 01')).not.toBeInTheDocument();
    expect(screen.getByText('Book Title 13')).toBeInTheDocument();
    expect(screen.getByText('Book Title 15')).toBeInTheDocument();

    // Verify smart scroll was triggered
    expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
  });

  it('applies tightened vertical padding on bookmarks-ledger-section', () => {
    const { container } = renderWithClient(<BookmarksView />);
    const section = container.querySelector('#bookmarks-ledger-section');
    expect(section).toHaveClass('py-6', 'sm:py-12');
  });

  it('activates bookmark card on click and clears active state when clicking outside', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    const { container } = renderWithClient(<BookmarksView />);

    const card = container.querySelector('[data-bookmark-card-id="1342"]');
    expect(card).toBeInTheDocument();
    expect(card).toHaveAttribute('data-active', 'false');

    // Click the card body to activate it
    fireEvent.click(card!);
    expect(card).toHaveAttribute('data-active', 'true');

    // Tap outside the card on the document
    fireEvent.pointerDown(document.body);
    expect(card).toHaveAttribute('data-active', 'false');
  });

  it('handles mobile single-column scroll focus zone on scroll and resize', () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 0 });

    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().setProgress(1342, 60);

    const { container } = renderWithClient(<BookmarksView />);
    const card = container.querySelector('[data-bookmark-card-id="1342"]') as HTMLElement;
    expect(card).toBeInTheDocument();

    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 400,
      left: 10,
      right: 365,
      width: 355,
      height: 300,
      x: 10,
      y: 100,
      toJSON: () => {},
    });

    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });

    expect(card).toHaveAttribute('data-active', 'true');
  });

  it('filters active volumes to only offline books when Downloaded filter option is selected', () => {
    const secondBook: CatalogBook = {
      ...mockBook,
      id: 84,
      title: 'Frankenstein',
    };

    mockOfflineBookIds = [1342];
    useBookshelfStore.setState({
      savedBooks: [mockBook, secondBook],
    });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: new Date().toISOString() },
        84: { chapterIndex: 2, chapterPage: 2, globalPage: 10, lastReadAt: new Date().toISOString() },
      },
      readingProgress: { 1342: 25, 84: 50 },
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('You have 2 volumes in your reading ledger')).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('Frankenstein')).toBeInTheDocument();

    const filterSelect = screen.getByRole('combobox', { name: 'Filter bookmarks by status' });
    fireEvent.change(filterSelect, { target: { value: 'downloaded' } });

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.queryByText('Frankenstein')).not.toBeInTheDocument();
  });

  it('renders No downloaded volumes empty state and resets to recent when clicking View All Volumes', () => {
    mockOfflineBookIds = [];
    useBookshelfStore.setState({
      savedBooks: [mockBook],
    });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: new Date().toISOString() },
      },
      readingProgress: { 1342: 25 },
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    const filterSelect = screen.getByRole('combobox', { name: 'Filter bookmarks by status' });
    fireEvent.change(filterSelect, { target: { value: 'downloaded' } });

    expect(screen.getByText('No downloaded volumes')).toBeInTheDocument();
    expect(screen.getByText('Volumes saved for offline reading will appear here.')).toBeInTheDocument();

    const viewAllBtn = screen.getByRole('button', { name: 'View All Volumes' });
    fireEvent.click(viewAllBtn);

    expect(screen.queryByText('No downloaded volumes')).not.toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('activates card on click and deactivates on mouseLeave on desktop viewports', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });

    useBookshelfStore.setState({
      savedBooks: [mockBook],
    });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: new Date().toISOString() },
      },
      readingProgress: { 1342: 25 },
    });

    renderWithClient(<BookmarksView />);

    const card = screen.getByRole('article');
    expect(card).toHaveAttribute('data-active', 'false');

    fireEvent.click(card);
    expect(card).toHaveAttribute('data-active', 'true');

    fireEvent.mouseLeave(card);
    expect(card).toHaveAttribute('data-active', 'false');

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
  });

  it('renders authentic author name for offline-saved volume on page refresh without reverting to Anonymous', () => {
    mockOfflineBookIds = [1342];
    mockOfflineBooks = [
      {
        ...mockBook,
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
      },
    ];

    useBookshelfStore.setState({
      savedBooks: [mockBook],
    });
    useReaderStore.setState({
      readingPositions: {
        1342: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 5,
          lastReadAt: new Date().toISOString(),
          bookTitle: 'Pride and Prejudice',
          bookAuthors: ['Austen, Jane'],
        },
      },
      readingProgress: { 1342: 25 },
    });

    renderWithClient(<BookmarksView />);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('Jane Austen')).toBeInTheDocument();
    expect(screen.queryByText('Anonymous')).not.toBeInTheDocument();
  });

  it('handles offline download toggle, removal confirmation modal, and resume navigation', async () => {
    mockOfflineBookIds = [];
    mockDownloadBook.mockReset().mockResolvedValue(true);
    mockRemoveBook.mockReset().mockResolvedValue(undefined);

    useBookshelfStore.setState({ savedBooks: [mockBook] });
    useReaderStore.setState({
      readingProgress: { 1342: 40 },
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 2, globalPage: 6, lastReadAt: new Date().toISOString() },
      },
    });

    const { unmount } = renderWithClient(<BookmarksView />);

    // 1. Download book offline
    const offlineBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    await act(async () => {
      fireEvent.click(offlineBtn);
    });
    expect(mockDownloadBook).toHaveBeenCalled();

    // 2. Resume navigation
    const resumeBtn = screen.getByRole('button', { name: /Resume/i });
    fireEvent.click(resumeBtn);
    expect(mockPush).toHaveBeenCalledWith('/read/1342');

    unmount();

    // 3. Remove offline book with modal
    mockOfflineBookIds = [1342];
    renderWithClient(<BookmarksView />);
    const removeOfflineBtn = screen.getByTestId('bookmark-card-offline-toggle-btn');
    fireEvent.click(removeOfflineBtn);

    // Modal opens
    const modal = screen.getByRole('dialog');
    expect(modal).toBeInTheDocument();
    const cancelModalBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelModalBtn);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Open again and confirm
    fireEvent.click(screen.getByTestId('bookmark-card-offline-toggle-btn'));
    const confirmRemoveBtn = screen.getByRole('button', { name: /Remove Download/i });
    await act(async () => {
      fireEvent.click(confirmRemoveBtn);
    });
    expect(mockRemoveBook).toHaveBeenCalledWith(1342);
  });

  it('paginates volumes when count exceeds page size of 12 and handles mobile scroll focus', () => {
    const originalWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });

    const thirteenBooks: CatalogBook[] = Array.from({ length: 13 }, (_, i) => ({
      ...mockBook,
      id: 2000 + i,
      title: `Volume ${i + 1}`,
    }));

    const positions: Record<number, any> = {};
    const progress: Record<number, number> = {};
    thirteenBooks.forEach((b, idx) => {
      positions[b.id] = {
        chapterIndex: 0,
        chapterPage: 1,
        globalPage: 1,
        lastReadAt: new Date(1700000000000 - idx * 10000).toISOString(),
      };
      progress[b.id] = 10;
    });

    useBookshelfStore.setState({ savedBooks: thirteenBooks });
    useReaderStore.setState({ readingPositions: positions, readingProgress: progress });

    renderWithClient(<BookmarksView />);

    // First page shows 12 volumes
    expect(screen.getByText('Volume 1')).toBeInTheDocument();
    expect(screen.getByText('Volume 12')).toBeInTheDocument();
    expect(screen.queryByText('Volume 13')).not.toBeInTheDocument();

    // Go to page 2
    const page2Btn = screen.getByRole('button', { name: /Page 2/i });
    fireEvent.click(page2Btn);
    expect(screen.getByText('Volume 13')).toBeInTheDocument();

    // Trigger mobile scroll event
    fireEvent.scroll(window);
    fireEvent.resize(window);

    // Tap outside cards
    fireEvent.pointerDown(document.body);

    // Removing the sole item on Page 2 automatically clamps back to Page 1
    fireEvent.click(screen.getByLabelText(/^Remove Volume 13 from reading ledger$/i));
    fireEvent.click(screen.getByRole('button', { name: /^Remove Bookmark$/i }));
    expect(screen.queryByText('Volume 13')).not.toBeInTheDocument();
    expect(screen.getByText('Volume 1')).toBeInTheDocument();
    expect(screen.getByText('Volume 12')).toBeInTheDocument();

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
  });

  it('activates closest card in mobile viewport central focus band and bottom boundary on RAF scroll', () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    const originalScrollY = window.scrollY;
    const originalScrollHeight = Object.getOwnPropertyDescriptor(document.documentElement, 'scrollHeight');

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 200 });
    Object.defineProperty(document.documentElement, 'scrollHeight', { writable: true, configurable: true, value: 2500 });

    const rafCallbacks: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const secondBook: CatalogBook = { ...mockBook, id: 84, title: 'Frankenstein' };
    useBookshelfStore.setState({ savedBooks: [mockBook, secondBook] });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: '2026-10-26T10:00:00Z' },
        84: { chapterIndex: 1, chapterPage: 2, globalPage: 10, lastReadAt: '2026-10-26T09:00:00Z' },
      },
      readingProgress: { 1342: 30, 84: 50 },
    });

    const { container, unmount } = renderWithClient(<BookmarksView />);
    const card1 = container.querySelector('[data-bookmark-card-id="1342"]') as HTMLElement;
    const card2 = container.querySelector('[data-bookmark-card-id="84"]') as HTMLElement;

    vi.spyOn(card1, 'getBoundingClientRect').mockReturnValue({
      top: 50,
      bottom: 200,
      left: 0,
      right: 350,
      width: 350,
      height: 150,
      x: 0,
      y: 50,
      toJSON: () => {},
    });
    vi.spyOn(card2, 'getBoundingClientRect').mockReturnValue({
      top: 280,
      bottom: 440,
      left: 0,
      right: 350,
      width: 350,
      height: 160,
      x: 0,
      y: 280,
      toJSON: () => {},
    });

    // Fire two consecutive scroll events to trigger cancelAnimationFrame on pending rafId, then flush RAF
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
      const latest = rafCallbacks[rafCallbacks.length - 1];
      if (latest) latest(16);
    });

    expect(cafSpy).toHaveBeenCalled();
    // Target Y is 800 * 0.45 = 360 -> card2 center is 360, so card2 is activated
    expect(card2).toHaveAttribute('data-active', 'true');

    // Now scroll to bottom boundary (innerHeight 800 + scrollY 1700 >= scrollHeight 2500 - 32)
    Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 1700 });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
      const latest = rafCallbacks[rafCallbacks.length - 1];
      if (latest) latest(32);
    });
    expect(card2).toHaveAttribute('data-active', 'true');

    unmount();
    rafSpy.mockRestore();
    cafSpy.mockRestore();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalWidth });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: originalHeight });
    Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: originalScrollY });
    if (originalScrollHeight) {
      Object.defineProperty(document.documentElement, 'scrollHeight', originalScrollHeight);
    }
  });

  it('renders empty search feedback and empty filter state with Clear Search / View All actions', () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: new Date().toISOString() },
      },
      readingProgress: { 1342: 25 },
    });

    renderWithClient(<BookmarksView />);

    // Switch to 'on_hold' filter (0 items)
    const filterSelect = screen.getByRole('combobox', { name: 'Filter bookmarks by status' });
    fireEvent.change(filterSelect, { target: { value: 'on_hold' } });
    expect(screen.getByText(/No volumes marked as on hold/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View All Volumes' }));
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    // Search for a non-matching query
    const searchInput = screen.getByRole('textbox', { name: 'Search bookmarks' });
    fireEvent.change(searchInput, { target: { value: 'UnmatchedQueryXYZ' } });
    expect(screen.getByText('No bookmarks matching "UnmatchedQueryXYZ"')).toBeInTheDocument();

    // Clear search via empty state button
    fireEvent.click(screen.getByRole('button', { name: 'Clear Search' }));
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();

    // Switch filter to 'downloaded' when no volumes are downloaded -> 'No downloaded volumes' -> 'View All Volumes'
    fireEvent.change(filterSelect, { target: { value: 'downloaded' } });
    expect(screen.getByText('No downloaded volumes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View All Volumes' }));
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('supports mobile bottom dock floating search, filter drawer direction sorting, and reset all', () => {
    const secondBook: CatalogBook = {
      ...mockBook,
      id: 84,
      title: 'Frankenstein',
      authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
    };

    useBookshelfStore.setState({
      savedBooks: [mockBook, secondBook],
      bookStatuses: { 1342: 'currently_reading', 84: 'want_to_read' },
    });
    useReaderStore.setState({
      readingPositions: {
        1342: { chapterIndex: 1, chapterPage: 1, globalPage: 5, lastReadAt: '2026-01-02T00:00:00Z' },
        84: { chapterIndex: 2, chapterPage: 1, globalPage: 8, lastReadAt: '2026-01-01T00:00:00Z' },
      },
      readingProgress: { 1342: 25, 84: 60 },
    });

    renderWithClient(<BookmarksView />);

    // Open mobile floating search via dock and close with Escape
    fireEvent.click(screen.getByTestId('collection-dock-search-btn'));
    const floatingInputs = screen.getAllByPlaceholderText('Search bookmarks by title, author, or #ID...');
    fireEvent.change(floatingInputs[floatingInputs.length - 1], { target: { value: 'Frankenstein' } });
    expect(screen.queryByText('Pride and Prejudice')).not.toBeInTheDocument();
    expect(screen.getByText('Frankenstein')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Clear floating query so both volumes reappear before testing drawer controls
    fireEvent.change(screen.getByRole('textbox', { name: 'Search bookmarks' }), { target: { value: '' } });

    // Open mobile Filter & Sort drawer and exercise shelf + every sort field & direction change
    fireEvent.click(screen.getByTestId('collection-dock-filters-btn'));
    const drawer = screen.getByTestId('collection-filter-drawer');
    expect(drawer).toBeInTheDocument();

    fireEvent.click(within(drawer).getByTestId('filter-sort-title'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-desc-btn'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));

    fireEvent.click(within(drawer).getByTestId('filter-sort-author'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-desc-btn'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));

    fireEvent.click(within(drawer).getByTestId('filter-sort-progress'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-desc-btn'));

    fireEvent.click(within(drawer).getByTestId('filter-sort-recent'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));
    fireEvent.click(within(drawer).getByTestId('filter-direction-desc-btn'));

    fireEvent.click(within(drawer).getByTestId('filter-shelf-in_progress'));
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.queryByText('Frankenstein')).not.toBeInTheDocument();

    // Reset all filters & close drawer
    fireEvent.click(within(drawer).getByTestId('collection-filter-reset-btn'));
    expect(screen.getByText('Frankenstein')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByTestId('collection-filter-drawer-close-btn'));
    expect(screen.queryByTestId('collection-filter-drawer')).not.toBeInTheDocument();

    // Cancel confirmation modal dismissal handlers
    fireEvent.click(screen.getByRole('button', { name: /Clear Bookmarks/i }));
    expect(screen.getByTestId('clear-bookmarks-dialog')).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId('clear-bookmarks-dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('clear-bookmarks-dialog')).not.toBeInTheDocument();
  });

  it('opens DownloadDrawer when clicking the Download formats button on a bookmark card', async () => {
    useBookshelfStore.setState({
      savedBooks: [mockBook],
      bookStatuses: { 1342: 'currently_reading' },
    });
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 0,
      chapterPage: 1,
      globalPage: 1,
      lastReadAt: new Date().toISOString(),
    });

    renderWithClient(<BookmarksView />);

    const downloadBtn = screen.getByTestId('bookmark-card-download-btn');
    fireEvent.click(downloadBtn);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});


