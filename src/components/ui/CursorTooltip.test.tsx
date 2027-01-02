import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CursorTooltip,
  GlobalTitleTooltip,
  CopyBookLinkIndicator,
  CopyBookLinkBlock,
  CopyBookLinkButton,
  copyBookLinkToClipboard,
  handleCopyBookLinkClick,
  COPY_FEEDBACK_DURATION_MS,
} from './CursorTooltip';

describe('CursorTooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders null when not visible', () => {
    const { container } = render(
      <CursorTooltip isVisible={false} mousePos={{ x: 100, y: 100 }}>
        <span>Tooltip Content</span>
      </CursorTooltip>
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('Tooltip Content')).not.toBeInTheDocument();
  });

  it('renders null when mousePos is null', () => {
    const { container } = render(
      <CursorTooltip isVisible={true} mousePos={null}>
        <span>Tooltip Content</span>
      </CursorTooltip>
    );
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText('Tooltip Content')).not.toBeInTheDocument();
  });

  it('renders in document.body with applied coordinate offsets', () => {
    render(
      <CursorTooltip isVisible={true} mousePos={{ x: 200, y: 300 }}>
        <span>Preview Mode</span>
      </CursorTooltip>
    );

    const tooltip = screen.getByTestId('cursor-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveAttribute('role', 'tooltip');
    expect(tooltip.className).toContain('z-[10020]');
    expect(tooltip).toHaveTextContent('Preview Mode');
    expect(tooltip.style.left).toBe('200px');
    expect(tooltip.style.top).toBe('300px');
    expect(tooltip.style.transform).toBe('translate3d(12px, 14px, 0px)');
  });

  it('flips horizontal and vertical transform offsets near right and bottom viewport edges and supports multiline wrapping', () => {
    render(
      <CursorTooltip
        isVisible={true}
        mousePos={{ x: 1150, y: 760 }}
        multiline={true}
      >
        <span>Long book title that wraps across multiple lines cleanly</span>
      </CursorTooltip>
    );

    const tooltip = screen.getByTestId('cursor-tooltip');
    expect(tooltip.style.transform).toBe('translate3d(calc(-100% - 12px), calc(-100% - 14px), 0px)');
    expect(tooltip.firstElementChild?.className).toContain('whitespace-normal');
  });
});

