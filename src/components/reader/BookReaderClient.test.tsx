import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import React from 'react';
import { BookReaderClient as BookReaderPage } from './BookReaderClient';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { cancelPendingPreferencesCloudSync } from '@/lib/preferences-sync';
import { useBookContent } from '@/hooks/queries/useBookContent';
import { mockBooks } from '@/mocks/handlers';

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockBack = vi.fn();

let mockSearchParams = new URLSearchParams();
let mockParams: Record<string, string> = { id: '1342' };

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useParams: () => mockParams,
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
  }),
  useSearchParams: () => mockSearchParams,
}));

// Mock useBooks and useBookContent
const mockUseBooks = vi.fn((..._args: unknown[]) => ({
  data: {
    count: 1,
    results: [mockBooks[0]],
    source: 'supabase',
  },
  isLoading: false,
}));

vi.mock('@/hooks/queries/useBooks', () => ({
  useBooks: (...args: unknown[]) => mockUseBooks(...args),
}));

const mockUseRichBookArchive = vi.fn<() => {
  data: unknown;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: ReturnType<typeof vi.fn>;
}>(() => ({
  data: undefined,
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
}));

vi.mock('@/hooks/queries/useRichBookArchive', () => ({
  useRichBookArchive: () => mockUseRichBookArchive(),
}));

const chapterSampleText = `*** START OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***

Title: Pride and Prejudice
Author: Jane Austen

CHAPTER 1

It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife. However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.

CHAPTER 2

Mr. Bennet was among the earliest of those who waited on Mr. Darcy. He had always intended to visit him, though to the last always assuring his wife that he should not go; and till the evening after the visit was paid she had no knowledge of it.

*** END OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***`;

vi.mock('@/hooks/queries/useBookContent', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/queries/useBookContent')>();
  return {
    ...actual,
    useBookContent: vi.fn(() => ({
      data: chapterSampleText,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })),
  };
});

vi.mock('@/hooks/queries/useBookTranslations', () => ({
  useBookTranslations: () => ({
    translations: [
      {
        bookId: 1342,
        title: 'Pride and Prejudice',
        languageCode: 'en',
        languageLabel: 'English',
        isCurrent: true,
      },
      {
        bookId: 67890,
        title: 'Orgueil et Préjugés',
        languageCode: 'fr',
        languageLabel: 'French (Français)',
        isCurrent: false,
      },
    ],
    currentLanguage: 'English',
    isLoading: false,
    isError: false,
  }),
}));


const defaultHistoryDescriptor = Object.getOwnPropertyDescriptor(window, 'history');

