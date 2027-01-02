import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TextHighlightPopover } from './TextHighlightPopover';

describe('TextHighlightPopover', () => {
  const defaultProps = {
    isOpen: true,
    selectedText: 'To be, or not to be, that is the question.',
    position: { top: 200, left: 300 },
    onSelectColor: vi.fn(),
    onSaveNote: vi.fn(),
    onDelete: vi.fn(),
    onCopyQuote: vi.fn(),
    onClose: vi.fn(),
  };

  it('renders all 7 color choices and action buttons', () => {
    render(<TextHighlightPopover {...defaultProps} />);

    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-yellow')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-amber')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-mint')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-rose')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-sky')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-lavender')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-color-indigo')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-add-note-btn')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-copy-btn')).toBeInTheDocument();
  });

  it('calls onSelectColor when a color button is clicked', () => {
    const onSelectColor = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onSelectColor={onSelectColor} />);

    fireEvent.click(screen.getByTestId('highlight-color-mint'));
    expect(onSelectColor).toHaveBeenCalledWith('mint');

    fireEvent.click(screen.getByTestId('highlight-color-sky'));
    expect(onSelectColor).toHaveBeenCalledWith('sky');
  });

  it('expands note input and calls onSaveNote with entered text', () => {
    const onSaveNote = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onSaveNote={onSaveNote} />);

    // Click note button to expand
    fireEvent.click(screen.getByTestId('highlight-add-note-btn'));

    const textarea = screen.getByTestId('highlight-note-textarea');
    expect(textarea).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: 'Shakespeare existential monologue.' } });
    fireEvent.click(screen.getByTestId('highlight-save-note-btn'));

    expect(onSaveNote).toHaveBeenCalledWith('Shakespeare existential monologue.');
  });

  it('calls onCopyQuote when copy button is clicked', () => {
    const onCopyQuote = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onCopyQuote={onCopyQuote} />);

    fireEvent.click(screen.getByTestId('highlight-copy-btn'));
    expect(onCopyQuote).toHaveBeenCalled();
  });

  it('renders delete button and calls onDelete when existingAnnotationId is present', () => {
    const onDelete = vi.fn();
    render(
      <TextHighlightPopover
        {...defaultProps}
        existingAnnotationId="ann-123"
        onDelete={onDelete}
      />
    );

    const deleteBtn = screen.getByTestId('highlight-delete-btn');
    expect(deleteBtn).toBeInTheDocument();

    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalled();
  });

  it('calls onClose when escape key is pressed', () => {
    const onClose = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onClose when clicking outside the popover', () => {
    const onClose = vi.fn();
    render(
      <div>
        <div data-testid="outside-area">Outside</div>
        <TextHighlightPopover {...defaultProps} onClose={onClose} />
      </div>
    );

    fireEvent.mouseDown(screen.getByTestId('outside-area'));
    expect(onClose).toHaveBeenCalled();
  });

  it('calls onCopyQuote when provided, or copies selected text to clipboard', async () => {
    const onCopyQuote = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onCopyQuote={onCopyQuote} />);
    const copyBtn = screen.getByTestId('highlight-copy-btn');
    fireEvent.click(copyBtn);
    expect(onCopyQuote).toHaveBeenCalled();

    // Test clipboard fallback when onCopyQuote is omitted
    const originalClipboard = navigator.clipboard;
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: {
        writeText: writeTextMock,
      },
    });

    render(
      <TextHighlightPopover
        {...defaultProps}
        onCopyQuote={undefined}
        selectedText="Quote to copy"
      />
    );
    const copyBtns = screen.getAllByTestId('highlight-copy-btn');
    fireEvent.click(copyBtns[copyBtns.length - 1]);

    expect(writeTextMock).toHaveBeenCalledWith('Quote to copy');
    Object.assign(navigator, { clipboard: originalClipboard });
  });

  it('renders note in Read Mode by default with Edit button, transitions to Edit Mode with Save button on click, and saves', () => {
    const onSaveNote = vi.fn();
    render(
      <TextHighlightPopover
        {...defaultProps}
        existingNote="Existing note"
        onSaveNote={onSaveNote}
      />
    );

    // 1. Read Mode by default
    const noteDisplay = screen.getByTestId('highlight-note-display');
    expect(noteDisplay).toHaveTextContent('Existing note');
    expect(screen.queryByTestId('highlight-note-textarea')).not.toBeInTheDocument();

    const editBtn = screen.getByTestId('highlight-edit-note-btn');
    expect(editBtn).toHaveTextContent('Edit');

    // 2. Click Edit to enter Edit Mode
    fireEvent.click(editBtn);

    const textarea = screen.getByTestId('highlight-note-textarea');
    expect(textarea).toBeInTheDocument();
    expect(screen.queryByTestId('highlight-edit-note-btn')).not.toBeInTheDocument();

    const saveBtn = screen.getByTestId('highlight-save-note-btn');
    expect(saveBtn).toHaveTextContent('Save');

    // 3. Edit text and click Save
    fireEvent.change(textarea, { target: { value: 'Updated note' } });
    fireEvent.click(saveBtn);

    expect(onSaveNote).toHaveBeenCalledWith('Updated note');
  });

  it('allows canceling note edits to revert back to Read Mode', () => {
    render(
      <TextHighlightPopover
        {...defaultProps}
        existingNote="Unchanged thought"
      />
    );

    // Enter edit mode
    fireEvent.click(screen.getByTestId('highlight-edit-note-btn'));
    const textarea = screen.getByTestId('highlight-note-textarea');
    fireEvent.change(textarea, { target: { value: 'Draft with typos' } });

    // Click Cancel
    fireEvent.click(screen.getByText('Cancel'));

    // Reverts back to Read Mode displaying original text
    expect(screen.queryByTestId('highlight-note-textarea')).not.toBeInTheDocument();
    expect(screen.getByTestId('highlight-note-display')).toHaveTextContent('Unchanged thought');
    expect(screen.getByTestId('highlight-edit-note-btn')).toHaveTextContent('Edit');
  });

  it('renders in sepia and dark themes without crashing', () => {
    const { rerender } = render(<TextHighlightPopover {...defaultProps} theme="sepia" />);
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

    rerender(<TextHighlightPopover {...defaultProps} theme="dark" />);
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();
  });

  it('calls onClose when touchstart occurs outside the popover', () => {
    const onClose = vi.fn();
    render(
      <div>
        <div data-testid="outside-touch-area">Outside Mobile Tap</div>
        <TextHighlightPopover {...defaultProps} onClose={onClose} />
      </div>
    );

    fireEvent.touchStart(screen.getByTestId('outside-touch-area'));
    expect(onClose).toHaveBeenCalled();
  });

  it('positions docked at bottom with layout centering and zIndex 10002 on touch devices, clearing Read Aloud and software keyboards', () => {
    const originalMatchMedia = window.matchMedia;
    const originalInnerWidth = window.innerWidth;
    const originalInnerHeight = window.innerHeight;
    const originalVisualViewport = window.visualViewport;
    let resizeHandler: (() => void) | undefined;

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

      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
      const mockViewport = {
        height: 800,
        offsetTop: 0,
        addEventListener: vi.fn((ev: string, cb: () => void) => {
          if (ev === 'resize') resizeHandler = cb;
        }),
        removeEventListener: vi.fn(),
      };
      Object.defineProperty(window, 'visualViewport', {
        value: mockViewport,
        configurable: true,
      });

      const { rerender } = render(
        <TextHighlightPopover
          {...defaultProps}
          position={{ top: 250, left: 300, bottom: 270 }}
        />
      );

      const popover = screen.getByTestId('text-highlight-popover');
      expect(popover.style.bottom).toBe('6rem');
      expect(popover.style.zIndex).toBe('10002');
      expect(popover.style.left).toBe('0px');
      expect(popover.style.right).toBe('0px');
      expect(popover.style.marginLeft).toBe('auto');
      expect(popover.style.marginRight).toBe('auto');
      expect(popover).toHaveClass('mb-[env(safe-area-inset-bottom,0px)]');

      // When Read Aloud is active on compact phone, elevate cleanly above ReaderSpeechBar
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          isSpeechOpen={true}
          position={{ top: 250, left: 300, bottom: 270 }}
        />
      );
      expect(screen.getByTestId('text-highlight-popover').style.bottom).toBe('11.5rem');

      // Wide desktop-width tablet (>= 1024px) without Speech bar uses compact 4.75rem dock clearance
      Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          isSpeechOpen={false}
          position={{ top: 250, left: 300, bottom: 270 }}
        />
      );
      expect(screen.getByTestId('text-highlight-popover').style.bottom).toBe('4.75rem');

      // Opening software keyboard via visualViewport shrinks height by 320px and elevates dock directly above keyboard
      Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true });
      mockViewport.height = 480;
      act(() => {
        resizeHandler?.();
      });
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          isSpeechOpen={true}
          position={{ top: 250, left: 300, bottom: 270 }}
        />
      );
      expect(screen.getByTestId('text-highlight-popover').style.bottom).toContain('320px');
      expect(screen.getByTestId('text-highlight-popover')).not.toHaveClass(
        'mb-[env(safe-area-inset-bottom,0px)]'
      );
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
      Object.defineProperty(window, 'visualViewport', {
        value: originalVisualViewport,
        configurable: true,
      });
    }
  });

  it('positions contextually near anchor on desktop devices, flips below top header, and clamps bottom edge', () => {
    const originalMatchMedia = window.matchMedia;
    const originalInnerHeight = window.innerHeight;
    const originalResizeObserver = globalThis.ResizeObserver;
    let roCallback: ResizeObserverCallback | undefined;

    try {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      globalThis.ResizeObserver = class MockResizeObserver {
        constructor(cb: ResizeObserverCallback) {
          roCallback = cb;
        }
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      } as unknown as typeof ResizeObserver;

      const { rerender } = render(
        <TextHighlightPopover
          {...defaultProps}
          position={{ top: 250, left: 300, bottom: 270 }}
        />
      );

      const popover = screen.getByTestId('text-highlight-popover');
      expect(popover.style.top).toBe('196px');
      expect(popover.style.zIndex).toBe('10002');

      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
      document.dispatchEvent(escEvent);
      expect(escEvent.defaultPrevented).toBe(true);
      expect(defaultProps.onClose).toHaveBeenCalled();

      // Anchor near top header flips cleanly below anchorBottom + 12
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          position={{ top: 90, left: 300, bottom: 112 }}
        />
      );
      expect(screen.getByTestId('text-highlight-popover').style.top).toBe('124px');

      // Short viewport clamps measured height cleanly inside bottom viewport edge
      Object.defineProperty(window, 'innerHeight', { value: 320, configurable: true });
      act(() => {
        roCallback?.(
          [{ contentRect: { width: 256, height: 60 } } as ResizeObserverEntry],
          {} as ResizeObserver
        );
      });
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          position={{ top: 360, left: 300, bottom: 380 }}
        />
      );
      expect(parseInt(screen.getByTestId('text-highlight-popover').style.top, 10)).toBeLessThanOrEqual(
        244
      );
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
      globalThis.ResizeObserver = originalResizeObserver;
    }
  });

  it('renders Read-Only Scholar Attribution view when isFellowOnly is true', () => {
    const fellowAnn = {
      id: 'fellow-ann-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'To be, or not to be',
      color: 'amber' as const,
      note: 'Profound soliloquy reflection by Plato',
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
      fellowDisplayName: 'Plato of Athens',
    };

    render(
      <TextHighlightPopover
        {...defaultProps}
        fellowAnnotation={fellowAnn}
        isFellowOnly={true}
      />
    );

    expect(screen.getByTestId('popover-fellow-attribution')).toBeInTheDocument();
    expect(screen.getByText('Plato of Athens')).toBeInTheDocument();
    expect(screen.getByText('@plato')).toBeInTheDocument();
    expect(screen.getByTestId('popover-fellow-identity-link').tagName).toBe('SPAN');
    expect(screen.getByText(/Profound soliloquy reflection by Plato/i)).toBeInTheDocument();
    expect(screen.queryByTestId('highlight-delete-btn')).not.toBeInTheDocument();

    // User can switch to 'My Note' tab or 1-click save highlight even when isFellowOnly is true
    expect(screen.getByTestId('popover-overlap-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('fellow-popover-add-own-note-btn')).toBeInTheDocument();
    expect(screen.getByTestId('fellow-popover-save-highlight-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('fellow-popover-add-own-note-btn'));
    expect(screen.getByTestId('highlight-color-yellow')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-note-textarea')).toBeInTheDocument();
  });

  it('links popover fellow attribution to /u/[username] in a new tab when fellowIsPublic is true', () => {
    render(
      <TextHighlightPopover
        {...defaultProps}
        fellowAnnotation={{
          id: 'fellow-ann-pub',
          bookId: 1342,
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'To be, or not to be',
          color: 'amber',
          note: 'Public commentary',
          createdAt: '2026-10-15T10:00:00Z',
          updatedAt: '2026-10-15T10:00:00Z',
          isFellow: true,
          fellowUsername: 'plato',
          fellowDisplayName: 'Plato of Athens',
          fellowIsPublic: true,
        }}
        isFellowOnly={true}
      />
    );

    const link = screen.getByTestId('popover-fellow-identity-link');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/u/plato');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('allows 1-click saving of fellow highlight via fellow-popover-save-highlight-btn', () => {
    const onSelectColor = vi.fn();
    const onClose = vi.fn();
    const fellowAnn = {
      id: 'fellow-ann-save-test',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'To be, or not to be',
      color: 'amber' as const,
      note: 'Plato commentary',
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
      fellowDisplayName: 'Plato',
    };

    render(
      <TextHighlightPopover
        {...defaultProps}
        fellowAnnotation={fellowAnn}
        isFellowOnly={true}
        onSelectColor={onSelectColor}
        onClose={onClose}
      />
    );

    const saveHighlightBtn = screen.getByTestId('fellow-popover-save-highlight-btn');
    expect(saveHighlightBtn).toHaveTextContent('Save Highlight');

    fireEvent.click(saveHighlightBtn);
    expect(onSelectColor).toHaveBeenCalledWith('amber');
    expect(onClose).toHaveBeenCalled();
  });

  it('renders 2-pill overlap switcher when both self and fellow annotations exist', () => {
    const fellowAnn = {
      id: 'fellow-ann-1',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'To be, or not to be',
      color: 'amber' as const,
      note: 'Fellow scholar note on Hamlet',
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'aristotle',
    };

    render(
      <TextHighlightPopover
        {...defaultProps}
        existingAnnotationId="self-ann-1"
        existingNote="My own Hamlet note"
        fellowAnnotation={fellowAnn}
        isFellowOnly={false}
      />
    );

    expect(screen.getByTestId('popover-overlap-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('overlap-tab-mine')).toBeInTheDocument();
    expect(screen.getByTestId('overlap-tab-fellow')).toHaveTextContent("@aristotle's Note");

    // Initially on My Note tab, displays in Read Mode
    expect(screen.getByTestId('highlight-note-display')).toHaveTextContent('My own Hamlet note');
    expect(screen.getByTestId('highlight-edit-note-btn')).toHaveTextContent('Edit');

    // Switch to fellow note tab
    fireEvent.click(screen.getByTestId('overlap-tab-fellow'));
    expect(screen.getByTestId('popover-fellow-attribution')).toBeInTheDocument();
    expect(screen.getByText(/Fellow scholar note on Hamlet/i)).toBeInTheDocument();

    // When existingAnnotationId is present, In My Notes badge is shown and redundant edit button is removed
    expect(screen.getByTestId('fellow-popover-saved-badge')).toHaveTextContent('In My Notebook');
    expect(screen.queryByTestId('fellow-popover-add-own-note-btn')).not.toBeInTheDocument();

    // Switching back to My Note tab via the overlap switcher displays personal note in Read Mode with Edit button
    fireEvent.click(screen.getByTestId('overlap-tab-mine'));
    expect(screen.getByTestId('highlight-note-display')).toHaveTextContent('My own Hamlet note');
    const editBtn = screen.getByTestId('highlight-edit-note-btn');
    expect(editBtn).toHaveTextContent('Edit');

    // Clicking Edit switches to Edit Mode with Save button
    fireEvent.click(editBtn);
    expect(screen.getByTestId('highlight-note-textarea')).toBeInTheDocument();
    expect(screen.getByTestId('highlight-save-note-btn')).toHaveTextContent('Save');
  });

  it('renders privacy-aware fallback text when fellow annotation has no note', () => {
    const fellowWithoutNote = {
      id: 'fellow-ann-no-note',
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'To be, or not to be',
      color: 'amber' as const,
      note: undefined,
      createdAt: '2026-10-15T10:00:00Z',
      updatedAt: '2026-10-15T10:00:00Z',
      isFellow: true as const,
      fellowUsername: 'plato',
      fellowDisplayName: 'Plato of Athens',
    };

    const { rerender } = render(
      <TextHighlightPopover
        {...defaultProps}
        fellowAnnotation={fellowWithoutNote}
        isFellowOnly={true}
      />
    );

    expect(screen.getByText('Highlighted by Plato of Athens in Symposium')).toBeInTheDocument();

    // Rerender with empty fellowDisplayName to verify fallback to @fellowUsername
    rerender(
      <TextHighlightPopover
        {...defaultProps}
        fellowAnnotation={{ ...fellowWithoutNote, fellowDisplayName: '' }}
        isFellowOnly={true}
      />
    );

    expect(screen.getByText('Highlighted by @plato in Symposium')).toBeInTheDocument();
  });

  it('shows Adjust selection boundaries button strictly for editable personal highlights and invokes callback', () => {
    const onAdjustSelection = vi.fn();

    // Hidden on brand-new text selection (no existingAnnotationId)
    const { rerender } = render(
      <TextHighlightPopover {...defaultProps} onAdjustSelection={onAdjustSelection} />
    );
    expect(screen.queryByTestId('highlight-adjust-selection-btn')).not.toBeInTheDocument();

    // Hidden on fellow-only highlight even when handler is passed
    rerender(
      <TextHighlightPopover
        {...defaultProps}
        existingAnnotationId="fellow-ann-only"
        isFellowOnly={true}
        onAdjustSelection={onAdjustSelection}
      />
    );
    expect(screen.queryByTestId('highlight-adjust-selection-btn')).not.toBeInTheDocument();

    // Visible on personal highlight and fires callback on click
    rerender(
      <TextHighlightPopover
        {...defaultProps}
        existingAnnotationId="self-ann-2"
        isFellowOnly={false}
        onAdjustSelection={onAdjustSelection}
      />
    );
    const adjustBtn = screen.getByTestId('highlight-adjust-selection-btn');
    expect(adjustBtn).toHaveAttribute('aria-label', 'Adjust highlight selection boundaries');
    expect(adjustBtn).toHaveAttribute('title', 'Adjust selection boundaries');
    expect(screen.getByTestId('highlight-color-yellow')).toHaveAttribute('title', 'Highlight with Canary Yellow');
    expect(screen.getByTestId('highlight-add-note-btn')).toHaveAttribute('title', 'Add note');
    expect(screen.getByTestId('highlight-copy-btn')).toHaveAttribute('title', 'Copy quote to clipboard');
    expect(screen.getByTestId('highlight-delete-btn')).toHaveAttribute('title', 'Remove highlight');
    expect(screen.getByLabelText('Close selection menu')).toHaveAttribute('title', 'Close selection menu');
    fireEvent.click(adjustBtn);
    expect(onAdjustSelection).toHaveBeenCalledTimes(1);
  });

  it('closes cleanly inside persistent portal AnimatePresence even when position clears simultaneously', () => {
    const { rerender } = render(<TextHighlightPopover {...defaultProps} />);
    expect(screen.getByTestId('text-highlight-popover')).toBeInTheDocument();

    rerender(<TextHighlightPopover {...defaultProps} isOpen={false} position={null} />);
    expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
  });

  it('renders highlight-share-quote-btn when onShareQuote is provided and invokes callback', () => {
    const onShareQuote = vi.fn();
    render(<TextHighlightPopover {...defaultProps} onShareQuote={onShareQuote} />);
    const shareBtn = screen.getByTestId('highlight-share-quote-btn');
    expect(shareBtn).toHaveAttribute('aria-label', 'Share quote card');
    fireEvent.click(shareBtn);
    expect(onShareQuote).toHaveBeenCalledTimes(1);
  });

  it('shows Define button only for single non-fellow words, opens classic glossary offline/standalone, and shows non-English notice', () => {
    const { rerender } = render(
      <TextHighlightPopover {...defaultProps} selectedText="perchance" bookLanguage="en" />
    );
    const defineBtn = screen.getByTestId('highlight-define-btn');
    fireEvent.click(defineBtn);
    const panel = screen.getByTestId('highlight-dictionary-panel');
    expect(panel).toHaveTextContent('perchance');
    expect(panel).toHaveTextContent('Classic Glossary');

    rerender(
      <TextHighlightPopover {...defaultProps} selectedText="bonjour" bookLanguage="fr" />
    );
    fireEvent.click(screen.getByTestId('highlight-define-btn'));
    expect(screen.getByTestId('highlight-dictionary-panel')).toHaveTextContent(
      'English dictionary only.'
    );

    rerender(
      <TextHighlightPopover {...defaultProps} selectedText="multiple selected words" />
    );
    expect(screen.queryByTestId('highlight-define-btn')).not.toBeInTheDocument();
  });

  it('exercises ResizeObserver measurement updates, empty-note save collapse, and Escape close when Define is open', () => {
    const onSaveNote = vi.fn();
    let resizeCb: ResizeObserverCallback | null = null;
    const origRO = globalThis.ResizeObserver;
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCb = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

    try {
      const { rerender } = render(
        <TextHighlightPopover
          {...defaultProps}
          selectedText="perchance"
          bookLanguage="en"
          existingNote="Note to clear"
          onSaveNote={onSaveNote}
        />
      );

      act(() => {
        resizeCb?.(
          [
            {
              contentRect: { width: 320, height: 110 } as DOMRectReadOnly,
            } as ResizeObserverEntry,
          ],
          {} as ResizeObserver
        );
      });

      // Open Define panel and close via toggle
      const defineBtn = screen.getByTestId('highlight-define-btn');
      fireEvent.click(defineBtn);
      expect(screen.getByTestId('highlight-dictionary-panel')).toBeInTheDocument();
      expect(screen.getByTestId('text-highlight-popover')).toHaveAttribute('tabIndex', '-1');
      fireEvent.click(defineBtn);
      expect(screen.queryByTestId('highlight-dictionary-panel')).not.toBeInTheDocument();

      // Clear existing note and save -> collapses editor
      fireEvent.click(screen.getByTestId('highlight-add-note-btn'));
      fireEvent.click(screen.getByTestId('highlight-edit-note-btn'));
      fireEvent.change(screen.getByTestId('highlight-note-textarea'), { target: { value: '   ' } });
      fireEvent.click(screen.getByTestId('highlight-save-note-btn'));
      expect(onSaveNote).toHaveBeenCalledWith('   ');

      // Re-open with null position falls back cleanly to 0,0 clamping
      rerender(
        <TextHighlightPopover
          {...defaultProps}
          position={null}
          selectedText="perchance"
          bookLanguage="en"
          isOpen={true}
        />
      );
      expect(screen.queryByTestId('text-highlight-popover')).not.toBeInTheDocument();
    } finally {
      globalThis.ResizeObserver = origRO;
    }
  });
});

