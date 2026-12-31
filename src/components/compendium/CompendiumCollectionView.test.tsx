import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompendiumCollectionView } from './CompendiumCollectionView';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { client, ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>) };
}

const readingList: CatalogTaxonomyItem = {
  kind: 'reading_list',
  slug: 'harvard-classics',
  raw_value: 'Harvard Classics',
  label: 'Harvard Classics',
  book_count: 52,
  us_book_count: 52,
};

const siblingList: CatalogTaxonomyItem = {
  kind: 'reading_list',
  slug: 'best-books-ever',
  raw_value: 'Best Books Ever Listings',
  label: 'Best Books Ever',
  book_count: 100,
  us_book_count: 100,
};

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Fiction'],
  bookshelves: ['Harvard Classics'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

describe('CompendiumCollectionView', () => {
  it('renders metadata, public page link, sibling pills, sort dropdown, capped-48 notice, and opens book dossiers', () => {
    const onOpenCollection = vi.fn();
    const onOpenBookDossier = vi.fn();
    const onCollectionSortChange = vi.fn();
    const fortyEightBooks = Array.from({ length: 48 }, (_, idx) => ({
      ...sampleBook,
      id: 1000 + idx,
      title: `Classic Volume ${idx + 1}`,
    }));

    renderWithQuery(
      <CompendiumCollectionView
        selectedCollectionParam="harvard-classics"
        selectedCollectionTaxonomy={readingList}
        siblingCollections={[readingList, siblingList]}
        country="US"
        isNetworkOffline={false}
        collectionSort="popular"
        onCollectionSortChange={onCollectionSortChange}
        books={fortyEightBooks}
        isLoadingBooks={false}
        isPlaceholderBooks={false}
        isBooksError={false}
        onOpenCollection={onOpenCollection}
        onOpenBookDossier={onOpenBookDossier}
      />
    );

    expect(screen.getByTestId('compendium-collection-view')).toBeInTheDocument();
    expect(screen.getByText('52 indexed volumes')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Public Collection Page →' })).toHaveAttribute(
      'href',
      '/collections/harvard-classics'
    );
    expect(screen.getByTestId('compendium-collection-capped-notice')).toHaveTextContent(
      'Showing top 48 of 52 indexed volumes'
    );
    expect(screen.getByRole('link', { name: 'Open in Catalog →' })).toHaveAttribute(
      'href',
      '/?bookshelf=Harvard%20Classics'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Best Books Ever' }));
    expect(onOpenCollection).toHaveBeenCalledWith('best-books-ever');

    fireEvent.change(screen.getByTestId('compendium-collection-sort-select'), {
      target: { value: 'descending' },
    });
    expect(onCollectionSortChange).toHaveBeenCalledWith('descending');

    fireEvent.click(screen.getByTestId('compendium-collection-book-1000'));
    expect(onOpenBookDossier).toHaveBeenCalledWith(fortyEightBooks[0]);
  });

  it('renders unknown collection, loading skeleton, error, and offline/empty states', () => {
    const baseProps = {
      selectedCollectionParam: 'missing-list',
      selectedCollectionTaxonomy: null,
      siblingCollections: [],
      country: 'RO',
      isNetworkOffline: false,
      collectionSort: 'popular' as const,
      onCollectionSortChange: vi.fn(),
      books: [],
      isLoadingBooks: false,
      isPlaceholderBooks: false,
      isBooksError: false,
      onOpenCollection: vi.fn(),
      onOpenBookDossier: vi.fn(),
    };

    const { rerender, client } = renderWithQuery(<CompendiumCollectionView {...baseProps} />);
    expect(screen.getByTestId('compendium-collection-empty')).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          {...baseProps}
          selectedCollectionParam="harvard-classics"
          selectedCollectionTaxonomy={readingList}
          isLoadingBooks={true}
        />
      </QueryClientProvider>
    );
    expect(screen.getByText('Loading volumes for Harvard Classics…')).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          {...baseProps}
          selectedCollectionParam="harvard-classics"
          selectedCollectionTaxonomy={readingList}
          isBooksError={true}
        />
      </QueryClientProvider>
    );
    expect(
      screen.getByText('Unable to load collection volumes right now. Please try again.')
    ).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          {...baseProps}
          selectedCollectionParam="harvard-classics"
          selectedCollectionTaxonomy={readingList}
          isNetworkOffline={true}
        />
      </QueryClientProvider>
    );
    expect(
      screen.getByText('Connect to the internet to browse live volumes in Harvard Classics.')
    ).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          {...baseProps}
          selectedCollectionParam="harvard-classics"
          selectedCollectionTaxonomy={readingList}
          isNetworkOffline={false}
        />
      </QueryClientProvider>
    );
    expect(
      screen.getByText('No volumes in Harvard Classics were cleared for RO in this batch.')
    ).toBeInTheDocument();
  });

  it('switches to lazy Statistics sub-tab, unblocks on cached fullStats, and resets on collection switch', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['catalog-collection-stats', 'reading_list', 'harvard-classics'], {
      kind: 'reading_list',
      slug: 'harvard-classics',
      source: 'supabase',
      stats: {
        version: 1,
        totalVolumes: 52,
        totalReads: 250000,
        uniqueAuthors: 18,
        distinctLanguages: 4,
        topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
        topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 5, reads: 90000 }],
        topSubjects: [{ label: 'Fiction', count: 40 }],
        eras: { c19: 30, c18: 22 },
        formats: { txt: 48, epub: 4 },
        languages: { en: 48, fr: 4 },
        clearance: { us: 52, life70: 50, life80: 48, life100: 45 },
      },
    });

    const { rerender } = render(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          selectedCollectionParam="harvard-classics"
          selectedCollectionTaxonomy={readingList}
          siblingCollections={[readingList, siblingList]}
          country="US"
          isNetworkOffline={false}
          collectionSort="popular"
          onCollectionSortChange={vi.fn()}
          books={[]}
          isLoadingBooks={true}
          isPlaceholderBooks={false}
          isBooksError={false}
          onOpenCollection={vi.fn()}
          onOpenBookDossier={vi.fn()}
        />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByTestId('compendium-collection-tab-statistics'));
    expect(await screen.findByTestId('compendium-collection-stats')).toBeInTheDocument();
    expect(screen.queryByText('Loading volumes for Harvard Classics…')).not.toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumCollectionView
          selectedCollectionParam="best-books-ever"
          selectedCollectionTaxonomy={siblingList}
          siblingCollections={[readingList, siblingList]}
          country="US"
          isNetworkOffline={false}
          collectionSort="popular"
          onCollectionSortChange={vi.fn()}
          books={[sampleBook]}
          isLoadingBooks={false}
          isPlaceholderBooks={false}
          isBooksError={false}
          onOpenCollection={vi.fn()}
          onOpenBookDossier={vi.fn()}
        />
      </QueryClientProvider>
    );

    expect(screen.getByTestId('compendium-collection-tab-volumes')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });
});