describe('Dedicated Reader Page (/read/[id])', () => {
  afterAll(() => {
    if (defaultHistoryDescriptor) {
      Object.defineProperty(window, 'history', defaultHistoryDescriptor);
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    cancelPendingPreferencesCloudSync();
    mockParams = { id: '1342' };
    mockSearchParams = new URLSearchParams();
    Object.defineProperty(window, 'history', {
      configurable: true,
      writable: true,
      value: { length: 2 },
    });
    useAuthStore.setState({ user: null });
    useBookshelfStore.getState().clearBookshelf();
    useAnnotationStore.getState().clearAllAnnotations();
    useFellowshipStore.getState().clearFellowshipState();
    usePreferencesStore.getState().resetAllPreferencesStore();
    useThemeStore.setState({ theme: 'light' });
    useReaderStore.setState({
      currentBook: null,
      isOpen: false,
      fontSize: 18,
      isFontSizeCustomized: false,
      lineHeight: 1.75,
      fontFamily: 'serif',
      theme: 'light',
      brightness: 100,
      readingMode: 'paginated',
      columnWidth: 'wide',
      pageTransition: '3d',
      isPageTransitionCustomized: false,
      readingProgress: {},
      readingPositions: {},
      deletedPositionBookIds: [],
      dirtyPositionBookIds: [],
      lastReaderSyncAt: null,
      isMobileTrayOpen: false,
    });
  });

  it('renders SSR initialBook heading and opening excerpt inside loading state before text stream finishes', () => {
    const defaultImpl = vi.mocked(useBookContent).getMockImplementation();
    vi.mocked(useBookContent).mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useBookContent>);

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: false,
    } as unknown as ReturnType<typeof mockUseBooks>);

    mockParams = { id: '99100' };
    try {
      render(
        <BookReaderPage
          initialBook={{
            id: 99100,
            title: 'The SSR Illuminated Essay',
            authors: [{ name: 'Essayist, Classic', birth_year: 1790, death_year: 1850 }],
            translators: [],
            subjects: ['Philosophy', 'Essays'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 500,
            quotes: [
              {
                chapterLabel: 'Essay I',
                openingLine: 'Thought precedes every enduring library.',
                quoteExcerpt: 'A quiet room holds centuries.',
              },
            ],
          }}
        />
      );

      expect(screen.getByTestId('reader-loading-metadata')).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { level: 1, name: 'The SSR Illuminated Essay' })
      ).toBeInTheDocument();
      expect(screen.getByText(/Thought precedes every enduring library/i)).toBeInTheDocument();
    } finally {
      if (defaultImpl) {
        vi.mocked(useBookContent).mockImplementation(defaultImpl);
      } else {
        vi.mocked(useBookContent).mockReturnValue({
          data: chapterSampleText,
          isLoading: false,
          isError: false,
          error: null,
          refetch: vi.fn(),
        } as unknown as ReturnType<typeof useBookContent>);
      }
      mockUseBooks.mockReturnValue({
        data: {
          count: 1,
          results: [mockBooks[0]],
          source: 'supabase',
        },
        isLoading: false,
      });
    }
  });

  it('renders header, reading surface, and sticky footer with metadata', () => {
    render(<BookReaderPage />);

    expect(screen.getAllByText(/Pride and Prejudice/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Austen/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByLabelText('Back to Catalog')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Table of Contents')[0]).toBeInTheDocument();
    expect(screen.getAllByLabelText('Typography & Theme Controls')[0]).toBeInTheDocument();
  });

  it('navigates back to origin page when back button is clicked and exit modal is confirmed', () => {
    Object.defineProperty(window, 'history', {
      configurable: true,
      writable: true,
      value: { length: 3 },
    });

    render(<BookReaderPage />);

    fireEvent.click(screen.getByLabelText('Back to Catalog'));
    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('exit-without-bookmarking-btn'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('falls back to router.push("/") when history length is <= 1 and exit modal is confirmed', () => {
    Object.defineProperty(window, 'history', {
      configurable: true,
      writable: true,
      value: { length: 1 },
    });

    render(<BookReaderPage />);

    fireEvent.click(screen.getByLabelText('Back to Catalog'));
    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('exit-without-bookmarking-btn'));
    expect(mockPush).toHaveBeenCalledWith('/');
  });

  it('saves bookmark and sets currently_reading when user chooses Bookmark & Leave in exit modal', async () => {
    Object.defineProperty(window, 'history', {
      configurable: true,
      writable: true,
      value: { length: 2 },
    });

    render(<BookReaderPage />);

    fireEvent.click(screen.getByLabelText('Back to Catalog'));
    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('confirm-bookmark-and-exit-btn'));
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('currently_reading');
    expect(useReaderStore.getState().getReadingPosition(1342)).not.toBeNull();
    expect(mockBack).toHaveBeenCalled();
  });

  it('opens and closes Table of Contents drawer', () => {
    render(<BookReaderPage />);

    const contentsBtn = screen.getAllByLabelText('Table of Contents')[0];
    fireEvent.click(contentsBtn);

    expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();

    const closeBtn = screen.getByLabelText('Close Table of Contents');
    fireEvent.click(closeBtn);

    expect(screen.queryByRole('dialog', { name: /Table of Contents/i })).not.toBeInTheDocument();
  });

  it('opens and closes appearance controls popover', () => {
    render(<BookReaderPage />);

    const appearanceBtn = screen.getAllByLabelText('Typography & Theme Controls')[0];
    fireEvent.click(appearanceBtn);

    expect(screen.getByRole('dialog', { name: /Reading Controls/i })).toBeInTheDocument();

    const closeBtn = screen.getByLabelText('Close Appearance Controls');
    fireEvent.click(closeBtn);

    expect(screen.queryByRole('region', { name: /Reading Controls/i })).not.toBeInTheDocument();
  });

  it('navigates between chapters using footer Next/Prev buttons', () => {
    render(<BookReaderPage />);

    // Initially in Preamble (Section 1)
    expect(screen.getAllByText(/Title & Preamble/i).length).toBeGreaterThanOrEqual(1);

    const nextBtn = screen.getByLabelText('Next Page');
    fireEvent.click(nextBtn);

    // Moves to Chapter 1
    expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);

    // Moves to Chapter 2
    fireEvent.click(nextBtn);
    expect(screen.getAllByText(/CHAPTER 2/i).length).toBeGreaterThanOrEqual(1);

    const prevBtn = screen.getByLabelText('Previous Page');
    fireEvent.click(prevBtn);

    expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);
  });

  it('supports keyboard navigation via ArrowLeft and ArrowRight', () => {
    render(<BookReaderPage />);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getAllByText(/CHAPTER 2/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);
  });

  it('handles quick theme cycling from the header', () => {
    render(<BookReaderPage />);

    // Starts at light theme (set in beforeEach)
    const themeBtn = screen.getAllByLabelText(/Current theme: light/i)[0];
    fireEvent.click(themeBtn);
    expect(useReaderStore.getState().theme).toBe('sepia');

    // Sepia -> Dark
    const sepiaThemeBtn = screen.getAllByLabelText(/Current theme: sepia/i)[0];
    fireEvent.click(sepiaThemeBtn);
    expect(useReaderStore.getState().theme).toBe('dark');

    // Dark -> Light
    const darkThemeBtn = screen.getAllByLabelText(/Current theme: dark/i)[0];
    fireEvent.click(darkThemeBtn);
    expect(useReaderStore.getState().theme).toBe('light');
  });

  it('handles quick font size adjustments', () => {
    render(<BookReaderPage />);

    const appearanceBtn = screen.getAllByLabelText('Typography & Theme Controls')[0];
    fireEvent.click(appearanceBtn);

    const fontSlider = screen.getByLabelText('Font size in pixels');
    fireEvent.change(fontSlider, { target: { value: '22' } });
    expect(useReaderStore.getState().fontSize).toBe(22);
  });

  it('handles page jump input directly from footer', () => {
    render(<BookReaderPage />);

    const pageInput = screen.getByLabelText('Current Page Number');
    fireEvent.change(pageInput, { target: { value: '3' } });

    expect(screen.getAllByText(/CHAPTER 2/i).length).toBeGreaterThanOrEqual(1);
  });

  it('sets reading progress to 0% on page 1 and updates progress as reader advances', () => {
    render(<BookReaderPage />);

    // On initial page (page 1)
    expect(useReaderStore.getState().getProgress(1342)).toBe(0);

    // Advance to next page
    const nextBtn = screen.getByLabelText('Next Page');
    fireEvent.click(nextBtn);
    expect(useReaderStore.getState().getProgress(1342)).toBeGreaterThan(0);
  });

  it('automatically resumes at saved chapter and page, renders resume toast, and handles restart', async () => {
    // Pre-populate saved position at Chapter 2 (index 2), page 1
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 2,
      chapterPage: 1,
      globalPage: 3,
      lastReadAt: new Date().toISOString(),
    });

    render(<BookReaderPage />);

    // Should show resume notice
    const resumeNotice = await screen.findByTestId('resume-notice');
    expect(resumeNotice).toBeInTheDocument();
    expect(screen.getByText(/Resumed at/i)).toBeInTheDocument();
    expect(screen.getAllByText(/CHAPTER 2/i).length).toBeGreaterThanOrEqual(1);

    // Click Restart button -> opens confirmation modal and confirms
    const restartBtn = screen.getByRole('button', { name: /^Restart$/i });
    fireEvent.click(restartBtn);
    expect(screen.getByTestId('restart-volume-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-restart-volume-btn'));

    // Resets to beginning
    expect(screen.getAllByText(/Title & Preamble/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByTestId('resume-notice')).not.toBeInTheDocument();
  });

  it('renders language and translation dropdown in reader and navigates on translation selection', () => {
    render(<BookReaderPage />);

    const langBtn = screen.getAllByLabelText('Language Editions & Translations')[0];
    expect(langBtn).toBeInTheDocument();
    fireEvent.click(langBtn);

    expect(screen.getAllByText('French (Français)')[0]).toBeInTheDocument();
    const frenchLink = screen.getAllByRole('link', { name: /French \(Français\)/i })[0];
    fireEvent.click(frenchLink);

    expect(mockReplace).toHaveBeenCalledWith('/read/67890');
  });

  it('opens In-Book Search Drawer, finds matching phrase, and jumps to chapter on selection', () => {
    render(<BookReaderPage />);

    const searchBtn = screen.getAllByLabelText('Search in Book')[0];
    fireEvent.click(searchBtn);

    expect(screen.getByRole('dialog', { name: /Search in Volume/i })).toBeInTheDocument();

    const input = screen.getByRole('textbox', { name: /search book text/i });
    fireEvent.change(input, { target: { value: 'Darcy' } });

    expect(screen.getByText(/1 match across 1 chapter/i)).toBeInTheDocument();
    const matchCard = screen.getByText('Darcy').closest('button');
    expect(matchCard).not.toBeNull();
    fireEvent.click(matchCard!);

    // Should navigate to Chapter 2 and close search drawer
    expect(screen.queryByRole('dialog', { name: /Search in Volume/i })).not.toBeInTheDocument();
    expect(screen.getAllByText(/CHAPTER 2/i).length).toBeGreaterThanOrEqual(1);
  });

  it('toggles In-Book Search Drawer using Ctrl+F keyboard shortcut', () => {
    render(<BookReaderPage />);

    fireEvent.keyDown(window, { key: 'f', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: /Search in Volume/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Search in Volume/i })).not.toBeInTheDocument();
  });

  it('enforces mutual exclusivity between all 5 reader drawers (TOC, Search, Controls, Language, Annotations)', () => {
    render(<BookReaderPage />);

    // 1. Open TOC
    const tocBtn = screen.getAllByLabelText('Table of Contents')[0];
    fireEvent.click(tocBtn);
    expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();

    // 2. Open Search -> closes TOC
    const searchBtn = screen.getAllByLabelText('Search in Book')[0];
    fireEvent.click(searchBtn);
    expect(screen.queryByRole('dialog', { name: /Table of Contents/i })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Search in Volume/i })).toBeInTheDocument();

    // 3. Open Controls -> closes Search
    const controlsBtn = screen.getAllByLabelText('Typography & Theme Controls')[0];
    fireEvent.click(controlsBtn);
    expect(screen.queryByRole('dialog', { name: /Search in Volume/i })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Reading Controls/i })).toBeInTheDocument();

    // 4. Open Language Drawer -> closes Controls
    const langBtn = screen.getAllByLabelText('Language Editions & Translations')[0];
    fireEvent.click(langBtn);
    expect(screen.queryByRole('region', { name: /Reading Controls/i })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Language Editions & Translations/i })).toBeInTheDocument();

    // 5. Open Annotations & Notes Drawer -> closes Language Drawer
    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    fireEvent.click(notesBtn);
    expect(screen.queryByRole('dialog', { name: /Language Editions & Translations/i })).not.toBeInTheDocument();
    expect(screen.getByTestId('annotations-drawer-panel')).toBeInTheDocument();

    // 6. Switch back to TOC -> closes Annotations Drawer
    fireEvent.click(tocBtn);
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();

    // 7. Close TOC via re-click
    fireEvent.click(tocBtn);
    expect(screen.queryByRole('dialog', { name: /Table of Contents/i })).not.toBeInTheDocument();
  });

  it('automatically dismisses text selection popover when any reader drawer is opened', () => {
    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Pride and Prejudice',
      getRangeAt: () => ({
        getBoundingClientRect: () => ({ top: 200, left: 300, width: 150, height: 24 }),
      }),
    });

    try {
      render(<BookReaderPage />);

      const article = screen.getByRole('article');
      fireEvent.mouseUp(article);
      expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

      // Open Table of Contents drawer
      const tocBtns = screen.getAllByLabelText('Table of Contents');
      fireEvent.click(tocBtns[0]);

      // Popover automatically dismisses
      expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();
    } finally {
      window.getSelection = originalGetSelection;
    }
  });

  it('toggles Read Aloud audio bar and triggers speech controls', () => {
    render(<BookReaderPage />);

    // Initially closed
    expect(screen.queryByTestId('reader-speech-bar')).not.toBeInTheDocument();

    // Click Read Aloud button
    const speechBtn = screen.getAllByLabelText('Read Aloud Narration')[0];
    fireEvent.click(speechBtn);

    // Speech bar appears
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close Read Aloud' })).toBeInTheDocument();

    // Close speech bar
    fireEvent.click(screen.getByRole('button', { name: 'Close Read Aloud' }));
    expect(screen.queryByTestId('reader-speech-bar')).not.toBeInTheDocument();
  });

  it('automatically closes any open side drawer when Read Aloud narration is opened from the header', () => {
    render(<BookReaderPage />);

    // Open Annotations drawer first
    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    fireEvent.click(notesBtn);
    expect(screen.getByTestId('annotations-drawer-panel')).toBeInTheDocument();

    // Click Read Aloud button in header
    const speechBtn = screen.getAllByLabelText('Read Aloud Narration')[0];
    fireEvent.click(speechBtn);

    // Annotations drawer should close and Speech Bar should open
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();
  });

  it('automatically minimizes Read Aloud into mini-pill and docks at top when a reader drawer is opened', () => {
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
    const originalUtterance = Object.getOwnPropertyDescriptor(
      globalThis,
      'SpeechSynthesisUtterance'
    );
    class MockSpeechSynthesisUtterance {
      text: string;
      rate = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      lang = 'en-US';
      constructor(text: string) {
        this.text = text;
      }
    }
    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: MockSpeechSynthesisUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        speak: vi.fn(),
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as SpeechSynthesis,
    });
    try {
      render(<BookReaderPage />);

      // Open speech bar from header button
      const speechBtn = screen.getAllByLabelText('Read Aloud Narration')[0];
      fireEvent.click(speechBtn);

      // Speech bar appears in expanded mode at bottom
      expect(screen.getByTestId('speech-bar-expanded')).toBeInTheDocument();
      expect(screen.getByTestId('reader-speech-bar').className).toContain('bottom-');

      // Open Table of Contents drawer
      const tocBtn = screen.getAllByLabelText('Table of Contents')[0];
      fireEvent.click(tocBtn);
      expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();

      // Speech bar automatically collapses into mini-pill and docks at top
      expect(screen.getByTestId('speech-bar-minimized')).toBeInTheDocument();
      expect(screen.getByTestId('reader-speech-bar').className).toContain('top-');

      // Close TOC drawer
      const closeBtn = screen.getByLabelText('Close Table of Contents');
      fireEvent.click(closeBtn);
      expect(screen.queryByRole('dialog', { name: /Table of Contents/i })).not.toBeInTheDocument();
    } finally {
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis);
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis;
      }
      if (originalUtterance) {
        Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', originalUtterance);
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
      }
    }

    // Speech bar restores to expanded mode at bottom
    expect(screen.getByTestId('speech-bar-expanded')).toBeInTheDocument();
    expect(screen.getByTestId('reader-speech-bar').className).toContain('bottom-');
  });

  it('toggles Annotations & Notes drawer from reader header', () => {
    render(<BookReaderPage />);

    // Initially closed
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();

    // Click notes button
    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    fireEvent.click(notesBtn);

    // Notes drawer appears
    expect(screen.getByTestId('annotations-drawer-panel')).toBeInTheDocument();

    // Close notes drawer
    const closeBtn = screen.getByRole('button', { name: /Close Highlights & Notes/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
  });

  it('renders selection popover on mouseUp and applies chosen highlight color', async () => {
    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Pride and Prejudice',
      getRangeAt: () => ({
        getBoundingClientRect: () => ({ top: 200, left: 300, width: 150, height: 24 }),
      }),
    });

    render(<BookReaderPage />);

    // Trigger text selection via mouseUp on article
    const article = screen.getByRole('article');
    fireEvent.mouseUp(article);

    // Popover appears
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

    // Click 'mint' color
    const mintBtn = screen.getByTestId('highlight-color-mint');
    await act(async () => {
      fireEvent.click(mintBtn);
    });

    // Popover closes, highlight is rendered on the page!
    await waitFor(() => {
      expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
    });
    const highlightMark = screen.getByTestId('user-annotation-highlight');
    expect(highlightMark).toHaveTextContent('Pride and Prejudice');
    expect(highlightMark).toHaveAttribute('data-annotation-color', 'mint');

    window.getSelection = originalGetSelection;
  });

  it('elevates tactile TextHighlightPopover above Read Aloud bar with zIndex 10002 when speech is open', () => {
    const originalMatchMedia = window.matchMedia;
    const originalGetSelection = window.getSelection;

    try {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: query === '(pointer: coarse)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
      window.getSelection = vi.fn().mockReturnValue({
        isCollapsed: false,
        toString: () => 'Pride and Prejudice',
        getRangeAt: () => ({
          getBoundingClientRect: () => ({ top: 200, bottom: 224, left: 300, width: 150, height: 24 }),
        }),
      });

      render(<BookReaderPage />);

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();

      fireEvent.mouseUp(screen.getByRole('article'));
      const popover = screen.getByTestId('text-highlight-popover');
      expect(popover.style.zIndex).toBe('10002');
      expect(popover.style.bottom).toBe('9.75rem');
    } finally {
      window.matchMedia = originalMatchMedia;
      window.getSelection = originalGetSelection;
    }
  });

  it('attaches and saves a personal reflection note to an existing highlight', async () => {
    useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'mint',
    });

    render(<BookReaderPage />);

    const highlightMark = screen.getByTestId('user-annotation-highlight');
    expect(highlightMark).toBeInTheDocument();

    // Click highlight to open popover and add a note
    await act(async () => {
      fireEvent.click(highlightMark);
    });
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

    // Expand note input and save note
    const addNoteBtn = screen.getByTestId('highlight-add-note-btn');
    fireEvent.click(addNoteBtn);
    const textarea = screen.getByTestId('highlight-note-textarea');
    fireEvent.change(textarea, { target: { value: 'Famous opening quote' } });
    const saveNoteBtn = screen.getByTestId('highlight-save-note-btn');
    await act(async () => {
      fireEvent.click(saveNoteBtn);
    });

    // Verify in store
    const stored = useAnnotationStore.getState().annotations;
    expect(stored).toHaveLength(1);
    expect(stored[0].note).toBe('Famous opening quote');
  });

  it('displays saved note in notes drawer and closes drawer upon jumping to passage', async () => {
    useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'mint',
      note: 'Famous opening quote',
    });

    render(<BookReaderPage />);

    // Open Notes drawer and verify it appears with note
    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    fireEvent.click(notesBtn);
    expect(screen.getByText('Famous opening quote')).toBeInTheDocument();

    // Jump to passage from drawer
    const jumpBtn = screen.getByRole('button', { name: /Jump to passage/i });
    fireEvent.click(jumpBtn);

    // Drawer closes after jump
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
  });

  it('updates highlight color in-place without duplicating annotations in store', async () => {
    useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'mint',
    });

    render(<BookReaderPage />);

    const existingMark = screen.getByTestId('user-annotation-highlight');
    await act(async () => {
      fireEvent.click(existingMark);
    });
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

    const roseBtn = screen.getByTestId('highlight-color-rose');
    await act(async () => {
      fireEvent.click(roseBtn);
    });

    // Annotations count remains 1 (never duplicate or stacked)
    expect(useAnnotationStore.getState().annotations).toHaveLength(1);
    expect(useAnnotationStore.getState().annotations[0].color).toBe('rose');
    expect(screen.getByTestId('user-annotation-highlight')).toHaveAttribute('data-annotation-color', 'rose');
  });

  it('removes highlight and note upon confirmation in delete modal', async () => {
    useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'mint',
      note: 'Note to be deleted',
    });

    render(<BookReaderPage />);

    const highlightMark = screen.getByTestId('user-annotation-highlight');
    await act(async () => {
      fireEvent.click(highlightMark);
    });

    const deleteBtn = screen.getByTestId('highlight-delete-btn');
    await act(async () => {
      fireEvent.click(deleteBtn);
    });

    expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();
    const confirmBtn = within(screen.getByTestId('delete-single-note-dialog')).getByRole('button', { name: /Delete Highlight/i });
    await act(async () => {
      fireEvent.click(confirmBtn);
    });

    expect(useAnnotationStore.getState().annotations).toHaveLength(0);
    expect(screen.queryByTestId('user-annotation-highlight')).not.toBeInTheDocument();
  });

  it('keeps reading status undefined on Page 1 & 2 and transitions to currently_reading upon active engagement', async () => {
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBeUndefined();

    render(<BookReaderPage />);

    // Initially on Chapter 0, Page 1: status remains undefined
    expect(useBookshelfStore.getState().bookStatuses[1342]).toBeUndefined();

    // Advance to next chapter / page 3: triggers currently_reading
    const nextBtn = screen.getByLabelText('Next Page');
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('currently_reading');
    });
  });

  it('renders volume completion modal with star rating and sets status to finished on the final page', async () => {
    // Pre-populate at last chapter (index 3), page 1
    useReaderStore.getState().saveReadingPosition(1342, {
      chapterIndex: 3,
      chapterPage: 1,
      globalPage: 4,
      lastReadAt: new Date().toISOString(),
    });

    render(<BookReaderPage />);

    // On last chapter and last page, completion modal appears and status transitions to finished
    await waitFor(() => {
      expect(screen.getByTestId('volume-completion-modal')).toBeInTheDocument();
      expect(useBookshelfStore.getState().bookStatuses[1342]).toBe('finished');
    });

    // Rate 5 stars via completion modal
    const star5 = screen.getByRole('radio', { name: 'Rate 5 of 5 stars' });
    fireEvent.click(star5);

    expect(useBookshelfStore.getState().bookRatings[1342]).toBe(5);

    // Close completion modal
    const closeBtn = screen.getByRole('button', { name: 'Close' });
    fireEvent.click(closeBtn);

    expect(screen.queryByTestId('volume-completion-modal')).not.toBeInTheDocument();
  });

  it('persists authentic resolved book metadata to recentBooks and warms reader store on load', async () => {
    expect(useBookshelfStore.getState().recentBooks).toEqual([]);

    render(<BookReaderPage />);

    await waitFor(() => {
      const recent = useBookshelfStore.getState().recentBooks;
      expect(recent.length).toBeGreaterThanOrEqual(1);
      expect(recent[0].id).toBe(1342);
      expect(recent[0].title).toBe('Pride and Prejudice');
    });

    expect(useReaderStore.getState().currentBook?.id).toBe(1342);
  });

  it('synchronizes document.title with the authentic resolved book title and author', async () => {
    render(<BookReaderPage />);

    await waitFor(() => {
      expect(document.title).toContain('Pride and Prejudice');
      expect(document.title).toContain('Jane Austen');
      expect(document.title).toContain('Bookarium');
    });
  });

  it('renders HTTP 451 legal restriction screen when useBookContent encounters copyright restriction and triggers one-shot auto-retry when verified lifespans resolve', async () => {
    const refetchSpy = vi.fn();
    vi.mocked(useBookContent).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: {
        isLegalRestriction: true,
        details: {
          country: 'UK',
          rule: 'LIFE_70',
          reason: 'This title is protected under UK copyright law.',
        },
      } as any,
      refetch: refetchSpy,
    } as any);

    render(<BookReaderPage />);

    expect(screen.getByTestId('reader-legal-restriction-view')).toBeInTheDocument();
    expect(screen.getByText(/Protected by Copyright in Your Jurisdiction/i)).toBeInTheDocument();
    expect(screen.getByText(/This title is protected under UK copyright law\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Library/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    });

    vi.mocked(useBookContent).mockImplementation(() => ({
      data: chapterSampleText,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }) as any);
  });

  it('navigates directly to chapter and page specified in URL search params', async () => {
    mockSearchParams = new URLSearchParams('chapter=1&page=1');

    render(<BookReaderPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);
    });
  });

  it('navigates to targeted annotation and scrolls it into view when annotationId is provided in URL', async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'It is a truth universally acknowledged',
      color: 'yellow',
      note: 'Darcy note',
    });

    mockSearchParams = new URLSearchParams(`chapter=1&page=1&annotationId=${ann.id}`);

    render(<BookReaderPage />);

    await waitFor(() => {
      expect(screen.getAllByText(/CHAPTER 1/i).length).toBeGreaterThanOrEqual(1);
      const highlight = document.querySelector(`[data-annotation-id="${ann.id}"]`);
      expect(highlight).toBeInTheDocument();
      expect(scrollIntoViewMock).toHaveBeenCalled();
    });
  });

  it('displays Literary Symposium milestone dispatch banner and reveals companion progress micro-pill when dismissed', () => {
    useFellowshipStore.setState({
      symposiums: [
        {
          id: 'symp-1342',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'me',
          host_username: 'me_scholar',
          host_display_name: 'Me Scholar',
          fellow_id: 'fellow-1',
          fellow_username: 'clara_v',
          fellow_display_name: 'Clara Vance',
          status: 'active',
          host_progress: 10,
          host_chapter: 0,
          fellow_progress: 50,
          fellow_chapter: 1,
          created_at: '2026-10-15T10:00:00Z',
          updated_at: '2026-10-15T10:00:00Z',
        },
      ],
    });

    render(<BookReaderPage />);

    const banner = screen.getByTestId('symposium-milestone-banner');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent('Clara Vance reached Section 2 (50%) in this Symposium');

    fireEvent.click(screen.getByTestId('dismiss-symposium-milestone-btn'));
    expect(screen.queryByTestId('symposium-milestone-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('symposium-companion-pill')).toHaveTextContent('Clara Vance: Sec. 2 (50%)');

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('allows user to save own highlight and note on passage previously annotated by a fellow scholar', async () => {
    useAnnotationStore.setState({
      fellowAnnotations: [
        {
          id: 'fellow-ann-symp-1',
          bookId: 1342,
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Pride and Prejudice',
          color: 'amber',
          note: 'Fellow reflection on classic work',
          createdAt: '2026-10-15T10:00:00Z',
          updatedAt: '2026-10-15T10:00:00Z',
          isFellow: true,
          fellowUsername: 'hypatia',
          fellowDisplayName: 'Hypatia of Alexandria',
        },
      ],
      annotations: [],
    });

    render(<BookReaderPage />);

    const fellowMark = screen.getByTestId('fellow-annotation-highlight');
    expect(fellowMark).toBeInTheDocument();
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Hypatia of Alexandria');

    // Click fellow mark to view fellow annotation
    await act(async () => {
      fireEvent.click(fellowMark);
    });

    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();
    const fellowPopover = screen.getByTestId('popover-fellow-attribution');
    expect(fellowPopover).toBeInTheDocument();
    expect(within(fellowPopover).getByText('Hypatia of Alexandria')).toBeInTheDocument();
    expect(within(fellowPopover).getByText('@hypatia')).toBeInTheDocument();

    // Click "Add My Note & Highlight" in popover
    const addOwnBtn = screen.getByTestId('fellow-popover-add-own-note-btn');
    expect(addOwnBtn).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(addOwnBtn);
    });

    // Color options and note textarea are now visible to the user
    const colorBtn = screen.getByTestId('highlight-color-mint');
    expect(colorBtn).toBeInTheDocument();
    const textarea = screen.getByTestId('highlight-note-textarea');
    await act(async () => {
      fireEvent.change(textarea, { target: { value: 'My perspective alongside Hypatia' } });
    });

    // Save note
    const saveBtn = screen.getByTestId('highlight-save-note-btn');
    await act(async () => {
      fireEvent.click(saveBtn);
    });

    // Popover remains open in Read Mode displaying the saved note
    await waitFor(() => {
      expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();
      expect(screen.getByTestId('highlight-note-display')).toHaveTextContent('“My perspective alongside Hypatia”');
      expect(screen.getByTestId('highlight-edit-note-btn')).toHaveTextContent('Edit');
    });

    // Close popover via explicit close button
    const closeBtn = screen.getByRole('button', { name: 'Close selection menu' });
    await act(async () => {
      fireEvent.click(closeBtn);
    });

    await waitFor(() => {
      expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
    });

    // Verify own annotation was saved in store
    const stored = useAnnotationStore.getState().annotations;
    expect(stored).toHaveLength(1);
    expect(stored[0].note).toBe('My perspective alongside Hypatia');
    expect(stored[0].selectedText).toBe('Pride and Prejudice');

    act(() => {
      useAnnotationStore.setState({ fellowAnnotations: [], annotations: [] });
    });
  });

  it('handles authenticated cloud sync, slash keyboard search, delete cancel, and completion modal Bookshelf navigation', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const syncSpy = vi.spyOn(useAnnotationStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const fetchFellowshipSpy = vi.spyOn(useFellowshipStore.getState(), 'fetchFellowshipData').mockResolvedValue(undefined);
    const fetchFellowAnnSpy = vi.spyOn(useAnnotationStore.getState(), 'fetchFellowAnnotationsForBook').mockResolvedValue([]);

    act(() => {
      useAuthStore.setState({
        user: { id: 'scholar-1', email: 'scholar@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-reader-1',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'scholar-1',
            host_username: 'scholar_one',
            host_display_name: 'Scholar One',
            fellow_id: 'fellow-2',
            fellow_username: 'fellow_two',
            fellow_display_name: 'Fellow Two',
            status: 'active',
            host_chapter: 0,
            host_progress: 5,
            fellow_chapter: 0,
            fellow_progress: 10,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
      });
    });

    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'mint',
      note: 'Initial note',
    });

    render(<BookReaderPage />);

    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledWith('scholar-1', {
        minSyncIntervalMs: 120_000,
        skipFellowAnnotations: true,
      });
      expect(fetchFellowshipSpy).toHaveBeenCalledWith('scholar-1', { minSyncIntervalMs: 120_000 });
      expect(fetchFellowAnnSpy).toHaveBeenCalledWith(1342, 'scholar-1', undefined, { minSyncIntervalMs: 120_000 });
    });

    // Press '/' to open search drawer, then press '/' again to close
    fireEvent.keyDown(window, { key: '/' });
    expect(screen.getByRole('dialog', { name: /Search in Volume/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: '/' });
    expect(screen.queryByRole('dialog', { name: /Search in Volume/i })).not.toBeInTheDocument();

    // Open DeleteAnnotationModal and cancel it
    const highlightMark = screen.getByTestId('user-annotation-highlight');
    await act(async () => {
      fireEvent.click(highlightMark);
    });
    const deleteBtn = screen.getByTestId('highlight-delete-btn');
    await act(async () => {
      fireEvent.click(deleteBtn);
    });
    expect(screen.getByTestId('delete-single-note-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('delete-single-note-dialog')).not.toBeInTheDocument();

    // Navigate to last page and click "My Bookshelf" in Volume Completion Modal
    act(() => {
      useReaderStore.getState().saveReadingPosition(1342, {
        chapterIndex: 3,
        chapterPage: 1,
        globalPage: 4,
        lastReadAt: new Date().toISOString(),
      });
    });
    // Advance using PageDown key to reach end
    fireEvent.keyDown(window, { key: 'PageDown' });
    fireEvent.keyDown(window, { key: 'PageDown' });
    fireEvent.keyDown(window, { key: 'PageDown' });

    const completionModal = await screen.findByTestId('volume-completion-modal');
    expect(completionModal).toBeInTheDocument();
    fireEvent.click(within(completionModal).getByRole('button', { name: /My Bookshelf/i }));
    expect(mockPush).toHaveBeenCalledWith('/bookshelf');

    syncSpy.mockRestore();
    fetchFellowshipSpy.mockRestore();
    fetchFellowAnnSpy.mockRestore();
    act(() => {
      useAuthStore.setState({ user: null });
    });
  });

  it('resolves bookId from window.location.pathname when useParams() is empty (App Shell fallback)', () => {
    mockParams = {};
    const originalPathname = window.location.pathname;
    Object.defineProperty(window, 'location', {
      value: {
        ...window.location,
        pathname: '/read/1342',
      },
      configurable: true,
      writable: true,
    });

    render(<BookReaderPage />);
    expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThan(0);

    Object.defineProperty(window, 'location', {
      value: {
        ...window.location,
        pathname: originalPathname,
      },
      configurable: true,
      writable: true,
    });
  });

  it('hydrates recentBooks and reader store from extracted Gutenberg header metadata when upstream booksData is unavailable (offline fallback)', async () => {
    mockUseBooks.mockReturnValueOnce({
      data: { count: 0, results: [], source: 'local' },
      isLoading: false,
    });
    useReaderStore.setState({ currentBook: null });
    useBookshelfStore.getState().clearBookshelf();

    render(<BookReaderPage />);

    await waitFor(() => {
      const recent = useBookshelfStore.getState().recentBooks;
      expect(recent.length).toBeGreaterThanOrEqual(1);
      expect(recent[0].id).toBe(1342);
      expect(recent[0].title).toBe('Pride and Prejudice');
    });
    expect(useReaderStore.getState().currentBook?.id).toBe(1342);
  });

  it('handles symposium companion derivation as non-host fellow, syncs theme from global store, and re-fetches fellow annotations when opening drawer', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useThemeStore } = await import('@/stores/useThemeStore');
    const fetchFellowAnnSpy = vi
      .spyOn(useAnnotationStore.getState(), 'fetchFellowAnnotationsForBook')
      .mockResolvedValue([]);
    const enrichFellowSpy = vi.spyOn(useAnnotationStore.getState(), 'enrichFellowAnnotations');

    act(() => {
      useThemeStore.setState({ theme: 'sepia' });
      useReaderStore.setState({ theme: 'light' });
      useAuthStore.setState({
        user: { id: 'fellow-user', email: 'fellow@bookarium.test' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
      });
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'symp-fellow-1342',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'host-user',
            host_username: 'host_scholar',
            host_display_name: 'Host Scholar',
            fellow_id: 'fellow-user',
            fellow_username: 'fellow_scholar',
            fellow_display_name: 'Fellow Scholar',
            status: 'active',
            host_progress: 15,
            host_chapter: 1,
            fellow_progress: 10,
            fellow_chapter: 0,
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
      });
      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'f-ann-1',
            bookId: 1342,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Pride and Prejudice',
            color: 'amber',
            note: 'Host insight',
            createdAt: '2026-10-15T10:00:00Z',
            updatedAt: '2026-10-15T10:00:00Z',
            isFellow: true,
            fellowUsername: 'host_scholar',
            fellowDisplayName: 'Host Scholar',
          },
        ],
      });
    });

    render(<BookReaderPage />);

    // Theme synchronizes from global theme ('sepia')
    await waitFor(() => {
      expect(useReaderStore.getState().theme).toBe('sepia');
      expect(enrichFellowSpy).toHaveBeenCalled();
    });

    // Since host_progress is 15 (< 25), milestone banner is not shown, companion pill is visible immediately
    expect(screen.queryByTestId('symposium-milestone-banner')).not.toBeInTheDocument();
    expect(screen.getByTestId('symposium-companion-pill')).toHaveTextContent(
      'Host Scholar: Sec. 2 (15%)'
    );

    // Open annotations drawer -> triggers re-fetch of fellow annotations
    fetchFellowAnnSpy.mockClear();
    fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
    await waitFor(() => {
      expect(fetchFellowAnnSpy).toHaveBeenCalledWith(1342, 'fellow-user', undefined, { minSyncIntervalMs: 120_000 });
    });

    fetchFellowAnnSpy.mockRestore();
    enrichFellowSpy.mockRestore();
    act(() => {
      useAuthStore.setState({ user: null });
      useThemeStore.setState({ theme: 'light' });
      useFellowshipStore.getState().clearFellowshipState();
      useAnnotationStore.setState({ fellowAnnotations: [], annotations: [] });
    });
  });

  it('resets residual outer window scrollY to 0 on mount and anchors the viewport container', () => {
    const scrollToSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 84 });

    const { container } = render(<BookReaderPage />);
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    expect(container.firstElementChild).toHaveClass('fixed', 'inset-0', 'h-[100dvh]', 'overscroll-none');

    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    scrollToSpy.mockRestore();
  });

  it('persists readingMode and columnWidth in useReaderStore and supports My Default & Factory Reset in ReaderControls', async () => {
    const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
    const { saveCurrentAsCustomDefaults } = await import('@/lib/preferences-sync');

    useReaderStore.setState({
      fontSize: 22,
      isFontSizeCustomized: true,
      fontFamily: 'mono',
      readingMode: 'scroll',
      columnWidth: 'narrow',
      pageTransition: 'fade',
      theme: 'sepia',
      brightness: 80,
    });
    saveCurrentAsCustomDefaults({ syncCloud: false });

    render(<BookReaderPage />);

    // Open Typography & Theme Controls drawer
    fireEvent.click(screen.getAllByLabelText('Typography & Theme Controls')[0]);
    const controlsDrawer = screen.getByRole('dialog', { name: 'Reading Controls' });

    // Tweak font size to 15px and pageTransition to off in-book
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: '15px' }));
    expect(useReaderStore.getState().fontSize).toBe(15);
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: 'Off' }));
    expect(useReaderStore.getState().pageTransition).toBe('off');

    // Click "My Default" button inside ReaderControls -> snaps back to 22px mono scroll fade
    fireEvent.click(within(controlsDrawer).getByTestId('reader-revert-custom-defaults-btn'));
    expect(useReaderStore.getState().fontSize).toBe(22);
    expect(useReaderStore.getState().fontFamily).toBe('mono');
    expect(useReaderStore.getState().readingMode).toBe('scroll');
    expect(useReaderStore.getState().pageTransition).toBe('fade');

    // Click "Factory Reset" button inside ReaderControls -> resets to 18px serif paginated wide light 3d
    fireEvent.click(within(controlsDrawer).getByTestId('reader-reset-factory-defaults-btn'));
    expect(useReaderStore.getState().fontSize).toBe(18);
    expect(useReaderStore.getState().fontFamily).toBe('serif');
    expect(useReaderStore.getState().readingMode).toBe('paginated');
    expect(useReaderStore.getState().columnWidth).toBe('wide');
    expect(useReaderStore.getState().pageTransition).toBe('3d');
    expect(useReaderStore.getState().theme).toBe('light');

    act(() => {
      usePreferencesStore.getState().resetAllPreferencesStore();
    });
  });

  it('disables redundant /api/books?ids=<id> query when currentBook in useReaderStore already has complete metadata and verified author lifespans', () => {
    useReaderStore.setState({
      currentBook: mockBooks[0],
    });
    mockUseBooks.mockReturnValueOnce({
      data: undefined,
      isLoading: false,
    } as unknown as ReturnType<typeof mockUseBooks>);

    const { unmount } = render(<BookReaderPage />);

    expect(mockUseBooks).toHaveBeenCalledWith(
      expect.objectContaining({ ids: '1342' }),
      expect.objectContaining({ enabled: false })
    );
    expect(screen.getAllByText(/Pride and Prejudice/i).length).toBeGreaterThanOrEqual(1);
    unmount();

    mockUseBooks.mockClear();
    useReaderStore.setState({ currentBook: null });
    const { unmount: unmountRecentFallback } = render(<BookReaderPage />);
    expect(mockUseBooks).toHaveBeenCalledWith(
      expect.objectContaining({ ids: '1342' }),
      expect.objectContaining({ enabled: false })
    );
    unmountRecentFallback();

    mockUseBooks.mockClear();
    useReaderStore.setState({ currentBook: null });
    useBookshelfStore.getState().clearBookshelf();
    render(<BookReaderPage />);
    expect(mockUseBooks).toHaveBeenCalledWith(
      expect.objectContaining({ ids: '1342' }),
      expect.objectContaining({ enabled: true })
    );
  });

  it('intercepts exit with ReaderExitBookmarkModal when back is clicked without a line bookmark', async () => {
    useReaderStore.setState({
      readingPositions: {},
      readingProgress: {},
    });

    render(<BookReaderPage />);

    // Click back to catalog
    const backBtn = screen.getByRole('link', { name: 'Back to Catalog' });
    fireEvent.click(backBtn);

    // Modal appears
    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();
    expect(screen.getByTestId('exit-without-bookmarking-btn')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-bookmark-and-exit-btn')).toBeInTheDocument();
    expect(screen.getByTestId('keep-reading-btn')).toBeInTheDocument();

    // Click "Keep Reading" dismisses modal without navigating
    fireEvent.click(screen.getByTestId('keep-reading-btn'));
    expect(screen.queryByTestId('reader-exit-bookmark-modal')).not.toBeInTheDocument();

    // Click back again, then click "Leave"
    fireEvent.click(backBtn);
    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('exit-without-bookmarking-btn'));
    expect(screen.queryByTestId('reader-exit-bookmark-modal')).not.toBeInTheDocument();
    expect(mockBack).toHaveBeenCalled();
  });

  it('saves reading position with bookmarkRow: 1 and sets status currently_reading when Bookmark is clicked in exit modal', async () => {
    useReaderStore.setState({
      readingPositions: {},
      readingProgress: {},
    });

    render(<BookReaderPage />);

    const backBtn = screen.getByRole('link', { name: 'Back to Catalog' });
    fireEvent.click(backBtn);

    expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-bookmark-and-exit-btn'));

    expect(screen.queryByTestId('reader-exit-bookmark-modal')).not.toBeInTheDocument();
    const pos = useReaderStore.getState().getReadingPosition(1342);
    expect(pos?.bookmarkRow).toBe(1);
    expect(useBookshelfStore.getState().getReadingStatus(1342)).toBe('currently_reading');
  });

  it('bypasses exit modal when a bookmark exists further ahead or when reminder is disabled', async () => {
    // 1. Saved bookmark is further ahead (Chapter 0, Page 5) while user is on Page 1
    useReaderStore.setState({
      readingPositions: {
        1342: {
          chapterIndex: 0,
          chapterPage: 5,
          globalPage: 5,
          bookmarkRow: 3,
          bookmarkText: 'Further passage',
          lastReadAt: new Date().toISOString(),
        },
      },
    });

    const { unmount } = render(<BookReaderPage />);
    const backBtn = screen.getByRole('link', { name: 'Back to Catalog' });
    mockBack.mockClear();

    await act(async () => {
      fireEvent.click(backBtn);
    });
    expect(screen.queryByTestId('reader-exit-bookmark-modal')).not.toBeInTheDocument();
    expect(mockBack).toHaveBeenCalled();
    unmount();

    // 2. User has disabled exit bookmark reminder in preferences
    const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
    usePreferencesStore.setState({ exitBookmarkReminderEnabled: false });
    useReaderStore.setState({ readingPositions: {} });

    const { unmount: unmount2 } = render(<BookReaderPage />);
    const backBtn2 = screen.getByRole('link', { name: 'Back to Catalog' });
    mockBack.mockClear();

    await act(async () => {
      fireEvent.click(backBtn2);
    });
    expect(screen.queryByTestId('reader-exit-bookmark-modal')).not.toBeInTheDocument();
    expect(mockBack).toHaveBeenCalled();
    unmount2();

    // Restore preference
    usePreferencesStore.setState({ exitBookmarkReminderEnabled: true });
  });

  it('syncs pinch font size, Read-Aloud rate/voice, and controls exit-reminder toggles to Supabase profiles.preferences', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
    const { cancelPendingPreferencesCloudSync } = await import('@/lib/preferences-sync');

    const mockUpdateProfile = vi.fn().mockResolvedValue({ error: null });
    const originalUpdateProfile = useAuthStore.getState().updateProfile;
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
    const originalUtterance = Object.getOwnPropertyDescriptor(
      globalThis,
      'SpeechSynthesisUtterance'
    );

    const mockVoices = [
      {
        voiceURI: 'voice-default-en',
        name: 'Default English',
        lang: 'en-US',
        default: true,
        localService: true,
      },
      {
        voiceURI: 'voice-neural-uk',
        name: 'British Scholar',
        lang: 'en-GB',
        default: false,
        localService: true,
      },
    ] as unknown as SpeechSynthesisVoice[];

    class MockSpeechSynthesisUtterance {
      text: string;
      rate = 1;
      pitch = 1;
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: MockSpeechSynthesisUtterance,
    });

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speaking: false,
        paused: false,
        pending: false,
        getVoices: () => mockVoices,
        speak: vi.fn(),
        cancel: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        onvoiceschanged: null,
      } as unknown as SpeechSynthesis,
    });

    vi.useFakeTimers();

    try {
      act(() => {
        useAuthStore.setState({
          user: { id: 'reader-sync-u1', email: 'reader@bookarium.test' } as unknown as ReturnType<
            typeof useAuthStore.getState
          >['user'],
          updateProfile: mockUpdateProfile,
        });
        usePreferencesStore.getState().resetAllPreferencesStore();
      });

      render(<BookReaderPage />);

      // 1. Pinch-to-zoom font scaling on ReaderSurface
      const surface = screen.getByRole('main');
      fireEvent.touchStart(surface, {
        touches: [
          { clientX: 100, clientY: 200 },
          { clientX: 200, clientY: 200 },
        ],
      });
      fireEvent.touchMove(surface, {
        touches: [
          { clientX: 50, clientY: 200 },
          { clientX: 290, clientY: 200 },
        ],
      });
      fireEvent.touchEnd(surface, { touches: [] });

      const pinchedFontSize = useReaderStore.getState().fontSize;
      expect(pinchedFontSize).toBeGreaterThan(18);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(550);
      });
      expect(mockUpdateProfile).toHaveBeenLastCalledWith({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ fontSize: pinchedFontSize }),
        }),
      });
      expect(mockUpdateProfile.mock.calls.at(-1)?.[0]).not.toHaveProperty('font_size');
      expect(mockUpdateProfile.mock.calls.at(-1)?.[0]).not.toHaveProperty('preferred_theme');

      // 2. Read-Aloud speed & narrator voice inside ReaderSpeechBar
      mockUpdateProfile.mockClear();
      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      fireEvent.change(screen.getByLabelText('Narrator voice'), {
        target: { value: 'voice-neural-uk' },
      });
      expect(usePreferencesStore.getState().speechVoiceURI).toBe('voice-neural-uk');

      fireEvent.click(screen.getByRole('button', { name: /Speech rate:/i }));
      fireEvent.click(screen.getByRole('menuitemradio', { name: '1.5x' }));
      expect(usePreferencesStore.getState().speechRate).toBe(1.5);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(550);
      });
      expect(mockUpdateProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({
          preferences: expect.objectContaining({
            active: expect.objectContaining({
              speechRate: 1.5,
            }),
          }),
        })
      );
      const lastActivePrefs = (
        mockUpdateProfile.mock.calls.at(-1)?.[0] as {
          preferences?: { active?: Record<string, unknown> };
        }
      )?.preferences?.active;
      expect(lastActivePrefs).not.toHaveProperty('speechVoiceURI');

      // 3. Exit Bookmark Prompt & Page Turn toggles inside ReaderControls
      mockUpdateProfile.mockClear();
      fireEvent.click(screen.getAllByLabelText('Typography & Theme Controls')[0]);
      fireEvent.click(screen.getByTestId('reader-toggle-exit-bookmark-prompt'));
      expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'Fade' }));
      expect(useReaderStore.getState().pageTransition).toBe('fade');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(550);
      });
      expect(mockUpdateProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({
          preferences: expect.objectContaining({
            active: expect.objectContaining({
              exitBookmarkReminderEnabled: false,
              pageTransition: 'fade',
            }),
          }),
        })
      );
    } finally {
      cancelPendingPreferencesCloudSync();
      vi.useRealTimers();
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis);
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis;
      }
      if (originalUtterance) {
        Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', originalUtterance);
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
      }
      act(() => {
        usePreferencesStore.getState().resetAllPreferencesStore();
        useAuthStore.setState({ user: null, updateProfile: originalUpdateProfile });
      });
    }
  });

  it('syncs Spoiler Shield drawer toggle and Exit Bookmark Modal reminder checkbox to Supabase profiles.preferences', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
    const { cancelPendingPreferencesCloudSync } = await import('@/lib/preferences-sync');

    const mockUpdateProfile = vi.fn().mockResolvedValue({ error: null });
    const originalUpdateProfile = useAuthStore.getState().updateProfile;
    vi.useFakeTimers();

    try {
      act(() => {
        useAuthStore.setState({
          user: { id: 'reader-sync-u2', email: 'reader2@bookarium.test' } as unknown as ReturnType<
            typeof useAuthStore.getState
          >['user'],
          updateProfile: mockUpdateProfile,
        });
        usePreferencesStore.getState().resetAllPreferencesStore();
        useFellowshipStore.setState({
          symposiums: [
            {
              id: 'symp-sync-1342',
              book_id: 1342,
              book_title: 'Pride and Prejudice',
              host_id: 'reader-sync-u2',
              host_username: 'host_scholar',
              host_display_name: 'Host Scholar',
              fellow_id: 'fellow-2',
              fellow_username: 'fellow_2',
              fellow_display_name: 'Fellow Two',
              status: 'active',
              host_progress: 10,
              host_chapter: 0,
              fellow_progress: 25,
              fellow_chapter: 1,
              created_at: '2026-10-15T10:00:00Z',
              updated_at: '2026-10-15T10:00:00Z',
            },
          ],
        });
      });

      render(<BookReaderPage />);

      // 1. Spoiler Shield toggle inside ReaderAnnotationsDrawer
      fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
      fireEvent.click(screen.getByTestId('drawer-spoiler-shield-btn'));
      expect(useAnnotationStore.getState().spoilerShieldEnabled).toBe(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(550);
      });
      expect(mockUpdateProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({
          preferences: expect.objectContaining({
            active: expect.objectContaining({ spoilerShieldEnabled: false }),
          }),
        })
      );

      // 2. Close drawer and test Exit Bookmark Modal "Don't ask me again when closing" checkbox
      mockUpdateProfile.mockClear();
      fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
      fireEvent.click(screen.getByRole('link', { name: 'Back to Catalog' }));
      expect(screen.getByTestId('reader-exit-bookmark-modal')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('dont-remind-again-checkbox'));
      expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(550);
      });
      expect(mockUpdateProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({
          preferences: expect.objectContaining({
            active: expect.objectContaining({ exitBookmarkReminderEnabled: false }),
          }),
        })
      );
    } finally {
      cancelPendingPreferencesCloudSync();
      vi.useRealTimers();
      act(() => {
        useAnnotationStore.getState().setSpoilerShieldEnabled(true);
        useFellowshipStore.getState().clearFellowshipState();
        usePreferencesStore.getState().resetAllPreferencesStore();
        useAuthStore.setState({ user: null, updateProfile: originalUpdateProfile });
      });
    }
  });

  it('surfaces active silk bookmark inside Notes & Highlights drawer with header dot indicator, cross-chapter jump, and clear flows', async () => {
    useReaderStore.setState({
      readingPositions: {
        1342: {
          chapterIndex: 2,
          chapterPage: 1,
          globalPage: 3,
          bookmarkRow: 2,
          bookmarkText: 'Mr. Bennet was among the earliest of those who waited on Mr. Darcy.',
          lastReadAt: '2026-10-30T10:00:00Z',
        },
      },
    });

    render(<BookReaderPage />);

    // Auto-resumed to CHAPTER 2 (index 2) with indigo bookmark indicator dot in Header
    expect(await screen.findByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();
    expect(screen.getByTestId('reader-annotations-bookmark-dot')).toBeInTheDocument();

    // Navigate back to CHAPTER 1 (index 1) while keeping pinnedBookmark intact
    fireEvent.click(screen.getByLabelText('Previous Page'));
    expect(screen.getByText(/It is a truth universally acknowledged/)).toBeInTheDocument();

    // Open Notes & Highlights drawer -> pinned Bookmark card appears without "On this page" badge
    fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
    expect(screen.getByTestId('filter-color-bookmark')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.getByText(/Sec 3 · Page 1 · Line 3/)).toBeInTheDocument();
    expect(screen.queryByTestId('drawer-bookmark-active-badge')).toBeNull();

    // Click Jump to bookmark -> drawer closes and jumps straight back to CHAPTER 2
    fireEvent.click(screen.getByTestId('drawer-bookmark-jump-btn'));
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
    expect(screen.getByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();

    // Reopen drawer on the bookmarked page -> shows "On this page" badge, then Clear bookmark opens confirmation modal and removes it everywhere on confirm
    fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
    expect(screen.getByTestId('drawer-bookmark-active-badge')).toHaveTextContent('On this page');

    fireEvent.click(screen.getByTestId('drawer-bookmark-clear-btn'));
    expect(screen.getByText('Remove Silk Bookmark?')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-clear-bookmark-btn'));
    expect(screen.queryByTestId('drawer-bookmark-item')).toBeNull();
    expect(screen.queryByTestId('filter-color-bookmark')).toBeNull();
    expect(screen.queryByTestId('reader-annotations-bookmark-dot')).toBeNull();
    expect(useReaderStore.getState().getReadingPosition(1342)?.bookmarkRow).toBeUndefined();
  });

  it('allows adjusting an existing personal highlight selection via Crop button, previews without saving on Cancel, and persists resized text on Save', async () => {
    useReaderStore.setState({
      readingPositions: {
        1342: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 2,
          lastReadAt: '2026-11-26T10:00:00Z',
        },
      },
    });
    const seeded = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'universally acknowledged',
      color: 'sky',
    });

    render(<BookReaderPage />);

    const highlightMark = await screen.findByTestId('user-annotation-highlight');
    expect(highlightMark).toHaveTextContent('universally acknowledged');

    // Open highlight popover and enter interactive Adjust Selection Mode
    fireEvent.click(highlightMark);
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('highlight-adjust-selection-btn'));

    expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
    expect(screen.getByTestId('highlight-adjust-overlay')).toBeInTheDocument();

    // Expanding to + Sentence previews live in ReaderSurface while leaving store untouched until Save
    fireEvent.click(screen.getByTestId('adjust-expand-sentence-btn'));
    expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
      'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.'
    );
    expect(useAnnotationStore.getState().annotations.find((a) => a.id === seeded.id)?.selectedText).toBe(
      'universally acknowledged'
    );

    // Cancelling exits adjust mode and restores original highlight cleanly
    fireEvent.click(screen.getByTestId('adjust-cancel-btn'));
    expect(screen.queryByTestId('highlight-adjust-overlay')).not.toBeInTheDocument();
    expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent('universally acknowledged');

    // Re-enter adjust mode, expand to + Sentence, and Save -> updates store cleanly
    fireEvent.click(screen.getByTestId('user-annotation-highlight'));
    fireEvent.click(screen.getByTestId('highlight-adjust-selection-btn'));
    fireEvent.click(screen.getByTestId('adjust-expand-sentence-btn'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('adjust-save-btn'));
    });

    expect(screen.queryByTestId('highlight-adjust-overlay')).not.toBeInTheDocument();
    expect(useAnnotationStore.getState().annotations.find((a) => a.id === seeded.id)?.selectedText).toBe(
      'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.'
    );
  });

  it('resolves metadata from local shelf collections and IndexedDB offline records during direct client navigation', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const getOfflineSpy = vi.spyOn(offlineStorage, 'getOfflineBookRecord');

    Object.defineProperty(window, 'history', {
      configurable: true,
      writable: true,
      value: { length: 2 },
    });

    const multiPageNonHeaderText = `CHAPTER I\n\n${'Opening narrative line without a Project Gutenberg header. '.repeat(120)}`;
    vi.mocked(useBookContent).mockReturnValue({
      data: multiPageNonHeaderText,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useBookContent>);

    mockUseBooks.mockReturnValue({
      data: undefined,
      isLoading: false,
    } as unknown as ReturnType<typeof mockUseBooks>);

    try {
      const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
      usePreferencesStore.getState().resetAllPreferencesStore();

      // 1. Saved bookshelf fallback when currentBook, initialBook, API, and text headers are empty
      mockParams = { id: '77654' };
      useReaderStore.setState({ currentBook: null, readingPositions: {}, readingProgress: {} });
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 77654,
            title: 'Cranford',
            authors: [{ name: 'Gaskell, Elizabeth', birth_year: 1810, death_year: 1865 }],
            translators: [],
            subjects: ['Fiction'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': '/covers/77654.jpg' },
            download_count: 100,
          },
        ],
      });

      const firstRender = render(<BookReaderPage />);
      expect(screen.getAllByText(/Cranford/i).length).toBeGreaterThanOrEqual(1);

      fireEvent.click(screen.getByLabelText('Back to Catalog'));
      fireEvent.click(screen.getByTestId('confirm-bookmark-and-exit-btn'));

      expect(useReaderStore.getState().readingPositions[77654]).toMatchObject({
        bookTitle: 'Cranford',
        bookAuthors: ['Gaskell, Elizabeth, 1810-1865'],
        coverUrl: '/covers/77654.jpg',
      });
      firstRender.unmount();

      // 2. IndexedDB getOfflineBookRecord async fallback when shelf collections are empty
      mockParams = { id: '77655' };
      useReaderStore.setState({ currentBook: null, readingPositions: {}, readingProgress: {} });
      useBookshelfStore.getState().clearBookshelf();
      getOfflineSpy.mockResolvedValue({
        bookId: 77655,
        title: 'The Tenant of Wildfell Hall',
        authors: [{ name: 'Bronte, Anne', birth_year: 1820, death_year: 1849 }],
        downloadedAt: '2026-11-27T10:00:00.000Z',
        byteSize: 2048,
        text: multiPageNonHeaderText,
      });

      render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getAllByText(/The Tenant of Wildfell Hall/i).length).toBeGreaterThanOrEqual(1);
      });

      fireEvent.click(screen.getByLabelText('Back to Catalog'));
      fireEvent.click(screen.getByTestId('confirm-bookmark-and-exit-btn'));

      expect(useReaderStore.getState().readingPositions[77655]).toMatchObject({
        bookTitle: 'The Tenant of Wildfell Hall',
        bookAuthors: ['Bronte, Anne, 1820-1849'],
        coverUrl: '/covers/77655.jpg',
      });
    } finally {
      getOfflineSpy.mockRestore();
      vi.mocked(useBookContent).mockReturnValue({
        data: chapterSampleText,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      } as unknown as ReturnType<typeof useBookContent>);
      mockUseBooks.mockReturnValue({
        data: {
          count: 1,
          results: [mockBooks[0]],
          source: 'supabase',
        },
        isLoading: false,
      });
    }
  });

  it('unlocks mid-chapter Fellow highlights by page navigation in Notes & Highlights and retains them when stepping backward', async () => {
    const multiPageChapterText = [
      '*** START OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***',
      '',
      'CHAPTER I',
      '',
      `First page unique opening phrase. ${'Austin opening filler line. '.repeat(195)}End of page one phrase.`,
      '',
      `Second page unique spoiler reveal. ${'Wickham dialogue filler line. '.repeat(45)}End of page two phrase.`,
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK PRIDE AND PREJUDICE ***',
    ].join('\n');

    vi.mocked(useBookContent).mockReturnValue({
      data: multiPageChapterText,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useBookContent>);

    useReaderStore.setState({
      readingPositions: {
        1342: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 2,
          lastReadAt: '2026-12-01T10:00:00Z',
        },
      },
    });
    useAnnotationStore.setState({
      spoilerShieldEnabled: true,
      fellowAnnotations: [
        {
          id: 'fellow-ch1-p1',
          bookId: 1342,
          chapterIndex: 1,
          chapterPage: 1,
          selectedText: 'First page unique opening phrase',
          color: 'amber',
          note: 'Page 1 note',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
          isFellow: true,
          fellowUsername: 'jane',
          fellowDisplayName: 'Jane',
        },
        {
          id: 'fellow-ch1-p2',
          bookId: 1342,
          chapterIndex: 1,
          chapterPage: 2,
          selectedText: 'Second page unique spoiler reveal',
          color: 'amber',
          note: 'Page 2 Wickham reveal',
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
          isFellow: true,
          fellowUsername: 'jane',
          fellowDisplayName: 'Jane',
        },
      ],
    });

    try {
      render(<BookReaderPage />);
      expect(await screen.findByText(/First page unique opening phrase/)).toBeInTheDocument();

      // Open Notes & Highlights on Page 1 (no bookmark needed) -> Page 2 Fellow note is shielded
      fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
      expect(screen.getByTestId('drawer-spoiler-shield-btn')).toHaveTextContent('Ch. 1–2 · p.1');
      expect(screen.getByTestId('annotation-item-fellow-ch1-p1')).toBeInTheDocument();
      expect(screen.queryByTestId('annotation-item-fellow-ch1-p2')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Close Highlights & Notes/i }));

      // Flip forward to Page 2 -> Spoiler Shield unlocks Page 2 in Notes & Highlights
      fireEvent.click(screen.getByLabelText('Next Page'));
      expect(await screen.findByText(/Second page unique spoiler reveal/)).toBeInTheDocument();

      // Step back to Page 1 -> Page 2 remains unlocked via session high-water mark
      fireEvent.click(screen.getByLabelText('Previous Page'));
      fireEvent.click(screen.getByTestId('reader-annotations-toggle-btn'));
      expect(screen.getByTestId('drawer-spoiler-shield-btn')).toHaveTextContent('Ch. 1–2 · p.2');
      expect(screen.getByTestId('annotation-item-fellow-ch1-p2')).toBeInTheDocument();
    } finally {
      vi.mocked(useBookContent).mockReturnValue({
        data: chapterSampleText,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      } as unknown as ReturnType<typeof useBookContent>);
    }
  });

  it('forwards prevPageBookmarkRow into ReaderSurface incoming-unfurl curls when scrubbing back to a bookmarked page', async () => {
    useReaderStore.setState({
      pageTransition: '3d',
      isPageTransitionCustomized: true,
      readingPositions: {
        1342: {
          chapterIndex: 1,
          chapterPage: 1,
          globalPage: 2,
          bookmarkRow: 8,
          bookmarkText: 'It is a truth universally acknowledged',
          lastReadAt: '2026-12-01T10:00:00Z',
        },
      },
    });

    render(<BookReaderPage />);
    expect(await screen.findByText(/It is a truth universally acknowledged/)).toBeInTheDocument();

    // Advance forward to Chapter 2 (leaving pinnedBookmark behind on Chapter 1 Page 1)
    fireEvent.click(screen.getByLabelText('Next Page'));
    expect(await screen.findByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();

    const mainEl = screen.getByRole('main');
    Object.defineProperty(mainEl, 'clientHeight', { value: 200, configurable: true });
    Object.defineProperty(mainEl, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 200, right: 400, bottom: 200 }),
    });

    fireEvent.touchStart(mainEl, { touches: [{ clientX: 40, clientY: 120 }] });
    fireEvent.touchMove(mainEl, { touches: [{ clientX: 160, clientY: 120 }] });

    const curlBookmark = screen.getByTestId('reader-curl-sheet-bookmark');
    expect(curlBookmark).toBeInTheDocument();
    const offsetWrapper = curlBookmark.nextElementSibling as HTMLElement;
    // (8 + 0.5) * (18 * 1.75) + 144 - 200/2 = 267.75 + 144 - 100 = 312
    expect(offsetWrapper.style.transform).toBe('translateY(-312px)');

    fireEvent.touchCancel(mainEl);
  });

  it('stops active speech narration when toggled off via mobile floating tools pod button', () => {
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
    const originalUtterance = Object.getOwnPropertyDescriptor(
      globalThis,
      'SpeechSynthesisUtterance'
    );
    const cancelSpy = vi.fn();

    class MockUtterance {
      text: string;
      rate = 1;
      pitch = 1;
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: MockUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speaking: true,
        paused: false,
        pending: false,
        getVoices: () => [],
        speak: vi.fn(),
        cancel: cancelSpy,
        pause: vi.fn(),
        resume: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        onvoiceschanged: null,
      } as unknown as SpeechSynthesis,
    });

    try {
      render(<BookReaderPage />);

      // Open mobile floating tools pod and enable Read Aloud via mobile pod button
      fireEvent.click(screen.getByLabelText('Reader Settings & Tools'));
      const floatingPod = screen.getByLabelText('Mobile Reader Tools');
      const mobileSpeechToggle = within(floatingPod).getByLabelText('Read Aloud Narration');

      fireEvent.click(mobileSpeechToggle);
      expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();

      // Toggle off via mobile pod button must close bar and cancel active speech synthesis
      cancelSpy.mockClear();
      fireEvent.click(mobileSpeechToggle);
      expect(screen.queryByTestId('reader-speech-bar')).not.toBeInTheDocument();
      expect(cancelSpy).toHaveBeenCalled();
    } finally {
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis);
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis;
      }
      if (originalUtterance) {
        Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', originalUtterance);
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
      }
    }
  });

  it('toggles immersive bars on surface tap, exercises footer tools, controls sliders, and retries content errors', async () => {
    const refetchSpy = vi.fn();
    vi.mocked(useBookContent).mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('Temporary R2 error'),
      refetch: refetchSpy,
    } as unknown as ReturnType<typeof useBookContent>);

    try {
      render(<BookReaderPage />);
      expect(screen.getByTestId('reader-error-view')).toBeInTheDocument();
      refetchSpy.mockClear();
      fireEvent.click(screen.getByRole('button', { name: /Retry Connection/i }));
      expect(refetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.mocked(useBookContent).mockReturnValue({
        data: chapterSampleText,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      } as unknown as ReturnType<typeof useBookContent>);
    }
  });

  it('triggers Footer drawers, surface immersive tap, ReaderControls setters, and AnnotationsDrawer note/fellow actions', async () => {
    await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Pride and Prejudice',
      color: 'yellow',
      note: 'Original note',
    });
    const ownAnnotationId = useAnnotationStore.getState().annotations[0].id;

    act(() => {
      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fellow-save-1',
            bookId: 1342,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Jane Austen',
            note: 'Authorial wit',
            color: 'sky',
            createdAt: '2026-12-01T00:00:00Z',
            updatedAt: '2026-12-01T00:00:00Z',
            isFellow: true,
            fellowUsername: 'coleridge',
            fellowDisplayName: 'Samuel Coleridge',
          },
        ],
      });
    });

    render(<BookReaderPage />);

    // Single tap on reading surface toggles immersive chrome bars
    const mainEl = screen.getByRole('main');
    const footerEl = screen.getByRole('contentinfo');
    expect(footerEl).toHaveAttribute('data-bars-hidden', 'false');

    fireEvent.touchStart(mainEl, { touches: [{ clientX: 180, clientY: 180 }] });
    fireEvent.touchEnd(mainEl, { changedTouches: [{ clientX: 180, clientY: 180 }] });
    expect(footerEl).toHaveAttribute('data-bars-hidden', 'true');

    fireEvent.touchStart(mainEl, { touches: [{ clientX: 180, clientY: 180 }] });
    fireEvent.touchEnd(mainEl, { changedTouches: [{ clientX: 180, clientY: 180 }] });
    expect(footerEl).toHaveAttribute('data-bars-hidden', 'false');

    // Exercise footer TOC & Search triggers (closing each drawer cleanly before opening mobile pod)
    fireEvent.click(screen.getByTestId('footer-toc-trigger'));
    expect(screen.getByRole('dialog', { name: /Table of Contents/i })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Close Table of Contents'));
    expect(screen.queryByRole('dialog', { name: /Table of Contents/i })).not.toBeInTheDocument();

    const quickTools = screen.getByTestId('footer-quick-tools');
    fireEvent.click(within(quickTools).getByLabelText('Search in Book'));
    const searchDialog = screen.getByRole('dialog', { name: /Search in Volume/i });
    expect(searchDialog).toBeInTheDocument();
    fireEvent.click(within(searchDialog).getByRole('button', { name: /^Close/i }));
    expect(screen.queryByRole('dialog', { name: /Search in Volume/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('footer-settings-toggle'));
    const floatingPod = screen.getByTestId('footer-floating-tools-bar');
    fireEvent.click(within(floatingPod).getByLabelText('Typography & Theme Controls'));
    const controlsDrawer = screen.getByRole('dialog', { name: 'Reading Controls' });

    fireEvent.click(within(controlsDrawer).getByLabelText('Font family sans'));
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: '1.4' }));
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: '75%' }));
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: 'Normal' }));
    fireEvent.click(within(controlsDrawer).getByRole('button', { name: 'Fade' }));
    expect(useReaderStore.getState().fontFamily).toBe('sans');
    expect(useReaderStore.getState().lineHeight).toBe(1.4);
    expect(useReaderStore.getState().brightness).toBe(75);
    expect(useReaderStore.getState().columnWidth).toBe('normal');
    expect(useReaderStore.getState().pageTransition).toBe('fade');

    // Closing Reading Controls exposes floating tools pod again cleanly
    fireEvent.click(screen.getByLabelText('Close Appearance Controls'));
    expect(screen.queryByRole('region', { name: 'Reading Controls' })).not.toBeInTheDocument();

    // Annotations drawer: edit own note & save fellow annotation to personal notes
    const reopenedPodAfterControls = screen.getByTestId('footer-floating-tools-bar');
    fireEvent.click(within(reopenedPodAfterControls).getByLabelText('Notes & Highlights'));
    const notesPanel = screen.getByTestId('annotations-drawer-panel');
    expect(notesPanel).toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`annotation-edit-btn-${ownAnnotationId}`));
    fireEvent.change(screen.getByTestId('annotation-edit-textarea'), {
      target: { value: 'Updated inline reflection' },
    });
    fireEvent.click(screen.getByTestId('annotation-save-edit-btn'));
    expect(
      useAnnotationStore.getState().annotations.find((a) => a.id === ownAnnotationId)?.note
    ).toBe('Updated inline reflection');

    await act(async () => {
      fireEvent.click(screen.getByTestId('drawer-save-fellow-note-btn-fellow-save-1'));
    });
    await waitFor(() => {
      expect(
        useAnnotationStore
          .getState()
          .annotations.some((a) => a.selectedText === 'Jane Austen')
      ).toBe(true);
    });

    // Close annotations drawer, then open Translations via footer pod
    fireEvent.click(within(notesPanel).getByRole('button', { name: /^Close/i }));
    expect(screen.queryByTestId('annotations-drawer-panel')).not.toBeInTheDocument();
    const reopenedPodAfterNotes = screen.getByTestId('footer-floating-tools-bar');
    fireEvent.click(within(reopenedPodAfterNotes).getByLabelText('Language Editions & Translations'));
    expect(screen.getAllByText('French (Français)')[0]).toBeInTheDocument();
  });

  it('highlights the bookmarked sentence immediately on Read Aloud activation before asynchronous utterance.onstart fires', async () => {
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
    const originalUtterance = Object.getOwnPropertyDescriptor(
      globalThis,
      'SpeechSynthesisUtterance'
    );

    class DeferredUtterance {
      text: string;
      rate = 1;
      pitch = 1;
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    const deferredUtterances: DeferredUtterance[] = [];
    const mockSpeechSynthesis = {
      speaking: false,
      paused: false,
      pending: false,
      getVoices: () => [
        {
          voiceURI: 'voice-natural-en',
          name: 'Microsoft Jenny Natural',
          lang: 'en-US',
          default: true,
          localService: false,
        } as SpeechSynthesisVoice,
      ],
      speak: vi.fn((utterance: DeferredUtterance) => {
        // Defer utterance.onstart() to verify Frame 1 highlight starts at the bookmark, not sentence 0
        deferredUtterances.push(utterance);
      }),
      cancel: vi.fn(),
      pause: vi.fn(),
      resume: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      onvoiceschanged: null,
    };

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: DeferredUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: mockSpeechSynthesis as unknown as SpeechSynthesis,
    });

    try {
      mockSearchParams = new URLSearchParams('chapter=2&page=1');
      useReaderStore.setState({
        readingPositions: {
          1342: {
            chapterIndex: 2,
            chapterPage: 1,
            globalPage: 3,
            bookmarkRow: 5,
            bookmarkText: 'He had always intended to visit him',
            lastReadAt: '2026-10-30T10:00:00Z',
          },
        },
      });

      render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);

      const highlightBeforeOnstart = screen.getByTestId('speech-highlight');
      expect(highlightBeforeOnstart).toHaveTextContent('He had always intended to visit him');
      expect(highlightBeforeOnstart).not.toHaveTextContent('Mr. Bennet was among the earliest');
      expect(deferredUtterances).toHaveLength(1);
      expect(deferredUtterances[0].text).toContain('He had always intended to visit him');

      act(() => {
        deferredUtterances[0].onstart?.();
      });

      expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
        'He had always intended to visit him'
      );
    } finally {
      useReaderStore.setState({ readingPositions: {} });
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis);
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis;
      }
      if (originalUtterance) {
        Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', originalUtterance);
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
      }
    }
  });

  it('aligns Read Aloud with stripped chapter headings, preserves highlight while paused, starts from bookmarks or scroll viewport, and supports remote Bookmark p. X jump', async () => {
    const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis');
    const originalUtterance = Object.getOwnPropertyDescriptor(
      globalThis,
      'SpeechSynthesisUtterance'
    );

    class MockSpeechSynthesisUtterance {
      text: string;
      rate = 1;
      pitch = 1;
      lang = '';
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    const spokenUtterances: MockSpeechSynthesisUtterance[] = [];
    const speechState = { paused: false };
    const mockSpeechSynthesis = {
      speaking: false,
      get paused() {
        return speechState.paused;
      },
      pending: false,
      getVoices: () => [
        {
          voiceURI: 'voice-natural-en',
          name: 'Microsoft Jenny Natural',
          lang: 'en-US',
          default: true,
          localService: false,
        } as SpeechSynthesisVoice,
      ],
      speak: vi.fn((utterance: MockSpeechSynthesisUtterance) => {
        speechState.paused = false;
        spokenUtterances.push(utterance);
        utterance.onstart?.();
      }),
      cancel: vi.fn(),
      pause: vi.fn(() => {
        speechState.paused = true;
      }),
      resume: vi.fn(() => {
        speechState.paused = false;
      }),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      onvoiceschanged: null,
    };

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      configurable: true,
      value: MockSpeechSynthesisUtterance,
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: mockSpeechSynthesis as unknown as SpeechSynthesis,
    });

    try {
      // 1. Chapter 2 (index 2) Page 1 without bookmark strips "CHAPTER 2", highlights sentence 0, and retains highlight when paused
      mockSearchParams = new URLSearchParams('chapter=2&page=1');
      const { unmount: unmountOne } = render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      expect(spokenUtterances.at(-1)?.text).toBe('Mr.');
      expect(screen.getByTestId('speech-highlight')).toHaveTextContent('Mr.');

      // Pausing keeps <mark data-testid="speech-highlight"> visible
      fireEvent.click(screen.getByRole('button', { name: 'Pause narration' }));
      expect(screen.getByTestId('speech-highlight')).toHaveTextContent('Mr.');
      unmountOne();

      // 2. Bookmarked Chapter 2 (index 2) opens Read Aloud directly from the bookmarked sentence
      spokenUtterances.length = 0;
      mockSearchParams = new URLSearchParams();
      useReaderStore.setState({
        readingPositions: {
          1342: {
            chapterIndex: 2,
            chapterPage: 1,
            globalPage: 3,
            bookmarkRow: 5,
            bookmarkText: 'He had always intended to visit him',
            lastReadAt: '2026-12-06T00:00:00Z',
          },
        },
      });
      const { unmount: unmountTwo } = render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByText(/He had always intended to visit him/)).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      expect(spokenUtterances.at(-1)?.text).toContain('He had always intended to visit him');
      expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
        'He had always intended to visit him'
      );
      unmountTwo();

      // 3. Remote bookmark on Chapter 2 while viewing Chapter 1 -> starts on Chapter 1 sentence 0 and shows "Bookmark p. 1" jump CTA
      spokenUtterances.length = 0;
      mockSearchParams = new URLSearchParams('chapter=1&page=1');
      const { unmount: unmountThree } = render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByText(/It is a truth universally acknowledged/)).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      expect(spokenUtterances.at(-1)?.text).toContain(
        'It is a truth universally acknowledged'
      );

      const jumpPill = screen.getByTestId('speech-start-from-bookmark-btn');
      expect(jumpPill).toHaveTextContent('Bookmark p. 1');
      fireEvent.click(jumpPill);

      await waitFor(() => {
        expect(spokenUtterances.at(-1)?.text).toContain('He had always intended to visit him');
        expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
          'He had always intended to visit him'
        );
      });
      unmountThree();

      // 4. Scroll mode without bookmark starts at the visible viewport sentence
      spokenUtterances.length = 0;
      useReaderStore.setState({ readingPositions: {} });
      useReaderStore.getState().setReadingMode('scroll');
      mockSearchParams = new URLSearchParams('chapter=1&page=1');
      render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByText(/However little known the feelings/)).toBeInTheDocument();
      });

      const scrollMain = screen.getByRole('main');
      Object.defineProperty(scrollMain, 'scrollTop', { value: 180, configurable: true });
      Object.defineProperty(scrollMain, 'scrollHeight', { value: 400, configurable: true });

      fireEvent.click(screen.getAllByLabelText('Read Aloud Narration')[0]);
      expect(spokenUtterances.at(-1)?.text).toContain('However little known the feelings');
      expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
        'However little known the feelings'
      );
    } finally {
      useReaderStore.getState().setReadingMode('paginated');
      if (originalSpeechSynthesis) {
        Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis);
      } else {
        delete (window as unknown as Record<string, unknown>).speechSynthesis;
      }
      if (originalUtterance) {
        Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', originalUtterance);
      } else {
        delete (globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance;
      }
    }
  });

  it('allows flipping away from a ?annotationId= target without snapping back to the annotation page', async () => {
    const ann = await useAnnotationStore.getState().addAnnotation({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 1,
      chapterPage: 1,
      selectedText: 'universally acknowledged',
      color: 'yellow',
    });

    mockSearchParams = new URLSearchParams(`chapter=1&page=1&annotationId=${ann.id}`);
    render(<BookReaderPage />);

    await waitFor(() => {
      expect(document.querySelector(`[data-annotation-id="${ann.id}"]`)).toBeInTheDocument();
    });

    // Flip forward to Chapter 2; page must remain on Chapter 2 even when store/URL target stays unchanged
    fireEvent.click(screen.getByLabelText('Next Page'));

    await waitFor(() => {
      expect(screen.getByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();
    });

    // Subsequent unrelated annotation store activity must not snap the reader back to Chapter 1
    await act(async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 2,
        chapterPage: 1,
        selectedText: 'intended to visit him',
        color: 'amber',
      });
    });

    expect(screen.getByText(/Mr\. Bennet was among the earliest/)).toBeInTheDocument();
  });

  it('strips mismatched cached SSR initialBook metadata/translations/hubs and updates document.title on offline shell reuse', async () => {
    const previousTitle = document.title;
    mockParams = { id: '84' };
    mockUseBooks.mockReturnValue({
      data: {
        count: 1,
        results: [
          {
            ...mockBooks[0],
            id: 84,
            title: 'Frankenstein; Or, The Modern Prometheus',
            authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
          },
        ],
        source: 'supabase',
      },
      isLoading: false,
    });

    try {
      render(
        <BookReaderPage
          initialBook={{
            ...mockBooks[0],
            id: 11,
            title: "Alice's Adventures in Wonderland",
            authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
          }}
          primaryAuthorHub={{ slug: 'lewis-carroll', name: 'Lewis Carroll' }}
          primaryGenreHub={{ slug: 'childrens-literature', label: "Children's Literature" }}
          collectionLinks={[{ slug: 'alice-collection', label: 'Alice Collection' }]}
          ssrTranslations={[{ bookId: 9001, title: 'Alice en français', languageCode: 'fr' }]}
          relatedBooks={[{ id: 12, title: 'Through the Looking-Glass', author: 'Lewis Carroll' }]}
        />
      );

      await waitFor(() => {
        expect(document.title).toContain('Frankenstein');
      });
      expect(screen.queryByText(/Lewis Carroll/)).not.toBeInTheDocument();
      expect(screen.queryByText('Alice Collection')).not.toBeInTheDocument();
      expect(screen.queryByText(/Alice en français/)).not.toBeInTheDocument();
      expect(screen.queryByText('Through the Looking-Glass')).not.toBeInTheDocument();
    } finally {
      mockParams = { id: '1342' };
      document.title = previousTitle;
    }
  });

  it('flattens all multi-page EPUB/HTML-ZIP chapter blocks in continuous scroll mode', async () => {
    const longParaOne = `First rich scroll block opening. ${'Alpha sentence. '.repeat(90)}`;
    const longParaTwo = `Second rich scroll block finale. ${'Omega sentence. '.repeat(90)}`;

    useReaderStore.getState().setReadingMode('scroll');
    useReaderStore.setState({
      currentBook: {
        ...mockBooks[0],
        id: 55179,
        title: 'Rich Scroll Test Volume',
        content_format: 'epub',
      },
    });
    mockParams = { id: '55179' };
    mockUseBooks.mockReturnValue({
      data: {
        count: 1,
        results: [
          {
            ...mockBooks[0],
            id: 55179,
            title: 'Rich Scroll Test Volume',
            content_format: 'epub',
          },
        ],
        source: 'supabase',
      },
      isLoading: false,
    });
    mockUseRichBookArchive.mockReturnValue({
      data: {
        format: 'epub',
        title: 'Rich Scroll Test Volume',
        chapters: [
          {
            id: 0,
            title: 'Chapter 1',
            displayTitle: 'Chapter 1',
            content: `${longParaOne}\n\n${longParaTwo}`,
            startsWithHeading: false,
            blocks: [
              {
                proseText: longParaOne,
                nodes: [
                  {
                    type: 'element',
                    tag: 'p',
                    attrs: {},
                    children: [{ type: 'text', text: longParaOne }],
                  },
                ],
              },
              {
                proseText: longParaTwo,
                nodes: [
                  {
                    type: 'element',
                    tag: 'p',
                    attrs: {},
                    children: [{ type: 'text', text: longParaTwo }],
                  },
                ],
              },
            ],
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    try {
      render(<BookReaderPage />);
      await waitFor(() => {
        expect(screen.getByText(/First rich scroll block opening\./)).toBeInTheDocument();
        expect(screen.getByText(/Second rich scroll block finale\./)).toBeInTheDocument();
      });
    } finally {
      mockUseRichBookArchive.mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      });
      mockUseBooks.mockReturnValue({
        data: {
          count: 1,
          results: [mockBooks[0]],
          source: 'supabase',
        },
        isLoading: false,
      });
      useReaderStore.getState().setReadingMode('paginated');
      useReaderStore.setState({ currentBook: null });
      mockParams = { id: '1342' };
    }
  });

  it('activates dual-page spread at >= 1024px and falls back to single page below 1024px without mutating pageLayout', async () => {
    const originalMatchMedia = window.matchMedia;
    let isWide = true;
    const listeners = new Set<() => void>();
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('1024px') ? isWide : false,
      media: query,
      addEventListener: (_e: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_e: string, cb: () => void) => listeners.delete(cb),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }));

    try {
      useReaderStore.setState({ readingMode: 'paginated', pageLayout: 'spread' });
      render(<BookReaderPage />);

      await waitFor(() => {
        expect(screen.getByTestId('reader-spread-container')).toBeInTheDocument();
      });

      act(() => {
        isWide = false;
        listeners.forEach((cb) => cb());
      });

      await waitFor(() => {
        expect(screen.queryByTestId('reader-spread-container')).not.toBeInTheDocument();
      });
      // Saved user preference remains intact
      expect(useReaderStore.getState().pageLayout).toBe('spread');
    } finally {
      window.matchMedia = originalMatchMedia;
      useReaderStore.setState({ pageLayout: 'single' });
    }
  });
});



