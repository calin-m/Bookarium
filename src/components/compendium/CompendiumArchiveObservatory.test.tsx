import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CatalogTaxonomyItem, CorpusFullStats } from '@/types/catalog.types';
import { CompendiumArchiveObservatory } from './CompendiumArchiveObservatory';

const AUTHORS: CatalogTaxonomyItem[] = [
  {
    kind: 'author',
    slug: 'jane-austen',
    raw_value: 'Austen, Jane',
    label: 'Jane Austen',
    book_count: 42,
    us_book_count: 42,
    birth_year: 1775,
    death_year: 1817,
  },
];

const FULL_STATS: CorpusFullStats = {
  version: 1,
  totalVolumes: 78215,
  totalReads: 12000000,
  datedAuthorsCount: 480,
  distinctLanguages: 68,
  topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
  topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 42, reads: 350000 }],
  topSubjects: [{ label: 'Fiction', count: 24000 }],
  centuries: { antiquity: 800, c19: 38000 },
  formats: { txt: 70000, epub: 8215 },
  languages: { en: 62000, fr: 4000 },
  clearance: { us: 78215, life70: 68000, life80: 62000, life100: 55000 },
};

describe('CompendiumArchiveObservatory', () => {
  it('switches across all 4 observatory views and fires book/author callbacks', () => {
    const onSelectBookId = vi.fn();
    const onSelectAuthor = vi.fn();

    render(
      <CompendiumArchiveObservatory
        fullStats={FULL_STATS}
        authors={AUTHORS}
        readingLists={[]}
        categories={[]}
        onSelectBookId={onSelectBookId}
        onSelectAuthor={onSelectAuthor}
      />
    );

    expect(screen.getByTestId('observatory-scope-notice')).toHaveTextContent(
      /78,215 readable public-domain volumes/i
    );
    expect(screen.getByTestId('observatory-formats-donut')).toBeInTheDocument();
    expect(screen.getByTestId('observatory-languages-donut')).toBeInTheDocument();
    expect(screen.getByTestId('observatory-clearance-bars')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('observatory-tab-centuries'));
    expect(screen.getByText('Antiquity')).toBeInTheDocument();
    expect(screen.getByText('Fiction')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('observatory-tab-classics'));
    fireEvent.click(screen.getByTestId('observatory-pop-bar-1342'));
    expect(onSelectBookId).toHaveBeenCalledWith(1342);

    fireEvent.click(screen.getByTestId('observatory-tab-authors'));
    fireEvent.click(screen.getByTestId('observatory-author-bar-jane-austen'));
    expect(onSelectAuthor).toHaveBeenCalledWith('Austen, Jane');
  });

  it('renders directory-index fallback notice when fullStats is absent', () => {
    render(
      <CompendiumArchiveObservatory
        fullStats={null}
        isLoadingFullStats={true}
        authors={AUTHORS}
        readingLists={[]}
        categories={[]}
        onSelectBookId={vi.fn()}
        onSelectAuthor={vi.fn()}
      />
    );
    expect(screen.getByTestId('observatory-scope-notice')).toHaveTextContent(
      /directory-index summary/i
    );
    expect(screen.getByText(/Global 4-regime copyright clearance appears once/i)).toBeInTheDocument();
  });
});
