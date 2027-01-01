import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render as rtlRender, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotebookView } from './NotebookView';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';

let mockNotebookOfflineIds: number[] = [];
vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBookIds: mockNotebookOfflineIds,
    isBookOffline: (id: number) => mockNotebookOfflineIds.includes(id),
  }),
}));

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

let testQueryClient: QueryClient;

const render = (ui: React.ReactElement, client?: QueryClient) => {
  const queryClient = client || testQueryClient;
  return rtlRender(
    <QueryClientProvider client={queryClient}>
      {ui}
    </QueryClientProvider>
  );
};

describe('NotebookView component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNotebookOfflineIds = [];
    testQueryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
    useAnnotationStore.getState().clearAllAnnotations();
    useAnnotationStore.setState({ fellowAnnotations: [], marginaliaSourceFilter: 'all' });
    useBookshelfStore.getState().clearBookshelf();
    useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
  });

  it('renders empty state when there are no annotations', () => {
    const handleBrowse = vi.fn();
    render(<NotebookView onBrowseCatalog={handleBrowse} />);

    const emptyHeading = screen.getByRole('heading', { name: 'Your Notebook is Empty' });
    expect(emptyHeading).toBeInTheDocument();
    expect(screen.getByText('You have 0 highlights saved in your Notebook')).toBeInTheDocument();
    const emptyCard = emptyHeading.closest('div');
    expect(emptyCard).toHaveClass('bg-card', 'rounded-2xl', 'p-12', 'max-w-lg');
    expect(emptyCard).not.toHaveClass('my-12');

    const exploreBtn = screen.getByRole('button', { name: /Explore Catalog/i });
    expect(exploreBtn).toBeInTheDocument();
    expect(exploreBtn.querySelector('svg')).not.toBeNull();

    fireEvent.click(exploreBtn);
    expect(handleBrowse).toHaveBeenCalledTimes(1);
  });

  it('renders saved annotations grouped by volume with resolved metadata', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'It is a truth universally acknowledged...',
      color: 'yellow',
      note: 'Famous opening quote',
    });

    render(<NotebookView />);

    expect(screen.getByRole('region', { name: /Literary Commonplace Notebook/i })).toHaveClass('py-6', 'sm:py-12');
    expect(screen.getByText('MARGINALIA & REFLECTIONS')).toBeInTheDocument();
    expect(screen.getByText('Literary Notebook')).toBeInTheDocument();
    expect(screen.getByText('You have saved 1 highlight across 1 literary volume.')).toBeInTheDocument();
    expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Jane Austen' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Jane Austen' })[0]).toHaveAttribute(
      'href',
      '/compendium?author=Jane%20Austen'
    );
    expect(screen.getByText(/It is a truth universally acknowledged/i)).toBeInTheDocument();
    expect(screen.getByText('Famous opening quote')).toBeInTheDocument();
    expect(screen.getByText('yellow')).toBeInTheDocument();
  });

  it('cleans raw Gutenberg preamble titles and resolves authentic metadata in Notebook', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 84,
      bookTitle: 'The Project Gutenberg eBook of Frankenstein; Or, The Modern Prometheus',
      bookAuthor: 'Project Gutenberg',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'You seek for knowledge and wisdom, as I once did.',
      color: 'mint',
      note: 'Walton letters',
    });

    render(<NotebookView />);

    expect(screen.queryByText(/The Project Gutenberg eBook of/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Frankenstein; Or, The Modern Prometheus').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Mary Wollstonecraft Shelley' }).length).toBeGreaterThanOrEqual(1);
  });

  it('cleans raw preamble titles for non-featured books and falls back gracefully for placeholders', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 99991,
      bookTitle: 'The Project Gutenberg eBook of The Secret Garden',
      bookAuthor: 'by Frances Hodgson Burnett',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'When Mary Lennox was sent to Misselthwaite Manor...',
      color: 'rose',
      note: 'Opening line',
    });

    await useAnnotationStore.getState().addAnnotation({
      bookId: 99992,
      bookTitle: 'The Project Gutenberg eBook',
      bookAuthor: 'Unknown Author',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Some uncredited text quote',
      color: 'amber',
      note: 'Mystery text',
    });

    render(<NotebookView />);

    expect(screen.getAllByText('The Secret Garden').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Frances Hodgson Burnett' }).length).toBeGreaterThanOrEqual(1);

    expect(screen.getAllByText('Volume #99992').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Classic Literature').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole('link', { name: 'Classic Literature' })).not.toBeInTheDocument();
  });

  it('resolves authentic title and author for non-featured, non-saved book (e.g. 31635) via remote book query', async () => {
    testQueryClient.setQueryData(
      ['books', { ids: '31635', includeRestrictedMetadata: true }, 'US'],
      {
        count: 1,
        results: [
          {
            id: 31635,
            title: 'The Silent Barrier',
            authors: [{ name: 'Tracy, Louis', birth_year: 1863, death_year: 1928 }],
            subjects: ['Alps -- Fiction', 'Detective and mystery stories'],
            languages: ['en'],
            copyright: false,
            download_count: 500,
            formats: {},
          },
        ],
      }
    );

    // Add note for book 31635 with NO title and NO author
    await useAnnotationStore.getState().addAnnotation({
      bookId: 31635,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'A silent barrier separated the travelers.',
      color: 'yellow',
      note: 'Key plot clue',
    });

    render(<NotebookView />);

    // Authentically resolved title and natural author
    expect(screen.getAllByText('The Silent Barrier').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Louis Tracy' }).length).toBeGreaterThanOrEqual(1);

    // Stored annotation should also be auto-healed in store
    const storeAnn = useAnnotationStore.getState().annotations.find((a) => a.bookId === 31635);
    expect(storeAnn?.bookTitle).toBe('The Silent Barrier');
    expect(storeAnn?.bookAuthor).toBe('Louis Tracy');
  });

  it('resolves authentic title, author, and Protected badge for restricted books', async () => {
    useJurisdictionStore.getState().setCountry('GB');

    testQueryClient.setQueryData(
      ['books', { ids: '863', includeRestrictedMetadata: true }, 'GB'],
      {
        count: 1,
        results: [
          {
            id: 863,
            title: 'The Mysterious Affair at Styles',
            authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
            subjects: ['Detective and mystery stories'],
            languages: ['en'],
            copyright: false,
            download_count: 1500,
            formats: {},
          },
        ],
      }
    );

    await useAnnotationStore.getState().addAnnotation({
      bookId: 863,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Hastings, my friend, the little grey cells.',
      color: 'amber',
      note: 'Classic deduction',
    });

    const { unmount } = render(<NotebookView />);

    expect(screen.getAllByText('The Mysterious Affair at Styles').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Agatha Christie' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Protected/i).length).toBeGreaterThanOrEqual(1);

    unmount();
    useJurisdictionStore.getState().resetOverride();
    useJurisdictionStore.getState().setCountry('US');
  });

  it('filters annotations by search query across quote, note, title, and author', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Gentleman of good fortune',
      color: 'yellow',
      note: 'Elizabeth Bennet reflection',
    });
    await useAnnotationStore.getState().addAnnotation({
      bookId: 84,
      bookTitle: 'Frankenstein',
      bookAuthor: 'Mary Shelley',
      chapterIndex: 2,
      chapterPage: 1,
      selectedText: 'I beheld the wretch',
      color: 'rose',
      note: 'Monster creation',
    });

    render(<NotebookView />);

    const searchInput = screen.getByTestId('notebook-search-input');

    // Filter by author name
    fireEvent.change(searchInput, { target: { value: 'Shelley' } });
    expect(screen.getAllByText('Frankenstein').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('Pride and Prejudice')).not.toBeInTheDocument();

    // Clear search button
    const clearBtn = screen.getByLabelText('Clear search');
    fireEvent.click(clearBtn);
    expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Frankenstein').length).toBeGreaterThanOrEqual(1);
  });

  it('filters annotations by pastel color tabs', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Yellow quote',
      color: 'yellow',
    });
    await useAnnotationStore.getState().addAnnotation({
      bookId: 84,
      bookTitle: 'Frankenstein',
      bookAuthor: 'Mary Shelley',
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'Mint quote',
      color: 'mint',
    });

    render(<NotebookView />);

    // Click Mint filter
    const mintFilter = screen.getByTestId('notebook-filter-mint');
    fireEvent.click(mintFilter);

    expect(screen.getByText(/Mint quote/i)).toBeInTheDocument();
    expect(screen.queryByText(/Yellow quote/i)).not.toBeInTheDocument();

    // Click All filter
    const allFilter = screen.getByTestId('notebook-filter-all');
    fireEvent.click(allFilter);
    expect(screen.getByText(/Mint quote/i)).toBeInTheDocument();
    expect(screen.getByText(/Yellow quote/i)).toBeInTheDocument();
  });

  it('allows toggling between By Book grouping and Chronological stream', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Book quote 1',
      color: 'yellow',
    });

    render(<NotebookView />);

    const toggleBtn = screen.getByTestId('notebook-view-mode-toggle');
    expect(toggleBtn).toBeInTheDocument();
    expect(toggleBtn.querySelector('svg')).toBeInTheDocument();
    expect(toggleBtn).toHaveClass('w-8', 'h-8');

    // In volume mode, button offers switching to Chronological
    const chronoToggle = screen.getByTestId('notebook-view-mode-toggle');
    expect(chronoToggle).toHaveAttribute('aria-label', expect.stringContaining('Chronological'));
    fireEvent.click(chronoToggle);

    expect(screen.getByText(/Book quote 1/i)).toBeInTheDocument();

    // In chronological mode, button offers switching back to Group by Book
    const byBookToggle = screen.getByTestId('notebook-view-mode-toggle');
    expect(byBookToggle).toHaveAttribute('aria-label', expect.stringContaining('Grouped by Book'));
    fireEvent.click(byBookToggle);
    expect(screen.getByText(/Book quote 1/i)).toBeInTheDocument();
  });

  it('allows user to edit note inline and cancel or save', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Editable note quote',
      color: 'amber',
      note: 'Initial note',
    });

    render(<NotebookView />);

    // Click edit note
    const editBtn = screen.getByLabelText('Edit note');
    fireEvent.click(editBtn);

    const textarea = screen.getByTestId(`edit-note-textarea-${ann.id}`);
    expect(textarea).toHaveValue('Initial note');

    // Cancel edit
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(screen.queryByTestId(`edit-note-textarea-${ann.id}`)).not.toBeInTheDocument();

    // Edit and save
    fireEvent.click(screen.getByLabelText('Edit note'));
    const textareaAgain = screen.getByTestId(`edit-note-textarea-${ann.id}`);
    fireEvent.change(textareaAgain, { target: { value: 'Updated reflection note' } });

    const saveBtn = screen.getByRole('button', { name: /Save Note/i });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    expect(screen.getByText('Updated reflection note')).toBeInTheDocument();
    expect(useAnnotationStore.getState().annotations[0].note).toBe('Updated reflection note');
  });

  it('allows deleting personal reflection via card header with confirmation modal', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Passage with reflection to delete',
      color: 'rose',
      note: 'Deep thoughts on this passage',
    });

    render(<NotebookView />);

    // Reflection is visible
    expect(screen.getByText('Deep thoughts on this passage')).toBeInTheDocument();

    // Click delete personal reflection button
    const deleteReflectionBtn = screen.getByTestId(`delete-reflection-btn-${ann.id}`);
    fireEvent.click(deleteReflectionBtn);

    // Confirmation modal should appear
    const dialog = screen.getByTestId('delete-reflection-dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByTestId('modal-backdrop')).toHaveClass('bg-transparent', 'backdrop-blur-none');
    expect(screen.getByText('Delete Note?')).toBeInTheDocument();
    expect(screen.getByText(/This removes only your written note/i)).toBeInTheDocument();

    // Cancel first
    const cancelBtn = within(dialog).getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(screen.queryByTestId('delete-reflection-dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Deep thoughts on this passage')).toBeInTheDocument();

    // Open modal again and confirm deletion
    fireEvent.click(deleteReflectionBtn);
    const confirmBtn = screen.getByTestId('confirm-delete-reflection-btn');
    fireEvent.click(confirmBtn);

    // Reflection should be gone, but the highlight passage remains intact
    await waitFor(() => {
      expect(screen.queryByText('Deep thoughts on this passage')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Passage with reflection to delete/i)).toBeInTheDocument();
    expect(screen.getByText('Add a note...')).toBeInTheDocument();
    expect(useAnnotationStore.getState().annotations[0].note).toBeUndefined();
  });

  it('allows deleting personal reflection from within edit mode toolbar', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Passage edited then deleted',
      color: 'mint',
      note: 'Note to delete from editor',
    });

    render(<NotebookView />);

    // Enter edit mode
    fireEvent.click(screen.getByLabelText('Edit note'));
    expect(screen.getByTestId(`edit-note-textarea-${ann.id}`)).toBeInTheDocument();

    // Click Delete Note in editor toolbar
    const editorDeleteBtn = screen.getByTestId(`delete-reflection-editor-btn-${ann.id}`);
    fireEvent.click(editorDeleteBtn);

    // Confirmation modal appears
    expect(screen.getByTestId('delete-reflection-dialog')).toBeInTheDocument();

    // Confirm deletion
    fireEvent.click(screen.getByTestId('confirm-delete-reflection-btn'));

    // Should close modal, exit edit mode, and wipe note
    await waitFor(() => {
      expect(screen.queryByTestId('delete-reflection-dialog')).not.toBeInTheDocument();
      expect(screen.queryByTestId(`edit-note-textarea-${ann.id}`)).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Note to delete from editor')).not.toBeInTheDocument();
    expect(screen.getByText(/Passage edited then deleted/i)).toBeInTheDocument();
    expect(screen.getByText('Add a note...')).toBeInTheDocument();
  });

  it('allows copying quote with formatted academic citation', async () => {
    const originalClipboard = navigator.clipboard;
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });

    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Famous citation quote',
      color: 'yellow',
    });

    render(<NotebookView />);

    const copyBtn = screen.getByTestId(`copy-citation-btn-${ann.id}`);
    fireEvent.click(copyBtn);

    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringContaining('Famous citation quote')
    );
    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringContaining('Jane Austen, Pride and Prejudice')
    );
    expect(screen.getByText('Copied')).toBeInTheDocument();

    Object.assign(navigator, { clipboard: originalClipboard });
  });

  it('navigates directly to the reader when clicking Read Passage', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 2,
      chapterPage: 5,
      selectedText: 'Jump to reader quote',
      color: 'mint',
    });

    render(<NotebookView />);

    const jumpBtn = screen.getByTestId(`jump-reader-btn-${ann.id}`);
    fireEvent.click(jumpBtn);

    expect(mockPush).toHaveBeenCalledWith(`/read/1342?chapter=2&page=5&annotationId=${ann.id}`);
  });

  it('shows confirmation modal and deletes an individual quote card when confirmed', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'To be deleted quote',
      color: 'rose',
    });

    render(<NotebookView />);
    expect(screen.getByText(/To be deleted quote/i)).toBeInTheDocument();

    const deleteBtn = screen.getByTestId(`delete-quote-btn-${ann.id}`);
    fireEvent.click(deleteBtn);

    const dialog = screen.getByTestId('delete-single-note-dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByText('Delete Highlight?')).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: /Delete Highlight/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(useAnnotationStore.getState().annotations).toHaveLength(0);
    expect(screen.queryByText(/To be deleted quote/i)).not.toBeInTheDocument();
  });

  it('cancels individual quote deletion when clicking cancel in modal', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Kept quote',
      color: 'mint',
    });

    render(<NotebookView />);
    const deleteBtn = screen.getByTestId(`delete-quote-btn-${ann.id}`);
    fireEvent.click(deleteBtn);

    expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    expect(screen.queryByTestId('delete-single-note-dialog')).not.toBeInTheDocument();
    expect(useAnnotationStore.getState().annotations).toHaveLength(1);
    expect(screen.getByText(/Kept quote/i)).toBeInTheDocument();
  });

  it('clears all annotations when confirming clear everything in modal', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Quote 1',
      color: 'yellow',
    });
    await useAnnotationStore.getState().addAnnotation({
      bookId: 84,
      bookTitle: 'Frankenstein',
      bookAuthor: 'Mary Shelley',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Quote 2',
      color: 'mint',
    });

    render(<NotebookView />);
    expect(screen.getByText('Clear All Highlights')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Clear All Highlights'));
    const clearDialog = screen.getByTestId('clear-all-notes-dialog');
    expect(screen.getByText('Clear All Highlights?')).toBeInTheDocument();
    expect(screen.getByTestId('modal-backdrop')).toHaveClass('bg-transparent', 'backdrop-blur-none');

    // Confirm clear
    const confirmBtn = within(clearDialog).getByRole('button', { name: /Clear All Highlights/i });
    fireEvent.click(confirmBtn);

    expect(useAnnotationStore.getState().annotations).toHaveLength(0);
    expect(screen.getByText('Your Notebook is Empty')).toBeInTheDocument();
  });

  it('cancels clear everything in modal when clicking cancel button', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Do not delete me',
      color: 'yellow',
    });

    render(<NotebookView />);
    fireEvent.click(screen.getByText('Clear All Highlights'));
    expect(screen.getByText('Clear All Highlights?')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    expect(useAnnotationStore.getState().annotations).toHaveLength(1);
    expect(screen.getByText(/Do not delete me/i)).toBeInTheDocument();
  });

  it('allows adding a personal note when none was initially provided', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Unannotated passage',
      color: 'amber',
    });

    render(<NotebookView />);

    const addNoteBtn = screen.getByText('Add a note...');
    fireEvent.click(addNoteBtn);

    const textarea = screen.getByTestId(`edit-note-textarea-${ann.id}`);
    fireEvent.change(textarea, { target: { value: 'Newly added note' } });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save Note/i }));
    });
    expect(screen.getByText('Newly added note')).toBeInTheDocument();
  });

  it('links volume header title to Compendium when online', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Header title quote',
      color: 'rose',
    });

    render(<NotebookView />);

    const headerHeading = screen.getByRole('heading', { name: 'Pride and Prejudice' });
    const headerLink = within(headerHeading).getByRole('link', { name: 'Pride and Prejudice' });
    expect(headerLink).toHaveAttribute('href', '/compendium?book=1342');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows reset filters button when search returns 0 results and resets filters', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Available passage',
      color: 'yellow',
    });

    render(<NotebookView />);

    const searchInput = screen.getByTestId('notebook-search-input');
    fireEvent.change(searchInput, { target: { value: 'NonExistentTermXYZ' } });

    expect(screen.getByText('No passages match your current search or color filter.')).toBeInTheDocument();

    const resetBtn = screen.getByRole('button', { name: /Reset Filters/i });
    fireEvent.click(resetBtn);

    expect(screen.getByText(/Available passage/i)).toBeInTheDocument();
  });

  it('resolves metadata from savedBooks and fallback when bookTitle is not stored', async () => {
    useBookshelfStore.getState().toggleSaveBook({
      id: 9999,
      title: 'Saved Custom Book',
      authors: [{ name: 'Custom Author', birth_year: null, death_year: null }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10,
    });

    await useAnnotationStore.getState().addAnnotation({
      bookId: 9999,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Passage from saved book',
      color: 'mint',
    });

    render(<NotebookView />);

    expect(screen.getAllByText('Saved Custom Book').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole('link', { name: 'Custom Author' }).length).toBeGreaterThanOrEqual(1);
  });

  it('translates vertical wheel scroll to horizontal scroll on color filter tabs', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Wheel test quote',
      color: 'yellow',
    });

    render(<NotebookView />);

    const colorTabs = screen.getByTestId('notebook-color-tabs');
    expect(colorTabs).toBeInTheDocument();

    colorTabs.scrollLeft = 0;

    const wheelDownEvent = new WheelEvent('wheel', {
      deltaY: 120,
      deltaX: 0,
      cancelable: true,
      bubbles: true,
    });
    colorTabs.dispatchEvent(wheelDownEvent);

    expect(colorTabs.scrollLeft).toBe(120);
    expect(wheelDownEvent.defaultPrevented).toBe(true);

    const wheelUpEvent = new WheelEvent('wheel', {
      deltaY: -40,
      deltaX: 0,
      cancelable: true,
      bubbles: true,
    });
    colorTabs.dispatchEvent(wheelUpEvent);

    expect(colorTabs.scrollLeft).toBe(80);
    expect(wheelUpEvent.defaultPrevented).toBe(true);
  });

  it('allows click-and-drag grab-to-scroll on notebook color tabs and suppresses accidental filter switch on drag', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Yellow quote excerpt',
      color: 'yellow',
    });

    render(<NotebookView />);

    const colorTabs = screen.getByTestId('notebook-color-tabs');
    expect(colorTabs).toHaveClass('w-fit', 'max-w-full', 'select-none');
    expect(colorTabs).not.toHaveClass('cursor-grab');

    colorTabs.scrollLeft = 0;
    const roseFilter = screen.getByTestId('notebook-filter-rose');

    // 1. Mouse down on rose filter pill
    fireEvent.mouseDown(roseFilter, { clientX: 300, button: 0 });

    // 2. Drag by 50px
    fireEvent.mouseMove(window, { clientX: 250 });
    expect(colorTabs.scrollLeft).toBe(50);

    // 3. Mouse up & click
    fireEvent.mouseUp(window, { clientX: 250 });
    fireEvent.click(roseFilter);

    // Filter was NOT triggered by drag release: yellow quote remains visible in 'All'
    expect(screen.getByText(/Yellow quote excerpt/i)).toBeInTheDocument();

    // 4. Normal stationary click on rose filters to empty rose results
    fireEvent.click(roseFilter);
    expect(screen.queryByText(/Yellow quote excerpt/i)).not.toBeInTheDocument();
  });

  it('toggles quick color popover and changes highlight color on 1-click swatch', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Quick color quote',
      color: 'yellow',
    });

    render(<NotebookView />);

    // Color popover starts closed
    expect(screen.queryByTestId(`quick-color-popover-${ann.id}`)).not.toBeInTheDocument();

    // Click color badge button
    const badgeBtn = screen.getByTestId(`color-badge-btn-${ann.id}`);
    expect(badgeBtn).toHaveTextContent('yellow');
    fireEvent.click(badgeBtn);

    // Popover is now visible with 4 swatches
    const popover = screen.getByTestId(`quick-color-popover-${ann.id}`);
    expect(popover).toBeInTheDocument();

    // Click Mint swatch
    const mintBtn = screen.getByTestId(`quick-color-btn-${ann.id}-mint`);
    await act(async () => {
      fireEvent.click(mintBtn);
    });

    // Popover closes and badge updates to mint
    expect(screen.queryByTestId(`quick-color-popover-${ann.id}`)).not.toBeInTheDocument();
    expect(badgeBtn).toHaveTextContent('mint');

    // Store is updated
    const updated = useAnnotationStore.getState().annotations.find((a) => a.id === ann.id);
    expect(updated?.color).toBe('mint');
  });

  it('dismisses quick color popover when clicking outside or pressing Escape', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Dismiss test quote',
      color: 'yellow',
    });

    render(<NotebookView />);

    // Open popover
    fireEvent.click(screen.getByTestId(`color-badge-btn-${ann.id}`));
    expect(screen.getByTestId(`quick-color-popover-${ann.id}`)).toBeInTheDocument();

    // Press Escape
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId(`quick-color-popover-${ann.id}`)).not.toBeInTheDocument();

    // Open popover again and click outside
    fireEvent.click(screen.getByTestId(`color-badge-btn-${ann.id}`));
    expect(screen.getByTestId(`quick-color-popover-${ann.id}`)).toBeInTheDocument();

    fireEvent.pointerDown(document.body);
    expect(screen.queryByTestId(`quick-color-popover-${ann.id}`)).not.toBeInTheDocument();
  });

  it('allows full editing of personal reflection and color via card footer Edit button', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Full edit quote',
      color: 'amber',
      note: 'Initial thought',
    });

    render(<NotebookView />);

    // Click Edit button in card footer
    const editFooterBtn = screen.getByTestId(`edit-quote-btn-${ann.id}`);
    expect(editFooterBtn).toBeInTheDocument();
    fireEvent.click(editFooterBtn);

    // Edit textarea and color swatches appear
    const textarea = screen.getByTestId(`edit-note-textarea-${ann.id}`);
    expect(textarea).toHaveValue('Initial thought');

    // Change note text
    fireEvent.change(textarea, { target: { value: 'Deep literary reflection on pride' } });

    // Change shade to rose
    const roseBtn = screen.getByTestId(`edit-color-btn-${ann.id}-rose`);
    fireEvent.click(roseBtn);

    // Click Save Note
    const saveBtn = screen.getByRole('button', { name: /Save Note/i });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    // Verify textarea closes
    expect(screen.queryByTestId(`edit-note-textarea-${ann.id}`)).not.toBeInTheDocument();

    // Verify UI updated
    expect(screen.getByText('Deep literary reflection on pride')).toBeInTheDocument();
    expect(screen.getByTestId(`color-badge-btn-${ann.id}`)).toHaveTextContent('rose');

    // Verify store updated
    const updated = useAnnotationStore.getState().annotations.find((a) => a.id === ann.id);
    expect(updated?.note).toBe('Deep literary reflection on pride');
    expect(updated?.color).toBe('rose');
  });

  it('live-previews selected color during edit mode and reverts if cancelled', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Live preview quote',
      color: 'amber',
      note: 'Draft thought',
    });

    render(<NotebookView />);

    const badgeBtn = screen.getByTestId(`color-badge-btn-${ann.id}`);
    expect(badgeBtn).toHaveTextContent('amber');

    // Enter edit mode
    fireEvent.click(screen.getByTestId(`edit-quote-btn-${ann.id}`));

    // Click mint swatch in edit mode
    const mintBtn = screen.getByTestId(`edit-color-btn-${ann.id}-mint`);
    fireEvent.click(mintBtn);

    // Badge should immediately LIVE PREVIEW as mint even before saving
    expect(badgeBtn).toHaveTextContent('mint');

    // Store is NOT yet updated (still amber)
    expect(useAnnotationStore.getState().annotations.find((a) => a.id === ann.id)?.color).toBe('amber');

    // Click Cancel
    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    // Badge should REVERT back to amber
    expect(badgeBtn).toHaveTextContent('amber');
    expect(useAnnotationStore.getState().annotations.find((a) => a.id === ann.id)?.color).toBe('amber');

    // Enter edit mode again, switch to mint, and Save
    fireEvent.click(screen.getByTestId(`edit-quote-btn-${ann.id}`));
    const newMintBtn = screen.getByTestId(`edit-color-btn-${ann.id}-mint`);
    fireEvent.click(newMintBtn);
    expect(badgeBtn).toHaveTextContent('mint');

    const saveBtn = screen.getByRole('button', { name: /Save Note/i });
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    // Now permanently mint
    expect(badgeBtn).toHaveTextContent('mint');
    expect(useAnnotationStore.getState().annotations.find((a) => a.id === ann.id)?.color).toBe('mint');
  });

  describe('Copyright and Protected Badge Accuracy in International Jurisdictions', () => {
    afterEach(() => {
      useJurisdictionStore.getState().resetOverride();
    });

    it('does NOT display Protected badge for featured public domain classics in Life+70 jurisdiction (RO)', async () => {
      useJurisdictionStore.setState({
        country: 'RO',
        rule: 'LIFE_70',
        overrideCountry: null,
      });

      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342, // Pride and Prejudice (Jane Austen, 1775-1817)
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged...',
        color: 'yellow',
        note: 'Classic opening',
      });

      render(<NotebookView />);

      expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByRole('link', { name: 'Jane Austen' }).length).toBeGreaterThanOrEqual(1);

      // Crucial: Jane Austen died in 1817 (> 70 years ago). Must NEVER show Protected badge.
      expect(screen.queryByText(/Protected/i)).not.toBeInTheDocument();
    });

    it('resolves author lifespans from recentBooks without showing Protected badge in Life+70', async () => {
      useJurisdictionStore.setState({
        country: 'RO',
        rule: 'LIFE_70',
        overrideCountry: null,
      });

      // Populate recentBooks in useBookshelfStore
      useBookshelfStore.setState({
        recentBooks: [
          {
            id: 84,
            title: 'Frankenstein; Or, The Modern Prometheus',
            authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 500,
          },
        ],
      });

      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Wollstonecraft Shelley',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'I busied myself to think of a story...',
        color: 'mint',
      });

      render(<NotebookView />);

      expect(screen.getAllByText(/Frankenstein/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText(/Protected/i)).not.toBeInTheDocument();
    });

    it('recovers author lifespans for saved books with incomplete metadata from featured fixtures', async () => {
      useJurisdictionStore.setState({
        country: 'RO',
        rule: 'LIFE_70',
        overrideCountry: null,
      });

      // Simulated incomplete savedBook from legacy cloud sync (null lifespans)
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 2701, // Moby Dick (Herman Melville, 1819-1891)
            title: 'Moby Dick',
            authors: [{ name: 'Herman Melville', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 300,
          },
        ],
      });

      await useAnnotationStore.getState().addAnnotation({
        bookId: 2701,
        bookTitle: 'Moby Dick',
        bookAuthor: 'Herman Melville',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Call me Ishmael.',
        color: 'yellow',
      });

      render(<NotebookView />);

      expect(screen.getAllByText('Moby Dick').length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText(/Protected/i)).not.toBeInTheDocument();
    });

    it('correctly displays Protected badge for truly copyright-restricted authors in foreign jurisdiction', async () => {
      useJurisdictionStore.setState({
        country: 'RO',
        rule: 'LIFE_70',
        overrideCountry: null,
      });

      // Author deceased in 1976 (Agatha Christie) -> protected under Life+70 until 2047
      useBookshelfStore.setState({
        recentBooks: [
          {
            id: 863,
            title: 'The Mysterious Affair at Styles',
            authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 100,
          },
        ],
      });

      await useAnnotationStore.getState().addAnnotation({
        bookId: 863,
        bookTitle: 'The Mysterious Affair at Styles',
        bookAuthor: 'Agatha Christie',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Hastings, my friend...',
        color: 'rose',
      });

      render(<NotebookView />);

      expect(screen.getAllByText('The Mysterious Affair at Styles').length).toBeGreaterThanOrEqual(1);
      // Should correctly display Protected badge for Agatha Christie under Life+70 in RO
      expect(screen.getAllByText(/Protected/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Sorting and Pagination in NotebookView', () => {
    it('sorts chronological quotes by Date Added Oldest and Newest', async () => {
      const ann1 = await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'First quote chronologically',
        color: 'yellow',
      });
      useAnnotationStore.setState((state) => ({
        annotations: state.annotations.map((a) =>
          a.id === ann1.id ? { ...a, createdAt: '2025-01-01T10:00:00Z' } : a
        ),
      }));

      const ann2 = await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Second quote chronologically',
        color: 'mint',
      });
      useAnnotationStore.setState((state) => ({
        annotations: state.annotations.map((a) =>
          a.id === ann2.id ? { ...a, createdAt: '2025-06-01T10:00:00Z' } : a
        ),
      }));

      render(<NotebookView />);

      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      // Default sort is Date Added (Newest) -> ann2 comes first
      const quoteCards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(quoteCards[0]).toHaveTextContent('Second quote chronologically');
      expect(quoteCards[1]).toHaveTextContent('First quote chronologically');

      // Change sort direction to Ascending (Oldest)
      const directionBtn = screen.getByTestId('collection-sort-direction-btn');
      fireEvent.click(directionBtn);

      const reorderedCards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(reorderedCards[0]).toHaveTextContent('First quote chronologically');
      expect(reorderedCards[1]).toHaveTextContent('Second quote chronologically');
    });

    it('sorts chronological quotes alphabetically by title and author', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Pride quote',
        color: 'yellow',
      });
      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Frankenstein quote',
        color: 'mint',
      });

      render(<NotebookView />);
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      const sortSelect = screen.getByLabelText('Sort quotes chronologically');

      // Sort by Title (A -> Z): Frankenstein first
      fireEvent.change(sortSelect, { target: { value: 'title' } });
      let quoteCards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(quoteCards[0]).toHaveTextContent('Frankenstein quote');
      expect(quoteCards[1]).toHaveTextContent('Pride quote');

      // Sort by Author (A -> Z): Jane Austen first
      fireEvent.change(sortSelect, { target: { value: 'author' } });
      quoteCards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(quoteCards[0]).toHaveTextContent('Pride quote');
      expect(quoteCards[1]).toHaveTextContent('Frankenstein quote');
    });

    it('defaults By-Book mode to Date Annotated (recent desc) and sorts by Title, Author, and Most Quotes', async () => {
      // Book A: Jane Austen, Pride and Prejudice (1 quote, most recently annotated)
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Austen single quote',
        color: 'yellow',
      });

      // Book B: Mary Shelley, Frankenstein (2 quotes, older annotation)
      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Shelley quote 1',
        color: 'mint',
      });
      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 1,
        chapterPage: 2,
        selectedText: 'Shelley quote 2',
        color: 'mint',
      });

      // Give Pride & Prejudice a newer timestamp than Frankenstein so default Date Annotated overrides A-Z
      useAnnotationStore.setState((state) => ({
        annotations: state.annotations.map((a) =>
          a.bookId === 1342
            ? { ...a, createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z' }
            : { ...a, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }
        ),
      }));

      render(<NotebookView />);
      const getBookHeadings = () =>
        screen.getAllByRole('heading', { level: 2 }).filter((h) => h.textContent !== 'Literary Notebook');

      const sortSelect = screen.getByLabelText('Sort book groups');
      const directionBtn = screen.getByTestId('collection-sort-direction-btn');

      // In By-Book mode, default sort is Date Annotated (recent desc): Pride and Prejudice first
      expect(sortSelect).toHaveValue('recent');
      let headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');
      expect(headings[1]).toHaveTextContent('Frankenstein');

      // Sort Title A -> Z then Z -> A
      fireEvent.change(sortSelect, { target: { value: 'title' } });
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Frankenstein');
      fireEvent.click(directionBtn);
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');
      expect(headings[1]).toHaveTextContent('Frankenstein');

      // Sort Author A -> Z: Jane Austen first (selecting author defaults to asc)
      fireEvent.change(sortSelect, { target: { value: 'author' } });
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');

      // Sort Author Z -> A: Mary Shelley first
      fireEvent.click(directionBtn);
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Frankenstein');

      // Sort Quote Count (Descending): Frankenstein (2 quotes) before Pride and Prejudice (1 quote)
      fireEvent.change(sortSelect, { target: { value: 'count' } });
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Frankenstein');

      // Sort Quote Count (Ascending): Pride and Prejudice (1 quote) before Frankenstein (2 quotes)
      fireEvent.click(directionBtn);
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');

      // Sort Date Annotated (Descending): Pride and Prejudice was annotated later than Frankenstein
      fireEvent.change(sortSelect, { target: { value: 'recent' } });
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');

      // Sort Date Annotated (Ascending): Frankenstein was annotated first
      fireEvent.click(directionBtn);
      headings = getBookHeadings();
      expect(headings[0]).toHaveTextContent('Frankenstein');

      // Sort Downloaded: only volumes cached offline appear
      mockNotebookOfflineIds = [1342];
      fireEvent.change(sortSelect, { target: { value: 'downloaded' } });
      headings = getBookHeadings();
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveTextContent('Pride and Prejudice');
    });

    it('filters quotes to only downloaded books when sorting by Downloaded in chronological mode', async () => {
      mockNotebookOfflineIds = [1342];
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Austen downloaded quote',
        color: 'yellow',
      });
      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Shelley online quote',
        color: 'mint',
      });

      render(<NotebookView />);
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      const sortSelect = screen.getByLabelText('Sort quotes chronologically');
      expect(screen.getAllByTestId(/notebook-quote-card-/)).toHaveLength(2);

      fireEvent.change(sortSelect, { target: { value: 'downloaded' } });
      const cards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(cards).toHaveLength(1);
      expect(cards[0]).toHaveTextContent('Austen downloaded quote');
    });

    it('renders Downloaded empty state and resets filters in volume and chronological modes', async () => {
      mockNotebookOfflineIds = [];
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Austen online quote',
        color: 'yellow',
      });

      render(<NotebookView />);

      // In default volume mode, select 'downloaded' sort
      const volumeSortSelect = screen.getByLabelText('Sort book groups');
      fireEvent.change(volumeSortSelect, { target: { value: 'downloaded' } });

      expect(screen.getByText('No passages from downloaded volumes match your current filter.')).toBeInTheDocument();

      // Click Reset Filters in volume mode
      const resetBtn = screen.getByRole('button', { name: /Reset Filters/i });
      fireEvent.click(resetBtn);

      expect(screen.queryByText('No passages from downloaded volumes match your current filter.')).not.toBeInTheDocument();
      expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThanOrEqual(1);
      expect(volumeSortSelect).toHaveValue('recent');

      // Switch to Chronological mode and select 'downloaded' sort
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));
      const chronoSortSelect = screen.getByLabelText('Sort quotes chronologically');
      fireEvent.change(chronoSortSelect, { target: { value: 'downloaded' } });

      expect(screen.getByText('No passages from downloaded volumes match your current filter.')).toBeInTheDocument();

      const chronoResetBtn = screen.getByRole('button', { name: /Reset Filters/i });
      fireEvent.click(chronoResetBtn);

      expect(screen.queryByText('No passages from downloaded volumes match your current filter.')).not.toBeInTheDocument();
      expect(chronoSortSelect).toHaveValue('date');
    });

    it('paginates chronological quotes with 12 items per page and scrolls to top on page change', () => {
      const scrollToMock = vi.fn();
      window.scrollTo = scrollToMock;
      const scrollIntoViewMock = vi.fn();
      window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

      // Seed 15 annotations in a single deterministic batch
      useAnnotationStore.setState({
        annotations: Array.from({ length: 15 }, (_, idx) => {
          const i = idx + 1;
          return {
            id: `chrono-ann-${i}`,
            bookId: 1300 + i,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: i,
            selectedText: `Chronological quote sentence #${String(i).padStart(2, '0')}`,
            color: 'yellow' as const,
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
            updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
          };
        }),
      });

      render(<NotebookView />);
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      // Should render exactly 12 quote cards on page 1
      const quoteCards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(quoteCards).toHaveLength(12);

      // Bottom pagination bar should be visible
      const paginationNav = screen.getByRole('navigation', { name: /Pagination navigation/i });
      expect(paginationNav).toBeInTheDocument();
      expect(within(paginationNav).getByRole('button', { name: 'Go to page 1' })).toBeInTheDocument();
      expect(within(paginationNav).getByRole('button', { name: 'Go to page 2' })).toBeInTheDocument();

      // Navigate to Page 2 via bottom pagination Next button
      const nextBtn = within(paginationNav).getByRole('button', { name: /next/i });
      fireEvent.click(nextBtn);

      // Page 2 should have remaining 3 items
      const page2Cards = screen.getAllByTestId(/notebook-quote-card-/);
      expect(page2Cards).toHaveLength(3);

      // smart scroll should have been called
      expect(scrollToMock).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    });

    it('paginates volume groups with 6 books per page in By-Book mode', () => {
      // Seed 7 annotations across 7 different books in a single batch
      useAnnotationStore.setState({
        annotations: Array.from({ length: 7 }, (_, idx) => {
          const i = idx + 1;
          return {
            id: `vol-ann-${i}`,
            bookId: 1000 + i,
            bookTitle: `Book Volume Title ${String.fromCharCode(65 + i)}`,
            bookAuthor: `Author ${String.fromCharCode(65 + i)}`,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: `Quote in volume #${String(i).padStart(2, '0')}`,
            color: 'yellow' as const,
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
            updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
          };
        }),
      });

      render(<NotebookView />);
      const getBookHeadings = () =>
        screen.getAllByRole('heading', { level: 2 }).filter((h) => h.textContent !== 'Literary Notebook');

      // Should render 6 book groups on Page 1
      let headings = getBookHeadings();
      expect(headings).toHaveLength(6);

      // Navigate to Page 2
      const paginationNav = screen.getByRole('navigation', { name: /Pagination navigation/i });
      const nextBtn = within(paginationNav).getByRole('button', { name: 'Go to next page' });
      fireEvent.click(nextBtn);

      // Page 2 should render 1 book group
      headings = getBookHeadings();
      expect(headings).toHaveLength(1);
    });

    it('resets page to 1 when changing search query, color filter, or sort order', () => {
      // Seed 26 annotations (13 mint, 13 rose) across distinct bookIds so initial By-Book render paginates cleanly
      useAnnotationStore.setState({
        annotations: Array.from({ length: 26 }, (_, idx) => {
          const i = idx + 1;
          return {
            id: `reset-ann-${i}`,
            bookId: 2000 + i,
            bookTitle: `Pride and Prejudice Vol ${i}`,
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: i,
            selectedText: `Reset page test quote sentence #${String(i).padStart(2, '0')}`,
            color: (i % 2 === 0 ? 'mint' : 'rose') as 'mint' | 'rose',
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
            updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
          };
        }),
      });

      render(<NotebookView />);
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      const getPaginationNav = () => screen.getByRole('navigation', { name: /Pagination navigation/i });

      // Navigate to Page 2
      fireEvent.click(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' }));
      expect(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' })).toHaveAttribute('aria-current', 'page');

      // Filter by color -> resets to page 1 (13 mint items > 12, so page 1 is active)
      fireEvent.click(screen.getByTestId('notebook-filter-mint'));
      expect(within(getPaginationNav()).getByRole('button', { name: 'Go to page 1' })).toHaveAttribute('aria-current', 'page');

      // Navigate to Page 2 of mint items
      fireEvent.click(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' }));
      expect(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' })).toHaveAttribute('aria-current', 'page');

      // Change sort order -> resets to page 1
      const sortSelect = screen.getByLabelText('Sort quotes chronologically');
      fireEvent.change(sortSelect, { target: { value: 'title' } });
      expect(within(getPaginationNav()).getByRole('button', { name: 'Go to page 1' })).toHaveAttribute('aria-current', 'page');
    });

    it('applies tactile animate-page-turn to notebook-content-anchor across grouping, color filter, and pagination transitions', () => {
      useAnnotationStore.setState({
        annotations: Array.from({ length: 30 }, (_, idx) => {
          const i = idx + 1;
          return {
            id: `anim-ann-${i}`,
            bookId: 3000 + i,
            bookTitle: `Frankenstein Vol ${i}`,
            bookAuthor: 'Mary Shelley',
            chapterIndex: 1,
            chapterPage: i,
            selectedText: `Animation test quote #${i}`,
            color: (i % 2 === 0 ? 'mint' : 'rose') as 'mint' | 'rose',
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
            updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
          };
        }),
      });

      const { container } = render(<NotebookView />);
      const anchor = container.querySelector('#notebook-content-anchor');
      expect(anchor).toBeInTheDocument();
      expect(anchor).toHaveClass('animate-page-turn');
      expect(anchor).toHaveClass('[overflow-anchor:none]');
      expect(container.querySelector('#literary-notebook-section')).toHaveClass('[overflow-anchor:none]');

      // Switch to chronological
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));
      expect(container.querySelector('#notebook-content-anchor')).toHaveClass('animate-page-turn');

      // Filter by color
      fireEvent.click(screen.getByTestId('notebook-filter-mint'));
      expect(container.querySelector('#notebook-content-anchor')).toHaveClass('animate-page-turn');

      // Paginate to page 2
      const paginationNav = screen.getByRole('navigation', { name: /Pagination navigation/i });
      fireEvent.click(within(paginationNav).getByRole('button', { name: 'Go to page 2' }));
      expect(container.querySelector('#notebook-content-anchor')).toHaveClass('animate-page-turn');
    });

    it('renders source filter pills when fellowAnnotations are present and filters between All, Mine, and Fellows', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'My own personal quote',
        color: 'yellow',
        note: 'My note',
      });

      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fellow-ann-99',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 2,
            selectedText: 'Fellow symposium quote',
            color: 'mint',
            note: 'Clara note',
            createdAt: '2026-10-15T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'clara_v',
            fellowDisplayName: 'Clara Vance',
          },
        ],
      });

      render(<NotebookView />);

      expect(screen.getByTestId('notebook-source-all')).toBeInTheDocument();
      expect(screen.getByText(/My own personal quote/i)).toBeInTheDocument();
      expect(screen.getByText(/Fellow symposium quote/i)).toBeInTheDocument();

      // Filter by Fellows only
      fireEvent.click(screen.getByTestId('notebook-source-fellows'));
      expect(screen.queryByText(/My own personal quote/i)).not.toBeInTheDocument();
      expect(screen.getByText(/Fellow symposium quote/i)).toBeInTheDocument();

      // Filter by Mine only
      fireEvent.click(screen.getByTestId('notebook-source-mine'));
      expect(screen.getByText(/My own personal quote/i)).toBeInTheDocument();
      expect(screen.queryByText(/Fellow symposium quote/i)).not.toBeInTheDocument();

      // Filter back to All
      fireEvent.click(screen.getByTestId('notebook-source-all'));
      expect(screen.getByText(/My own personal quote/i)).toBeInTheDocument();
      expect(screen.getByText(/Fellow symposium quote/i)).toBeInTheDocument();
    });

    it('merges overlapping own and fellow annotations into a single unified card in All mode', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
        color: 'yellow',
        note: 'My reflection on society.',
      });

      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fellow-ann-overlap',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'It is a truth universally acknowledged',
            color: 'rose',
            note: 'Clara reflection on marriage.',
            createdAt: '2026-10-15T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'clara_v',
            fellowDisplayName: 'Clara Vance',
          },
        ],
      });

      render(<NotebookView />);

      // In All mode: should be merged into 1 card, showing both badges and both reflections
      const cards = screen.getAllByTestId(/^notebook-quote-card-/);
      expect(cards).toHaveLength(1);
      expect(screen.getByTestId('notebook-source-all')).toHaveTextContent('All Highlights1');
      expect(screen.getByTestId('notebook-fellow-badge-fellow-ann-overlap')).toBeInTheDocument();
      expect(screen.getByText('My reflection on society.')).toBeInTheDocument();
      expect(screen.getByText('Clara reflection on marriage.')).toBeInTheDocument();
      expect(screen.getByTestId('notebook-paired-fellow-note-fellow-ann-overlap')).toBeInTheDocument();

      // In Fellows mode: displays the fellow's standalone card with In My Notebook badge and matching note
      fireEvent.click(screen.getByTestId('notebook-source-fellows'));
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);
      expect(screen.getByTestId('notebook-fellow-saved-badge-fellow-ann-overlap')).toHaveTextContent('In My Notebook');
      expect(screen.getByText('My reflection on society.')).toBeInTheDocument();
      expect(screen.getByText('Clara reflection on marriage.')).toBeInTheDocument();

      // In Mine mode: displays the user's personal card with paired fellow context preserved
      fireEvent.click(screen.getByTestId('notebook-source-mine'));
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);
      expect(screen.getByText('My reflection on society.')).toBeInTheDocument();
      expect(screen.getByText('Clara reflection on marriage.')).toBeInTheDocument();
      expect(screen.getByTestId('notebook-paired-fellow-note-fellow-ann-overlap')).toBeInTheDocument();
    });

    it('matches paired fellow annotation color and fellow details in notebook search and color filters', async () => {
      useAnnotationStore.setState({
        annotations: [
          {
            id: 'own-ann-yellow',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'It is a truth universally acknowledged',
            color: 'yellow',
            note: 'My note on marriage',
            createdAt: '2026-10-10T10:00:00Z',
            updatedAt: '2026-10-10T10:00:00Z',
          },
        ],
        fellowAnnotations: [
          {
            id: 'fellow-ann-rose',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'It is a truth universally acknowledged',
            color: 'rose',
            note: 'Rose reflection by Clara',
            createdAt: '2026-10-12T10:00:00Z',
            updatedAt: '2026-10-12T10:00:00Z',
            isFellow: true,
            fellowUsername: 'claravance',
            fellowDisplayName: 'Clara Vance',
          },
        ],
      });

      render(<NotebookView />);

      // Filter by rose color: own is yellow, but paired fellow is rose -> should match!
      const roseTab = screen.getByTestId('notebook-filter-rose');
      fireEvent.click(roseTab);
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);

      // Reset to all colors
      const allColorsTab = screen.getByTestId('notebook-filter-all');
      fireEvent.click(allColorsTab);

      // Search by fellow username
      const searchInput = screen.getByTestId('notebook-search-input');
      fireEvent.change(searchInput, { target: { value: 'claravance' } });
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);

      // Search by fellow reflection note
      fireEvent.change(searchInput, { target: { value: 'Rose reflection' } });
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);

      // Search non-matching text
      fireEvent.change(searchInput, { target: { value: 'nonexistent query 12345' } });
      expect(screen.queryAllByTestId(/^notebook-quote-card-/)).toHaveLength(0);
    });

    it('allows saving fellow note to own notebook using onSaveFellowAsOwn', async () => {
      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fellow-ann-to-save',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'She is tolerable; but not handsome enough to tempt me.',
            color: 'amber',
            note: 'Darcy famous slight.',
            createdAt: '2026-10-15T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'clara_v',
            fellowDisplayName: 'Clara Vance',
          },
        ],
        marginaliaSourceFilter: 'fellows',
      });

      render(<NotebookView />);

      const saveBtn = screen.getByTestId('notebook-save-fellow-btn-fellow-ann-to-save');
      expect(saveBtn).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(saveBtn);
      });

      // Verify the annotation was added to own annotations store
      const ownAnnotations = useAnnotationStore.getState().annotations;
      expect(ownAnnotations).toHaveLength(1);
      expect(ownAnnotations[0].selectedText).toBe('She is tolerable; but not handsome enough to tempt me.');
      expect(ownAnnotations[0].bookId).toBe(1342);
    });

    it('resolves metadata for shared fellowAnnotations lacking title/author and primes useReaderStore on Jump to Context', async () => {
      const { useReaderStore } = await import('@/stores/useReaderStore');
      useJurisdictionStore.setState({ country: 'RO' });

      testQueryClient.setQueryData(
        ['books', { ids: '11', page: 1, copyright: false, includeRestrictedMetadata: true }, 'RO'],
        {
          count: 1,
          results: [
            {
              id: 11,
              title: "Alice's Adventures in Wonderland",
              authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
              subjects: ['Fantasy'],
              languages: ['en'],
              copyright: false,
              download_count: 50000,
              formats: {},
            },
          ],
        }
      );

      useAnnotationStore.setState({
        annotations: [],
        fellowAnnotations: [
          {
            id: 'fellow-alice-11',
            bookId: 11,
            chapterIndex: 2,
            chapterPage: 3,
            selectedText: 'Curiouser and curiouser!',
            color: 'amber',
            note: 'Famous Alice exclamation',
            createdAt: '2026-10-15T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'clara_v',
            fellowDisplayName: 'Clara Vance',
          },
        ],
        marginaliaSourceFilter: 'fellows',
      });

      render(<NotebookView />);

      await waitFor(() => {
        expect(screen.getAllByText("Alice's Adventures in Wonderland").length).toBeGreaterThanOrEqual(1);
      });
      expect(screen.getAllByRole('link', { name: 'Lewis Carroll' }).length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText(/Protected/i)).not.toBeInTheDocument();

      // Click Read Passage on the fellow note card
      const jumpBtn = screen.getByRole('button', { name: /Read Passage/i });
      fireEvent.click(jumpBtn);

      expect(mockPush).toHaveBeenCalledWith('/read/11?chapter=2&page=3&annotationId=fellow-alice-11');
      expect(useReaderStore.getState().currentBook?.id).toBe(11);
      expect((useReaderStore.getState().currentBook as any)?.authors?.[0]?.death_year).toBe(1898);

      act(() => {
        useJurisdictionStore.setState({ country: 'US' });
      });
    });

    it('renders quote cards in a single-column grid on tablet and two-column grid on desktop (lg:grid-cols-2)', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged...',
        color: 'yellow',
        note: 'Opening reflection',
      });

      const { container } = render(<NotebookView />);
      const volumeGrid = container.querySelector('.grid.grid-cols-1.lg\\:grid-cols-2');
      expect(volumeGrid).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));
      const chronoGrid = container.querySelector('.grid.grid-cols-1.lg\\:grid-cols-2');
      expect(chronoGrid).toBeInTheDocument();
    });

    it('renders Not Downloaded badge on volume header and disables Read Passage when offline and book is not downloaded', async () => {
      const networkModule = await import('@/hooks/useNetworkStatus');
      const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
        isOnline: false,
        isOffline: true,
      });

      mockNotebookOfflineIds = [];
      const ann = await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Offline undownloaded passage',
        color: 'yellow',
      });

      const { unmount } = render(<NotebookView />);

      expect(screen.getByTestId('notebook-volume-offline-badge-1342')).toHaveTextContent('Not Downloaded');
      expect(screen.getAllByText('Not Downloaded')).toHaveLength(1);
      const jumpBtn = screen.getByTestId(`jump-reader-btn-${ann.id}`);
      expect(jumpBtn).toBeDisabled();
      expect(jumpBtn).toHaveTextContent('Unavailable Offline');

      // Clicking volume header h2 while offline and undownloaded does not navigate
      fireEvent.click(screen.getByRole('heading', { name: 'Pride and Prejudice' }));
      expect(mockPush).not.toHaveBeenCalled();

      // When book is downloaded offline (mockNotebookOfflineIds = [1342]), Read Passage is enabled
      unmount();
      mockNotebookOfflineIds = [1342];
      render(<NotebookView />);
      expect(screen.queryByTestId('notebook-volume-offline-badge-1342')).not.toBeInTheDocument();
      expect(screen.getByTestId(`jump-reader-btn-${ann.id}`)).not.toBeDisabled();

      networkSpy.mockRestore();
    });

    it('covers paired fellow search/color matching and chronological & volume sort options including downloaded filter reset', async () => {
      mockNotebookOfflineIds = [];
      useAnnotationStore.setState({
        annotations: [
          {
            id: 'own-1',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'It is a truth universally acknowledged that a single man',
            color: 'yellow',
            note: 'Own reflection',
            createdAt: '2026-10-10T10:00:00Z',
            updatedAt: '2026-10-10T10:00:00Z',
          },
          {
            id: 'own-2',
            bookId: 84,
            bookTitle: 'Frankenstein',
            bookAuthor: 'Mary Shelley',
            chapterIndex: 1,
            chapterPage: 2,
            selectedText: 'Beware; for I am fearless, and therefore powerful.',
            color: 'mint',
            createdAt: '2026-10-12T10:00:00Z',
            updatedAt: '2026-10-12T10:00:00Z',
          },
        ],
        fellowAnnotations: [
          {
            id: 'fellow-overlap-1',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'It is a truth universally acknowledged that a single man',
            color: 'rose',
            note: 'Paired fellow reflection keyword',
            createdAt: '2026-10-14T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'lord_byron',
            fellowDisplayName: 'Lord Byron',
          },
        ],
        marginaliaSourceFilter: 'all',
      });

      render(<NotebookView />);

      // 1. Filter by paired fellow color ('rose') matches the paired card even though own color is 'yellow'
      fireEvent.click(screen.getByTestId('notebook-filter-rose'));
      expect(screen.getByText(/Own reflection/i)).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('notebook-filter-all'));

      // 2. Search by paired fellow displayName ('Lord Byron') and paired fellow note ('Paired fellow reflection keyword')
      const searchInput = screen.getByTestId('notebook-search-input');
      fireEvent.change(searchInput, { target: { value: 'Lord Byron' } });
      expect(screen.getByText(/Own reflection/i)).toBeInTheDocument();
      fireEvent.change(searchInput, { target: { value: 'Paired fellow reflection keyword' } });
      expect(screen.getByText(/Own reflection/i)).toBeInTheDocument();
      fireEvent.change(searchInput, { target: { value: '' } });

      // 3. Volume sort options ('recent', 'count', 'author', 'title')
      const sortSelect = screen.getByLabelText('Sort book groups');
      fireEvent.change(sortSelect, { target: { value: 'recent' } });
      fireEvent.change(sortSelect, { target: { value: 'count' } });
      fireEvent.change(sortSelect, { target: { value: 'author' } });

      // 4. Switch to Chronological mode and test chronoSort options ('date', 'title', 'author', 'downloaded')
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));
      const chronoSortSelect = screen.getByLabelText('Sort quotes chronologically');
      fireEvent.change(chronoSortSelect, { target: { value: 'date' } });
      fireEvent.change(chronoSortSelect, { target: { value: 'title' } });
      fireEvent.change(chronoSortSelect, { target: { value: 'author' } });
      fireEvent.change(chronoSortSelect, { target: { value: 'downloaded' } });

      // Since mockNotebookOfflineIds is empty, 'downloaded' sort shows zero-results message and Reset Filters resets chronoSort to 'date_desc'
      expect(screen.getByText(/No passages from downloaded volumes match your current filter/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Reset Filters/i }));
      expect(screen.getByText(/Own reflection/i)).toBeInTheDocument();
    });

    it('clamps pagination when deleting the last item on the final page and resets page when switching marginalia source filter', async () => {
      // Seed 13 own annotations and 1 fellow annotation (14 total in All mode -> 2 pages in Chronological mode)
      useAnnotationStore.setState({
        annotations: Array.from({ length: 13 }, (_, idx) => {
          const i = idx + 1;
          return {
            id: `clamp-ann-${i}`,
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: i,
            selectedText: `Clamp test quote #${String(i).padStart(2, '0')}`,
            color: 'yellow' as const,
            createdAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
            updatedAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
          };
        }),
        fellowAnnotations: [
          {
            id: 'clamp-fellow-1',
            bookId: 84,
            bookTitle: 'Frankenstein',
            bookAuthor: 'Mary Shelley',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Fellow passage for source filter reset',
            color: 'mint',
            createdAt: '2026-01-02T10:00:00Z',
            updatedAt: '2026-01-02T10:00:00Z',
            isFellow: true,
            fellowUsername: 'mary_s',
            fellowDisplayName: 'Mary Shelley',
          },
        ],
        marginaliaSourceFilter: 'all',
      });

      render(<NotebookView />);
      fireEvent.click(screen.getByTestId('notebook-view-mode-toggle'));

      const getPaginationNav = () => screen.getByRole('navigation', { name: /Pagination navigation/i });
      fireEvent.click(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' }));
      expect(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' })).toHaveAttribute('aria-current', 'page');

      // Switch marginaliaSourceFilter to 'fellows' -> resets to page 1 and shows the fellow quote
      fireEvent.click(screen.getByTestId('notebook-source-fellows'));
      expect(screen.getByText(/Fellow passage for source filter reset/i)).toBeInTheDocument();

      // Switch to 'mine' (13 items -> 2 pages), go to page 2 (1 item: clamp-ann-1), and delete that last item on page 2
      fireEvent.click(screen.getByTestId('notebook-source-mine'));
      fireEvent.click(within(getPaginationNav()).getByRole('button', { name: 'Go to page 2' }));
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(1);

      act(() => {
        useAnnotationStore.setState((s) => ({
          annotations: s.annotations.slice(1), // 12 items remaining -> 1 page
        }));
      });

      // Clamped to page 1 automatically, showing all 12 remaining items instead of an empty grid
      expect(screen.getAllByTestId(/^notebook-quote-card-/)).toHaveLength(12);
    });

    it('primes useReaderStore when clicking a downloaded volume heading offline in By-Book mode', async () => {
      const { useReaderStore } = await import('@/stores/useReaderStore');
      const onlineSpy = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      mockNotebookOfflineIds = [1342];
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            subjects: ['Fiction'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 1000,
          },
        ],
      });

      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged.',
        color: 'yellow',
      });

      render(<NotebookView />);

      const volumeHeading = screen.getByRole('heading', { name: 'Pride and Prejudice' });
      const volumeBtn = within(volumeHeading).getByRole('button', { name: 'Pride and Prejudice' });
      fireEvent.click(volumeBtn);

      expect(useReaderStore.getState().currentBook?.id).toBe(1342);
      expect(mockPush).toHaveBeenCalledWith('/read/1342');
      onlineSpy.mockRestore();
    });

    it('handles mobile single-column scroll focus zone, boundaries, tap activation, and dismissal', async () => {
      const originalInnerWidth = window.innerWidth;
      const originalInnerHeight = window.innerHeight;
      const originalScrollY = window.scrollY;

      const rafCallbacks: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

      const flushRaf = () => {
        const latest = rafCallbacks[rafCallbacks.length - 1];
        if (latest) latest(16);
      };

      try {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
        Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 800 });
        Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 100 });
        Object.defineProperty(document.documentElement, 'scrollHeight', {
          writable: true,
          configurable: true,
          value: 2000,
        });

        await useAnnotationStore.getState().addAnnotation({
          bookId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Passage One',
          color: 'yellow',
        });

        await useAnnotationStore.getState().addAnnotation({
          bookId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          chapterIndex: 0,
          chapterPage: 2,
          selectedText: 'Passage Two',
          color: 'mint',
        });

        const { container } = render(<NotebookView />);

        const cardEls = container.querySelectorAll<HTMLElement>('[data-notebook-quote-id]');
        expect(cardEls).toHaveLength(2);
        const topCard = cardEls[0];
        const bottomCard = cardEls[1];

        // 1. Central focus band: target is 800 * 0.46 = 368px.
        // topCard is top: 50, height: 100 -> center = 100 (dist = 268)
        // bottomCard is top: 320, height: 100 -> center = 370 (dist = 2)
        vi.spyOn(topCard, 'getBoundingClientRect').mockReturnValue({
          top: 50,
          bottom: 150,
          left: 10,
          right: 365,
          width: 355,
          height: 100,
          x: 10,
          y: 50,
          toJSON: () => {},
        });

        vi.spyOn(bottomCard, 'getBoundingClientRect').mockReturnValue({
          top: 320,
          bottom: 420,
          left: 10,
          right: 365,
          width: 355,
          height: 100,
          x: 10,
          y: 320,
          toJSON: () => {},
        });

        act(() => {
          window.dispatchEvent(new Event('scroll'));
          flushRaf();
        });

        expect(bottomCard).toHaveAttribute('data-active', 'true');
        expect(topCard).toHaveAttribute('data-active', 'false');

        // 2. Top boundary: scrollY <= 32 activates the first card
        Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 0 });
        act(() => {
          window.dispatchEvent(new Event('scroll'));
          flushRaf();
        });
        expect(topCard).toHaveAttribute('data-active', 'true');
        expect(bottomCard).toHaveAttribute('data-active', 'false');

        // 3. Bottom boundary: scrollY near bottom activates the last card
        Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: 1250 });
        act(() => {
          window.dispatchEvent(new Event('scroll'));
          flushRaf();
        });
        expect(bottomCard).toHaveAttribute('data-active', 'true');
        expect(topCard).toHaveAttribute('data-active', 'false');

        // 4. Outside pointer down clears active state
        fireEvent.pointerDown(document.body);
        expect(topCard).toHaveAttribute('data-active', 'false');
        expect(bottomCard).toHaveAttribute('data-active', 'false');

        // 5. Direct card click activates it
        fireEvent.click(topCard);
        expect(topCard).toHaveAttribute('data-active', 'true');

        // 6. Desktop viewport (>= 1024) leaves scroll focus disabled
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });
        fireEvent.pointerDown(document.body);
        expect(topCard).toHaveAttribute('data-active', 'false');

        act(() => {
          window.dispatchEvent(new Event('scroll'));
          flushRaf();
        });
        expect(topCard).toHaveAttribute('data-active', 'false');
        expect(bottomCard).toHaveAttribute('data-active', 'false');
      } finally {
        Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
        Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: originalInnerHeight });
        Object.defineProperty(window, 'scrollY', { writable: true, configurable: true, value: originalScrollY });
      }
    });

    it('invokes passive annotation sync with 120s cooldown on authenticated online mount', async () => {
      const syncSpy = vi
        .spyOn(useAnnotationStore.getState(), 'syncWithCloud')
        .mockResolvedValue(undefined);
      const fellowshipSpy = vi
        .spyOn(useFellowshipStore.getState(), 'fetchFellowshipData')
        .mockResolvedValue(undefined);
      const resolveStaleSpy = vi
        .spyOn(useAnnotationStore.getState(), 'resolveStaleFellowProfiles')
        .mockResolvedValue(undefined);
      const originalOnline = navigator.onLine;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

      try {
        act(() => {
          useAuthStore.setState({
            user: { id: 'scholar-notebook-1', email: 'notebook@bookarium.test' } as never,
          });
        });

        await act(async () => {
          render(<NotebookView onBrowseCatalog={vi.fn()} />);
          await Promise.resolve();
        });

        await waitFor(() => {
          expect(syncSpy).toHaveBeenCalledWith('scholar-notebook-1', {
            minSyncIntervalMs: 120_000,
          });
          expect(fellowshipSpy).toHaveBeenCalledWith('scholar-notebook-1', {
            minSyncIntervalMs: 120_000,
          });
        });
      } finally {
        syncSpy.mockRestore();
        fellowshipSpy.mockRestore();
        resolveStaleSpy.mockRestore();
        act(() => {
          useAuthStore.setState({ user: null, profile: null });
        });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
      }
    });

    it('drives mobile bottom dock toggles, filter drawer view/direction switching, and reset all', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'A single man in possession of a good fortune.',
        color: 'yellow',
        note: 'Opening irony',
      });
      await useAnnotationStore.getState().addAnnotation({
        bookId: 84,
        bookTitle: 'Frankenstein',
        bookAuthor: 'Mary Shelley',
        chapterIndex: 2,
        chapterPage: 3,
        selectedText: 'Beware; for I am fearless, and therefore powerful.',
        color: 'mint',
        note: 'Warning passage',
      });

      render(<NotebookView onBrowseCatalog={vi.fn()} />);

      // Toggle floating search via mobile dock and dismiss via Escape
      fireEvent.click(screen.getByTestId('collection-dock-search-btn'));
      const searchInputs = screen.getAllByPlaceholderText('Search highlights, notes, or #ID...');
      fireEvent.change(searchInputs[searchInputs.length - 1], { target: { value: 'fearless' } });
      expect(screen.getByText(/Beware; for I am fearless/i)).toBeInTheDocument();
      expect(screen.queryByText(/single man in possession/i)).not.toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });

      // Clear search query
      fireEvent.change(screen.getByTestId('notebook-search-input'), { target: { value: '' } });

      // Toggle view mode via bottom dock
      fireEvent.click(screen.getByTestId('collection-dock-view-mode-btn'));
      expect(screen.getByTestId('notebook-view-mode-toggle')).toHaveAttribute(
        'aria-label',
        expect.stringContaining('Grouped by Book')
      );
      expect(screen.getByLabelText('Sort quotes chronologically')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('collection-dock-view-mode-btn'));
      expect(screen.getByTestId('notebook-view-mode-toggle')).toHaveAttribute(
        'aria-label',
        expect.stringContaining('Chronological')
      );

      // Open filter drawer and switch direction in volume mode, then switch to chrono mode & change direction
      fireEvent.click(screen.getByTestId('collection-dock-filters-btn'));
      const drawer = screen.getByTestId('collection-filter-drawer');
      expect(drawer).toBeInTheDocument();

      fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));
      fireEvent.click(within(drawer).getByTestId('filter-viewmode-chrono-btn'));
      fireEvent.click(within(drawer).getByTestId('filter-direction-asc-btn'));
      fireEvent.click(within(drawer).getByTestId('filter-viewmode-book-btn'));

      const mobileMineBtn = within(drawer).getByTestId('filter-shelf-mine');
      expect(mobileMineBtn).toHaveTextContent('My Highlights');
      fireEvent.click(mobileMineBtn);
      expect(useAnnotationStore.getState().marginaliaSourceFilter).toBe('mine');

      // Reset all filters & close drawer
      fireEvent.click(within(drawer).getByTestId('collection-filter-reset-btn'));
      fireEvent.click(within(drawer).getByTestId('collection-filter-drawer-close-btn'));
      expect(screen.queryByTestId('collection-filter-drawer')).not.toBeInTheDocument();
    });

    it('Batch B (F-08.3): shows fellow marginalia truncation notice only when filter is not mine', () => {
      useAnnotationStore.setState({
        annotations: [
          {
            id: 'ann-1',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            bookAuthor: 'Jane Austen',
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Mine quote',
            color: 'yellow',
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
        fellowAnnotations: [],
        isFellowMarginaliaTruncated: true,
        marginaliaSourceFilter: 'all',
      });

      const { rerender } = render(<NotebookView />);
      expect(screen.getByTestId('fellow-marginalia-truncation-notice')).toHaveTextContent(
        'Showing the 5,000 most recent shared symposium notes.'
      );

      act(() => {
        useAnnotationStore.getState().setMarginaliaSourceFilter('mine');
      });
      rerender(
        <QueryClientProvider client={testQueryClient}>
          <NotebookView />
        </QueryClientProvider>
      );
      expect(screen.queryByTestId('fellow-marginalia-truncation-notice')).not.toBeInTheDocument();

      act(() => {
        useAnnotationStore.getState().setMarginaliaSourceFilter('fellows');
      });
      rerender(
        <QueryClientProvider client={testQueryClient}>
          <NotebookView />
        </QueryClientProvider>
      );
      expect(screen.getByTestId('fellow-marginalia-truncation-notice')).toBeInTheDocument();
    });

    it('opens the Commonplace Notebook export modal beside Clear All Highlights', async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'It is a truth universally acknowledged.',
        color: 'yellow',
        note: 'Opening irony',
      });

      render(<NotebookView />);
      const exportBtn = screen.getByTestId('notebook-export-open-btn');
      expect(exportBtn).toBeInTheDocument();
      fireEvent.click(exportBtn);
      expect(screen.getByTestId('notebook-export-modal')).toBeInTheDocument();
      expect(screen.getByTestId('notebook-export-summary')).toHaveTextContent('1 highlight · 1 volume');
    });
  });
});

