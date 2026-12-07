beforeAll(() => {
  // JSDOM does not implement scrollIntoView; provide a no‑op stub.
  Element.prototype.scrollIntoView = () => {};
});

import { beforeAll, describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ReaderTocDrawer } from './ReaderTocDrawer';

describe('ReaderTocDrawer', () => {
  const chaptersMock = [
    { id: 0, title: 'Title & Preamble', displayTitle: 'Title & Preamble', content: '...', startPageNumber: 1, pageCount: 2 },
    { id: 1, title: 'Chapter 1: Loomings', displayTitle: 'Chapter 1: Loomings', content: '...', startPageNumber: 3, pageCount: 5 },
    { id: 2, title: 'Chapter 2: The Carpet-Bag', displayTitle: 'Chapter 2: The Carpet-Bag', content: '...', startPageNumber: 8, pageCount: 4 },
  ];

  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    chapters: chaptersMock,
    activeChapterIndex: 1,
    onSelectChapter: vi.fn(),
    bookTitle: 'Moby Dick',
    theme: 'sepia' as const,
  };

  it('renders table of contents with chapters and starting page badges', () => {
    render(<ReaderTocDrawer {...defaultProps} />);

    expect(screen.getByText('Table of Contents')).toBeInTheDocument();
    expect(screen.getByText('Moby Dick')).toHaveAttribute('title', 'Moby Dick');
    const chapterTitleEl = screen.getByText('Chapter 1: Loomings');
    expect(chapterTitleEl).toBeInTheDocument();
    expect(chapterTitleEl).toHaveAttribute('title', 'Chapter 1: Loomings');
    expect(chapterTitleEl).toHaveClass('line-clamp-2');
    expect(screen.getByText('p. 3')).toBeInTheDocument();
    expect(screen.getByText('p. 8')).toBeInTheDocument();
  });

  it('filters chapters based on search query and clears search query', () => {
    render(<ReaderTocDrawer {...defaultProps} />);

    const searchInput = screen.getByLabelText('Search chapters or sections');
    fireEvent.change(searchInput, { target: { value: 'Carpet' } });

    expect(screen.getByText('Chapter 2: The Carpet-Bag')).toBeInTheDocument();
    expect(screen.queryByText('Chapter 1: Loomings')).not.toBeInTheDocument();

    const clearBtn = screen.getByLabelText('Clear search');
    fireEvent.click(clearBtn);
    expect(screen.getByText('Chapter 1: Loomings')).toBeInTheDocument();
  });

  it('calls onSelectChapter and onClose when a chapter item is clicked', () => {
    const onSelectChapter = vi.fn();
    const onClose = vi.fn();

    render(
      <ReaderTocDrawer
        {...defaultProps}
        onSelectChapter={onSelectChapter}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByText('Chapter 2: The Carpet-Bag'));
    expect(onSelectChapter).toHaveBeenCalledWith(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes drawer on Escape key press', () => {
    const onClose = vi.fn();
    render(<ReaderTocDrawer {...defaultProps} onClose={onClose} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not render when isOpen is false', () => {
    const { container } = render(<ReaderTocDrawer {...defaultProps} isOpen={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders Illustration label for image-only plate chapters', () => {
    render(
      <ReaderTocDrawer
        {...defaultProps}
        chapters={[
          {
            id: 0,
            title: 'Frontispiece',
            displayTitle: 'Frontispiece',
            content: '',
            startPageNumber: 1,
            pageCount: 1,
          },
        ]}
      />
    );
    expect(screen.getByText('Illustration')).toBeInTheDocument();
  });

  it('uses flex-1 min-h-0 scrolling container so chapter lists fill responsive drawers cleanly', () => {
    render(<ReaderTocDrawer {...defaultProps} />);
    const firstChapterBtn = screen.getByTestId('chapter-item-0');
    const scrollWrapper = firstChapterBtn.parentElement?.parentElement;
    expect(scrollWrapper).toHaveClass('flex-1', 'min-h-0', 'overflow-y-auto');
  });
});
