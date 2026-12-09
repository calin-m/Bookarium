import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ReaderDrawerBookmarkCard } from './ReaderDrawerBookmarkCard';

describe('ReaderDrawerBookmarkCard', () => {
  it('renders coordinates, current-page badge, quote preview, and invokes clear and jump callbacks', () => {
    const onJumpBookmark = vi.fn();
    const onRequestClearBookmark = vi.fn();

    render(
      <ReaderDrawerBookmarkCard
        pinnedBookmark={{
          chapterIndex: 1,
          chapterPage: 4,
          bookmarkRow: 6,
          bookmarkText: 'Call me Ishmael.',
          chapterTitle: 'Loomings',
        }}
        isViewingPinnedBookmarkPage
        onJumpBookmark={onJumpBookmark}
        onRequestClearBookmark={onRequestClearBookmark}
      />
    );

    expect(screen.getByTestId('drawer-bookmark-item')).toBeInTheDocument();
    expect(screen.getByText('Sec 2 · Page 4 · Line 7')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-badge')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-active-badge')).toHaveTextContent('On this page');
    expect(screen.getByTestId('drawer-bookmark-quote-text')).toHaveTextContent('Call me Ishmael.');

    fireEvent.click(screen.getByTestId('drawer-bookmark-jump-btn'));
    expect(onJumpBookmark).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('drawer-bookmark-clear-btn'));
    expect(onRequestClearBookmark).toHaveBeenCalledTimes(1);
  });

  it('renders chapter fallback when quote text is empty and omits optional controls when handlers are omitted', () => {
    render(
      <ReaderDrawerBookmarkCard
        pinnedBookmark={{
          chapterIndex: 0,
          chapterPage: 1,
          bookmarkRow: 2,
          chapterTitle: 'The Spouter-Inn',
        }}
      />
    );

    expect(screen.queryByTestId('drawer-bookmark-active-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('drawer-bookmark-clear-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('drawer-bookmark-jump-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('drawer-bookmark-chapter-fallback')).toHaveTextContent(
      'Pinned in The Spouter-Inn'
    );
  });

  it('applies reader theme drawer colors and supports keyboard Enter on quote jump', () => {
    const onJumpBookmark = vi.fn();
    render(
      <ReaderDrawerBookmarkCard
        pinnedBookmark={{
          chapterIndex: 0,
          chapterPage: 3,
          bookmarkRow: 2,
          bookmarkText: 'Better sleep with a sober cannibal than a drunken Christian.',
        }}
        theme="sepia"
        onJumpBookmark={onJumpBookmark}
      />
    );

    expect(screen.getByTestId('drawer-bookmark-item')).toHaveClass('bg-[#332219]');
    fireEvent.keyDown(screen.getByTestId('drawer-bookmark-quote-text'), { key: 'Enter' });
    expect(onJumpBookmark).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByTestId('drawer-bookmark-quote-text'), { key: ' ' });
    expect(onJumpBookmark).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(screen.getByTestId('drawer-bookmark-quote-text'), { key: 'Escape' });
    expect(onJumpBookmark).toHaveBeenCalledTimes(2);
  });

  it('renders static quote without button semantics when onJumpBookmark is omitted and renders nothing below header when both text and chapterTitle are absent', () => {
    const { rerender } = render(
      <ReaderDrawerBookmarkCard
        pinnedBookmark={{
          chapterIndex: 0,
          chapterPage: 2,
          bookmarkRow: 0,
          bookmarkText: 'Plain bookmark text.',
        }}
      />
    );

    const quoteEl = screen.getByTestId('drawer-bookmark-quote-text');
    expect(quoteEl).not.toHaveAttribute('role', 'button');
    expect(quoteEl).not.toHaveAttribute('tabindex');
    expect(quoteEl.className).not.toContain('cursor-pointer');

    rerender(
      <ReaderDrawerBookmarkCard
        pinnedBookmark={{
          chapterIndex: 0,
          chapterPage: 2,
          bookmarkRow: 0,
        }}
      />
    );
    expect(screen.queryByTestId('drawer-bookmark-quote-text')).not.toBeInTheDocument();
    expect(screen.queryByTestId('drawer-bookmark-chapter-fallback')).not.toBeInTheDocument();
  });
});
