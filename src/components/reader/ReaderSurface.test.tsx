import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';
import { ReaderSurface } from './ReaderSurface';
import type { Annotation } from '@/stores/useAnnotationStore';
import { LegalRestrictionError } from '@/hooks/queries/useBookContent';

describe('ReaderSurface', () => {
  const sampleChapter = {
    id: 1,
    title: 'Chapter 1: Loomings',
    displayTitle: 'Chapter 1: Loomings',
    content: 'Call me Ishmael. Some years ago...',
    startPageNumber: 1,
    pageCount: 3,
  };

  const defaultProps = {
    theme: 'light' as const,
    fontFamily: 'serif' as const,
    fontSize: 18,
    lineHeight: 1.75,
    columnWidth: 'normal' as const,
    readingMode: 'paginated' as const,
    chapter: sampleChapter,
    currentPageText: 'Call me Ishmael. Some years ago...',
    activeChapterIndex: 0,
    totalChapters: 5,
    isLoading: false,
    isError: false,
    onRetry: vi.fn(),
  };

  it('renders archival frontispiece banner on opening section and standard chapter banner on subsequent sections', () => {
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        activeChapterIndex={0}
        bookTitle="Moby Dick"
        bookAuthor="Herman Melville"
      />
    );

    expect(screen.getByText('Moby Dick')).toBeInTheDocument();
    expect(screen.getByText('by Herman Melville')).toBeInTheDocument();
    expect(screen.getByText(/Public Domain Edition • Project Gutenberg Source/i)).toBeInTheDocument();

    // Rerender as Section 2 (Chapter 2)
    rerender(
      <ReaderSurface
        {...defaultProps}
        activeChapterIndex={1}
        chapter={{
          id: 2,
          title: 'Chapter 2: The Carpet-Bag',
          displayTitle: 'Chapter 2: The Carpet-Bag',
          content: 'I stuffed a shirt or two into my old carpet-bag...',
          startPageNumber: 4,
          pageCount: 2,
        }}
      />
    );

    expect(screen.getByText('Chapter 2: The Carpet-Bag')).toBeInTheDocument();
    expect(screen.getByText('Section 2 of 5')).toBeInTheDocument();
  });

  it('applies dynamic fontSize and lineHeight directly to the content body', () => {
    const { rerender } = render(<ReaderSurface {...defaultProps} fontSize={22} lineHeight={2.2} />);

    const contentBody = screen.getByTestId('reader-content-body');
    expect(contentBody).toHaveStyle({
      fontSize: '22px',
      lineHeight: '48.4px',
    });
    expect(contentBody.style.lineHeight).toBe('2.2');

    rerender(<ReaderSurface {...defaultProps} fontSize={14} lineHeight={1.4} />);
    expect(contentBody).toHaveStyle({
      fontSize: '14px',
      lineHeight: '19.6px',
    });
    expect(contentBody.style.lineHeight).toBe('1.4');
  });

  it('renders loading spinner and status message when isLoading is true', () => {
    render(<ReaderSurface {...defaultProps} isLoading={true} />);

    expect(
      screen.getByText(/Fetching Masterwork from Bookarium Archive/i)
    ).toBeInTheDocument();
  });

  it('renders error alert with retry button when isError is true', () => {
    const onRetry = vi.fn();
    render(<ReaderSurface {...defaultProps} isError={true} onRetry={onRetry} />);

    expect(screen.getByText(/Unable to Load Masterwork Text/i)).toBeInTheDocument();

    const retryBtn = screen.getByText('Retry Connection');
    fireEvent.click(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders legal restriction screen when isError is true with LegalRestrictionError', () => {
    const legalErr = new LegalRestrictionError({
      country: 'CA',
      rule: 'LIFE_70',
      reason: 'Protected under Canadian Life + 70 copyright statute.',
    });

    render(<ReaderSurface {...defaultProps} isError={true} error={legalErr} />);

    expect(screen.getByTestId('reader-legal-restriction-view')).toBeInTheDocument();
    expect(screen.getByText(/Protected by Copyright in Your Jurisdiction/i)).toBeInTheDocument();
    expect(screen.getByText(/Protected under Canadian Life \+ 70 copyright statute\./i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Return to Library/i })).toBeInTheDocument();
  });

  it('forwards bookTitle and bookAuthor to ReaderErrorView when isError is true', () => {
    const legalErr = new LegalRestrictionError({
      country: 'RO',
      rule: 'LIFE_70',
      reason: 'Protected under Romanian Life + 70 copyright statute.',
    });

    render(
      <ReaderSurface
        {...defaultProps}
        isError={true}
        error={legalErr}
        bookTitle="The Silent Barrier"
        bookAuthor="Louis Tracy"
      />
    );

    expect(screen.getByRole('heading', { level: 1, name: 'The Silent Barrier' })).toBeInTheDocument();
    expect(screen.getByText(/by Louis Tracy/i)).toBeInTheDocument();
  });

  it('applies correct surface theme classes for Sepia and Dark themes', () => {
    const { rerender } = render(<ReaderSurface {...defaultProps} theme="sepia" />);
    expect(screen.getByRole('main')).toHaveClass('reader-surface-sepia');

    rerender(<ReaderSurface {...defaultProps} theme="dark" />);
    expect(screen.getByRole('main')).toHaveClass('reader-surface-dark');
  });

  it('triggers next and previous page handlers on mobile horizontal swipe gestures', () => {
    const onNextPage = vi.fn();
    const onPreviousPage = vi.fn();

    render(
      <ReaderSurface
        {...defaultProps}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
      />
    );

    const mainSurface = screen.getByRole('main');
    expect(mainSurface).toHaveClass('touch-pan-y');

    // Simulate Swipe Left (Next Page: deltaX = 100 - 200 = -100px)
    fireEvent.touchStart(mainSurface, {
      touches: [{ clientX: 200, clientY: 300 }],
    });
    fireEvent.touchEnd(mainSurface, {
      changedTouches: [{ clientX: 100, clientY: 305 }],
    });
    expect(onNextPage).toHaveBeenCalledTimes(1);

    // Simulate Swipe Right (Previous Page: deltaX = 250 - 100 = +150px)
    fireEvent.touchStart(mainSurface, {
      touches: [{ clientX: 100, clientY: 300 }],
    });
    fireEvent.touchEnd(mainSurface, {
      changedTouches: [{ clientX: 250, clientY: 305 }],
    });
    expect(onPreviousPage).toHaveBeenCalledTimes(1);
  });

  it('renders correctly in scroll reading mode and handles empty content fallback', () => {
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        readingMode="scroll"
        currentPageText=""
        chapter={{
          id: 1,
          title: 'Full Chapter',
          displayTitle: 'Full Chapter',
          content: 'Unabridged chapter content displayed in scroll mode.',
          startPageNumber: 1,
          pageCount: 1,
        }}
      />
    );

    expect(screen.getByText('Unabridged chapter content displayed in scroll mode.')).toBeInTheDocument();

    // Rerender with empty chapter content
    rerender(
      <ReaderSurface
        {...defaultProps}
        readingMode="scroll"
        currentPageText=""
        chapter={{
          id: 1,
          title: 'Empty',
          displayTitle: 'Empty',
          content: '',
          startPageNumber: 1,
          pageCount: 1,
        }}
      />
    );

    expect(screen.getByText(/Empty section or end of text volume/i)).toBeInTheDocument();
  });

  it('ignores vertical touch swipes or touches in scroll mode', () => {
    const onNextPage = vi.fn();
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        readingMode="scroll"
        onNextPage={onNextPage}
      />
    );

    const mainSurface = screen.getByRole('main');
    expect(mainSurface).toHaveClass('touch-pan-y');

    // In scroll mode, touch events do not trigger page turning
    fireEvent.touchStart(mainSurface, {
      touches: [{ clientX: 200, clientY: 300 }],
    });
    fireEvent.touchEnd(mainSurface, {
      changedTouches: [{ clientX: 100, clientY: 300 }],
    });
    expect(onNextPage).not.toHaveBeenCalled();

    // In paginated mode with vertical dominant gesture (deltaY > deltaX)
    rerender(
      <ReaderSurface
        {...defaultProps}
        readingMode="paginated"
        onNextPage={onNextPage}
      />
    );

    fireEvent.touchStart(mainSurface, {
      touches: [{ clientX: 200, clientY: 100 }],
    });
    fireEvent.touchEnd(mainSurface, {
      changedTouches: [{ clientX: 210, clientY: 300 }],
    });
    expect(onNextPage).not.toHaveBeenCalled();
  });

  it('renders narrow, wide, mono, and sans typography and layout modes', () => {
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        bookTitle="Moby Dick"
        bookAuthor="Herman Melville"
        columnWidth="narrow"
        fontFamily="mono"
      />
    );
    expect(screen.getByRole('article')).toHaveClass('max-w-xl font-mono');
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).not.toHaveClass('font-serif');
    expect(screen.getByText('by Herman Melville')).not.toHaveClass('font-serif');

    rerender(
      <ReaderSurface
        {...defaultProps}
        bookTitle="Moby Dick"
        bookAuthor="Herman Melville"
        columnWidth="wide"
        fontFamily="sans"
      />
    );
    expect(screen.getByRole('article')).toHaveClass('max-w-5xl font-sans');
    expect(heading).not.toHaveClass('font-serif');
  });

  it('scales up font size and displays HUD pill on pinch-out gesture', () => {
    const onFontSizeChange = vi.fn();
    render(
      <ReaderSurface
        {...defaultProps}
        fontSize={18}
        onFontSizeChange={onFontSizeChange}
      />
    );

    const mainSurface = screen.getByRole('main');
    expect(mainSurface).toHaveClass('touch-pan-y');

    // Start two-finger pinch with initial distance of 100px (waits for 14px deadzone before showing HUD)
    fireEvent.touchStart(mainSurface, {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    });

    expect(screen.queryByTestId('font-zoom-hud')).not.toBeInTheDocument();

    // Spread fingers to distance of 186px (delta = +86px -> effectiveDelta = 72px -> +3 steps at 24px/step -> target size = 21px)
    fireEvent.touchMove(mainSurface, {
      touches: [
        { clientX: 57, clientY: 100 },
        { clientX: 243, clientY: 100 },
      ],
    });

    expect(screen.getByTestId('font-zoom-hud')).toBeInTheDocument();
    expect(onFontSizeChange).toHaveBeenCalledWith(21);
    expect(screen.getByText(/Font Size: 21px/i)).toBeInTheDocument();

    // Release pinch touch
    fireEvent.touchEnd(mainSurface, {
      changedTouches: [{ clientX: 0, clientY: 100 }],
    });
  });

  it('clamps font size to minimum (12px) on extreme pinch-in gesture', () => {
    const onFontSizeChange = vi.fn();
    render(
      <ReaderSurface
        {...defaultProps}
        fontSize={18}
        onFontSizeChange={onFontSizeChange}
      />
    );

    const mainSurface = screen.getByRole('main');
    expect(mainSurface).toHaveClass('touch-pan-y');

    // Start pinch with 300px distance
    fireEvent.touchStart(mainSurface, {
      touches: [
        { clientX: 50, clientY: 100 },
        { clientX: 350, clientY: 100 },
      ],
    });

    // Pinch in close (20px distance -> delta = -280px -> clamped to 12px min)
    fireEvent.touchMove(mainSurface, {
      touches: [
        { clientX: 140, clientY: 100 },
        { clientX: 160, clientY: 100 },
      ],
    });

    expect(onFontSizeChange).toHaveBeenCalledWith(12);
    expect(screen.getByText(/\(Min\)/i)).toBeInTheDocument();
  });

  it('clamps font size to maximum (36px) on extreme pinch-out gesture', () => {
    const onFontSizeChange = vi.fn();
    render(
      <ReaderSurface
        {...defaultProps}
        fontSize={18}
        onFontSizeChange={onFontSizeChange}
      />
    );

    const mainSurface = screen.getByRole('main');
    expect(mainSurface).toHaveClass('touch-pan-y');

    // Start pinch with 100px distance
    fireEvent.touchStart(mainSurface, {
      touches: [
        { clientX: 100, clientY: 100 },
        { clientX: 200, clientY: 100 },
      ],
    });

    // Pinch out wide (600px distance -> delta = +500px -> clamped to 36px max)
    fireEvent.touchMove(mainSurface, {
      touches: [
        { clientX: 0, clientY: 100 },
        { clientX: 600, clientY: 100 },
      ],
    });

    expect(onFontSizeChange).toHaveBeenCalledWith(36);
    expect(screen.getByText(/\(Max\)/i)).toBeInTheDocument();
  });

  it('renders highlighted sentence with mark tag when highlightedSentence matches text', () => {
    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="First sentence of chapter. Second sentence being read aloud. Third sentence."
        highlightedSentence="Second sentence being read aloud."
        theme="sepia"
      />
    );

    const markEl = screen.getByTestId('speech-highlight');
    expect(markEl).toBeInTheDocument();
    expect(markEl).toHaveTextContent('Second sentence being read aloud.');
  });


  it('renders user annotations with designated highlight color marks and triggers onSelectAnnotation', () => {
    const onSelectAnnotation = vi.fn();
    const mockAnnotations = [
      {
        id: 'ann-1',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Alice was beginning to get very tired',
        color: 'yellow' as const,
        note: 'Classic opening',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="Alice was beginning to get very tired of sitting by her sister on the bank."
        annotations={mockAnnotations}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const highlightMark = screen.getByTestId('user-annotation-highlight');
    expect(highlightMark).toBeInTheDocument();
    expect(highlightMark).toHaveTextContent('Alice was beginning to get very tired');
    expect(highlightMark).toHaveAttribute('data-annotation-color', 'yellow');

    fireEvent.click(highlightMark);
    expect(onSelectAnnotation).toHaveBeenCalledWith(
      mockAnnotations[0],
      expect.objectContaining({
        top: expect.any(Number),
        bottom: expect.any(Number),
        left: expect.any(Number),
      })
    );
  });

  it('renders multiple annotations with amber, mint, and rose colors alongside speech highlight', () => {
    const mockAnnotations = [
      {
        id: 'ann-1',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'First segment',
        color: 'amber' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'ann-2',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Second segment',
        color: 'mint' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'ann-3',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Third segment',
        color: 'rose' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="Intro: First segment, then Middle with Second segment, and finally Third segment ending."
        annotations={mockAnnotations}
        highlightedSentence="Middle"
      />
    );

    const highlights = screen.getAllByTestId('user-annotation-highlight');
    expect(highlights).toHaveLength(3);
    expect(highlights[0]).toHaveAttribute('data-annotation-color', 'amber');
    expect(highlights[1]).toHaveAttribute('data-annotation-color', 'mint');
    expect(highlights[2]).toHaveAttribute('data-annotation-color', 'rose');

    const speechMark = screen.getByTestId('speech-highlight');
    expect(speechMark).toHaveTextContent('Middle');
  });

  it('detects window text selection and triggers onTextSelected on mouseUp', () => {
    const onTextSelected = vi.fn();
    const mockRange = {
      getBoundingClientRect: () => ({
        top: 150,
        bottom: 170,
        left: 200,
        width: 100,
        height: 20,
      }),
    };

    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'selected quote from book',
      getRangeAt: () => mockRange,
    });

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="A fascinating selected quote from book here."
        onTextSelected={onTextSelected}
      />
    );

    const article = screen.getByRole('article');
    fireEvent.mouseUp(article);

    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'selected quote from book',
      position: {
        top: 150,
        bottom: 170,
        left: 250, // left + width / 2
      },
    });

    window.getSelection = originalGetSelection;
  });

  it('uses multi-line getClientRects bounds to anchor horizontal center onto the final selected line', () => {
    const onTextSelected = vi.fn();
    const originalGetSelection = window.getSelection;
    const mockRange = {
      getBoundingClientRect: () => ({
        top: 120,
        bottom: 168,
        left: 40,
        width: 460,
        height: 48,
      }),
      getClientRects: () => [
        { top: 120, bottom: 140, left: 200, width: 300, height: 20 },
        { top: 148, bottom: 168, left: 40, width: 80, height: 20 },
      ],
    };

    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Wrapped quote spanning two lines',
      getRangeAt: () => mockRange,
    });

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="Wrapped quote spanning two lines of prose."
        onTextSelected={onTextSelected}
      />
    );

    fireEvent.mouseUp(screen.getByRole('article'));
    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Wrapped quote spanning two lines',
      position: {
        top: 120,
        bottom: 168,
        left: 80, // last line left (40) + width (80) / 2
      },
    });

    window.getSelection = originalGetSelection;
  });

  it('applies color-specific selection styling to highlight marks', () => {
    const annotations: Annotation[] = [
      {
        id: 'ann-mint',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'mint quote',
        color: 'mint',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'ann-rose',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'rose quote',
        color: 'rose',
        createdAt: '',
        updatedAt: '',
      },
    ];

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText="Here is a mint quote and here is a rose quote."
        annotations={annotations}
      />
    );

    const marks = screen.getAllByTestId('user-annotation-highlight');
    expect(marks).toHaveLength(2);
    expect(marks[0]).toHaveClass('selection:bg-emerald-300/70');
    expect(marks[1]).toHaveClass('selection:bg-rose-300/70');
  });


  it('triggers onTextSelected on selectionchange within reader content', async () => {
    vi.useFakeTimers();
    const onTextSelected = vi.fn();

    render(
      <ReaderSurface
        {...defaultProps}
        onTextSelected={onTextSelected}
      />
    );

    const contentBody = screen.getByTestId('reader-content-body');

    const mockRange = {
      getBoundingClientRect: () => ({
        top: 150,
        bottom: 180,
        left: 200,
        width: 120,
        height: 30,
      }),
    };

    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Call me Ishmael.',
      anchorNode: contentBody,
      getRangeAt: () => mockRange,
    });

    document.dispatchEvent(new Event('selectionchange'));
    vi.advanceTimersByTime(300);

    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Call me Ishmael.',
      position: {
        top: 150,
        bottom: 180,
        left: 260,
      },
    });

    window.getSelection = originalGetSelection;
    vi.useRealTimers();
  });

  it('ignores collapsed text selections on mouseUp', () => {
    const onTextSelected = vi.fn();
    render(<ReaderSurface {...defaultProps} onTextSelected={onTextSelected} />);

    const contentBody = screen.getByTestId('reader-content-body');
    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: true,
      toString: () => '',
    });

    fireEvent.mouseUp(contentBody);
    expect(onTextSelected).not.toHaveBeenCalled();

    window.getSelection = originalGetSelection;
  });

  it('ignores text selections anchored outside reader content body', () => {
    const onTextSelected = vi.fn();
    render(<ReaderSurface {...defaultProps} onTextSelected={onTextSelected} />);

    const contentBody = screen.getByTestId('reader-content-body');
    const outsideNode = document.createElement('div');
    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Outside text selection',
      anchorNode: outsideNode,
    });

    fireEvent.mouseUp(contentBody);
    expect(onTextSelected).not.toHaveBeenCalled();

    window.getSelection = originalGetSelection;
  });

  it('triggers onTextSelected with text and coordinate bounds on valid mouseUp', () => {
    const onTextSelected = vi.fn();
    render(<ReaderSurface {...defaultProps} onTextSelected={onTextSelected} />);

    const contentBody = screen.getByTestId('reader-content-body');
    const originalGetSelection = window.getSelection;
    const mockRange = {
      getBoundingClientRect: () => ({
        top: 100,
        bottom: 130,
        left: 50,
        width: 80,
        height: 30,
      }),
    };

    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Some years ago',
      anchorNode: contentBody,
      getRangeAt: () => mockRange,
    });

    fireEvent.mouseUp(contentBody);
    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Some years ago',
      position: {
        top: 100,
        bottom: 130,
        left: 90,
      },
    });

    window.getSelection = originalGetSelection;
  });

  it('scrolls target annotation into view and applies focus ring pulse', async () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const sampleAnnotation: Annotation = {
      id: 'target-ann-123',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'yellow',
      createdAt: '2026-09-01T00:00:00Z',
      updatedAt: '2026-09-01T00:00:00Z',
    };

    render(
      <ReaderSurface
        {...defaultProps}
        annotations={[sampleAnnotation]}
        targetAnnotationId="target-ann-123"
      />
    );

    const mark = document.querySelector('[data-annotation-id="target-ann-123"]');
    expect(mark).toBeInTheDocument();
    await waitFor(() => {
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
      expect(mark?.className).toContain('ring-2');
    });
  });

  it('renders Fellow Scholar highlights with dashed underline and @fellow badge, and supports overlapping highlights', () => {
    const onSelectAnnotation = vi.fn();
    const fellowAnn = {
      id: 'fellow-ann-1',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'amber' as const,
      note: 'Melville narrator introduction',
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
      fellowDisplayName: 'Plato of Athens',
    };

    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        annotations={[fellowAnn]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const fellowMark = screen.getByTestId('fellow-annotation-highlight');
    expect(fellowMark).toBeInTheDocument();
    expect(fellowMark).toHaveClass('border-dashed');
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Plato of Athens');

    fireEvent.click(fellowMark);
    expect(onSelectAnnotation).toHaveBeenCalledWith(fellowAnn, expect.any(Object));

    // Overlapping self + fellow highlight (Option A: dual-band layered)
    const selfAnn: Annotation = {
      id: 'self-ann-1',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'mint',
      note: 'My own note',
      createdAt: '2026-10-15T10:05:00Z',
      updatedAt: '2026-10-15T10:05:00Z',
    };

    rerender(
      <ReaderSurface
        {...defaultProps}
        annotations={[selfAnn, fellowAnn]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const combinedMark = screen.getByTestId('user-annotation-highlight');
    expect(combinedMark).toHaveClass('border-dashed');
    expect(screen.getByTestId('overlapping-inner-highlight')).toHaveTextContent('Call me Ishmael.');
    expect(screen.getByTestId('fellow-highlight-badge')).toHaveTextContent('Plato of Athens');
    fireEvent.click(combinedMark);
    expect(onSelectAnnotation).toHaveBeenCalledWith(selfAnn, expect.any(Object), fellowAnn);
  });

  it('correctly partitions partially overlapping highlights into sub-spans with single trailing fellow badge', () => {
    const onSelectAnnotation = vi.fn();
    const selfAnn: Annotation = {
      id: 'self-prefix',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me',
      color: 'rose',
      createdAt: '2026-10-15T10:05:00Z',
      updatedAt: '2026-10-15T10:05:00Z',
    };
    const fellowAnn = {
      id: 'fellow-full',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'amber' as const,
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'hypatia',
    };

    render(
      <ReaderSurface
        {...defaultProps}
        annotations={[selfAnn, fellowAnn]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    // Overlapping sub-span (0..7: "Call me") has inner highlight with color-matched nuance ring
    const innerHighlight = screen.getByTestId('overlapping-inner-highlight');
    expect(innerHighlight).toHaveTextContent('Call me');
    expect(innerHighlight).toHaveClass('ring-rose-400/65');

    // Trailing non-overlapping fellow sub-span (7..16: " Ishmael.")
    const fellowTrailingMark = screen.getByTestId('fellow-annotation-highlight');
    expect(fellowTrailingMark).toHaveTextContent('Ishmael.');

    // Exactly one fellow badge is rendered at the end of the fellow passage
    const badges = screen.getAllByTestId('fellow-highlight-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent('@hypatia');
  });

  it('does not clobber active drag text selection when clicking inside fellow annotation mark', () => {
    const onSelectAnnotation = vi.fn();
    const fellowAnn = {
      id: 'fellow-ann-1',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'amber' as const,
      note: 'Narrator introduction',
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
    };

    render(
      <ReaderSurface
        {...defaultProps}
        annotations={[fellowAnn]}
        onSelectAnnotation={onSelectAnnotation}
      />
    );

    const fellowMark = screen.getByTestId('fellow-annotation-highlight');

    // Simulate active non-collapsed drag selection
    const originalGetSelection = window.getSelection;
    window.getSelection = vi.fn().mockReturnValue({
      isCollapsed: false,
      toString: () => 'Call me',
      anchorNode: fellowMark,
      getRangeAt: () => ({
        getBoundingClientRect: () => ({ top: 100, bottom: 120, left: 150, width: 60, height: 20 }),
        cloneContents: () => document.createDocumentFragment(),
      }),
    } as unknown as Selection);

    fireEvent.click(fellowMark);
    expect(onSelectAnnotation).not.toHaveBeenCalled();

    window.getSelection = originalGetSelection;
  });

  it('renders interactive in-page row-snapping bookmark and supports rail click, drag, keyboard arrows, and double-click reset', () => {
    const onBookmarkRowChange = vi.fn();
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        fontSize={20}
        lineHeight={2}
        bookmarkRow={0}
        onBookmarkRowChange={onBookmarkRowChange}
      />
    );

    const bookmarkSlider = screen.getByTestId('reader-page-bookmark');
    expect(bookmarkSlider).toHaveAttribute('role', 'slider');
    expect(bookmarkSlider).toHaveAttribute('aria-valuenow', '1');
    expect(bookmarkSlider).toHaveStyle({ top: '0px', height: '40px' });

    // Verify symmetrical mobile padding on article and bookmark handle
    const articleEl = bookmarkSlider.closest('article');
    expect(articleEl).toHaveClass('pl-8', 'pr-5');
    const tabEl = screen.getByTestId('reader-bookmark-tab');
    expect(tabEl).toHaveClass('right-full', 'origin-right');

    const guideLine = screen.getByTestId('reader-bookmark-guide-line');
    expect(guideLine).toHaveClass('opacity-0');

    // Tapping the resting Line-1 ribbon without dragging activates a bookmark at row 1 with opening line text
    fireEvent.mouseDown(bookmarkSlider);
    fireEvent.mouseUp(window);
    expect(onBookmarkRowChange).toHaveBeenCalledWith(1, 'Call me Ishmael. Some years ago...');
    onBookmarkRowChange.mockClear();

    // Keyboard navigation: ArrowDown increments row
    fireEvent.keyDown(bookmarkSlider, { key: 'ArrowDown' });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(1);

    // Rerender with bookmarkRow = 3
    rerender(
      <ReaderSurface
        {...defaultProps}
        fontSize={20}
        lineHeight={2}
        bookmarkRow={3}
        onBookmarkRowChange={onBookmarkRowChange}
      />
    );
    expect(bookmarkSlider).toHaveAttribute('aria-valuenow', '4');
    expect(bookmarkSlider).toHaveStyle({ top: '120px', height: '40px' });
    expect(guideLine).toHaveClass('opacity-100');
    expect(screen.queryByTestId('reader-bookmark-line-badge')).toBeNull();
    expect(screen.getByTestId('reader-bookmark-tab')).toBeInTheDocument();

    // ArrowUp decrements row, Home resets to 0
    fireEvent.keyDown(bookmarkSlider, { key: 'ArrowUp' });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(2);

    fireEvent.keyDown(bookmarkSlider, { key: 'Home' });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(0);

    // Double-click resets to 0
    onBookmarkRowChange.mockClear();
    fireEvent.doubleClick(bookmarkSlider);
    expect(onBookmarkRowChange).toHaveBeenCalledWith(0);

    // Click on left margin rail snaps to row based on clientY
    onBookmarkRowChange.mockClear();
    const rail = screen.getByTestId('reader-bookmark-rail');
    fireEvent.click(rail, { clientY: 180 });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(4);

    // Pointer/Mouse drag snaps row on move and releases on mouseUp
    onBookmarkRowChange.mockClear();
    fireEvent.mouseDown(bookmarkSlider);
    fireEvent.mouseMove(window, { clientY: 100 });
    expect(onBookmarkRowChange).toHaveBeenCalledWith(2);
    fireEvent.mouseUp(window);
  });

  it('extracts bookmarkText from the rendered row and spans startRow to endRow when bookmarkText wraps across multiple rows', () => {
    const onBookmarkRowChange = vi.fn();
    const pageText =
      'Line zero opening words. First target row starts here and continues to the end of the line. Trailing sentence on the next row.';

    // Mock Range.prototype.getBoundingClientRect so characters map to visual rows (lineStepPx = 40px)
    const origCreateRange = document.createRange;
    const origRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    }) as typeof window.requestAnimationFrame;

    let charsPerVisualRow = 50;
    document.createRange = () => {
      let startOffset = 0;
      return {
        setStart: (_node: Node, offset: number) => {
          startOffset = offset;
        },
        setEnd: () => {},
        getBoundingClientRect: () => {
          const rowIdx = Math.floor(startOffset / charsPerVisualRow);
          const top = rowIdx * 40 + 20;
          return {
            top,
            bottom: top + 20,
            left: 0,
            right: 100,
            width: 10,
            height: 20,
            x: 0,
            y: top,
            toJSON: () => ({}),
          } as DOMRect;
        },
      } as unknown as Range;
    };

    try {
      const { rerender } = render(
        <ReaderSurface
          {...defaultProps}
          currentPageText={pageText}
          fontSize={20}
          lineHeight={2}
          bookmarkRow={0}
          onBookmarkRowChange={onBookmarkRowChange}
        />
      );

      // Clicking the rail at clientY = 60 (row 1) extracts the exact text on row 1 (chars 50..99)
      const rail = screen.getByTestId('reader-bookmark-rail');
      fireEvent.click(rail, { clientY: 60 });
      const expectedRow1Text = pageText.slice(50, 100).trim();
      expect(onBookmarkRowChange).toHaveBeenCalledWith(1, expectedRow1Text);

      // Now simulate opening on a narrower display (or larger font) where charsPerVisualRow = 25,
      // so expectedRow1Text (chars 50..99) now starts on row 2 (50/25 = 2) and ends on row 3 (99/25 = 3)!
      charsPerVisualRow = 25;
      onBookmarkRowChange.mockClear();

      rerender(
        <ReaderSurface
          {...defaultProps}
          currentPageText={pageText}
          fontSize={20}
          lineHeight={2}
          columnWidth="narrow"
          bookmarkRow={1}
          bookmarkText={expectedRow1Text}
          onBookmarkRowChange={onBookmarkRowChange}
        />
      );

      const bookmarkSlider = screen.getByTestId('reader-page-bookmark');
      expect(bookmarkSlider).toHaveAttribute('data-bookmark-row', '2');
      expect(bookmarkSlider).toHaveAttribute('data-bookmark-end-row', '3');
      // Starts at row 2 (2 * 40 = 80px) and spans 2 rows (2 * 40 = 80px)
      expect(bookmarkSlider).toHaveStyle({ top: '80px', height: '80px' });
      expect(screen.queryByTestId('reader-bookmark-line-badge')).toBeNull();
      expect(screen.getByTestId('reader-bookmark-tab')).toBeInTheDocument();
      expect(onBookmarkRowChange).toHaveBeenCalledWith(2, expectedRow1Text, { isLayoutSync: true });
    } finally {
      document.createRange = origCreateRange;
      window.requestAnimationFrame = origRaf;
    }
  });

  it('applies overscroll-y-contain and bottom clearance padding when isSpeechOpen is true even while paused', () => {
    const { rerender } = render(<ReaderSurface {...defaultProps} isSpeechOpen={false} />);
    const mainEl = screen.getByRole('main');
    const articleEl = screen.getByRole('article');
    expect(mainEl).toHaveClass('overscroll-y-contain', 'h-full', 'w-full');
    expect(articleEl).toHaveClass(
      'pt-[calc(7.5rem+env(safe-area-inset-top,0px))]',
      'pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))]'
    );

    rerender(<ReaderSurface {...defaultProps} isSpeechOpen={true} />);
    expect(screen.getByRole('article')).toHaveClass(
      'pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))]',
      'sm:pb-[calc(12.5rem+env(safe-area-inset-bottom,0px))]'
    );

    // Verify brightness filter application when brightness < 100
    rerender(<ReaderSurface {...defaultProps} brightness={75} />);
    expect(screen.getByRole('main')).toHaveAttribute('data-brightness', '75');
    expect(screen.getByRole('main').style.filter).toBe('brightness(0.75)');
  });

  it('waits for bookmarkText layout resolution before centering the viewport on the reflowed row span and finalizes touch drag on touchcancel', async () => {
    const onBookmarkRowChange = vi.fn();
    const pageText =
      'Opening paragraph text on top rows. Bookmarked passage that shifts down on narrow phone screens. Concluding words.';

    const origCreateRange = document.createRange;
    document.createRange = () => {
      let startOffset = 0;
      return {
        setStart: (_node: Node, offset: number) => {
          startOffset = offset;
        },
        setEnd: () => {},
        getBoundingClientRect: () => {
          // On a narrow phone screen (20 chars/row), offset 36..96 lands on rows 4..5 (lineStepPx = 40px)
          const rowIdx = startOffset >= 36 ? (startOffset >= 65 ? 5 : 4) : 1;
          const top = rowIdx * 40 + 20;
          return {
            top,
            bottom: top + 20,
            left: 0,
            right: 100,
            width: 10,
            height: 20,
            x: 0,
            y: top,
            toJSON: () => ({}),
          } as DOMRect;
        },
      } as unknown as Range;
    };

    try {
      const { rerender } = render(
        <ReaderSurface
          {...defaultProps}
          currentPageText={pageText}
          fontSize={20}
          lineHeight={2}
          bookmarkRow={0}
          onBookmarkRowChange={onBookmarkRowChange}
        />
      );

      const mainEl = screen.getByRole('main');
      const scrollToSpy = vi.fn();
      mainEl.scrollTo = scrollToSpy;
      Object.defineProperty(mainEl, 'clientHeight', { value: 200, configurable: true });
      Object.defineProperty(mainEl, 'scrollTop', { value: 0, configurable: true });

      // Simulate resuming with bookmarkRow=1 (from tablet) and bookmarkText (which is at rows 4..5 on phone)
      rerender(
        <ReaderSurface
          {...defaultProps}
          currentPageText={pageText}
          fontSize={20}
          lineHeight={2}
          bookmarkRow={1}
          bookmarkText="Bookmarked passage that shifts down on narrow phone screens."
          onBookmarkRowChange={onBookmarkRowChange}
        />
      );

      await waitFor(() => {
        // spanCenterOffsetPx = ((4 + 5 + 1) / 2) * 40 = 200px; targetScrollTop = 200 - 200/2 = 100px
        expect(scrollToSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            top: 100,
          })
        );
      });

      // Touch drag interrupted by touchcancel still finalizes and extracts bookmarkText
      const bookmarkSlider = screen.getByTestId('reader-page-bookmark');
      fireEvent.touchStart(bookmarkSlider);
      fireEvent.touchMove(window, { touches: [{ clientY: 180 }] });
      fireEvent.touchCancel(window);
      expect(onBookmarkRowChange).toHaveBeenLastCalledWith(
        4,
        expect.stringContaining('Bookmarked passage')
      );
    } finally {
      document.createRange = origCreateRange;
    }
  });

  it('deduplicates leading chapter heading and absorbed subtitle on Page 1 when the chapter banner is visible', () => {
    render(
      <ReaderSurface
        {...defaultProps}
        activeChapterIndex={1}
        chapterPage={1}
        chapter={{
          id: 1,
          title: 'CHAPTER I',
          displayTitle: 'Chapter I: The Hired Car',
          content: 'CHAPTER I\n\nTHE HIRED CAR\n\nDerby Day fell on the first Wednesday in June.',
          startPageNumber: 2,
          pageCount: 1,
        }}
        currentPageText={'CHAPTER I\n\nTHE HIRED CAR\n\nDerby Day fell on the first Wednesday in June.'}
      />
    );

    expect(screen.getByRole('heading', { name: 'Chapter I: The Hired Car' })).toBeInTheDocument();
    const contentBody = screen.getByTestId('reader-content-body');
    expect(contentBody.textContent).toBe('Derby Day fell on the first Wednesday in June.');
  });

  it('re-centers the bookmark guide line and pulses its highlight ring on bookmarkJumpNonce increments in paginated and scroll modes', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <ReaderSurface
          {...defaultProps}
          readingMode="paginated"
          fontSize={20}
          lineHeight={2}
          bookmarkRow={2}
          bookmarkJumpNonce={0}
          onBookmarkRowChange={vi.fn()}
        />
      );

      const mainEl = screen.getByRole('main');
      const scrollToSpy = vi.fn();
      mainEl.scrollTo = scrollToSpy;
      Object.defineProperty(mainEl, 'clientHeight', { value: 200, configurable: true });
      Object.defineProperty(mainEl, 'scrollTop', { value: 0, configurable: true });

      // Flush initial load centering
      act(() => {
        vi.advanceTimersByTime(300);
      });
      scrollToSpy.mockClear();

      // Trigger jump to bookmark while already viewing the bookmarked page
      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="paginated"
          fontSize={20}
          lineHeight={2}
          bookmarkRow={2}
          bookmarkJumpNonce={1}
          onBookmarkRowChange={vi.fn()}
        />
      );

      act(() => {
        vi.advanceTimersByTime(160);
      });
      expect(scrollToSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          behavior: 'smooth',
        })
      );

      const guideLine = screen.getByTestId('reader-bookmark-guide-line');
      expect(guideLine.className).toContain('ring-2');
      expect(guideLine.className).toContain('ring-primary/80');
      expect(guideLine.className).toContain('animate-pulse');

      // Pulse clears after 2500ms timeout
      act(() => {
        vi.advanceTimersByTime(2550);
      });
      expect(guideLine.className).not.toContain('ring-2');
      expect(guideLine.className).not.toContain('ring-primary/80');
      expect(guideLine.className).not.toContain('animate-pulse');

      // Scroll mode jump also centers and pulses guide line
      scrollToSpy.mockClear();
      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          fontSize={20}
          lineHeight={2}
          bookmarkRow={2}
          bookmarkJumpNonce={2}
          onBookmarkRowChange={vi.fn()}
        />
      );

      act(() => {
        vi.advanceTimersByTime(160);
      });
      expect(scrollToSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          behavior: 'smooth',
        })
      );
      expect(screen.getByTestId('reader-bookmark-guide-line').className).toContain('ring-2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders live preview and interactive crop handles in adjust mode, supports + Sentence / Cancel / Save, and drags handles cleanly', () => {
    const initialAnnotation: Annotation = {
      id: 'ann-resize-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'universally acknowledged',
      color: 'lavender',
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-01T10:00:00Z',
    };
    const chapterText =
      'It is a truth universally acknowledged, that a single man in possession of a good fortune. He waited calmly.';
    const onCommitAdjustSelection = vi.fn();
    const onCancelAdjustSelection = vi.fn();

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText={chapterText}
        chapter={{ ...sampleChapter, content: chapterText }}
        annotations={[initialAnnotation]}
        adjustingAnnotation={initialAnnotation}
        onCommitAdjustSelection={onCommitAdjustSelection}
        onCancelAdjustSelection={onCancelAdjustSelection}
      />
    );

    expect(screen.getByTestId('highlight-adjust-overlay')).toBeInTheDocument();
    const highlightMark = screen.getByTestId('user-annotation-highlight');
    expect(highlightMark).toHaveTextContent('universally acknowledged');

    // Expanding to + Sentence previews immediately in the DOM without committing yet
    fireEvent.click(screen.getByTestId('adjust-expand-sentence-btn'));
    expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
      'It is a truth universally acknowledged, that a single man in possession of a good fortune.'
    );
    expect(onCommitAdjustSelection).not.toHaveBeenCalled();

    // Dragging Start handle onto later word shrinks highlight, then clicking Save commits final selection
    const endHandle = screen.getByTestId('highlight-adjust-handle-end');
    fireEvent.keyDown(endHandle, { key: 'ArrowLeft' });
    expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
      'It is a truth universally acknowledged, that a single man in possession of a good'
    );

    // Clicking Cancel fires cancel callback and resets live preview back to original annotation text
    fireEvent.click(screen.getByTestId('adjust-cancel-btn'));
    expect(onCancelAdjustSelection).toHaveBeenCalledTimes(1);
    expect(onCommitAdjustSelection).not.toHaveBeenCalled();
    expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent('universally acknowledged');

    // Expand again and click Save
    fireEvent.click(screen.getByTestId('adjust-expand-sentence-btn'));
    fireEvent.click(screen.getByTestId('adjust-save-btn'));
    expect(onCommitAdjustSelection).toHaveBeenCalledWith(
      'It is a truth universally acknowledged, that a single man in possession of a good fortune.'
    );
  });

  it('drags Start and End crop handles across multi-row coordinates, steps rows via keyboard, and snaps + Paragraph', () => {
    const initialAnnotation: Annotation = {
      id: 'ann-drag-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'universally',
      color: 'mint',
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-01T10:00:00Z',
    };
    const row1 = 'It is a truth universally ';
    const row2 = 'acknowledged by everyone here.\n\nSecond paragraph begins right here.';
    const chapterText = `${row1}${row2}`;
    const originalRectFn = Range.prototype.getBoundingClientRect;

    Range.prototype.getBoundingClientRect = vi.fn(function (this: Range) {
      const containerText = this.startContainer.textContent || '';
      const rawIdx = chapterText.indexOf(containerText);
      const globalOffset = (rawIdx >= 0 ? rawIdx : 0) + this.startOffset;
      const isRow2 = globalOffset >= row1.length;
      const col = isRow2 ? globalOffset - row1.length : globalOffset;
      const left = 20 + col * 8;
      const top = isRow2 ? 56 : 20;
      return {
        top,
        bottom: top + 20,
        left,
        right: left + 7,
        width: 7,
        height: 20,
        x: left,
        y: top,
        toJSON: () => ({}),
      } as DOMRect;
    });

    try {
      const onCommitAdjustSelection = vi.fn();
      render(
        <ReaderSurface
          {...defaultProps}
          currentPageText={chapterText}
          chapter={{ ...sampleChapter, content: chapterText }}
          annotations={[initialAnnotation]}
          adjustingAnnotation={initialAnnotation}
          onCommitAdjustSelection={onCommitAdjustSelection}
          onCancelAdjustSelection={vi.fn()}
        />
      );

      // Drag End handle vertically onto row 2 (`acknowledged`) and horizontally to word boundary
      const endHandle = screen.getByTestId('highlight-adjust-handle-end');
      const targetCol = row2.indexOf('acknowledged') + 4;
      fireEvent.pointerDown(endHandle);
      act(() => {
        window.dispatchEvent(
          new MouseEvent('mousemove', { clientX: 20 + targetCol * 8, clientY: 64 })
        );
        window.dispatchEvent(new MouseEvent('mouseup'));
      });
      expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
        'universally acknowledged'
      );

      // Drag Start handle backward via touchmove to `truth`
      const startHandle = screen.getByTestId('highlight-adjust-handle-start');
      const truthOffset = row1.indexOf('truth');
      fireEvent.touchStart(startHandle);
      act(() => {
        const touchInit = {
          touches: [{ clientX: 20 + truthOffset * 8, clientY: 28 }],
        } as unknown as TouchEventInit;
        window.dispatchEvent(new TouchEvent('touchmove', touchInit));
        window.dispatchEvent(new TouchEvent('touchend'));
      });
      expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
        'truth universally acknowledged'
      );

      // Keyboard vertical row step on End handle moves between rows cleanly
      fireEvent.keyDown(endHandle, { key: 'ArrowUp' });
      expect(screen.getByTestId('user-annotation-highlight').textContent?.length).toBeGreaterThanOrEqual(2);

      // + Paragraph snaps full enclosing paragraph cleanly
      fireEvent.click(screen.getByTestId('adjust-expand-paragraph-btn'));
      expect(screen.getByTestId('user-annotation-highlight')).toHaveTextContent(
        'It is a truth universally acknowledged by everyone here.'
      );
      fireEvent.click(screen.getByTestId('adjust-save-btn'));
      expect(onCommitAdjustSelection).toHaveBeenCalledWith(
        'It is a truth universally acknowledged by everyone here.'
      );
    } finally {
      Range.prototype.getBoundingClientRect = originalRectFn;
    }
  });

  it('keeps expanded + Paragraph preview highlighted even when an earlier highlight begins at the paragraph start, and expands across paragraphs on repeat click', () => {
    const earlierStartAnn: Annotation = {
      id: 'ann-para-start',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'First phrase',
      color: 'yellow',
      createdAt: '2026-01-01T09:00:00Z',
      updatedAt: '2026-01-01T09:00:00Z',
    };
    const editedAnn: Annotation = {
      id: 'ann-para-later',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'later target',
      color: 'sky',
      createdAt: '2026-01-01T10:00:00Z',
      updatedAt: '2026-01-01T10:00:00Z',
    };
    const chapterText =
      'First phrase leads into a later target inside paragraph one.\n\nSecond paragraph follows here.';

    render(
      <ReaderSurface
        {...defaultProps}
        currentPageText={chapterText}
        chapter={{ ...sampleChapter, content: chapterText }}
        annotations={[earlierStartAnn, editedAnn]}
        adjustingAnnotation={editedAnn}
        onCommitAdjustSelection={vi.fn()}
        onCancelAdjustSelection={vi.fn()}
      />
    );

    // Clicking + Paragraph spans full paragraph 1 and highlights editedAnn (not swallowed by earlierStartAnn)
    fireEvent.click(screen.getByTestId('adjust-expand-paragraph-btn'));
    const marksAfterOne = screen.getAllByTestId('user-annotation-highlight');
    const activeMarkOne = marksAfterOne.find(
      (el) => el.getAttribute('data-annotation-id') === editedAnn.id
    );
    expect(activeMarkOne).toBeDefined();
    expect(activeMarkOne).toHaveTextContent(
      'First phrase leads into a later target inside paragraph one.'
    );

    // Clicking + Paragraph again appends paragraph 2 seamlessly
    fireEvent.click(screen.getByTestId('adjust-expand-paragraph-btn'));
    const activeMarkTwo = screen
      .getAllByTestId('user-annotation-highlight')
      .find((el) => el.getAttribute('data-annotation-id') === editedAnn.id);
    expect(activeMarkTwo).toHaveTextContent(
      'First phrase leads into a later target inside paragraph one. Second paragraph follows here.'
    );
  });

  it('renders bidirectional diagonal paper-curl overlays, keeps <article> untransformed across 3d turns, preserves bookmark placement parity, and respects reduced-motion override', () => {
    vi.useFakeTimers();
    const origCreateRange = document.createRange;
    try {
      const chapterTwo = {
        id: 2,
        title: 'Chapter 2: The Carpet-Bag',
        displayTitle: 'Chapter 2: The Carpet-Bag',
        content: 'Second chapter body text...',
        startPageNumber: 4,
        pageCount: 2,
      };
      const bookmarkedPageText =
        'Opening lead lines. Preserved bookmark target row on page one. Closing words.';

      document.createRange = () => {
        let startOffset = 0;
        return {
          setStart: (_node: Node, offset: number) => {
            startOffset = offset;
          },
          setEnd: () => {},
          getBoundingClientRect: () => {
            const rowIdx = startOffset >= 20 ? 4 : 1;
            const top = rowIdx * 40 + 20;
            return {
              top,
              bottom: top + 20,
              left: 0,
              right: 100,
              width: 10,
              height: 20,
              x: 0,
              y: top,
              toJSON: () => ({}),
            } as DOMRect;
          },
        } as unknown as Range;
      };

      const onBookmarkRowChange = vi.fn();
      const { rerender } = render(
        <ReaderSurface
          {...defaultProps}
          pageTransition="3d"
          fontSize={20}
          lineHeight={2}
          chapterPage={1}
          currentPageText={bookmarkedPageText}
          bookmarkRow={4}
          bookmarkText="Preserved bookmark target row on page one."
          onBookmarkRowChange={onBookmarkRowChange}
          pageTurnDirection={1}
          pageTurnCount={0}
        />
      );

      const mainEl = screen.getByRole('main');
      mainEl.scrollTo = vi.fn();
      Object.defineProperty(mainEl, 'clientHeight', { value: 400, configurable: true });
      Object.defineProperty(mainEl, 'scrollTop', { value: 0, configurable: true });

      const articleInitial = screen.getByRole('article');
      expect(articleInitial).toHaveAttribute('data-page-transition', '3d');
      expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

      // Forward curl (+1) renders outgoing diagonal peel leaf while leaving live <article> completely untransformed
      rerender(
        <ReaderSurface
          {...defaultProps}
          pageTransition="3d"
          fontSize={20}
          lineHeight={2}
          chapterPage={2}
          currentPageText="Second page prose..."
          bookmarkRow={0}
          onBookmarkRowChange={onBookmarkRowChange}
          pageTurnDirection={1}
          pageTurnCount={1}
        />
      );
      const forwardLeaf = screen.getByTestId('reader-3d-flip-leaf');
      expect(forwardLeaf).toHaveAttribute('data-flip-direction', 'forward');
      expect(forwardLeaf).toHaveAttribute('data-curl-mode', 'diagonal-peel');
      const forwardArticle = screen.getByRole('article');
      expect(forwardArticle).not.toHaveClass('reader-flip-under-reveal');
      expect(forwardArticle.style.transform).toBe('');

      act(() => {
        vi.advanceTimersByTime(550);
      });
      expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

      // Backward curl (-1) onto a bookmarked page renders outgoing peel overlay while keeping <article> and bookmark row accurate
      onBookmarkRowChange.mockClear();
      rerender(
        <ReaderSurface
          {...defaultProps}
          pageTransition="3d"
          fontSize={20}
          lineHeight={2}
          chapterPage={1}
          currentPageText={bookmarkedPageText}
          bookmarkRow={4}
          bookmarkText="Preserved bookmark target row on page one."
          onBookmarkRowChange={onBookmarkRowChange}
          pageTurnDirection={-1}
          pageTurnCount={2}
        />
      );
      const backwardOverlay = screen.getByTestId('reader-3d-flip-underlay');
      expect(backwardOverlay).toHaveAttribute('data-flip-direction', 'backward');
      expect(backwardOverlay).toHaveAttribute('data-curl-mode', 'diagonal-peel');
      const articleBackward = screen.getByRole('article');
      expect(articleBackward).not.toHaveClass('reader-flip-leaf-backward');
      expect(articleBackward.style.transform).toBe('');
      expect(screen.getByTestId('reader-page-bookmark')).toHaveAttribute('data-bookmark-row', '4');
      expect(onBookmarkRowChange).not.toHaveBeenCalled();

      // Starting bookmark drag mid-curl immediately cancels active curl overlay
      fireEvent.mouseDown(screen.getByTestId('reader-page-bookmark'));
      expect(screen.queryByTestId('reader-3d-flip-underlay')).not.toBeInTheDocument();
      fireEvent.mouseUp(window);

      // Fade mode applies .animate-page-turn without curl overlays
      rerender(
        <ReaderSurface
          {...defaultProps}
          pageTransition="fade"
          chapterPage={2}
          currentPageText="Second page prose..."
          pageTurnDirection={1}
          pageTurnCount={3}
        />
      );
      expect(screen.getByRole('article')).toHaveAttribute('data-page-transition', 'fade');
      expect(screen.getByRole('article')).toHaveClass('animate-page-turn');

      // Scroll mode downgrades '3d' cleanly to fade without curl overlay
      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          pageTransition="3d"
          activeChapterIndex={1}
          chapter={chapterTwo}
          pageTurnDirection={1}
          pageTurnCount={4}
        />
      );
      expect(screen.getByRole('article')).toHaveAttribute('data-page-transition', 'fade');
      expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

      // Off mode renders instantaneously with zero motion classes
      rerender(
        <ReaderSurface
          {...defaultProps}
          pageTransition="off"
          chapterPage={1}
          pageTurnCount={5}
        />
      );
      expect(screen.getByRole('article')).toHaveAttribute('data-page-transition', 'off');
      expect(screen.getByRole('article')).not.toHaveClass('animate-page-turn');

      // OS prefers-reduced-motion: reduce overrides '3d' cleanly to 'off'
      const originalMatchMedia = window.matchMedia;
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
      rerender(
        <ReaderSurface
          {...defaultProps}
          pageTransition="3d"
          chapterPage={2}
          currentPageText="Reduced motion page"
          pageTurnDirection={1}
          pageTurnCount={6}
        />
      );
      expect(screen.getByRole('article')).toHaveAttribute('data-page-transition', 'off');
      expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    } finally {
      document.createRange = origCreateRange;
      vi.useRealTimers();
    }
  });

  it('tracks live finger-scrubbed forward/backward curls using prevPagePreview/nextPagePreview, commits once without double-flipping, and cancels cleanly on snap-back or touchcancel', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T12:00:00.000Z'));

    const pageOneText = 'Page 1 opening prose with bookmark target.';
    const pageTwoText = 'Page 2 follow-up prose under the curl.';
    const pageThreeText = 'Page 3 upcoming prose.';
    const onNextPage = vi.fn();
    const onPreviousPage = vi.fn();

    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        prevPagePreview={null}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 2,
          chapter: sampleChapter,
          text: pageTwoText,
        }}
        bookmarkRow={3}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
        pageTurnDirection={1}
        pageTurnCount={0}
      />
    );

    const mainEl = screen.getByRole('main');
    Object.defineProperty(mainEl, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 800, right: 400, bottom: 800 }),
    });

    // 1. Short forward pull + snap-back cancel (< 0.35 progress, slow release): previews Page 2, leaves <article> at Page 1 with zero page turn
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 320, clientY: 600 }],
    });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    fireEvent.touchMove(mainEl, {
      touches: [{ clientX: 280, clientY: 590 }],
    });

    const scrubLeaf = screen.getByTestId('reader-3d-flip-leaf');
    expect(scrubLeaf).toHaveAttribute('data-curl-mode', 'diagonal-peel-scrub');
    expect(scrubLeaf).toHaveAttribute('data-flip-direction', 'forward');
    expect(screen.getByTestId('reader-curl-underlay')).toHaveTextContent(pageTwoText);
    expect(screen.getByRole('article')).toHaveTextContent(pageOneText);
    expect(screen.getByRole('article').style.transform).toBe('');
    expect(screen.getByTestId('reader-page-bookmark')).toHaveAttribute('data-bookmark-row', '3');
    expect(onNextPage).not.toHaveBeenCalled();

    // Release gently -> cancels back cleanly with 0 page turns
    act(() => {
      vi.advanceTimersByTime(250);
    });
    fireEvent.touchEnd(mainEl, {
      changedTouches: [{ clientX: 278, clientY: 590 }],
    });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(onNextPage).not.toHaveBeenCalled();
    expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

    // 2. Full forward scrub past commit threshold -> commits Page 2 once and suppresses duplicate triggered curl
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 340, clientY: 200 }],
    });
    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.touchMove(mainEl, {
      touches: [{ clientX: 180, clientY: 160 }],
    });
    expect(screen.getByTestId('reader-3d-flip-leaf')).toHaveAttribute(
      'data-curl-mode',
      'diagonal-peel-scrub'
    );
    fireEvent.touchEnd(mainEl, {
      changedTouches: [{ clientX: 160, clientY: 160 }],
    });

    // Finish settle animation
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(onNextPage).toHaveBeenCalledTimes(1);

    // Simulated parent state advance to Page 2 clears committed scrub overlay without launching a second flip
    rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        prevPagePreview={{
          chapterIndex: 0,
          chapterPage: 1,
          chapter: sampleChapter,
          text: pageOneText,
        }}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 3,
          chapter: sampleChapter,
          text: pageThreeText,
        }}
        onNextPage={onNextPage}
        onPreviousPage={onPreviousPage}
        pageTurnDirection={1}
        pageTurnCount={1}
      />
    );
    expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

    // 3. Backward rightward drag from Page 2 renders incoming-unfurl overlay of Page 1, then cancels cleanly on touchCancel
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 60, clientY: 360 }],
    });
    act(() => {
      vi.advanceTimersByTime(60);
    });
    fireEvent.touchMove(mainEl, {
      touches: [{ clientX: 190, clientY: 360 }],
    });
    const backwardScrub = screen.getByTestId('reader-3d-flip-underlay');
    expect(backwardScrub).toHaveAttribute('data-curl-mode', 'diagonal-peel-scrub');
    expect(backwardScrub).toHaveAttribute('data-curl-behavior', 'incoming-unfurl');
    expect(backwardScrub).toHaveTextContent(pageOneText);
    expect(screen.getByRole('article')).toHaveTextContent(pageTwoText);

    fireEvent.touchCancel(mainEl);
    expect(screen.queryByTestId('reader-3d-flip-underlay')).not.toBeInTheDocument();
    expect(onPreviousPage).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it('renders personal, Fellow, and speech highlights inside triggered and interactive N+1 curl overlays without duplicating live DOM IDs and suppresses post-swipe mark clicks', () => {
    vi.useFakeTimers();
    const onSelectAnnotation = vi.fn();
    const onNextPage = vi.fn();
    const pageOneText = 'Call me Ishmael. Some years ago in Nantucket.';
    const pageTwoText = 'There now is your insular city of the Manhattoes.';
    const ownAnn = {
      id: 'ann-p1',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Call me Ishmael.',
      color: 'yellow' as const,
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
    };
    const nextFellowAnn = {
      id: 'fellow-p2',
      bookId: 1,
      chapterIndex: 0,
      chapterPage: 2,
      selectedText: 'insular city',
      color: 'amber' as const,
      note: 'Fellow note on Page 2',
      createdAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
      fellowDisplayName: 'Plato',
    };

    const { unmount } = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        prevPagePreview={null}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 2,
          chapter: sampleChapter,
          text: pageTwoText,
        }}
        annotations={[ownAnn]}
        nextPageAnnotations={[nextFellowAnn]}
        highlightedSentence="Some years ago"
        onSelectAnnotation={onSelectAnnotation}
        onNextPage={onNextPage}
        pageTurnDirection={1}
        pageTurnCount={0}
      />
    );

    const mainEl = screen.getByRole('main');
    Object.defineProperty(mainEl, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 800, right: 400, bottom: 800 }),
    });

    // Live mark click works normally
    const liveMark = screen.getByTestId('user-annotation-highlight');
    fireEvent.click(liveMark);
    expect(onSelectAnnotation).toHaveBeenCalledTimes(1);
    onSelectAnnotation.mockClear();

    // Starting a horizontal drag directly on <mark> initiates interactive curl and renders N+1 Fellow preview highlights in underlay
    fireEvent.touchStart(liveMark, {
      touches: [{ clientX: 300, clientY: 500 }],
    });
    act(() => {
      vi.advanceTimersByTime(40);
    });
    fireEvent.touchMove(mainEl, {
      touches: [{ clientX: 200, clientY: 500 }],
    });

    const leaf = screen.getByTestId('reader-3d-flip-leaf');
    const underlay = screen.getByTestId('reader-curl-underlay');
    expect(leaf.querySelector('[data-testid="curl-user-annotation-highlight"]')).toHaveTextContent(
      'Call me Ishmael.'
    );
    expect(leaf.querySelector('[data-testid="curl-speech-highlight"]')).toHaveTextContent(
      'Some years ago'
    );
    expect(
      underlay.querySelector('[data-testid="curl-fellow-annotation-highlight"]')
    ).toHaveTextContent('insular city');
    expect(
      underlay.querySelector('[data-testid="curl-fellow-highlight-badge"]')
    ).toHaveTextContent('Plato');
    // Overlay preview marks must not duplicate live getByTestId('user-annotation-highlight') or data-annotation-id
    expect(screen.getAllByTestId('user-annotation-highlight')).toHaveLength(1);
    expect(leaf.querySelector('[data-annotation-id]')).toBeNull();

    // Lifting finger after drag commits flip cleanly while suppressing synthetic click popover on <mark>
    fireEvent.touchEnd(mainEl, {
      changedTouches: [{ clientX: 130, clientY: 500 }],
    });
    fireEvent.click(liveMark);
    expect(onSelectAnnotation).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(onNextPage).toHaveBeenCalledTimes(1);
    unmount();

    // Triggered flip (e.g. button/keyboard Next) also renders snapshotted outgoing highlights in outgoing peel
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        annotations={[ownAnn]}
        highlightedSentence="Some years ago"
        onSelectAnnotation={onSelectAnnotation}
        onNextPage={onNextPage}
        pageTurnDirection={1}
        pageTurnCount={0}
      />
    );

    rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        annotations={[nextFellowAnn]}
        onSelectAnnotation={onSelectAnnotation}
        onNextPage={onNextPage}
        pageTurnDirection={1}
        pageTurnCount={1}
      />
    );

    const triggeredLeaf = screen.getByTestId('reader-3d-flip-leaf');
    expect(
      triggeredLeaf.querySelector('[data-testid="curl-user-annotation-highlight"]')
    ).toHaveTextContent('Call me Ishmael.');
    expect(triggeredLeaf.querySelector('[data-testid="curl-speech-highlight"]')).toHaveTextContent(
      'Some years ago'
    );
    expect(screen.getByTestId('fellow-annotation-highlight')).toHaveTextContent('insular city');

    vi.useRealTimers();
  });

  it('aligns incoming-unfurl backward curl vertical offset to prevPageBookmarkRow and avoids duplicate page-entry bookmark scroll jumps', () => {
    const pageOneText = 'Line one.\nLine two.\nBookmarked target passage.\nLine four.';
    const pageTwoText = 'Next page prose.';

    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        prevPagePreview={{
          chapterIndex: 0,
          chapterPage: 1,
          chapter: sampleChapter,
          text: pageOneText,
        }}
        prevPageBookmarkRow={12}
        nextPagePreview={null}
      />
    );

    const mainEl = screen.getByRole('main');
    const scrollToSpy = vi.fn();
    mainEl.scrollTo = scrollToSpy;
    Object.defineProperty(mainEl, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(mainEl, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 400, right: 400, bottom: 400 }),
    });

    // 1. Backward interactive scrub onto bookmarked page N-1 applies non-zero estimated bookmark scroll offset
    fireEvent.touchStart(mainEl, {
      touches: [{ clientX: 60, clientY: 200 }],
    });
    fireEvent.touchMove(mainEl, {
      touches: [{ clientX: 190, clientY: 200 }],
    });

    const curlBookmark = screen.getByTestId('reader-curl-sheet-bookmark');
    expect(curlBookmark).toBeInTheDocument();
    const offsetWrapper = curlBookmark.nextElementSibling as HTMLElement;
    // (12 + 0.5) * (18 * 1.75) + 144 - 400/2 = 393.75 + 144 - 200 = 338
    expect(offsetWrapper.style.transform).toBe('translateY(-338px)');

    fireEvent.touchCancel(mainEl);

    // 2. Switching to a new page with bookmarkRow > 0 centers once and resets to top cleanly on unbookmarked pages
    scrollToSpy.mockClear();
    rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        bookmarkRow={12}
      />
    );
    expect(scrollToSpy).toHaveBeenCalledTimes(1);

    scrollToSpy.mockClear();
    rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        bookmarkRow={0}
      />
    );
    expect(scrollToSpy).toHaveBeenCalledTimes(1);
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('auto-scrolls out-of-band speech highlights cleanly, skips when already visible or flipping 3D, registers viewport metrics getter, and isolates 3D underlay speech', () => {
    const originalMatchMedia = window.matchMedia;
    let reducedMotion = false;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    let currentMarkRect = {
      top: 200,
      bottom: 224,
      left: 20,
      right: 300,
      width: 280,
      height: 24,
      x: 20,
      y: 200,
      toJSON: () => ({}),
    };
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.getAttribute?.('data-testid') === 'speech-highlight') {
        return currentMarkRect as DOMRect;
      }
      if (this.getAttribute?.('role') === 'main') {
        return {
          top: 0,
          bottom: 700,
          left: 0,
          right: 600,
          width: 600,
          height: 700,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      }
      return originalGetBoundingClientRect.call(this);
    };

    const registerGetter = vi.fn();
    try {
      const { rerender, unmount } = render(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          pageTransition="fade"
          isSpeechOpen={true}
          highlightedSentence="Second sentence."
          chapter={{
            ...sampleChapter,
            content: 'First sentence. Second sentence. Third sentence.',
          }}
          onRegisterViewportMetricsGetter={registerGetter}
        />
      );

      // Viewport metrics getter registered on mount
      expect(registerGetter).toHaveBeenCalledWith(expect.any(Function));
      const getter = registerGetter.mock.calls.at(-1)?.[0] as () => {
        visibleStartOffset: number;
        maxBookmarkRows: number;
      };
      expect(getter()).toEqual(
        expect.objectContaining({
          visibleStartOffset: expect.any(Number),
          maxBookmarkRows: expect.any(Number),
        })
      );

      const mainEl = screen.getByRole('main');
      const scrollToSpy = vi.fn();
      mainEl.scrollTo = scrollToSpy;
      Object.defineProperty(mainEl, 'clientHeight', { value: 700, configurable: true });
      Object.defineProperty(mainEl, 'scrollHeight', { value: 2000, configurable: true });
      Object.defineProperty(mainEl, 'scrollTop', { value: 120, configurable: true });

      // 1. Inside safe reading band [88, 520] -> does not scroll
      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          pageTransition="fade"
          isSpeechOpen={true}
          highlightedSentence="Third sentence."
          chapter={{
            ...sampleChapter,
            content: 'First sentence. Second sentence. Third sentence.',
          }}
          onRegisterViewportMetricsGetter={registerGetter}
        />
      );
      expect(scrollToSpy).not.toHaveBeenCalled();

      // 2. Below safeBottom (> 520) -> smoothly scrolls into safe reading band
      currentMarkRect = {
        top: 640,
        bottom: 668,
        left: 20,
        right: 300,
        width: 280,
        height: 28,
        x: 20,
        y: 640,
        toJSON: () => ({}),
      };

      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          pageTransition="fade"
          isSpeechOpen={true}
          highlightedSentence="First sentence."
          highlightedSentenceOffsetRatio={0.01}
          chapter={{
            ...sampleChapter,
            content: 'First sentence. Second sentence. Third sentence.',
          }}
          onRegisterViewportMetricsGetter={registerGetter}
        />
      );
      expect(scrollToSpy).toHaveBeenCalledWith({
        top: expect.any(Number),
        behavior: 'smooth',
      });

      // 3. Interactive 3D curl keeps underlay free of outgoing speech highlights
      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="paginated"
          pageTransition="3d"
          chapterPage={1}
          currentPageText="Short line. Page one prose."
          nextPagePreview={{
            chapterIndex: 0,
            chapterPage: 2,
            chapter: sampleChapter,
            text: 'Short line. Page two prose.',
          }}
          isSpeechOpen={true}
          highlightedSentence="Short line."
          onRegisterViewportMetricsGetter={registerGetter}
        />
      );

      const curlMain = screen.getByRole('main');
      fireEvent.touchStart(curlMain, { touches: [{ clientX: 300, clientY: 400 }] });
      fireEvent.touchMove(curlMain, { touches: [{ clientX: 180, clientY: 400 }] });
      const underlay = screen.getByTestId('reader-curl-underlay');
      expect(underlay.querySelector('[data-testid="curl-speech-highlight"]')).toBeNull();
      fireEvent.touchCancel(curlMain);

      // 4. Prefers reduced motion uses instant scroll behavior
      scrollToSpy.mockClear();
      reducedMotion = true;
      currentMarkRect = {
        top: 650,
        bottom: 678,
        left: 20,
        right: 300,
        width: 280,
        height: 28,
        x: 20,
        y: 650,
        toJSON: () => ({}),
      };

      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="scroll"
          pageTransition="fade"
          isSpeechOpen={true}
          highlightedSentence="Second sentence."
          highlightedSentenceOffsetRatio={0.35}
          chapter={{
            ...sampleChapter,
            content: 'First sentence. Second sentence. Third sentence.',
          }}
          onRegisterViewportMetricsGetter={registerGetter}
        />
      );
      expect(scrollToSpy).toHaveBeenCalledWith({
        top: expect.any(Number),
        behavior: 'instant',
      });

      unmount();
      expect(registerGetter).toHaveBeenLastCalledWith(null);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
      window.matchMedia = originalMatchMedia;
    }
  });

  it('does not emit spurious scrollTo jumps when Read Aloud starts centered on a bookmarked sentence', () => {
    const originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.getAttribute?.('data-testid') === 'speech-highlight') {
        return {
          top: 220,
          bottom: 244,
          left: 20,
          right: 300,
          width: 280,
          height: 24,
          x: 20,
          y: 220,
          toJSON: () => ({}),
        } as DOMRect;
      }
      if (this.getAttribute?.('role') === 'main') {
        return {
          top: 0,
          bottom: 700,
          left: 0,
          right: 600,
          width: 600,
          height: 700,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        } as DOMRect;
      }
      return originalGetBoundingClientRect.call(this);
    };

    try {
      const prose = 'Top sentence zero. Second bookmarked sentence. Final third sentence.';
      const { rerender } = render(
        <ReaderSurface
          {...defaultProps}
          readingMode="paginated"
          pageTransition="fade"
          chapterPage={1}
          currentPageText={prose}
          bookmarkRow={12}
          bookmarkText="Second bookmarked sentence."
        />
      );

      const mainEl = screen.getByRole('main');
      const scrollToSpy = vi.fn();
      mainEl.scrollTo = scrollToSpy;
      Object.defineProperty(mainEl, 'clientHeight', { value: 700, configurable: true });
      Object.defineProperty(mainEl, 'scrollHeight', { value: 2000, configurable: true });
      Object.defineProperty(mainEl, 'scrollTop', { value: 320, configurable: true });

      rerender(
        <ReaderSurface
          {...defaultProps}
          readingMode="paginated"
          pageTransition="fade"
          chapterPage={1}
          currentPageText={prose}
          bookmarkRow={12}
          bookmarkText="Second bookmarked sentence."
          isSpeechOpen={true}
          highlightedSentence="Second bookmarked sentence."
        />
      );

      expect(screen.getByTestId('speech-highlight')).toHaveTextContent(
        'Second bookmarked sentence.'
      );
      expect(scrollToSpy).not.toHaveBeenCalled();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('captures departing page bookmarkRow on triggered and interactive outgoing-peel curls instead of flashing destination bookmarks', () => {
    const pageOneText = 'Departing page prose.';
    const pageTwoText = 'Destination page prose.';

    // 1. Triggered forward flip from unbookmarked page (0) onto bookmarked page (12) does not flash destination bookmark
    const firstTurn = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        bookmarkRow={0}
        pageTurnDirection={1}
        pageTurnCount={0}
      />
    );

    firstTurn.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        bookmarkRow={12}
        pageTurnDirection={1}
        pageTurnCount={1}
      />
    );

    expect(screen.getByTestId('reader-3d-flip-leaf')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-curl-sheet-bookmark')).not.toBeInTheDocument();
    firstTurn.unmount();

    // 2. Triggered forward flip from bookmarked page (12) onto unbookmarked page (0) retains departing bookmark badge
    const secondTurn = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        bookmarkRow={12}
        pageTurnDirection={1}
        pageTurnCount={0}
      />
    );

    secondTurn.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText={pageTwoText}
        bookmarkRow={0}
        pageTurnDirection={1}
        pageTurnCount={1}
      />
    );

    expect(screen.getByTestId('reader-3d-flip-leaf')).toBeInTheDocument();
    expect(screen.getByTestId('reader-curl-sheet-bookmark')).toBeInTheDocument();
    secondTurn.unmount();

    // 3. Interactive forward outgoing-peel retains active page bookmarkRow on the peeling sheet
    render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText={pageOneText}
        bookmarkRow={12}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 2,
          chapter: sampleChapter,
          text: pageTwoText,
        }}
      />
    );

    const interactiveMain = screen.getByRole('main');
    Object.defineProperty(interactiveMain, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 600, right: 400, bottom: 600 }),
    });
    fireEvent.touchStart(interactiveMain, { touches: [{ clientX: 340, clientY: 250 }] });
    fireEvent.touchMove(interactiveMain, { touches: [{ clientX: 200, clientY: 250 }] });
    expect(screen.getByTestId('reader-curl-sheet-bookmark')).toBeInTheDocument();
    fireEvent.touchCancel(interactiveMain);
  });

  it('cleans up nested annotation highlight clearTimer on unmount, skips prevSnapshot cascades in non-3D mode, and purges pageScrollTopCache on typography change', () => {
    // 1. Nested clearTimer from targetAnnotationId is cleared on unmount
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();

    try {
      const sampleAnnotation: Annotation = {
        id: 'ann-timer-1',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Call me Ishmael.',
        color: 'yellow',
        createdAt: '2026-12-09T00:00:00.000Z',
        updatedAt: '2026-12-09T00:00:00.000Z',
      };

      const { unmount } = render(
        <ReaderSurface
          {...defaultProps}
          annotations={[sampleAnnotation]}
          targetAnnotationId="ann-timer-1"
        />
      );

      act(() => {
        vi.advanceTimersByTime(160);
      });

      const clearsBeforeUnmount = clearTimeoutSpy.mock.calls.length;
      unmount();
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearsBeforeUnmount);
      act(() => {
        vi.advanceTimersByTime(2000);
      });
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
      clearTimeoutSpy.mockRestore();
      vi.useRealTimers();
    }

    // 2. Non-3D TTS sentence ticks skip prevSnapshot double-render cascades
    const onRender = vi.fn();
    const fadeRender = render(
      <React.Profiler id="reader-fade" onRender={onRender}>
        <ReaderSurface
          {...defaultProps}
          pageTransition="fade"
          highlightedSentence="Call me Ishmael."
        />
      </React.Profiler>
    );
    onRender.mockClear();

    fadeRender.rerender(
      <React.Profiler id="reader-fade" onRender={onRender}>
        <ReaderSurface
          {...defaultProps}
          pageTransition="fade"
          highlightedSentence="Some years ago..."
        />
      </React.Profiler>
    );
    expect(onRender).toHaveBeenCalledTimes(1);
    fadeRender.unmount();

    // 3. Layout/fontSize change clears pageScrollTopCache so returning does not restore stale pixel scrollTop
    const scrollContainer = render(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText="Page 1 content."
        fontSize={18}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 2,
          chapter: sampleChapter,
          text: 'Page 2 content.',
        }}
      />
    );
    const mainEl = screen.getByRole('main');
    const scrollToSpy = vi.fn();
    mainEl.scrollTo = scrollToSpy;
    Object.defineProperty(mainEl, 'getBoundingClientRect', {
      value: () => ({ top: 0, left: 0, width: 400, height: 600, right: 400, bottom: 600 }),
    });
    Object.defineProperty(mainEl, 'scrollTop', { value: 240, configurable: true });

    // Start an interactive curl on page 1 so handleInteractiveCurlStart caches scrollTop=240 for 0:1
    fireEvent.touchStart(mainEl, { touches: [{ clientX: 340, clientY: 250 }] });
    fireEvent.touchMove(mainEl, { touches: [{ clientX: 200, clientY: 250 }] });
    fireEvent.touchCancel(mainEl);

    // Navigate 1 -> 2, then back 2 -> 1 under same fontSize=18 -> restores cached scrollTop 240
    scrollContainer.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText="Page 2 content."
        pageTurnDirection={1}
        pageTurnCount={1}
        fontSize={18}
      />
    );

    scrollToSpy.mockClear();
    Object.defineProperty(mainEl, 'scrollTop', { value: 0, configurable: true });
    scrollContainer.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText="Page 1 content."
        pageTurnDirection={-1}
        pageTurnCount={2}
        fontSize={18}
        nextPagePreview={{
          chapterIndex: 0,
          chapterPage: 2,
          chapter: sampleChapter,
          text: 'Page 2 content.',
        }}
      />
    );
    expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 240 }));

    // Re-cache scrollTop=240 on page 1, mutate fontSize -> 24 on page 2 (clears cache), return to page 1 -> resets to top: 0
    Object.defineProperty(mainEl, 'scrollTop', { value: 240, configurable: true });
    fireEvent.touchStart(mainEl, { touches: [{ clientX: 340, clientY: 250 }] });
    fireEvent.touchMove(mainEl, { touches: [{ clientX: 200, clientY: 250 }] });
    fireEvent.touchCancel(mainEl);

    scrollContainer.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={2}
        currentPageText="Page 2 content."
        pageTurnDirection={1}
        pageTurnCount={3}
        fontSize={18}
      />
    );
    scrollContainer.rerender(
      <ReaderSurface
        {...defaultProps}
        pageTransition="3d"
        chapterPage={1}
        currentPageText="Page 1 content."
        pageTurnDirection={-1}
        pageTurnCount={4}
        fontSize={24}
      />
    );
    expect(scrollToSpy).toHaveBeenLastCalledWith(expect.objectContaining({ top: 0 }));
    scrollContainer.unmount();
  });

  it('renders collapsible About This Edition panel outside overlayContainerRef with author, genre/collection, translation hreflang, and related links', () => {
    render(
      <ReaderSurface
        {...defaultProps}
        primaryAuthorHub={{ slug: 'jane-austen', name: 'Jane Austen' }}
        primaryGenreHub={{ slug: 'romance', label: 'Romance' }}
        collectionLinks={[{ slug: 'best-books-ever-listings', label: 'Best Books Ever' }]}
        ssrTranslations={[
          { bookId: 1342, title: 'Pride and Prejudice', languageCode: 'en', isOriginal: true },
          { bookId: 41001, title: 'Orgueil et Préjugés', languageCode: 'fr', isOriginal: false },
        ]}
        relatedBooks={[{ id: 161, title: 'Sense and Sensibility', author: 'Jane Austen' }]}
      />
    );

    const panel = screen.getByTestId('about-edition-panel') as HTMLDetailsElement;
    expect(panel.tagName).toBe('DETAILS');
    expect(panel.open).toBe(false);
    expect(screen.getByTestId('reader-content-body').contains(panel)).toBe(false);
    expect(screen.getByRole('link', { name: /All free books by Jane Austen/i })).toHaveAttribute(
      'href',
      '/authors/jane-austen'
    );
    expect(screen.getByRole('link', { name: 'Romance' })).toHaveAttribute('href', '/genres/romance');
    expect(screen.getByRole('link', { name: 'Best Books Ever' })).toHaveAttribute(
      'href',
      '/collections/best-books-ever-listings'
    );
    const frLink = screen.getByRole('link', { name: /FR — Orgueil et Préjugés/i });
    expect(frLink).toHaveAttribute('href', '/read/41001');
    expect(frLink).toHaveAttribute('hreflang', 'fr');
    expect(screen.getByRole('link', { name: 'Sense and Sensibility' })).toHaveAttribute(
      'href',
      '/read/161'
    );
  });

  it('resets scrollTop to 0 when switching chapters in continuous scroll mode', () => {
    const scrollToSpy = vi.fn();
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        readingMode="scroll"
        activeChapterIndex={0}
        chapter={{
          id: 0,
          title: 'Chapter 1',
          displayTitle: 'Chapter 1',
          content: 'Long chapter one text.',
          pages: ['Long chapter one text.'],
          startPageNumber: 1,
          pageCount: 1,
        }}
      />
    );
    const mainEl = screen.getByRole('main');
    mainEl.scrollTo = scrollToSpy;

    rerender(
      <ReaderSurface
        {...defaultProps}
        readingMode="scroll"
        activeChapterIndex={1}
        chapter={{
          id: 1,
          title: 'Chapter 2',
          displayTitle: 'Chapter 2',
          content: 'Chapter two text.',
          pages: ['Chapter two text.'],
          startPageNumber: 2,
          pageCount: 1,
        }}
      />
    );
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('renders dual-page open-book spread with sibling leaf containers, spine gutter, 3d->fade coercion, and end-of-section ornament', () => {
    const { rerender } = render(
      <ReaderSurface
        {...defaultProps}
        readingMode="paginated"
        pageTransition="3d"
        isSpreadActive={true}
        chapterPage={1}
        rightChapterPage={2}
        leftGlobalPage={1}
        rightGlobalPage={2}
        currentPageText="Left leaf prose."
        rightPageText="Right leaf prose."
      />
    );

    const article = screen.getByRole('article');
    expect(article).toHaveAttribute('data-page-transition', 'fade');
    expect(screen.getByTestId('reader-spread-container')).toBeInTheDocument();
    expect(screen.getByTestId('reader-spread-gutter')).toBeInTheDocument();
    expect(screen.getByTestId('reader-spread-left-page')).toHaveAttribute('data-chapter-page', '1');
    expect(screen.getByTestId('reader-spread-right-page')).toHaveAttribute('data-chapter-page', '2');
    expect(screen.getByTestId('reader-content-body')).toHaveTextContent('Left leaf prose.');
    expect(screen.getByTestId('reader-content-body-right')).toHaveTextContent('Right leaf prose.');
    expect(screen.getByText('p. 1')).toBeInTheDocument();
    expect(screen.getByText('p. 2')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-3d-flip-leaf')).not.toBeInTheDocument();

    // Odd trailing chapter page displays blank verso ornament
    rerender(
      <ReaderSurface
        {...defaultProps}
        readingMode="paginated"
        pageTransition="3d"
        isSpreadActive={true}
        activeChapterIndex={4}
        totalChapters={5}
        chapterPage={3}
        rightChapterPage={null}
        leftGlobalPage={11}
        rightGlobalPage={null}
        currentPageText="Final page prose."
        rightPageText=""
      />
    );
    expect(screen.getByTestId('reader-spread-end-ornament')).toHaveTextContent('End of Volume');
  });

  it('handles searchScrollTarget fallback scrolling and EPUB #fragment anchor jumps in scroll and spread modes', async () => {
    vi.useFakeTimers();
    try {
      const scrollToSpy = vi.fn();
      const scrollIntoViewSpy = vi.fn();
      const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy;

      try {
        const { rerender } = render(
          <ReaderSurface
            {...defaultProps}
            readingMode="scroll"
            activeChapterIndex={0}
            currentPageText="Alpha beta gamma delta epsilon."
            chapter={{
              id: 0,
              title: 'Ch 1',
              displayTitle: 'Ch 1',
              content: 'Alpha beta gamma delta epsilon.',
              pages: ['Alpha beta gamma delta epsilon.'],
              startPageNumber: 1,
              pageCount: 2,
            }}
            searchScrollTarget={{ chapterIndex: 0, page: 2, query: 'missingword', nonce: 1 }}
          />
        );
        const mainEl = screen.getByRole('main');
        Object.defineProperty(mainEl, 'scrollHeight', { value: 1200, configurable: true });
        Object.defineProperty(mainEl, 'clientHeight', { value: 600, configurable: true });
        mainEl.scrollTo = scrollToSpy;

        act(() => {
          vi.advanceTimersByTime(100);
        });
        expect(scrollToSpy).toHaveBeenCalled();

        // Rich EPUB fragment anchor jump inside spread mode
        rerender(
          <ReaderSurface
            {...defaultProps}
            readingMode="paginated"
            isSpreadActive={true}
            contentFormat="epub"
            chapterPage={1}
            rightChapterPage={2}
            leftGlobalPage={1}
            rightGlobalPage={2}
            currentPageText=""
            rightPageText=""
            richPageNodes={[]}
            rightRichPageNodes={[]}
            pendingFragmentTarget={{ chapterIndex: 0, page: 2, targetId: 'sec-2', nonce: 2 }}
          />
        );
        const rightBody = screen.getByTestId('reader-content-body-right');
        const anchor = document.createElement('h2');
        anchor.id = 'epub-sec-2';
        rightBody.appendChild(anchor);

        act(() => {
          vi.advanceTimersByTime(100);
        });
        expect(scrollIntoViewSpy).toHaveBeenCalled();
      } finally {
        HTMLElement.prototype.scrollIntoView = origScrollIntoView;
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('pulses and clears targetAnnotationId highlight ring cleanly on timer completion and unmount', () => {
    vi.useFakeTimers();
    const origScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewSpy = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy;

    try {
      const targetAnn = {
        id: 'ann-pulse-1',
        bookId: 1,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Call me Ishmael.',
        color: 'yellow' as const,
        createdAt: '2026-10-15T10:00:00Z',
        updatedAt: '2026-10-15T10:00:00Z',
      };
      const { unmount } = render(
        <ReaderSurface
          {...defaultProps}
          annotations={[targetAnn]}
          targetAnnotationId="ann-pulse-1"
        />
      );
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(scrollIntoViewSpy).toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(2600);
      });
      unmount();
    } finally {
      HTMLElement.prototype.scrollIntoView = origScrollIntoView;
      vi.useRealTimers();
    }
  });
});
