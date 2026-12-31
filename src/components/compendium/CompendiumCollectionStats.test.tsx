import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem, CollectionFullStats } from '@/types/catalog.types';
import { CompendiumCollectionStats } from './CompendiumCollectionStats';

const COLLECTION: CatalogTaxonomyItem = {
  kind: 'reading_list',
  slug: 'best-books-ever',
  raw_value: 'Best Books Ever Listings',
  label: 'Best Books Ever',
  book_count: 120,
  us_book_count: 120,
};

const FULL_STATS: CollectionFullStats = {
  version: 1,
  totalVolumes: 120,
  totalReads: 540000,
  uniqueAuthors: 45,
  distinctLanguages: 14,
  topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
  topAuthors: [
    { name: 'Jane Austen', slug: 'jane-austen', count: 8, reads: 120000 },
    { name: 'Unranked Writer', slug: null, count: 3, reads: 4000 },
  ],
  topSubjects: [{ label: 'Fiction', count: 95 }],
  eras: { c19: 70, antiquity: 20 },
  formats: { txt: 100, epub: 20 },
  languages: { en: 90, fr: 10 },
  clearance: { us: 120, life70: 110, life80: 100, life100: 95 },
};

describe('CompendiumCollectionStats', () => {
  it('renders 4 KPIs, switches across all 4 views, and triggers book/author callbacks', () => {
    const onSelectBook = vi.fn();
    const onSelectBookId = vi.fn();
    const onSelectAuthor = vi.fn();

    render(
      <CompendiumCollectionStats
        collectionDisplayName="Best Books Ever"
        country="US"
        books={[] as CatalogBook[]}
        collectionTaxonomy={COLLECTION}
        siblingCollections={[COLLECTION]}
        allAuthors={[
          {
            kind: 'author',
            slug: 'jane-austen',
            raw_value: 'Austen, Jane',
            label: 'Jane Austen',
            book_count: 42,
            us_book_count: 42,
          },
        ]}
        fullStats={FULL_STATS}
        onSelectBook={onSelectBook}
        onSelectBookId={onSelectBookId}
        onSelectAuthor={onSelectAuthor}
      />
    );

    expect(screen.getByTestId('collection-stats-sample-notice')).toHaveTextContent(
      /Full collection stats across all 120 indexed volumes/i
    );
    fireEvent.click(screen.getByTestId('collection-stats-pop-bar-1342'));
    expect(onSelectBookId).toHaveBeenCalledWith(1342);

    fireEvent.click(screen.getByTestId('collection-stats-tab-authors'));
    fireEvent.click(screen.getByTestId('collection-stats-author-bar-jane-austen'));
    expect(onSelectAuthor).toHaveBeenCalledWith('Austen, Jane');

    fireEvent.click(screen.getByTestId('collection-stats-tab-subjects'));
    expect(screen.getByText('Historical Era Spread (2)')).toBeInTheDocument();
    expect(screen.getByText('Antiquity')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('collection-stats-tab-formats'));
    expect(screen.getByTestId('collection-stats-formats-donut')).toBeInTheDocument();
    expect(screen.getByTestId('collection-stats-languages-donut')).toBeInTheDocument();
    expect(screen.getByTestId('collection-stats-clearance-bars')).toBeInTheDocument();
  });
});