describe('GlobalTitleTooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('suppresses native title on mouseover, renders stylized tooltip after 300ms, and restores title on mouseout', () => {
    render(
      <div>
        <GlobalTitleTooltip />
        <h3 data-testid="book-heading" title="Frankenstein; Or, The Modern Prometheus">
          Frankenstein
        </h3>
        <div data-testid="outside-area">Outside</div>
      </div>
    );

    const heading = screen.getByTestId('book-heading');
    expect(heading).toHaveAttribute('title', 'Frankenstein; Or, The Modern Prometheus');

    fireEvent.mouseOver(heading, { clientX: 240, clientY: 180 });
    fireEvent.mouseMove(heading, { clientX: 250, clientY: 190 });

    // Native title is stashed while hovered so OS browser tooltip is suppressed
    expect(heading).not.toHaveAttribute('title');
    expect(heading).toHaveAttribute(
      'data-original-title',
      'Frankenstein; Or, The Modern Prometheus'
    );
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    // Advance 300ms default delay
    act(() => {
      vi.advanceTimersByTime(300);
    });

    const tooltip = screen.getByTestId('global-cursor-tooltip');
    expect(tooltip).toBeInTheDocument();
    expect(tooltip).toHaveTextContent('Frankenstein; Or, The Modern Prometheus');
    expect(tooltip.style.left).toBe('250px');
    expect(tooltip.style.top).toBe('190px');

    // Mouseout restores original title attribute and dismisses tooltip
    fireEvent.mouseOut(heading, { relatedTarget: screen.getByTestId('outside-area') });
    expect(heading).toHaveAttribute('title', 'Frankenstein; Or, The Modern Prometheus');
    expect(heading).not.toHaveAttribute('data-original-title');
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
  });

  it('ignores elements inside data-cursor-tooltip-zone="true" and dismisses on scroll or keydown', () => {
    render(
      <div>
        <GlobalTitleTooltip />
        <div data-cursor-tooltip-zone="true">
          <span data-testid="zoned-item" title="Inside Custom Zone">
            Zoned
          </span>
        </div>
        <button data-testid="action-btn" title="Quick Action">
          <span data-testid="nested-child">Child</span>
        </button>
      </div>
    );

    const zoned = screen.getByTestId('zoned-item');
    fireEvent.mouseOver(zoned, { clientX: 100, clientY: 100 });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
    expect(zoned).toHaveAttribute('title', 'Inside Custom Zone');

    const btn = screen.getByTestId('action-btn');
    const child = screen.getByTestId('nested-child');
    fireEvent.mouseOver(btn, { clientX: 120, clientY: 140 });
    // Moving between parent and nested child without its own title keeps tooltip alive
    fireEvent.mouseOut(btn, { relatedTarget: child });
    fireEvent.mouseOver(child, { clientX: 125, clientY: 145 });

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('Quick Action');

    // Keydown dismisses and restores title
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
    expect(btn).toHaveAttribute('title', 'Quick Action');
  });

  it('copies book link on clicking a data-copy-book-id block, morphs tooltip in-place to "Copied link to book!", and reverts after 1800ms', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(
      <div>
        <GlobalTitleTooltip />
        <div
          data-testid="copyable-book-meta"
          data-copy-book-id="84"
          data-tooltip="Frankenstein — by Shelley, Mary"
          onClick={(e) => handleCopyBookLinkClick(e, 84)}
          onKeyDown={(e) => handleCopyBookLinkClick(e, 84)}
          role="button"
          tabIndex={0}
        >
          <h4>Frankenstein</h4>
          <p>
            Shelley, Mary
            <CopyBookLinkIndicator bookId={84} />
          </p>
        </div>
      </div>
    );

    const metaBlock = screen.getByTestId('copyable-book-meta');
    const indicator = screen.getByTestId('copy-book-link-indicator-84');
    expect(indicator).not.toHaveTextContent('Copied!');

    fireEvent.mouseOver(metaBlock, { clientX: 300, clientY: 220 });
    act(() => {
      vi.advanceTimersByTime(300);
    });

    const tooltip = screen.getByTestId('global-cursor-tooltip');
    expect(tooltip).toHaveTextContent('Frankenstein — by Shelley, Mary');

    // Mousedown and click on the copyable block must NOT dismiss the tooltip; instead it morphs to "Copied link to book!"
    fireEvent.mouseDown(metaBlock);
    fireEvent.click(metaBlock);

    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/84$/));
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent(
      'Copied link to book!'
    );
    expect(indicator).toHaveTextContent('Copied!');

    // Advance 1800ms to verify both tooltip and tactile indicator revert cleanly while still hovered
    act(() => {
      vi.advanceTimersByTime(COPY_FEEDBACK_DURATION_MS);
    });

    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent(
      'Frankenstein — by Shelley, Mary'
    );
    expect(indicator).not.toHaveTextContent('Copied!');
  });

  it('supports keyboard Enter/Space activation on handleCopyBookLinkClick and direct document click fallback', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(
      <div>
        <GlobalTitleTooltip />
        <div
          data-testid="keyboard-copy-meta"
          data-copy-book-id="1342"
          data-tooltip="Pride and Prejudice — by Austen, Jane"
          onKeyDown={(e) => handleCopyBookLinkClick(e, 1342)}
          tabIndex={0}
        >
          Pride and Prejudice
        </div>
      </div>
    );

    const el = screen.getByTestId('keyboard-copy-meta');
    // Unhandled key is ignored
    fireEvent.keyDown(el, { key: 'Tab' });
    expect(writeTextMock).not.toHaveBeenCalled();

    // Enter copies
    fireEvent.keyDown(el, { key: 'Enter' });
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));

    // Direct click without explicit React onClick handler also copies via GlobalTitleTooltip document listener
    writeTextMock.mockClear();
    fireEvent.click(el);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));

    // Direct utility call returns the share URL
    const url = copyBookLinkToClipboard(2701);
    expect(url).toMatch(/\/read\/2701$/);
  });

  it('tracks mousemove, switches targets cleanly, clears on empty titles or scroll/mousedown, and ignores hover:none devices', () => {
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query === '(hover: none)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const { rerender } = render(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button data-testid="btn-a" title="First Action" />
        <button data-testid="btn-b" title="Second Action" />
        <button data-testid="btn-empty" title="   " />
        <div data-testid="outside">Outside area</div>
      </div>
    );

    const btnA = screen.getByTestId('btn-a');
    const btnB = screen.getByTestId('btn-b');
    const btnEmpty = screen.getByTestId('btn-empty');
    const outside = screen.getByTestId('outside');

    // Touch-primary devices ((hover: none)) do not spawn hover tooltip
    fireEvent.mouseOver(btnA, { clientX: 50, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    // Restore hover-capable pointer without clearing window.matchMedia return structure
    matchMediaSpy.mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    rerender(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button data-testid="btn-a" title="First Action" />
        <button data-testid="btn-b" title="Second Action" />
        <button data-testid="btn-empty" title="   " />
        <div data-testid="outside">Outside area</div>
      </div>
    );

    // Hover btnA -> mouseMove updates pointer -> switch directly to btnB restores btnA's title
    fireEvent.mouseOver(btnA, { clientX: 80, clientY: 90 });
    fireEvent.mouseMove(btnA, { clientX: 95, clientY: 105 });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('First Action');

    fireEvent.mouseOver(btnB, { clientX: 120, clientY: 130 });
    expect(btnA.getAttribute('title')).toBe('First Action');
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('Second Action');

    // Mousedown outside dismisses tooltip
    fireEvent.mouseDown(outside);
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    // Empty title clears tooltip, and window scroll dismisses active tooltip
    fireEvent.mouseOver(btnA, { clientX: 80, clientY: 90 });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toBeInTheDocument();
    fireEvent(window, new Event('scroll'));
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    fireEvent.mouseOver(btnEmpty, { clientX: 60, clientY: 60 });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
  });

  it('renders CopyBookLinkBlock as div or inline span with click/Enter/Space clipboard copy and tooltip sync', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const parentClick = vi.fn();

    render(
      <div onClick={parentClick}>
        <GlobalTitleTooltip />
        <CopyBookLinkBlock
          as="span"
          bookId={42}
          testId="inline-copy-block"
          tooltipText="The Odyssey — by Homer"
          ariaLabel="Copy link to The Odyssey by Homer"
        >
          <span>The Odyssey</span>
          <CopyBookLinkIndicator bookId={42} />
        </CopyBookLinkBlock>
      </div>
    );

    const block = screen.getByTestId('inline-copy-block');
    expect(block.tagName).toBe('SPAN');
    expect(block).toHaveAttribute('data-copy-book-id', '42');
    expect(block).toHaveAttribute('data-tooltip', 'The Odyssey — by Homer');
    expect(block).toHaveAttribute('aria-label', 'Copy link to The Odyssey by Homer');

    fireEvent.click(block);
    expect(parentClick).not.toHaveBeenCalled();
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/42$/));
    expect(screen.getByTestId('copy-book-link-indicator-42')).toHaveTextContent('Copied!');

    writeTextMock.mockClear();
    fireEvent.keyDown(block, { key: ' ' });
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/42$/));
  });

  it('CopyBookLinkButton renders accessible sibling button attributes, stops propagation, and defaults author to Anonymous', () => {
    const parentClick = vi.fn();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(
      <div onClick={parentClick}>
        <CopyBookLinkButton bookId={1342} title="Pride and Prejudice" testId="copy-btn" />
      </div>
    );

    const btn = screen.getByTestId('copy-btn');
    expect(btn.tagName).toBe('BUTTON');
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toHaveAttribute('data-copy-book-id', '1342');
    expect(btn).toHaveAttribute('data-tooltip', 'Pride and Prejudice — by Anonymous');
    expect(btn).toHaveAttribute('aria-label', 'Copy link to Pride and Prejudice by Anonymous');
    expect(btn.className).toContain('after:-inset-1.5');

    fireEvent.click(btn);
    expect(parentClick).not.toHaveBeenCalled();
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId('copy-book-link-indicator-1342')).toHaveTextContent('Copied!');
  });

  it('GlobalTitleTooltip supports keyboard focusin/focusout and Escape dismissal', () => {
    render(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button type="button" data-testid="focus-target" data-tooltip="Keyboard hint">
          Trigger
        </button>
      </div>
    );

    const target = screen.getByTestId('focus-target');
    fireEvent.focusIn(target);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('Keyboard hint');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    fireEvent.focusIn(target);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toBeInTheDocument();

    fireEvent.focusOut(target);
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
  });

  it('hits exact 0-hit native title backup/restore on focusIn, switch-before-timer, and copy-revert cleanup', () => {
    render(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button type="button" data-testid="native-1" title="Native One">One</button>
        <button type="button" data-testid="native-2" title="Native Two" data-copy-book-id="77">Two</button>
        <button type="button" data-testid="native-empty" title="">Empty</button>
      </div>
    );

    const n1 = screen.getByTestId('native-1');
    const n2 = screen.getByTestId('native-2');
    const nEmpty = screen.getByTestId('native-empty');

    // Focus backs up title -> data-original-title and removes title
    fireEvent.focusIn(n1);
    expect(n1.getAttribute('data-original-title')).toBe('Native One');
    expect(n1.hasAttribute('title')).toBe(false);

    // Focus switches directly to n2 before delay fires -> restores n1 title & clears timer
    fireEvent.focusIn(n2);
    expect(n1.getAttribute('title')).toBe('Native One');

    // Dispatch book-link-copied event while n2 is focused, then switch to nEmpty to clear copyRevertTimerRef
    act(() => {
      window.dispatchEvent(new CustomEvent('bookarium:book-link-copied', { detail: { bookId: '77' } }));
    });
    fireEvent.focusIn(nEmpty);
    expect(n2.getAttribute('title')).toBe('Native Two');
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    // Dispatch empty detail event safely ignored
    act(() => {
      window.dispatchEvent(new CustomEvent('bookarium:book-link-copied', { detail: {} }));
    });
  });

  it('links aria-describedby to the live tooltip id, restores pre-existing tokens, and preserves copy confirmation on Enter/Space', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button
          type="button"
          data-testid="described-copy-btn"
          data-copy-book-id="84"
          data-tooltip="Frankenstein — by Shelley, Mary"
          aria-describedby="hint-existing"
        >
          Frankenstein
        </button>
        <span id="hint-existing">Existing hint</span>
      </div>
    );

    const btn = screen.getByTestId('described-copy-btn');
    fireEvent.focusIn(btn);
    act(() => {
      vi.advanceTimersByTime(100);
    });

    const tooltip = screen.getByTestId('global-cursor-tooltip');
    expect(tooltip.id).toBeTruthy();
    expect(btn.getAttribute('aria-describedby')).toBe(`hint-existing ${tooltip.id}`);

    // Enter triggers copy feedback event and must NOT dismiss tooltip
    fireEvent.keyDown(btn, { key: 'Enter' });
    act(() => {
      window.dispatchEvent(
        new CustomEvent('bookarium:book-link-copied', { detail: { bookId: '84' } })
      );
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('Copied link to book!');

    // Escape dismisses tooltip and restores original aria-describedby
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
    expect(btn.getAttribute('aria-describedby')).toBe('hint-existing');
  });

  it('clears active tooltip on focusOut outside active element and preserves tooltip on internal focusOut', () => {
    render(
      <div>
        <GlobalTitleTooltip delayMs={100} />
        <button data-testid="outer-btn" data-tooltip="Outer Tooltip">
          <span data-testid="inner-span">Inner</span>
        </button>
        <button data-testid="other-btn">Other</button>
      </div>
    );

    const outer = screen.getByTestId('outer-btn');
    const inner = screen.getByTestId('inner-span');
    const other = screen.getByTestId('other-btn');

    fireEvent.focusIn(outer);
    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(screen.getByTestId('global-cursor-tooltip')).toHaveTextContent('Outer Tooltip');

    // Moving focus to a child stays open
    fireEvent.focusOut(outer, { relatedTarget: inner });
    expect(screen.getByTestId('global-cursor-tooltip')).toBeInTheDocument();

    // Moving focus outside dismisses tooltip
    fireEvent.focusOut(outer, { relatedTarget: other });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();

    // Hover nested span then move out to same outer stays open
    fireEvent.mouseOver(outer, { clientX: 50, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(120);
    });
    fireEvent.mouseOut(outer, { relatedTarget: inner });
    expect(screen.getByTestId('global-cursor-tooltip')).toBeInTheDocument();
    fireEvent.mouseOut(outer, { relatedTarget: other });
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
  });
});


