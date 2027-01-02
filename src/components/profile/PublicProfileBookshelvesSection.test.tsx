import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PublicProfileBookshelvesSection } from './PublicProfileBookshelvesSection';
import type { PublicBookshelfWithItems } from './PublicProfileView';

describe('PublicProfileBookshelvesSection', () => {
  it('renders empty state cleanly when scholar has zero public bookshelves', () => {
    render(
      <PublicProfileBookshelvesSection
        bookshelves={[]}
        isOffline={false}
        isBookOffline={() => false}
        renderBookSymposiumControl={vi.fn(() => null)}
      />
    );

    expect(screen.getByText('0 Shelves')).toBeInTheDocument();
    expect(
      screen.getByText('No public bookshelves published by this scholar yet.')
    ).toBeInTheDocument();
  });

  it('renders shelf items, offline-unavailable guards, empty shelves, and symposium slots', () => {
    const bookshelves: PublicBookshelfWithItems[] = [
      {
        id: 'shelf-1',
        name: 'Victorian Classics',
        description: 'Selected 19th century novels',
        items: [
          { book_id: 1342, book_title: 'Pride and Prejudice', book_authors: ['Jane Austen'] },
          { book_id: 84, book_title: 'Frankenstein', book_authors: [] },
        ],
      },
      {
        id: 'shelf-2',
        name: 'Empty Shelf',
        description: null,
        items: [],
      },
    ];

    render(
      <PublicProfileBookshelvesSection
        bookshelves={bookshelves}
        isOffline={true}
        isBookOffline={(id) => id === 1342}
        renderBookSymposiumControl={(id, title) => (
          <span data-testid={`sym-ctrl-${id}`}>{title}</span>
        )}
      />
    );

    expect(screen.getByText('2 Shelves')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read Pride and Prejudice' })).toHaveAttribute('href', '/read/1342');
    expect(screen.getByTestId('public-shelf-offline-badge-84')).toBeInTheDocument();
    expect(screen.getByTestId('public-shelf-read-disabled-84')).toBeDisabled();
    expect(screen.getByText('Anonymous')).toBeInTheDocument();
    expect(screen.getByTestId('sym-ctrl-1342')).toHaveTextContent('Pride and Prejudice');
    expect(screen.getByText('This shelf contains no public volumes yet.')).toBeInTheDocument();
  });
});
