import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BookIdCopyChip } from './BookIdCopyChip';

describe('BookIdCopyChip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('copies #<bookId>, toggles confirmation state, and stops propagation on click/key', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    const parentClick = vi.fn();
    const parentKeyDown = vi.fn();
    render(
      <div onClick={parentClick} onKeyDown={parentKeyDown}>
        <BookIdCopyChip bookId={1342} />
      </div>
    );

    const btn = screen.getByTestId('book-card-copy-id-1342');
    fireEvent.keyDown(btn, { key: 'Enter' });
    expect(parentKeyDown).not.toHaveBeenCalled();

    fireEvent.click(btn);
    expect(parentClick).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith('#1342');
    expect(btn).toHaveTextContent('Copied');
  });
});
