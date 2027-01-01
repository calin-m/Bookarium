import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import React from 'react';
import { BookshelfRecommendationsStrip } from './BookshelfRecommendationsStrip';
import type { CatalogBook } from '@/types/book.types';

const mockUseBooks = vi.fn();

vi.mock('@/hooks/queries/useBooks', () => ({
  useBooks: (params: unknown, options: unknown) => mockUseBooks(params, options),
}));

vi.mock('@/components/presentation/BookCard', () => ({
  BookCard: ({ book }: { book: CatalogBook }) => (
    <div data-testid={`rec-book-${book.id}`}>{book.title}</div>
  ),
}));

function makeBook(overrides: Partial<CatalogBook>): CatalogBook {
  return {
    id: 1,
    title: 'Sample',
    authors: [{ name: 'Author', birth_year: 1800, death_year: 1870 }],
    translators: [],
    subjects: ['Gothic fiction'],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 5000,
    ...overrides,
  };
}

let intersectionCallback: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;

describe('BookshelfRecommendationsStrip', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    intersectionCallback = null;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
          intersectionCallback = cb;
        }
        observe() {}
        disconnect() {}
      }
    );
    mockUseBooks.mockReturnValue({
      data: {
        results: [
          makeBook({ id: 84, title: 'Frankenstein' }),
          makeBook({ id: 345, title: 'Dracula', authors: [{ name: 'Stoker, Bram' }] }),
        ],
      },
      isLoading: false,
      isError: false,
    });
  });

  it('lazy-gates single-facet topic= + sort=popular fetch, excludes saved books, and toggles secondary genre', () => {
    const saved = [
      makeBook({ id: 84, title: 'Frankenstein', subjects: ['Gothic fiction'] }),
      makeBook({ id: 35, title: 'The Time Machine', subjects: ['Science fiction'] }),
    ];

    render(
      <BookshelfRecommendationsStrip
        savedBooks={saved}
        favoriteBooks={[saved[0]]}
        favoriteBookIds={[84]}
        bookRatings={{ 84: 5, 35: 4 }}
        bookStatuses={{}}
      />
    );

    // Before intersection, query is disabled and skeleton renders
    expect(mockUseBooks).toHaveBeenCalledWith(
      { topic: 'gothic', sort: 'popular' },
      { enabled: false }
    );
    expect(screen.getByTestId('bookshelf-recommendations-skeleton')).toBeInTheDocument();

    act(() => {
      intersectionCallback?.([{ isIntersecting: true }]);
    });

    // After intersection, exact CDN-shared params with no limit or exclude_ids
    expect(mockUseBooks).toHaveBeenLastCalledWith(
      { topic: 'gothic', sort: 'popular' },
      { enabled: true }
    );
    expect(screen.queryByTestId('rec-book-84')).not.toBeInTheDocument();
    expect(screen.getByTestId('rec-book-345')).toBeInTheDocument();

    // Toggle secondary genre pill
    fireEvent.click(screen.getByRole('button', { name: 'Science Fiction & Fantasy' }));
    expect(mockUseBooks).toHaveBeenLastCalledWith(
      { topic: 'science fiction', sort: 'popular' },
      { enabled: true }
    );
  });

  it('collapses cleanly to null when offline or when no unseen recommendations remain', () => {
    const saved = [makeBook({ id: 84, title: 'Frankenstein', subjects: ['Gothic fiction'] })];

    const { container, rerender } = render(
      <BookshelfRecommendationsStrip
        savedBooks={saved}
        favoriteBooks={[]}
        favoriteBookIds={[]}
        bookRatings={{}}
        bookStatuses={{}}
        isOffline={true}
      />
    );
    expect(container).toBeEmptyDOMElement();

    mockUseBooks.mockReturnValue({
      data: { results: [makeBook({ id: 84, title: 'Frankenstein' })] },
      isLoading: false,
      isError: false,
    });

    rerender(
      <BookshelfRecommendationsStrip
        savedBooks={saved}
        favoriteBooks={[]}
        favoriteBookIds={[]}
        bookRatings={{}}
        bookStatuses={{}}
        isOffline={false}
      />
    );
    act(() => {
      intersectionCallback?.([{ isIntersecting: true }]);
    });
    expect(screen.queryByTestId('bookshelf-recommendations-strip')).not.toBeInTheDocument();
  });
});
