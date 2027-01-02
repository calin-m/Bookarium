import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BookCardTopicPills } from './BookCardTopicPills';

describe('BookCardTopicPills', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders primary topic pills, opens popover with ARIA, handles click/Escape/outside dismiss', () => {
    const onTopicClick = vi.fn();
    render(
      <div>
        <button type="button">Outside</button>
        <BookCardTopicPills
          bookId={1342}
          bookTitle="Pride and Prejudice"
          subjects={['Fiction', 'Romance', 'Courtship', 'England', 'Social Life', 'Humor']}
          bookshelves={['Best Books Ever']}
          onTopicClick={onTopicClick}
        />
      </div>
    );

    const overflowButtons = screen.getAllByRole('button', { name: /View \d+ more topics/i });
    expect(overflowButtons.length).toBeGreaterThan(0);
    const trigger = overflowButtons[0];
    expect(trigger).toHaveAttribute('aria-haspopup', 'true');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = screen.getByRole('dialog', { name: 'All topics for Pride and Prejudice' });
    expect(dialog).toHaveAttribute('id', 'book-card-topics-popover-1342');
    expect(screen.getByRole('button', { name: 'Close topic list' })).toHaveFocus();

    // Escape closes popover and restores focus to trigger
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Outside pointerdown closes popover
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Clicking a tag inside popover calls onTopicClick and closes popover
    fireEvent.click(trigger);
    const humorBtn = screen.getByRole('button', { name: 'Humor' });
    fireEvent.click(humorBtn);
    expect(onTopicClick).toHaveBeenCalledWith('Humor');
  });
});
