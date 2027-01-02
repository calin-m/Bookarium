import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ReaderHeader } from './ReaderHeader';
import { useReaderStore } from '@/stores/useReaderStore';

describe('ReaderHeader', () => {
  beforeEach(() => {
    useReaderStore.getState().setMobileTrayOpen(false);
  });

  const defaultProps = {
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    bookId: 1342,
    progress: 45,
    onBack: vi.fn(),
    isTocOpen: false,
    onToggleToc: vi.fn(),
    isControlsOpen: false,
    onToggleControls: vi.fn(),
    totalChapters: 61,
    currentChapterIndex: 5,
    theme: 'sepia' as const,
    onThemeChange: vi.fn(),
  };

  it('renders book title, author, and progress metrics correctly', () => {
    render(<ReaderHeader {...defaultProps} />);

    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pride and Prejudice' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Catalog' })).toHaveAttribute('href', '/');
    expect(screen.getByText('by Jane Austen')).toBeInTheDocument();
    expect(screen.getByText('6/61')).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();
  });

  it('triggers onBack when back button is clicked', () => {
    const onBack = vi.fn();
    render(<ReaderHeader {...defaultProps} onBack={onBack} />);

    fireEvent.click(screen.getByLabelText('Back to Catalog'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('triggers onToggleToc and onToggleControls when respective buttons are clicked', () => {
    const onToggleToc = vi.fn();
    const onToggleControls = vi.fn();

    render(
      <ReaderHeader
        {...defaultProps}
        onToggleToc={onToggleToc}
        onToggleControls={onToggleControls}
      />
    );

    fireEvent.click(screen.getAllByLabelText('Table of Contents')[0]);
    expect(onToggleToc).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getAllByLabelText('Typography & Theme Controls')[0]);
    expect(onToggleControls).toHaveBeenCalledTimes(1);
  });

  it('triggers onToggleSearch when search button is clicked', () => {
    const onToggleSearch = vi.fn();

    render(
      <ReaderHeader
        {...defaultProps}
        isSearchOpen={false}
        onToggleSearch={onToggleSearch}
      />
    );

    const searchBtns = screen.getAllByLabelText('Search in Book');
    expect(searchBtns[0]).toBeInTheDocument();
    fireEvent.click(searchBtns[0]);
    expect(onToggleSearch).toHaveBeenCalledTimes(1);
  });

  it('triggers right-side theme cycling for light, sepia, and dark', () => {
    const onThemeChange = vi.fn();

    const { rerender } = render(
      <ReaderHeader
        {...defaultProps}
        theme="light"
        onThemeChange={onThemeChange}
      />
    );

    // Light -> Sepia
    const themeBtns = screen.getAllByLabelText(/Current theme: light/i);
    fireEvent.click(themeBtns[0]);
    expect(onThemeChange).toHaveBeenCalledWith('sepia');

    // Sepia -> Dark
    rerender(
      <ReaderHeader
        {...defaultProps}
        theme="sepia"
        onThemeChange={onThemeChange}
      />
    );
    fireEvent.click(screen.getAllByLabelText(/Current theme: sepia/i)[0]);
    expect(onThemeChange).toHaveBeenCalledWith('dark');

    // Dark -> Light
    rerender(
      <ReaderHeader
        {...defaultProps}
        theme="dark"
        onThemeChange={onThemeChange}
      />
    );
    fireEvent.click(screen.getAllByLabelText(/Current theme: dark/i)[0]);
    expect(onThemeChange).toHaveBeenCalledWith('light');
  });

  it('opens and closes the Gutenberg Archive volume info modal', () => {
    render(<ReaderHeader {...defaultProps} />);

    // Default: Literary title and author visible
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('by Jane Austen')).toBeInTheDocument();

    const infoBtn = screen.getByLabelText(/View Gutenberg Archive Volume Info/i);
    fireEvent.click(infoBtn);

    // Modal opens with detailed metadata
    expect(screen.getByText('Public Domain Masterwork')).toBeInTheDocument();
    expect(screen.getByText('View on Gutenberg.org')).toBeInTheDocument();

    // Close modal via close button
    const closeBtn = screen.getByLabelText('Close Information Modal');
    fireEvent.click(closeBtn);

    expect(screen.queryByText('Public Domain Masterwork')).not.toBeInTheDocument();
  });

  it('sanitizes and renders extra long titles and multiline strings gracefully', () => {
    const longTitle = 'The German Classics of the Nineteenth and Twentieth Centuries,\r\nMasterpieces of German Literature Translated into English. in Twenty Volumes, Volume 01';
    const longAuthor = 'Kuno Francke\r\nand William Guild Howard';

    render(
      <ReaderHeader
        {...defaultProps}
        title={longTitle}
        author={longAuthor}
        bookId={59828}
      />
    );

    const expectedCleanTitle = 'The German Classics of the Nineteenth and Twentieth Centuries, Masterpieces of German Literature Translated into English. in Twenty Volumes, Volume 01';
    const expectedCleanAuthor = 'by Kuno Francke and William Guild Howard';

    expect(screen.getByText(expectedCleanTitle)).toBeInTheDocument();
    expect(screen.getByText(expectedCleanAuthor)).toBeInTheDocument();
  });

  it('filters out placeholder author strings and falls back to featured fixture', () => {
    render(
      <ReaderHeader
        {...defaultProps}
        author="Classic Masterwork"
        bookId={64317}
      />
    );

    expect(screen.getByText('by F. Scott Fitzgerald')).toBeInTheDocument();
    expect(screen.queryByText('Classic Masterwork')).not.toBeInTheDocument();
  });

  it('renders the dedicated sub-header metadata ribbon with Book ID, Section, and Progress', () => {
    render(<ReaderHeader {...defaultProps} bookId={1342} currentChapterIndex={4} totalChapters={20} progress={50} />);

    // Gutenberg Archive ID badge in sub-header
    expect(screen.getByRole('button', { name: /View Gutenberg Archive Volume Info/i })).toBeInTheDocument();
    expect(screen.getByText('#1342')).toBeInTheDocument();

    // Section indicator
    expect(screen.getByText('5/20')).toBeInTheDocument();

    // Progress indicator
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('renders integrated resume notice ribbon in sub-header and handles restart and dismiss', () => {
    const onRestart = vi.fn();
    const onDismissResume = vi.fn();

    render(
      <ReaderHeader
        {...defaultProps}
        resumeNotice={{ chapterTitle: 'Chapter III', page: 4 }}
        onRestart={onRestart}
        onDismissResume={onDismissResume}
      />
    );

    const notice = screen.getByTestId('resume-notice');
    expect(notice).toBeInTheDocument();
    expect(screen.getByText(/Resumed at Chapter III, Page 4/i)).toBeInTheDocument();

    // Click Restart -> opens confirmation modal and confirms
    const restartBtn = screen.getByRole('button', { name: /^Restart$/i });
    fireEvent.click(restartBtn);
    expect(screen.getByTestId('restart-volume-dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-restart-volume-btn'));
    expect(onRestart).toHaveBeenCalledTimes(1);

    // Click Dismiss
    const dismissBtn = screen.getByLabelText('Dismiss resume notice');
    fireEvent.click(dismissBtn);
    expect(onDismissResume).toHaveBeenCalledTimes(1);
  });

  it('renders language and translation switcher and handles edition selection', () => {
    const mockTranslations = [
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
      {
        bookId: 54321,
        title: 'Orgullo y Prejuicio',
        languageCode: 'es',
        languageLabel: 'Spanish (Español)',
        isCurrent: false,
      },
    ];

    const onToggleTranslations = vi.fn();

    render(
      <ReaderHeader
        {...defaultProps}
        translations={mockTranslations}
        onToggleTranslations={onToggleTranslations}
        isTranslationsOpen={false}
      />
    );

    // Button should be visible with badge
    const langBtn = screen.getAllByLabelText('Language Editions & Translations')[0];
    expect(langBtn).toBeInTheDocument();
    expect(langBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('3')).toBeInTheDocument();

    // Click to trigger toggle
    fireEvent.click(langBtn);
    expect(onToggleTranslations).toHaveBeenCalledTimes(1);
  });

  it('renders language button with current language label for single edition', () => {
    const onToggleTranslations = vi.fn();
    render(
      <ReaderHeader
        {...defaultProps}
        translations={[
          {
            bookId: 1342,
            title: 'Pride and Prejudice',
            languageCode: 'en',
            languageLabel: 'English',
            isCurrent: true,
          },
        ]}
        onToggleTranslations={onToggleTranslations}
      />
    );

    const langBtn = screen.getByTestId('lang-dropdown-button');
    expect(langBtn).toBeInTheDocument();
    expect(langBtn).toHaveTextContent('EN');
    expect(langBtn).toHaveAttribute('title', 'Language Editions (EN)');
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('renders language button with count badge when multiple editions exist and maintains invariant border across themes for zero CLS', () => {
    const onToggleTranslations = vi.fn();
    const editions = [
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
    ];

    const { rerender } = render(
      <ReaderHeader
        {...defaultProps}
        theme="light"
        translations={editions}
        onToggleTranslations={onToggleTranslations}
      />
    );

    const langBtn = screen.getByTestId('lang-dropdown-button');
    expect(langBtn).toBeInTheDocument();
    expect(langBtn).toHaveTextContent('EN');
    const badgeLight = screen.getByText('2');
    expect(badgeLight).toBeInTheDocument();
    expect(badgeLight.className).toContain('border');
    expect(badgeLight.className).toContain('border-primary/20');

    // Sepia preserves border for 0 CLS
    rerender(
      <ReaderHeader
        {...defaultProps}
        theme="sepia"
        translations={editions}
        onToggleTranslations={onToggleTranslations}
      />
    );
    const badgeSepia = screen.getByText('2');
    expect(badgeSepia.className).toContain('border');
    expect(badgeSepia.className).toContain('border-amber-500/30');

    // Dark preserves border for 0 CLS
    rerender(
      <ReaderHeader
        {...defaultProps}
        theme="dark"
        translations={editions}
        onToggleTranslations={onToggleTranslations}
      />
    );
    const badgeDark = screen.getByText('2');
    expect(badgeDark.className).toContain('border');
    expect(badgeDark.className).toContain('border-primary/20');
  });

  it('opens the social share and reading card modal when desktop share button is clicked and supports link copying', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: writeTextMock,
      },
    });

    render(<ReaderHeader {...defaultProps} />);

    const shareBtn = screen.getByTestId('reader-share-button');
    expect(shareBtn).toBeInTheDocument();
    expect(shareBtn).toHaveAttribute('aria-label', 'Share Book & Reading Card');
    expect(shareBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(shareBtn);

    expect(shareBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('reader-share-modal')).toBeInTheDocument();
    expect(screen.getByTestId('reading-card-canvas')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('share-copy-link-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/read\/1342\?s=[A-Za-z0-9_-]+$/)
    );
    expect(await screen.findByText('Link Copied!')).toBeInTheDocument();
  });

  it('opens and closes the social share and reading card modal from the mobile share button', () => {
    render(<ReaderHeader {...defaultProps} />);

    const mobileShareBtn = screen.getByTestId('mobile-reader-share-btn');
    expect(mobileShareBtn).toBeInTheDocument();
    expect(mobileShareBtn).toHaveAttribute('aria-label', 'Share Book & Reading Card');

    fireEvent.click(mobileShareBtn);
    expect(screen.getByTestId('reader-share-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close Share Dialog' }));
    expect(screen.queryByTestId('reader-share-modal')).not.toBeInTheDocument();
  });

  it('dispatches TOC, Search, and Controls actions from desktop tool row', () => {
    const onToggleToc = vi.fn();
    const onToggleSearch = vi.fn();
    const onToggleControls = vi.fn();

    render(
      <ReaderHeader
        {...defaultProps}
        onToggleToc={onToggleToc}
        onToggleSearch={onToggleSearch}
        onToggleControls={onToggleControls}
      />
    );

    const tocBtn = screen.getByLabelText('Table of Contents');
    fireEvent.click(tocBtn);
    expect(onToggleToc).toHaveBeenCalledTimes(1);

    const searchBtn = screen.getByLabelText('Search in Book');
    fireEvent.click(searchBtn);
    expect(onToggleSearch).toHaveBeenCalledTimes(1);

    const controlsBtn = screen.getByLabelText('Typography & Theme Controls');
    fireEvent.click(controlsBtn);
    expect(onToggleControls).toHaveBeenCalledTimes(1);
  });

  it('renders and dispatches Annotations toggle with count badge', () => {
    const onToggleAnnotations = vi.fn();
    render(
      <ReaderHeader
        {...defaultProps}
        onToggleAnnotations={onToggleAnnotations}
        annotationsCount={3}
      />
    );

    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    expect(notesBtn).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();

    fireEvent.click(notesBtn);
    expect(onToggleAnnotations).toHaveBeenCalledTimes(1);
  });

  it('renders Read Aloud button and handles click toggles', () => {
    const onToggleSpeech = vi.fn();
    render(
      <ReaderHeader
        {...defaultProps}
        isSpeechOpen={false}
        onToggleSpeech={onToggleSpeech}
      />
    );

    const speechBtns = screen.getAllByLabelText('Read Aloud Narration');
    expect(speechBtns.length).toBeGreaterThanOrEqual(1);

    fireEvent.click(speechBtns[0]);
    expect(onToggleSpeech).toHaveBeenCalledTimes(1);
  });

  it('forwards symposiumCompanion to the sub-header ribbon', () => {
    render(
      <ReaderHeader
        {...defaultProps}
        symposiumCompanion={{
          username: 'clara_v',
          displayName: 'Clara Vance',
          progress: 75,
          currentChapterIndex: 14,
        }}
      />
    );

    expect(screen.getByTestId('symposium-companion-pill')).toHaveTextContent('Clara Vance: Sec. 15 (75%)');

    // Clicking the unified Title + Author block in ReaderHeader copies the book share link
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const copyBlock = screen.getByTestId('reader-header-copy-meta-1342');
    expect(copyBlock).toHaveAttribute('data-copy-book-id', '1342');
    expect(copyBlock).toHaveAttribute('data-tooltip', 'Pride and Prejudice — by Jane Austen');
    fireEvent.click(copyBlock);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId('copy-book-link-indicator-1342')).toHaveTextContent('Copied!');
  });

  it('slides header up out of view as a fixed overlay when isHidden is true', () => {
    const { container, rerender } = render(<ReaderHeader {...defaultProps} isHidden={false} />);
    const headerEl = container.querySelector('header');
    expect(headerEl).toHaveAttribute('data-bars-hidden', 'false');
    expect(headerEl).not.toHaveAttribute('inert');
    expect(headerEl).toHaveClass('fixed', 'top-0', 'inset-x-0', 'translate-y-0');

    rerender(<ReaderHeader {...defaultProps} isHidden={true} />);
    expect(headerEl).toHaveAttribute('data-bars-hidden', 'true');
    expect(headerEl).toHaveAttribute('inert');
    expect(headerEl).toHaveClass('fixed', 'top-0', 'inset-x-0', '-translate-y-full', 'opacity-0', 'pointer-events-none');
  });

  it('renders leather-brown bookmark indicator dot and updated tooltip when hasPinnedBookmark is true', () => {
    const { rerender } = render(
      <ReaderHeader
        {...defaultProps}
        onToggleAnnotations={vi.fn()}
        annotationsCount={0}
        hasPinnedBookmark={true}
      />
    );

    const notesBtn = screen.getByTestId('reader-annotations-toggle-btn');
    expect(notesBtn).toHaveAttribute('title', 'View notes, highlights, and pinned bookmark');
    expect(screen.getByTestId('reader-annotations-bookmark-dot')).toHaveClass('bg-primary');

    rerender(
      <ReaderHeader
        {...defaultProps}
        onToggleAnnotations={vi.fn()}
        annotationsCount={2}
        hasPinnedBookmark={true}
      />
    );
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByTestId('reader-annotations-bookmark-dot')).toBeInTheDocument();

    rerender(
      <ReaderHeader
        {...defaultProps}
        onToggleAnnotations={vi.fn()}
        annotationsCount={2}
        hasPinnedBookmark={false}
      />
    );
    expect(screen.getByTestId('reader-annotations-toggle-btn')).toHaveAttribute(
      'title',
      'View notes and highlighted passages'
    );
    expect(screen.queryByTestId('reader-annotations-bookmark-dot')).toBeNull();
  });

  it('launches SymposiumInviteModal directly from ReaderShareModal for signed-in readers', async () => {
    const { act } = await import('@testing-library/react');
    const { useAuthStore } = await import('@/stores/useAuthStore');
    act(() => {
      useAuthStore.setState({
        user: { id: 'u1', email: 'reader@bookarium.test' } as never,
      });
    });

    render(<ReaderHeader {...defaultProps} />);

    fireEvent.click(screen.getByTestId('reader-share-button'));
    const inviteBtn = await screen.findByTestId('reader-share-invite-symposium-btn');
    fireEvent.click(inviteBtn);

    const symModal = await screen.findByTestId('symposium-invite-modal');
    expect(symModal).toHaveTextContent('Pride and Prejudice');

    act(() => {
      useAuthStore.setState({ user: null });
    });
  });
});

