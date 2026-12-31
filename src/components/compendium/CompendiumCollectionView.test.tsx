import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumCollectionView } from './CompendiumCollectionView';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';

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

    render(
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

    const { rerender } = render(<CompendiumCollectionView {...baseProps} />);
    expect(screen.getByTestId('compendium-collection-empty')).toBeInTheDocument();

    rerender(
      <CompendiumCollectionView
        {...baseProps}
        selectedCollectionParam="harvard-classics"
        selectedCollectionTaxonomy={readingList}
        isLoadingBooks={true}
      />
    );
    expect(screen.getByText('Loading volumes for Harvard Classics…')).toBeInTheDocument();

    rerender(
      <CompendiumCollectionView
        {...baseProps}
        selectedCollectionParam="harvard-classics"
        selectedCollectionTaxonomy={readingList}
        isBooksError={true}
      />
    );
    expect(
      screen.getByText('Unable to load collection volumes right now. Please try again.')
    ).toBeInTheDocument();

    rerender(
      <CompendiumCollectionView
        {...baseProps}
        selectedCollectionParam="harvard-classics"
        selectedCollectionTaxonomy={readingList}
        isNetworkOffline={true}
      />
    );
    expect(
      screen.getByText('Connect to the internet to browse live volumes in Harvard Classics.')
    ).toBeInTheDocument();

    rerender(
      <CompendiumCollectionView
        {...baseProps}
        selectedCollectionParam="harvard-classics"
        selectedCollectionTaxonomy={readingList}
        isNetworkOffline={false}
      />
    );
    expect(
      screen.getByText('No volumes in Harvard Classics were cleared for RO in this batch.')
    ).toBeInTheDocument();
  });
});
