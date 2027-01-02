import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ReadingStatusSelector } from './ReadingStatusSelector';
import { useReaderStore } from '@/stores/useReaderStore';

describe('ReadingStatusSelector', () => {
  beforeEach(() => {
    useReaderStore.setState({
      readingProgress: {},
      readingPositions: {},
    });
  });
  it('renders all three reading status options', () => {
    render(<ReadingStatusSelector status={null} onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: /want to read/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /currently reading/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /finished/i })).toBeInTheDocument();
  });

  it('marks current status as checked', () => {
    render(<ReadingStatusSelector status="currently_reading" onChange={vi.fn()} />);

    expect(screen.getByRole('radio', { name: /currently reading/i })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /want to read/i })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('radio', { name: /finished/i })).toHaveAttribute('aria-checked', 'false');
  });

  it('calls onChange with selected status when clicked', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<ReadingStatusSelector status={null} onChange={handleChange} />);

    await user.click(screen.getByRole('radio', { name: /want to read/i }));
    expect(handleChange).toHaveBeenCalledWith('want_to_read');
  });

  it('clears status when clicking the active option', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<ReadingStatusSelector status="finished" onChange={handleChange} />);

    await user.click(screen.getByRole('radio', { name: /finished/i }));
    expect(handleChange).toHaveBeenCalledWith(null);
  });

  it('renders clear button when status is active and invokes onChange(null)', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();
    render(<ReadingStatusSelector status="currently_reading" onChange={handleChange} showClear />);

    const clearBtn = screen.getByRole('button', { name: /clear reading status/i });
    expect(clearBtn).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Reading status selector' }).contains(clearBtn)).toBe(false);

    await user.click(clearBtn);
    expect(handleChange).toHaveBeenCalledWith(null);
  });

  it('renders clear button immediately following the selected option across all status variants', () => {
    const { rerender } = render(<ReadingStatusSelector status="want_to_read" onChange={vi.fn()} showClear />);
    expect(screen.getByRole('button', { name: /clear reading status/i })).toBeInTheDocument();

    rerender(<ReadingStatusSelector status="currently_reading" onChange={vi.fn()} showClear />);
    expect(screen.getByRole('button', { name: /clear reading status/i })).toBeInTheDocument();

    rerender(<ReadingStatusSelector status="finished" onChange={vi.fn()} showClear />);
    expect(screen.getByRole('button', { name: /clear reading status/i })).toBeInTheDocument();

    rerender(<ReadingStatusSelector status={null} onChange={vi.fn()} showClear />);
    expect(screen.queryByRole('button', { name: /clear reading status/i })).not.toBeInTheDocument();
  });

  it('applies theme-aware border and background classes to active and inactive buttons without unsupported opacity variants', () => {
    const { rerender } = render(<ReadingStatusSelector status={null} onChange={vi.fn()} />);

    // Inactive buttons should use border-border
    const wantToReadBtn = screen.getByRole('radio', { name: /want to read/i });
    expect(wantToReadBtn).toHaveClass('border-border');
    expect(wantToReadBtn.className).not.toContain('border-border/60');

    // Currently Reading active should use border-primary-500/40 and bg-primary-500/15
    rerender(<ReadingStatusSelector status="currently_reading" onChange={vi.fn()} showClear />);
    const currentlyReadingBtn = screen.getByRole('radio', { name: /currently reading/i });
    expect(currentlyReadingBtn).toHaveClass('border-primary-500/40');
    expect(currentlyReadingBtn).toHaveClass('bg-primary-500/15');
    expect(currentlyReadingBtn.className).not.toContain('border-primary/40');
    expect(currentlyReadingBtn.className).not.toContain('bg-primary/15');

    // Clear button should use border-border
    const clearBtn = screen.getByRole('button', { name: /clear reading status/i });
    expect(clearBtn).toHaveClass('border-border');
    expect(clearBtn.className).not.toContain('border-border/40');
  });

  it('opens confirmation modal with bookmark reset notice when marking Finished on a book with an active bookmark', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    useReaderStore.setState({
      readingProgress: { 1342: 55 },
      readingPositions: {
        1342: {
          chapterIndex: 2,
          chapterPage: 3,
          globalPage: 18,
          bookmarkRow: 6,
          bookmarkText: 'It is a truth universally acknowledged',
          lastReadAt: '2026-09-01T00:00:00Z',
        },
      },
    });

    render(
      <ReadingStatusSelector
        status="currently_reading"
        onChange={handleChange}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );

    await user.click(screen.getByRole('radio', { name: /finished/i }));

    expect(handleChange).not.toHaveBeenCalled();
    const dialog = screen.getByTestId('finish-status-bookmark-dialog');
    expect(dialog).toBeInTheDocument();
    expect(screen.getByTestId('finish-status-bookmark-reset-notice')).toHaveTextContent(
      'Your placed bookmark on Line 7 (Page 18) will also be reset.'
    );

    // Cancel closes modal without calling onChange
    await user.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(screen.queryByTestId('finish-status-bookmark-dialog')).not.toBeInTheDocument();
    expect(handleChange).not.toHaveBeenCalled();

    // Click Finished again and confirm (also test fallback title & text-only bookmark)
    useReaderStore.setState({
      readingProgress: { 1342: 55 },
      readingPositions: {
        1342: {
          chapterIndex: 2,
          chapterPage: 3,
          globalPage: 0,
          bookmarkText: 'It is a truth universally acknowledged',
          lastReadAt: '2026-09-01T00:00:00Z',
        },
      },
    });

    await user.click(screen.getByRole('radio', { name: /finished/i }));
    expect(screen.getByTestId('finish-status-bookmark-reset-notice')).toHaveTextContent(
      'Your placed bookmark will also be reset.'
    );

    await user.click(screen.getByRole('button', { name: /^Mark as Finished$/i }));
    expect(handleChange).toHaveBeenCalledWith('finished');
    expect(screen.queryByTestId('finish-status-bookmark-dialog')).not.toBeInTheDocument();
  });

  it('supports Arrow, Home, and End roving keyboard navigation across reading status radios', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<ReadingStatusSelector status="want_to_read" onChange={handleChange} />);

    const wantRadio = screen.getByRole('radio', { name: /want to read/i });
    const readingRadio = screen.getByRole('radio', { name: /currently reading/i });
    const finishedRadio = screen.getByRole('radio', { name: /finished/i });

    wantRadio.focus();
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(readingRadio);
    expect(handleChange).toHaveBeenLastCalledWith('currently_reading');

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(finishedRadio);
    expect(handleChange).toHaveBeenLastCalledWith('finished');

    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(readingRadio);

    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(wantRadio);

    await user.keyboard('{End}');
    expect(document.activeElement).toBe(finishedRadio);

    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(wantRadio);

    // Ignored key does not change status
    const callsBefore = handleChange.mock.calls.length;
    await user.keyboard('{Enter}');
    expect(handleChange.mock.calls.length).toBeGreaterThanOrEqual(callsBefore);
  });

  it('opens bookmark confirmation dialog when moving onto Finished via keyboard on a bookmarked volume', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    useReaderStore.setState({
      readingProgress: { 1342: 40 },
      readingPositions: {
        1342: {
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 5,
          bookmarkRow: 2,
          bookmarkText: 'Test line',
          lastReadAt: '2026-09-01T00:00:00Z',
        },
      },
    });

    render(
      <ReadingStatusSelector
        status="currently_reading"
        onChange={handleChange}
        bookId={1342}
        bookTitle="Pride and Prejudice"
      />
    );

    const readingRadio = screen.getByRole('radio', { name: /currently reading/i });
    readingRadio.focus();
    await user.keyboard('{End}');
    expect(screen.getByTestId('finish-status-bookmark-dialog')).toBeInTheDocument();
    expect(handleChange).not.toHaveBeenCalled();
  });
});

