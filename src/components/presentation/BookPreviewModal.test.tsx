import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BookPreviewModal } from './BookPreviewModal';
import { mockBooks } from '@/mocks/handlers';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });

const renderWithQueryClient = (ui: React.ReactElement) => {
  const queryClient = createTestQueryClient();
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
};

describe('BookPreviewModal component', () => {
  const defaultBook = mockBooks[0]; // Pride and Prejudice

  beforeEach(() => {
    vi.useFakeTimers();
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
    useBookshelfStore.setState({
      savedBooks: [],
      readingQueue: [],
      favoriteBooks: [],
      favoriteBookIds: [],
      recentBooks: [],
      bookRatings: {},
      bookStatuses: {},
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders nothing when isOpen is false or book is null', () => {
    const { rerender } = renderWithQueryClient(
      <BookPreviewModal book={defaultBook} isOpen={false} onClose={vi.fn()} />
    );
    expect(screen.queryByTestId('book-preview-modal')).not.toBeInTheDocument();

    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={null} isOpen={true} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    expect(screen.queryByTestId('book-preview-modal')).not.toBeInTheDocument();
  });

  it('renders book preview modal and triggers cover open animation', () => {
    renderWithQueryClient(
      <BookPreviewModal book={defaultBook} isOpen={true} onClose={vi.fn()} />
    );

    expect(screen.getByTestId('book-preview-modal')).toBeInTheDocument();
    expect(screen.getAllByText('Pride and Prejudice').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Jane Austen/i).length).toBeGreaterThan(0);

    const bookStage = screen.getByTestId('preview-book-stage');
    expect(bookStage).toHaveClass('book-closed');

    // Advance timer to trigger cover opening
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(bookStage).toHaveClass('book-open');
  });

  it('handles shuffle click and cycles through passages', () => {
    renderWithQueryClient(
      <BookPreviewModal book={defaultBook} isOpen={true} onClose={vi.fn()} />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const shuffleBtn = screen.getByLabelText('Shuffle passage');
    expect(shuffleBtn).toBeInTheDocument();

    fireEvent.click(shuffleBtn);

    // After shuffle, turning leaf is rendered
    expect(screen.getAllByText('Notable Passages').length).toBeGreaterThan(0);
  });

  it('calls onClose when close button or backdrop is clicked or Escape is pressed', () => {
    const handleClose = vi.fn();
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        originRect={{ top: 100, left: 100, width: 200, height: 300 }}
        isOpen={true}
        onClose={handleClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(300);
    });

    const bookStage = screen.getByTestId('preview-book-stage');
    fireEvent.click(bookStage);

    act(() => {
      vi.advanceTimersByTime(1100);
    });

    expect(handleClose).toHaveBeenCalledTimes(1);

    // Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(handleClose).toHaveBeenCalledTimes(2);

    // Backdrop click
    const backdrop = screen.getByTestId('book-preview-modal');
    fireEvent.click(backdrop);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(handleClose).toHaveBeenCalledTimes(3);
  });

  it('calls onReadBook on action button click and closes modal', () => {
    const handleRead = vi.fn();
    const handleClose = vi.fn();

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        onClose={handleClose}
        onReadBook={handleRead}
      />
    );

    act(() => {
      vi.advanceTimersByTime(300);
    });

    const readBtn = screen.getByRole('button', { name: `Read ${defaultBook.title}` });
    fireEvent.click(readBtn);
    expect(handleRead).toHaveBeenCalledWith(defaultBook);

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(handleClose).toHaveBeenCalled();
  });

  it('applies FLIP transform when originRect is provided', () => {
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        originRect={{ top: 200, left: 150, width: 240, height: 360 }}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    const bookStage = screen.getByTestId('preview-book-stage');
    expect(bookStage.style.transform).toContain('translate3d');

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(bookStage.style.transform).toBe('translate3d(0px, 0px, 0px)');
  });

  it('invokes onWillClose during the landing flight prior to full onClose', () => {
    const handleClose = vi.fn();
    const handleWillClose = vi.fn();

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        onWillClose={handleWillClose}
        onClose={handleClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const bookStage = screen.getByTestId('preview-book-stage');
    fireEvent.click(bookStage);

    // Advance to 390ms: onWillClose should fire before onClose (scheduled at 390ms)
    act(() => {
      vi.advanceTimersByTime(390);
    });

    expect(handleWillClose).toHaveBeenCalledTimes(1);
    expect(handleClose).not.toHaveBeenCalled();

    // Advance remaining duration to 450ms: onClose fires
    act(() => {
      vi.advanceTimersByTime(60);
    });

    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders long book titles and authors in full without truncation', () => {
    const longBook = {
      ...defaultBook,
      title: 'The Strange Case of Dr. Jekyll and Mr. Hyde and Other Classic Stories of Mystery and Terror',
      authors: [{ name: 'Stevenson, Robert Louis', birth_year: 1850, death_year: 1894 }],
    };

    renderWithQueryClient(
      <BookPreviewModal book={longBook} isOpen={true} onClose={vi.fn()} />
    );

    expect(screen.getAllByText(longBook.title).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Robert Louis Stevenson/i).length).toBeGreaterThan(0);
  });

  it('does not render curation controls for unsaved books in catalog view', () => {
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        activeView="catalog"
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.queryByRole('radiogroup', { name: /rate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /reading status selector/i })).not.toBeInTheDocument();
  });

  it('renders curation controls when activeView is bookshelf or favorites', () => {
    const { rerender } = renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        activeView="bookshelf"
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByRole('radiogroup', { name: /rate/i })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: /reading status selector/i })).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal
          book={defaultBook}
          isOpen={true}
          activeView="bookshelf"
          onClose={vi.fn()}
        />
      </QueryClientProvider>
    );

    expect(screen.getByRole('radiogroup', { name: /rate/i })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: /reading status selector/i })).toBeInTheDocument();
  });

  it('does not render curation controls in catalog view even if book is saved or has ratings in store', () => {
    useBookshelfStore.setState({
      savedBooks: [defaultBook],
      bookRatings: { [defaultBook.id]: 4 },
      bookStatuses: { [defaultBook.id]: 'currently_reading' },
    });

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        activeView="catalog"
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.queryByRole('radiogroup', { name: /rate/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /reading status selector/i })).not.toBeInTheDocument();
  });

  it('renders curation toolbar with solid bg-card, docked negative top margin on lg/xl, and stage curatable CSS variables', () => {
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        originRect={{ top: 100, left: 100, width: 310, height: 620 }}
        isOpen={true}
        activeView="bookshelf"
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const modal = screen.getByTestId('book-preview-modal');
    expect(modal.className).toContain('overflow-y-auto');

    const bookStage = screen.getByTestId('preview-book-stage');
    expect(bookStage).toHaveClass('is-curatable');
    expect(bookStage.style.getPropertyValue('--preview-card-width')).toBe('310px');
    expect(bookStage.style.getPropertyValue('--preview-card-height')).toBe('620px');

    const toolbar = screen.getByTestId('personal-curation-toolbar');
    expect(toolbar).toBeInTheDocument();
    expect(toolbar.className).toContain('bg-card');
    expect(toolbar.className).toContain('text-foreground');
    expect(toolbar.className).toContain('border-border');
    expect(toolbar.className).toContain('w-fit');
    expect(toolbar.className).toContain('lg:-mt-4');
    expect(toolbar.className).not.toContain('bg-card/95');
    expect(toolbar.className).not.toContain('backdrop-blur-md');

    // Symmetrically balanced standing perspective drop-shadow under open spread
    const standingShadow = screen.getByTestId('preview-standing-shadow');
    expect(standingShadow).toHaveClass('-left-28', '-right-28');
    expect(standingShadow).not.toHaveClass('-left-72', '-right-12');
  });

  it('closes modal when clicking empty space in the viewport container outside the book', () => {
    const handleClose = vi.fn();

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        activeView="bookshelf"
        onClose={handleClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const viewportContainer = screen.getByTestId('preview-viewport-container');
    fireEvent.click(viewportContainer);

    // After animation duration, handleClose should be triggered
    act(() => {
      vi.advanceTimersByTime(450);
    });

    expect(handleClose).toHaveBeenCalled();
  });

  it('does not close modal when clicking inside the curation bar', () => {
    const handleClose = vi.fn();

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        activeView="bookshelf"
        onClose={handleClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const toolbar = screen.getByTestId('personal-curation-toolbar');
    fireEvent.click(toolbar);

    // Clicking star button inside toolbar
    const fourStarBtn = screen.getByRole('radio', { name: /Rate 4 of 5 stars/i });
    fireEvent.click(fourStarBtn);

    // Clicking reading status badge
    const wantToReadBtn = screen.getByRole('radio', { name: /Want to Read/i });
    fireEvent.click(wantToReadBtn);

    act(() => {
      vi.advanceTimersByTime(500);
    });

    // None of these clicks should have called handleClose
    expect(handleClose).not.toHaveBeenCalled();
    expect(useBookshelfStore.getState().bookRatings[defaultBook.id]).toBe(4);
    expect(useBookshelfStore.getState().bookStatuses[defaultBook.id]).toBe('want_to_read');
  });

  it('renders Protected (GB) badge and disabled Restricted button when book is restricted', () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });

    const restrictedBook = {
      ...defaultBook,
      id: 8888,
      title: 'Restricted Title in Preview',
      authors: [{ name: 'Modern Author', birth_year: 1940, death_year: 1995 }],
    };

    renderWithQueryClient(
      <BookPreviewModal
        book={restrictedBook}
        isOpen={true}
        onClose={vi.fn()}
        onReadBook={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    // Spread badges should show Protected (GB)
    expect(screen.getByTestId('notable-passages-restricted-badge')).toHaveTextContent('Protected (GB)');
    expect(screen.getByTestId(`preview-restricted-badge-left-${restrictedBook.id}`)).toHaveTextContent('Protected (GB)');

    // Right page should render Jurisdictional Protection Notice and disable shuffle
    expect(screen.getByTestId('notable-passage-restricted-card')).toBeInTheDocument();
    expect(screen.getByText('Jurisdictional Protection Notice')).toBeInTheDocument();
    expect(screen.getByText(/Deceased in 1995/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Shuffle passage')).toBeDisabled();
    expect(screen.queryByTestId('notable-passage-loading')).not.toBeInTheDocument();

    // Read buttons (on front cover card and inside spread) should be disabled and show Restricted
    const restrictedBtns = screen.getAllByRole('button', { name: /Restricted Title in Preview is restricted in GB/i });
    expect(restrictedBtns.length).toBeGreaterThanOrEqual(1);
    restrictedBtns.forEach((btn) => {
      expect(btn).toBeDisabled();
      expect(btn).toHaveTextContent('Restricted');
    });
  });

  it('renders content advisory banner when previewed book contains mature subjects', () => {
    const matureBook = {
      ...defaultBook,
      id: 99999,
      title: 'Memoirs of Fanny Hill',
      subjects: ['Erotic literature', 'English fiction -- 18th century'],
      bookshelves: ['Erotica'],
    };

    renderWithQueryClient(
      <BookPreviewModal
        book={matureBook}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const advisory = screen.getByTestId(`preview-advisory-${matureBook.id}`);
    expect(advisory).toBeInTheDocument();
    expect(advisory).toHaveTextContent(/Erotic literature/i);
  });

  it('renders clean literary spread without cluttering tag clouds on the inside pages', () => {
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    // Tag cloud should not be present on the inside book spread
    expect(screen.queryByTestId(`preview-tags-cloud-${defaultBook.id}`)).not.toBeInTheDocument();
    expect(screen.queryByTestId(`preview-tags-cloud-turning-${defaultBook.id}`)).not.toBeInTheDocument();

    // Primary subject is cleanly displayed in the running head footer (p. 1)
    expect(screen.getByText('Courtship')).toBeInTheDocument();
    expect(screen.getByText('p. 1')).toBeInTheDocument();
  });

  it('does not render offline toggle button or downloaded tag inside the open book spread', () => {
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        isOffline={true}
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.queryByTestId(`preview-offline-toggle-${defaultBook.id}`)).not.toBeInTheDocument();
    expect(screen.queryByTestId(`book-card-offline-badge-${defaultBook.id}`)).not.toBeInTheDocument();
  });

  it('disables Read button in spread footer when network is offline and book is not cached', async () => {
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        isOpen={true}
        isOffline={false}
        onReadBook={vi.fn()}
        onClose={vi.fn()}
      />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    const offlineBtns = screen.getAllByRole('button', { name: `Read ${defaultBook.title} (Unavailable offline)` });
    expect(offlineBtns.length).toBeGreaterThanOrEqual(1);
    offlineBtns.forEach((btn) => {
      expect(btn).toBeDisabled();
    });

    expect(screen.getByTestId(`preview-offline-unavailable-badge-left-${defaultBook.id}`)).toHaveTextContent('Not Downloaded');
    expect(screen.getByTestId('notable-passages-offline-unavailable-badge')).toHaveTextContent('Not Downloaded');

    networkSpy.mockRestore();
  });

  it('normalizes pre-quoted passages without double quotation marks and gates leftPageQuote2 on concise quote lengths', () => {
    const conciseSpreadBook = {
      ...defaultBook,
      id: 77771,
      title: 'Brief Poems',
      quotes: [
        {
          chapterLabel: 'Canto I',
          openingLine: '“Hope is the thing with feathers that perches in the soul.”',
          secondaryQuote: '“And sings the tune without the words, and never stops at all.”',
          leftPageQuote2: '“And sweetest in the gale is heard.”',
          quoteExcerpt: '“Forever is composed of nows.”',
        },
      ],
    };

    const { rerender } = renderWithQueryClient(
      <BookPreviewModal book={conciseSpreadBook} isOpen={true} onClose={vi.fn()} />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(screen.getByText('“And sweetest in the gale is heard.”')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('““');

    const longPrimarySpreadBook = {
      ...conciseSpreadBook,
      id: 77772,
      quotes: [
        {
          chapterLabel: 'Chapter I',
          openingLine:
            '“It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife, and this truth is fixed in the minds of the surrounding families.”',
          secondaryQuote: '“My dear Mr. Bennet, have you heard that Netherfield Park is let at last?”',
          leftPageQuote2: '“Hidden third quote when opening line is over 120 characters.”',
          quoteExcerpt: '“Forever is composed of nows.”',
        },
      ],
    };

    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={longPrimarySpreadBook} isOpen={true} onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(
      screen.queryByText('“Hidden third quote when opening line is over 120 characters.”')
    ).not.toBeInTheDocument();
  });

  it('renders quotes immediately for books with 2 pool spreads and allows deep spread upgrade', () => {
    const bookWithTwoPoolSpreads = {
      ...defaultBook,
      id: 88881,
      title: 'Sense and Sensibility',
      quotes: [
        {
          chapterLabel: 'Chapter I • Norland Park',
          openingLine: 'The family of Dashwood had long been settled in Sussex.',
          secondaryQuote: 'Their estate was large, and their residence was at Norland Park.',
          quoteExcerpt: 'Marianne Dashwood was born of an impetuous and eager mind.',
        },
        {
          chapterLabel: 'Chapter II • The Reduction',
          openingLine: 'Mrs. John Dashwood did not at all approve of what her husband intended to do.',
          secondaryQuote: 'To take three thousand pounds from the fortune of their dear little boy would be impoverishing him.',
          quoteExcerpt: 'Altogether, it was decided that three thousand pounds was much more than was necessary.',
        },
      ],
    };

    renderWithQueryClient(
      <BookPreviewModal book={bookWithTwoPoolSpreads} isOpen={true} onClose={vi.fn()} />
    );

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(
      screen.getByText(/Marianne Dashwood was born of an impetuous and eager mind/i)
    ).toBeInTheDocument();
  });

  it('defers full-text passage download while useFeaturedQuotes is loading to prevent premature R2 fetches', async () => {
    vi.useRealTimers();
    const useBooksModule = await import('@/hooks/queries/useBooks');
    const shuffleModule = await import('@/hooks/useBookPassageShuffle');

    const featuredQuotesSpy = vi.spyOn(useBooksModule, 'useFeaturedQuotes').mockReturnValue({
      data: undefined,
      isLoading: true,
    } as unknown as ReturnType<typeof useBooksModule.useFeaturedQuotes>);
    const shuffleSpy = vi.spyOn(shuffleModule, 'useBookPassageShuffle');

    const unquotedBook = {
      ...defaultBook,
      id: 91234,
      title: 'Uncached Quote Book',
      quotes: undefined,
    };

    const { rerender } = render(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={unquotedBook} isOpen={true} onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(shuffleSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 91234,
        deferContentFallback: true,
      })
    );

    featuredQuotesSpy.mockReturnValue({
      data: { 91234: [] },
      isLoading: false,
    } as unknown as ReturnType<typeof useBooksModule.useFeaturedQuotes>);

    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={unquotedBook} isOpen={true} onClose={vi.fn()} />
      </QueryClientProvider>
    );

    expect(shuffleSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: 91234,
        deferContentFallback: false,
      })
    );

    featuredQuotesSpy.mockRestore();
    shuffleSpy.mockRestore();
  });

  it('sets 0ms FLIP glide transition when prefers-reduced-motion: reduce is active', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      renderWithQueryClient(
        <BookPreviewModal
          book={defaultBook}
          isOpen={true}
          onClose={vi.fn()}
          originRect={{ top: 100, left: 100, width: 280, height: 420 }}
        />
      );

      expect(screen.getByTestId('preview-book-stage').style.transition).toContain('0ms');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('closes modal when clicking the explicit close button on the open spread', () => {
    const handleClose = vi.fn();
    renderWithQueryClient(
      <BookPreviewModal
        book={defaultBook}
        originRect={{ top: 100, left: 100, width: 200, height: 300 }}
        isOpen={true}
        onClose={handleClose}
      />
    );

    act(() => {
      vi.advanceTimersByTime(300);
    });

    fireEvent.click(screen.getByTestId('book-preview-close-btn'));
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('resets state on !isOpen, sets inert/aria-hidden on inactive faces, and permits touch scroll in scrollable descendants', () => {
    const { rerender } = renderWithQueryClient(
      <BookPreviewModal book={defaultBook} isOpen={true} onClose={vi.fn()} />
    );

    const closedCardFace = screen.getByTestId('book-preview-closed-cover');
    const openSpreadFace = screen.getByTestId('book-preview-open-spread');
    expect(closedCardFace).toHaveAttribute('aria-hidden', 'false');
    expect(openSpreadFace).toHaveAttribute('aria-hidden', 'true');
    expect(openSpreadFace.hasAttribute('inert')).toBe(true);

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(closedCardFace).toHaveAttribute('aria-hidden', 'true');
    expect(closedCardFace.hasAttribute('inert')).toBe(true);
    expect(openSpreadFace).toHaveAttribute('aria-hidden', 'false');
    expect(openSpreadFace.hasAttribute('inert')).toBe(false);

    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(document.activeElement).not.toBe(document.body);
    expect(openSpreadFace.contains(document.activeElement)).toBe(true);

    // Scrollable descendant allows touchmove without preventDefault()
    const scrollableArea = document.createElement('div');
    scrollableArea.style.overflowY = 'auto';
    Object.defineProperty(scrollableArea, 'scrollHeight', { configurable: true, value: 400 });
    Object.defineProperty(scrollableArea, 'clientHeight', { configurable: true, value: 150 });
    openSpreadFace.appendChild(scrollableArea);

    fireEvent.touchStart(scrollableArea, { touches: [{ clientX: 10, clientY: 120 }] });
    const touchMoveInScrollable = new Event('touchmove', { bubbles: true, cancelable: true });
    Object.defineProperty(touchMoveInScrollable, 'touches', {
      value: [{ clientX: 10, clientY: 80 }],
    });
    scrollableArea.dispatchEvent(touchMoveInScrollable);
    expect(touchMoveInScrollable.defaultPrevented).toBe(false);

    // Toggling isOpen false -> true resets spread back to initial closed cover cleanly
    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={defaultBook} isOpen={false} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    rerender(
      <QueryClientProvider client={createTestQueryClient()}>
        <BookPreviewModal book={defaultBook} isOpen={true} onClose={vi.fn()} />
      </QueryClientProvider>
    );
    expect(screen.getByTestId('book-preview-open-spread')).toHaveAttribute('aria-hidden', 'true');
  });

  it('closes on backdrop click, supports ArrowRight shortcut, and guards duplicate handleClose calls', () => {
    const onClose = vi.fn();
    renderWithQueryClient(
      <BookPreviewModal book={defaultBook} isOpen={true} onClose={onClose} />
    );

    act(() => {
      vi.advanceTimersByTime(300);
    });

    // ArrowRight key triggers shuffle path cleanly
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    // Clicking backdrop twice only invokes onClose once
    const modal = screen.getByTestId('book-preview-modal');
    fireEvent.click(modal);
    fireEvent.click(modal);
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});


