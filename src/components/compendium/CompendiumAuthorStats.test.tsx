import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumAuthorStats } from './CompendiumAuthorStats';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';

const sampleAuthors: CatalogTaxonomyItem[] = [
  {
    kind: 'author',
    slug: 'jane-austen',
    raw_value: 'Austen, Jane',
    label: 'Jane Austen',
    book_count: 10,
    us_book_count: 10,
    birth_year: 1775,
    death_year: 1817,
  },
  {
    kind: 'author',
    slug: 'mary-shelley',
    raw_value: 'Shelley, Mary Wollstonecraft',
    label: 'Mary Wollstonecraft Shelley',
    book_count: 8,
    us_book_count: 8,
    birth_year: 1797,
    death_year: 1851,
  },
];

const sampleWorks: CatalogBook[] = [
  {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: ['Courtship -- Fiction', 'England -- Fiction'],
    bookshelves: ['Best Books Ever Listings'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 50000,
    content_format: 'txt',
  },
  {
    id: 158,
    title: 'Emma',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [{ name: 'Translator, Test', birth_year: 1800, death_year: 1860 }],
    subjects: ['Courtship -- Fiction'],
    bookshelves: ['Best Books Ever Listings', 'Classic Romance'],
    languages: ['en', 'fr'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 20000,
    content_format: 'epub',
  },
];

describe('CompendiumAuthorStats', () => {
  it('renders KPI strip, sample notice, and switches cleanly across all 4 chart views with click-through', () => {
    const onSelectBook = vi.fn();
    const onSelectAuthor = vi.fn();
    const onSelectCollection = vi.fn();

    render(
      <CompendiumAuthorStats
        authorDisplayName="Jane Austen"
        country="RO"
        worksByAuthor={sampleWorks}
        relatedWorksCount={3}
        authorTaxonomy={sampleAuthors[0]}
        allAuthors={sampleAuthors}
        allCollections={[
          {
            kind: 'reading_list',
            slug: 'best-books-ever',
            raw_value: 'Best Books Ever Listings',
            label: 'Best Books Ever',
            book_count: 100,
            us_book_count: 100,
          },
        ]}
        contemporaries={[sampleAuthors[1]]}
        onSelectBook={onSelectBook}
        onSelectAuthor={onSelectAuthor}
        onSelectCollection={onSelectCollection}
      />
    );

    const statsSection = screen.getByTestId('compendium-author-stats');
    expect(statsSection).toBeInTheDocument();
    expect(statsSection).not.toHaveAttribute('data-no-swipe');
    expect(screen.getByLabelText('Author statistics chart views')).toHaveAttribute('data-no-swipe');
    expect(screen.getByTestId('author-stats-sample-notice')).toHaveTextContent(
      'Stats reflect 2 exact works from the top 48 fetched for RO (10 total indexed volumes).'
    );
    expect(screen.getByText('70,000')).toBeInTheDocument();
    expect(screen.getByText('In loaded sample')).toBeInTheDocument();
    expect(screen.getAllByText('#1')).toHaveLength(2);

    // View 1: Popularity rank badge & click-through to dossier (no pinned readout box)
    const emmaBar = screen.getByTestId('author-stats-pop-bar-158');
    expect(screen.queryByTestId('author-stats-popularity-readout')).not.toBeInTheDocument();
    expect(screen.getByTestId('author-stats-pop-bar-1342')).toHaveTextContent('#1');
    expect(emmaBar).toHaveTextContent('#2');
    fireEvent.click(emmaBar);
    expect(onSelectBook).toHaveBeenCalledWith(sampleWorks[1]);

    // View 2: Subjects & Themes + clickable Archive Shelves link
    fireEvent.click(screen.getByTestId('author-stats-tab-subjects'));
    const subjectsView = screen.getByTestId('author-stats-view-subjects');
    expect(subjectsView).toHaveTextContent('Courtship -- Fiction');
    expect(subjectsView).toHaveTextContent('Best Books Ever Listings');
    fireEvent.click(screen.getByTestId('author-stats-shelf-link-best-books-ever'));
    expect(onSelectCollection).toHaveBeenCalledWith('best-books-ever');

    // View 3: Formats & Languages semantic SVG donuts + authorship + 3-color clearance bars
    fireEvent.click(screen.getByTestId('author-stats-tab-formats'));
    expect(screen.getByTestId('author-stats-formats-donut')).toBeInTheDocument();
    expect(screen.getByTestId('author-stats-languages-donut')).toBeInTheDocument();
    expect(screen.getAllByRole('img')).toHaveLength(6);
    expect(screen.getByText(/Catalog US: 10\/10/)).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 works include credited translators/i)).toBeInTheDocument();
    expect(screen.getByText(/3 related mentions/i)).toBeInTheDocument();

    // View 4: Lifespan & Contemporaries Gantt + 3-tick axis + peer click-through
    fireEvent.click(screen.getByTestId('author-stats-tab-lifespan'));
    expect(screen.getByTestId('author-stats-timeline-primary-jane-austen')).toBeInTheDocument();
    expect(screen.getByTestId('author-stats-lifespan-axis')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('author-stats-timeline-peer-mary-shelley'));
    expect(onSelectAuthor).toHaveBeenCalledWith('Shelley, Mary Wollstonecraft');
  });

  it('renders full-catalog stats notice, Cleared/Restricted/Total stacked bars, and cold onSelectBookId click-through', () => {
    const onSelectBookId = vi.fn();
    render(
      <CompendiumAuthorStats
        authorDisplayName="Jane Austen"
        country="RO"
        worksByAuthor={sampleWorks}
        relatedWorksCount={0}
        authorTaxonomy={sampleAuthors[0]}
        allAuthors={sampleAuthors}
        contemporaries={[]}
        fullStats={{
          version: 1,
          totalVolumes: 330,
          totalReads: 450000,
          topWorks: [{ id: 8888, title: 'Unloaded Omnibus', downloadCount: 99000 }],
          topSubjects: [{ label: 'Literature', count: 120 }],
          topBookshelves: [{ label: 'Classics', count: 40 }],
          formats: { txt: 300, epub: 30 },
          languages: { en: 320, fr: 10 },
          authorship: { solo: 310, coAuthored: 20, translated: 15 },
          clearance: { us: 330, life70: 290, life80: 260, life100: 240 },
        }}
        onSelectBook={vi.fn()}
        onSelectBookId={onSelectBookId}
        onSelectAuthor={vi.fn()}
      />
    );

    expect(screen.getByTestId('author-stats-sample-notice')).toHaveTextContent(
      'Full catalog stats across all 330 indexed volumes (weekly snapshot).'
    );
    expect(screen.getByText('450,000')).toBeInTheDocument();

    expect(screen.getByText('Across all indexed works')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('author-stats-pop-bar-8888'));
    expect(onSelectBookId).toHaveBeenCalledWith(8888);

    fireEvent.click(screen.getByTestId('author-stats-tab-formats'));
    expect(screen.getByRole('heading', { level: 2, name: 'Authorship Split' })).toBeInTheDocument();
    const clearanceBars = screen.getByTestId('author-stats-clearance-bars');
    expect(clearanceBars).toHaveTextContent('290 cleared · 40 restricted · 330 total');
    expect(clearanceBars).toHaveTextContent('240 cleared · 90 restricted · 330 total');
  });

  it('handles empty read counts, missing subjects, and undated authors gracefully', () => {
    const emptyWork: CatalogBook = {
      ...sampleWorks[0],
      id: 900,
      download_count: 0,
      subjects: [],
      bookshelves: [],
      languages: [],
    };
    render(
      <CompendiumAuthorStats
        authorDisplayName="Undated Author"
        country="US"
        worksByAuthor={[emptyWork]}
        relatedWorksCount={0}
        authorTaxonomy={null}
        allAuthors={[]}
        contemporaries={[]}
        onSelectBook={vi.fn()}
        onSelectAuthor={vi.fn()}
      />
    );

    expect(screen.getByText(/No read counts were recorded/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('author-stats-tab-subjects'));
    expect(screen.getByText(/No subject classifications available/i)).toBeInTheDocument();
    expect(screen.getByText(/No archive bookshelves assigned/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('author-stats-tab-formats'));
    expect(screen.getByText(/No records available in this sample/i)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('author-stats-tab-lifespan'));
    expect(screen.getByText(/Lifespan dates are not recorded/i)).toBeInTheDocument();
  });
});
