import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  CompendiumAuthorsGridPanel,
  CompendiumHubDirectoryGrid,
  CompendiumPaginationFooter,
  CompendiumTaxonomyGridPanel,
  CompendiumTimelinePanel,
} from './CompendiumArchivePanels';
import type { CompendiumTimelineBucket } from '@/lib/compendium-utils';

const sampleBuckets: CompendiumTimelineBucket[] = [
  {
    id: 'c18',
    label: '18th Century',
    rangeLabel: '1700–1799',
    startYear: 1700,
    endYear: 1799,
    authors: [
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
    ],
  },
  {
    id: 'c19',
    label: '19th Century',
    rangeLabel: '1800–1899',
    startYear: 1800,
    endYear: 1899,
    authors: [
      {
        kind: 'author',
        slug: 'leo-tolstoy',
        raw_value: 'Tolstoy, Leo, graf',
        label: 'Leo Tolstoy',
        book_count: 42,
        us_book_count: 42,
        birth_year: 1828,
        death_year: 1910,
      },
    ],
  },
];

describe('CompendiumArchivePanels', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('supports default pagination (Prev/Jump/Next/pageSize) and Load More switching in footer', () => {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    const onBrowseModeChange = vi.fn();
    const onShowMore = vi.fn();

    const { rerender } = render(
      <CompendiumPaginationFooter
        totalItems={60}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        onBrowseModeChange={onBrowseModeChange}
        onShowMore={onShowMore}
      />
    );

    expect(screen.getByText('Showing 1–24 of 60')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('compendium-next-page-btn'));
    expect(onPageChange).toHaveBeenCalledWith(2);

    const jumpInput = screen.getByTestId('compendium-page-jump-input');
    fireEvent.change(jumpInput, { target: { value: '3' } });
    fireEvent.submit(jumpInput.closest('form')!);
    expect(onPageChange).toHaveBeenCalledWith(3);

    fireEvent.click(screen.getByTestId('compendium-page-size-12'));
    expect(onPageSizeChange).toHaveBeenCalledWith(12);

    fireEvent.click(screen.getByTestId('compendium-mode-load-more-btn'));
    expect(onBrowseModeChange).toHaveBeenCalledWith('load_more');

    rerender(
      <CompendiumPaginationFooter
        totalItems={60}
        browseMode="load_more"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        onBrowseModeChange={onBrowseModeChange}
        onShowMore={onShowMore}
      />
    );
    expect(screen.getByTestId('compendium-show-more-btn')).toHaveTextContent('Show more (36 remaining)');
    fireEvent.click(screen.getByTestId('compendium-show-more-btn'));
    expect(onShowMore).toHaveBeenCalledTimes(1);
  });

  it('renders chronological Timeline buckets, Century Jump Bar, and author drill-down', () => {
    const onSelectBucket = vi.fn();
    const onOpenAuthor = vi.fn();
    const onShowMore = vi.fn();

    const { rerender } = render(
      <CompendiumTimelinePanel
        buckets={sampleBuckets}
        selectedBucketId=""
        onSelectBucket={onSelectBucket}
        browseMode="load_more"
        currentPage={1}
        pageSize={24}
        visibleCount={1}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={onShowMore}
        onOpenAuthor={onOpenAuthor}
      />
    );

    expect(screen.getByTestId('compendium-timeline-panel')).toBeInTheDocument();
    expect(screen.getByTestId('compendium-timeline-histogram')).toBeInTheDocument();
    expect(screen.getByTestId('compendium-timeline-author-jane-austen')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-timeline-author-leo-tolstoy')).not.toBeInTheDocument();

    // Histogram toggle (Authors -> Volumes) and bar click filter
    expect(screen.getByTestId('timeline-histogram-bar-c19')).toHaveTextContent('1');
    fireEvent.click(screen.getByTestId('timeline-histogram-metric-volumes'));
    expect(screen.getByTestId('timeline-histogram-bar-c19')).toHaveTextContent('42');
    fireEvent.click(screen.getByTestId('timeline-histogram-bar-c18'));
    expect(onSelectBucket).toHaveBeenCalledWith('c18');

    fireEvent.click(screen.getByRole('button', { name: /19th Century \(1\)/i }));
    expect(onSelectBucket).toHaveBeenCalledWith('c19');

    fireEvent.click(screen.getByTestId('compendium-show-more-btn'));
    expect(onShowMore).toHaveBeenCalledTimes(1);

    rerender(
      <CompendiumTimelinePanel
        buckets={sampleBuckets}
        selectedBucketId="c19"
        onSelectBucket={onSelectBucket}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={onShowMore}
        onOpenAuthor={onOpenAuthor}
      />
    );

    fireEvent.click(screen.getByTestId('compendium-timeline-author-leo-tolstoy'));
    expect(onOpenAuthor).toHaveBeenCalledWith('Tolstoy, Leo, graf');
  });

  it('renders Authors, shared Taxonomy, and Hub Directory grids cleanly', () => {
    const onOpenAuthor = vi.fn();
    render(
      <>
        <CompendiumAuthorsGridPanel
          authors={sampleBuckets[0].authors}
          browseMode="pagination"
          currentPage={1}
          pageSize={24}
          visibleCount={24}
          onPageChange={vi.fn()}
          onPageSizeChange={vi.fn()}
          onBrowseModeChange={vi.fn()}
          onShowMore={vi.fn()}
          onOpenAuthor={onOpenAuthor}
        />
        <CompendiumTaxonomyGridPanel
          items={[
            {
              kind: 'reading_list',
              slug: 'harvard-classics',
              raw_value: 'Harvard Classics',
              label: 'Harvard Classics',
              book_count: 50,
              us_book_count: 50,
            },
          ]}
          browseMode="pagination"
          currentPage={1}
          pageSize={24}
          visibleCount={24}
          onPageChange={vi.fn()}
          onPageSizeChange={vi.fn()}
          onBrowseModeChange={vi.fn()}
          onShowMore={vi.fn()}
        />
        <CompendiumHubDirectoryGrid
          kind="genres"
          genres={[
            { slug: 'fiction', label: 'Fiction', bookCount: 14210 },
            { slug: 'poetry', label: 'Poetry', bookCount: null },
          ]}
        />
        <CompendiumHubDirectoryGrid
          kind="languages"
          languages={[
            { code: 'en', label: 'English', englishName: 'English', bookCount: 60000 },
            { code: 'fr', label: 'French (Français)', englishName: 'French', bookCount: 4000 },
            { code: 'de', label: 'German (Deutsch)', englishName: 'German', bookCount: 2000 },
            { code: 'es', label: 'Spanish (Español)', englishName: 'Spanish', bookCount: 1000 },
            { code: 'it', label: 'Italian (Italiano)', englishName: 'Italian', bookCount: 500 },
            { code: 'la', label: 'Latin', englishName: 'Latin', bookCount: 500 },
          ]}
        />
        <CompendiumHubDirectoryGrid
          kind="eras"
          eras={[
            {
              slug: 'victorian',
              label: '19th Century Victorian',
              startYear: 1800,
              endYear: 1900,
              introCopy: 'Golden age.',
              bookCount: 25000,
              authorCount: 120,
            },
            {
              slug: 'antiquity',
              label: 'Antiquity',
              startYear: -800,
              endYear: 500,
              introCopy: 'Ancient works.',
              bookCount: null,
              authorCount: 8,
            },
          ]}
        />
      </>
    );

    fireEvent.click(screen.getByRole('button', { name: /Jane Austen/i }));
    expect(onOpenAuthor).toHaveBeenCalledWith('Austen, Jane');
    expect(screen.getByRole('link', { name: /Harvard Classics/i })).toHaveAttribute(
      'href',
      '/collections/harvard-classics'
    );
    expect(screen.getByRole('link', { name: /Fiction\s*14,210 volumes/i })).toHaveAttribute(
      'href',
      '/genres/fiction'
    );
    expect(screen.getByRole('link', { name: /Poetry\s*Explore genre/i })).toHaveAttribute(
      'href',
      '/genres/poetry'
    );
    expect(screen.getByTestId('compendium-language-share-bar')).toHaveTextContent(/Other \(1\)/i);
    expect(screen.getByTestId('compendium-era-distribution-bar')).toHaveTextContent(
      /Corpus Across 6 Historical Eras/i
    );
    expect(screen.getByRole('link', { name: /English/i })).toHaveAttribute('href', '/languages/en');
  });

  it('handles Prev, focus/blur/invalid jump clamping, BCE/single-date lifespans, and empty timeline buckets', () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <CompendiumPaginationFooter
        totalItems={0}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
      />
    );
    expect(screen.queryByTestId('compendium-pagination-footer')).not.toBeInTheDocument();

    rerender(
      <CompendiumPaginationFooter
        totalItems={72}
        browseMode="pagination"
        currentPage={2}
        pageSize={24}
        visibleCount={24}
        onPageChange={onPageChange}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('compendium-prev-page-btn'));
    expect(onPageChange).toHaveBeenCalledWith(1);

    const jumpInput = screen.getByTestId('compendium-page-jump-input');
    fireEvent.focus(jumpInput);
    fireEvent.change(jumpInput, { target: { value: 'abc' } });
    fireEvent.blur(jumpInput);
    expect(jumpInput).toHaveValue('2');

    // Empty timeline buckets state
    rerender(
      <CompendiumTimelinePanel
        buckets={[]}
        selectedBucketId=""
        onSelectBucket={vi.fn()}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
      />
    );
    expect(screen.getByText(/No dated authors match these filters/i)).toBeInTheDocument();

    // BCE, birth-only, death-only, and All Periods button
    const onSelectBucket = vi.fn();
    rerender(
      <CompendiumTimelinePanel
        buckets={[
          {
            id: 'antiquity',
            label: 'Antiquity',
            rangeLabel: 'Before 500',
            startYear: -1000,
            endYear: 500,
            authors: [
              {
                kind: 'author',
                slug: 'homer',
                raw_value: 'Homer',
                label: 'Homer',
                book_count: 15,
                us_book_count: 15,
                birth_year: -800,
                death_year: -701,
              },
              {
                kind: 'author',
                slug: 'death-only',
                raw_value: 'Death Only',
                label: 'Death Only',
                book_count: 4,
                us_book_count: 4,
                birth_year: null,
                death_year: 400,
              },
              {
                kind: 'author',
                slug: 'birth-only',
                raw_value: 'Birth Only',
                label: 'Birth Only',
                book_count: 3,
                us_book_count: 3,
                birth_year: -400,
                death_year: null,
              },
              {
                kind: 'author',
                slug: 'undated',
                raw_value: 'Undated',
                label: 'Undated',
                book_count: 2,
                us_book_count: 2,
                birth_year: null,
                death_year: null,
              },
            ],
          },
        ]}
        selectedBucketId="antiquity"
        onSelectBucket={onSelectBucket}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
      />
    );
    expect(screen.getByText(/800 BCE–701 BCE/)).toBeInTheDocument();
    expect(screen.getByText(/d\. 400/)).toBeInTheDocument();
    expect(screen.getByText(/b\. 400 BCE/)).toBeInTheDocument();
    expect(screen.getByText(/Dates unknown/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All Periods' }));
    expect(onSelectBucket).toHaveBeenCalledWith('');
  });

  it('renders shared empty states with Reset filters callback and aligned card elevation/grid classes across directory panels', () => {
    const onResetFilters = vi.fn();

    const { rerender } = render(
      <CompendiumTimelinePanel
        buckets={[]}
        selectedBucketId=""
        onSelectBucket={vi.fn()}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
        onResetFilters={onResetFilters}
      />
    );
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No dated authors match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(1);

    rerender(
      <CompendiumAuthorsGridPanel
        authors={[]}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
        onResetFilters={onResetFilters}
      />
    );
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No authors match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(2);

    rerender(
      <CompendiumTaxonomyGridPanel
        items={[]}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        emptyMessage="No reading lists match these filters."
        onResetFilters={onResetFilters}
      />
    );
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No reading lists match these filters.'
    );
    expect(screen.getByTestId('compendium-empty-state').parentElement?.className).toContain(
      'xl:grid-cols-4'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(3);

    rerender(
      <CompendiumTaxonomyGridPanel
        items={[]}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
      />
    );
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No collections match these filters.'
    );
    expect(screen.queryByTestId('compendium-empty-reset-btn')).not.toBeInTheDocument();

    rerender(<CompendiumHubDirectoryGrid kind="genres" genres={[]} onResetFilters={onResetFilters} />);
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No genres match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(4);

    rerender(
      <CompendiumHubDirectoryGrid kind="languages" languages={[]} onResetFilters={onResetFilters} />
    );
    expect(screen.getByTestId('compendium-empty-state')).toHaveTextContent(
      'No languages match these filters.'
    );
    fireEvent.click(screen.getByTestId('compendium-empty-reset-btn'));
    expect(onResetFilters).toHaveBeenCalledTimes(5);

    rerender(
      <CompendiumHubDirectoryGrid
        kind="genres"
        genres={[{ slug: 'fiction', label: 'Fiction' }]}
      />
    );
    const genreLink = screen.getByRole('link', { name: /Fiction/i });
    expect(genreLink.className).toContain('shadow-booksaw');
    expect(genreLink.className).toContain('hover:shadow-booksaw-hover');

    rerender(
      <CompendiumHubDirectoryGrid
        kind="languages"
        languages={[{ code: 'fr', label: 'Français', englishName: 'French' }]}
      />
    );
    const langLink = screen.getByRole('link', { name: /Français/i });
    expect(langLink.className).toContain('shadow-booksaw');
    expect(langLink.className).toContain('hover:shadow-booksaw-hover');

    rerender(
      <CompendiumTimelinePanel
        buckets={sampleBuckets}
        selectedBucketId=""
        onSelectBucket={vi.fn()}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
      />
    );
    expect(screen.getByTestId('compendium-timeline-author-jane-austen').className).toContain(
      'hover:shadow-booksaw-hover'
    );

    // COMP-9 & COMP-10: BCE era formatting, singular volume pluralization, and hidden 1-page Prev/Next nav
    rerender(<CompendiumHubDirectoryGrid kind="eras" />);
    expect(screen.getByText('800 BCE–500')).toBeInTheDocument();

    rerender(
      <CompendiumAuthorsGridPanel
        authors={[
          {
            kind: 'author',
            slug: 'solo-author',
            raw_value: 'Solo, Author',
            label: 'Author Solo',
            book_count: 1,
            us_book_count: 1,
          },
        ]}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenAuthor={vi.fn()}
      />
    );
    expect(screen.getByText('1 volume →')).toBeInTheDocument();
    expect(screen.queryByTestId('compendium-prev-page-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('compendium-next-page-btn')).not.toBeInTheDocument();

    // COMP-12: Optional onOpenCollection intercepts plain clicks while routing href to ?collection=
    const onOpenCollection = vi.fn();
    rerender(
      <CompendiumTaxonomyGridPanel
        items={[
          {
            kind: 'reading_list',
            slug: 'harvard-classics',
            raw_value: 'Harvard Classics',
            label: 'Harvard Classics',
            book_count: 50,
            us_book_count: 50,
          },
        ]}
        browseMode="pagination"
        currentPage={1}
        pageSize={24}
        visibleCount={24}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        onBrowseModeChange={vi.fn()}
        onShowMore={vi.fn()}
        onOpenCollection={onOpenCollection}
      />
    );
    const colLink = screen.getByRole('link', { name: /Harvard Classics/i });
    expect(colLink).toHaveAttribute('href', '/compendium?collection=harvard-classics');
    fireEvent.click(colLink);
    expect(onOpenCollection).toHaveBeenCalledWith('harvard-classics');
  });
});
