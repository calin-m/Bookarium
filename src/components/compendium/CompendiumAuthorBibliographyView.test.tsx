import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompendiumAuthorBibliographyView } from './CompendiumAuthorBibliographyView';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';

const sampleAuthor: CatalogTaxonomyItem = {
  kind: 'author',
  slug: 'jane-austen',
  raw_value: 'Austen, Jane',
  label: 'Jane Austen',
  book_count: 12,
  us_book_count: 12,
  birth_year: 1775,
  death_year: 1817,
};

const peerAuthor: CatalogTaxonomyItem = {
  kind: 'author',
  slug: 'mary-shelley',
  raw_value: 'Shelley, Mary',
  label: 'Mary Shelley',
  book_count: 6,
  us_book_count: 6,
  birth_year: 1797,
  death_year: 1851,
};

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction'],
  bookshelves: ['Best Books Ever'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

const relatedBook: CatalogBook = {
  ...sampleBook,
  id: 9999,
  title: 'A Companion to Jane Austen',
  authors: [{ name: 'Smith, John' }],
};

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('CompendiumAuthorBibliographyView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders metadata, contemporaries, Works & Related grids, and handles drill-down actions', () => {
    const onOpenAuthor = vi.fn();
    const onOpenBookDossier = vi.fn();
    const onBibSortChange = vi.fn();

    renderWithQuery(
      <CompendiumAuthorBibliographyView
        selectedAuthorParam="Austen, Jane"
        selectedAuthorDisplayName="Jane Austen"
        selectedAuthorTaxonomy={sampleAuthor}
        allAuthors={[sampleAuthor, peerAuthor]}
        contemporaries={[peerAuthor]}
        country="US"
        isNetworkOffline={false}
        bibSort="popular"
        onBibSortChange={onBibSortChange}
        bibliography={{ worksByAuthor: [sampleBook], relatedWorks: [relatedBook] }}
        isLoadingAuthorBooks={false}
        isPlaceholderAuthorBooks={false}
        isAuthorBooksError={false}
        onOpenAuthor={onOpenAuthor}
        onOpenBookDossier={onOpenBookDossier}
        onOpenBookById={vi.fn()}
      />
    );

    expect(screen.getByTestId('compendium-author-view')).toBeInTheDocument();
    expect(screen.getByText('12 indexed volumes')).toBeInTheDocument();
    expect(screen.getByText('12 indexed volumes').closest('section')?.className).toContain(
      'shadow-booksaw'
    );
    expect(screen.getByRole('link', { name: /Public Author Page/i })).toHaveAttribute(
      'href',
      '/authors/jane-austen'
    );

    fireEvent.click(screen.getByRole('button', { name: /Mary Shelley/i }));
    expect(onOpenAuthor).toHaveBeenCalledWith('Shelley, Mary');

    expect(screen.getByText('Mentioned & Related Works (1)')).toBeInTheDocument();
    const bookTile = screen.getByTestId('compendium-book-item-1342');
    expect(bookTile.className).toContain('hover:shadow-booksaw-hover');
    fireEvent.click(bookTile);
    expect(onOpenBookDossier).toHaveBeenCalledWith(sampleBook);

    fireEvent.change(screen.getByTestId('compendium-bib-sort-select'), {
      target: { value: 'descending' },
    });
    expect(onBibSortChange).toHaveBeenCalledWith('descending');
  });

  it('shows loading/error states and resets Statistics sub-tab when author changes', async () => {
    const { rerender } = renderWithQuery(
      <CompendiumAuthorBibliographyView
        selectedAuthorParam="Austen, Jane"
        selectedAuthorDisplayName="Jane Austen"
        selectedAuthorTaxonomy={sampleAuthor}
        allAuthors={[sampleAuthor, peerAuthor]}
        contemporaries={[]}
        country="US"
        isNetworkOffline={false}
        bibSort="popular"
        onBibSortChange={vi.fn()}
        bibliography={{ worksByAuthor: [sampleBook], relatedWorks: [] }}
        isLoadingAuthorBooks={false}
        isPlaceholderAuthorBooks={false}
        isAuthorBooksError={false}
        onOpenAuthor={vi.fn()}
        onOpenBookDossier={vi.fn()}
        onOpenBookById={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('compendium-author-tab-statistics'));
    expect(await screen.findByTestId('compendium-author-stats')).toBeInTheDocument();

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <QueryClientProvider client={client}>
        <CompendiumAuthorBibliographyView
          selectedAuthorParam="Shelley, Mary"
          selectedAuthorDisplayName="Mary Shelley"
          selectedAuthorTaxonomy={peerAuthor}
          allAuthors={[sampleAuthor, peerAuthor]}
          contemporaries={[]}
          country="US"
          isNetworkOffline={false}
          bibSort="popular"
          onBibSortChange={vi.fn()}
          bibliography={{ worksByAuthor: [], relatedWorks: [] }}
          isLoadingAuthorBooks={false}
          isPlaceholderAuthorBooks={true}
          isAuthorBooksError={false}
          onOpenAuthor={vi.fn()}
          onOpenBookDossier={vi.fn()}
          onOpenBookById={vi.fn()}
        />
      </QueryClientProvider>
    );

    expect(screen.getByTestId('compendium-author-tab-bibliography')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText(/Loading works for Mary Shelley/i)).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={client}>
        <CompendiumAuthorBibliographyView
          selectedAuthorParam="Shelley, Mary"
          selectedAuthorDisplayName="Mary Shelley"
          selectedAuthorTaxonomy={peerAuthor}
          allAuthors={[sampleAuthor, peerAuthor]}
          contemporaries={[]}
          country="US"
          isNetworkOffline={false}
          bibSort="popular"
          onBibSortChange={vi.fn()}
          bibliography={{ worksByAuthor: [], relatedWorks: [] }}
          isLoadingAuthorBooks={false}
          isPlaceholderAuthorBooks={false}
          isAuthorBooksError={true}
          onOpenAuthor={vi.fn()}
          onOpenBookDossier={vi.fn()}
          onOpenBookById={vi.fn()}
        />
      </QueryClientProvider>
    );

    expect(screen.getByText(/Unable to load works right now/i)).toBeInTheDocument();
  });

  it('unblocks Statistics tab immediately when cached fullStats are already available', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['author-stats', 'jane-austen'], {
      slug: 'jane-austen',
      source: 'supabase',
      stats: {
        version: 1,
        totalVolumes: 12,
        totalReads: 125000,
        distinctLanguages: 2,
        topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
        topSubjects: [{ label: 'Fiction', count: 12 }],
        topBookshelves: [{ label: 'Best Books Ever', count: 10 }],
        formats: { txt: 12 },
        languages: { en: 10, fr: 2 },
        authorship: { solo: 12, coAuthored: 0, translated: 0 },
        clearance: { us: 12, life70: 12, life80: 12, life100: 12 },
      },
    });

    render(
      <QueryClientProvider client={client}>
        <CompendiumAuthorBibliographyView
          selectedAuthorParam="Austen, Jane"
          selectedAuthorDisplayName="Jane Austen"
          selectedAuthorTaxonomy={sampleAuthor}
          allAuthors={[sampleAuthor]}
          contemporaries={[]}
          country="US"
          isNetworkOffline={false}
          bibSort="popular"
          onBibSortChange={vi.fn()}
          bibliography={{ worksByAuthor: [], relatedWorks: [] }}
          isLoadingAuthorBooks={true}
          isPlaceholderAuthorBooks={false}
          isAuthorBooksError={false}
          onOpenAuthor={vi.fn()}
          onOpenBookDossier={vi.fn()}
          onOpenBookById={vi.fn()}
        />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByTestId('compendium-author-tab-statistics'));
    expect(await screen.findByTestId('compendium-author-stats')).toBeInTheDocument();
    expect(screen.queryByText(/Loading works for Jane Austen/i)).not.toBeInTheDocument();
  });
});
