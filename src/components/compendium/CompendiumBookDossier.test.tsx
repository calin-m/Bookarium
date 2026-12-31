import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompendiumBookDossier } from './CompendiumBookDossier';
import * as useBooksModule from '@/hooks/queries/useBooks';
import * as useBookTranslationsModule from '@/hooks/queries/useBookTranslations';
import * as useNetworkStatusModule from '@/hooks/useNetworkStatus';
import * as useOfflineBooksModule from '@/hooks/useOfflineBooks';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [{ name: 'Garnett, Constance', birth_year: 1861, death_year: 1946 }],
  subjects: ['Courtship -- Fiction'],
  bookshelves: ['Best Books Ever Listings'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: { 'text/plain; charset=utf-8': '/api/books/content?id=1342' },
  download_count: 50000,
  content_format: 'txt',
};

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('CompendiumBookDossier', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null when bookId is null', () => {
    const { container } = renderWithQuery(
      <CompendiumBookDossier bookId={null} onClose={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders book metadata, formats, contributors, subjects, copyright passport, and copies citations', () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const onClose = vi.fn();
    const onSelectAuthor = vi.fn();
    renderWithQuery(
      <CompendiumBookDossier
        bookId={1342}
        initialBook={sampleBook}
        onClose={onClose}
        onSelectAuthor={onSelectAuthor}
      />
    );

    expect(screen.getByTestId('compendium-book-dossier')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pride and Prejudice', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Plain Text (.txt) (Source)')).toBeInTheDocument();
    expect(screen.getByTestId('dossier-copyright-passport')).toBeInTheDocument();
    expect(screen.getByTestId('dossier-passport-anchor')).toHaveTextContent('1946');
    expect(screen.getByTestId('dossier-passport-user-region')).toHaveTextContent('Your Region:');
    expect(screen.getByText('EU-27, UK, Canada & Default (Life + 70)')).toBeInTheDocument();
    expect(screen.getByText('Life + 75 / 80 Jurisdictions (Life + 80)')).toBeInTheDocument();
    expect(screen.getByText('Life + 95 / 100 Jurisdictions (Life + 100)')).toBeInTheDocument();

    // Collapsible Covered Countries & Exceptions accordion starts collapsed
    const countriesToggle = screen.getByTestId('dossier-passport-countries-toggle');
    expect(countriesToggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('dossier-passport-regions-panel')).not.toBeInTheDocument();

    fireEvent.click(countriesToggle);
    expect(countriesToggle).toHaveAttribute('aria-expanded', 'true');
    const regionsPanel = screen.getByTestId('dossier-passport-regions-panel');
    expect(regionsPanel).toHaveTextContent('European Union (EU-27)');
    expect(regionsPanel).toHaveTextContent('· 27');
    expect(regionsPanel).toHaveTextContent('Romania');
    expect(regionsPanel).toHaveTextContent('Jamaica');
    expect(screen.getByRole('link', { name: /Copyright & Takedown Policy/i })).toHaveAttribute(
      'href',
      '/copyright'
    );

    expect(screen.getByTestId('dossier-citations')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Jane Austen/i }));
    expect(onSelectAuthor).toHaveBeenCalledWith('Austen, Jane');

    fireEvent.click(screen.getByRole('button', { name: 'BibTeX' }));
    fireEvent.click(screen.getByTestId('dossier-copy-citation-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('@book{austen_pg1342'));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes via the Back button and ignores Escape while Share modal is open', async () => {
    const onClose = vi.fn();
    renderWithQuery(
      <CompendiumBookDossier
        bookId={1342}
        initialBook={sampleBook}
        backLabel="Back to Jane Austen"
        onClose={onClose}
      />
    );

    // Open lazy-loaded Share Book Card centered modal (no drawer handle, no progress toggle)
    fireEvent.click(screen.getByTestId('dossier-share-btn-1342'));
    expect(await screen.findByRole('heading', { name: 'Share Book Card' })).toBeInTheDocument();
    expect(screen.getByTestId('reader-share-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-drawer-grab-handle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('share-include-progress-toggle')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reader-share-symposium-section')).not.toBeInTheDocument();

    // Escape while Share modal is open should NOT close the underlying dossier page
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    // Clicking Back button exits cleanly
    fireEvent.click(screen.getByTestId('compendium-dossier-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('compendium-dossier-close')).toHaveTextContent('Back to Jane Austen');
  });

  it('exercises translator links, multilingual editions, citation tabs, favorites/bookshelf, offline toggle, formats drawer, and cold fetch', () => {
    const downloadBook = vi.fn().mockResolvedValue(undefined);
    const removeBook = vi.fn().mockResolvedValue(undefined);
    const isBookOffline = vi.fn().mockReturnValue(false);
    vi.spyOn(useOfflineBooksModule, 'useOfflineBooks').mockReturnValue({
      isBookOffline,
      downloadBook,
      removeBook,
      downloadingBookId: null,
    } as unknown as ReturnType<typeof useOfflineBooksModule.useOfflineBooks>);

    vi.spyOn(useBookTranslationsModule, 'useBookTranslations').mockReturnValue({
      translations: [
        {
          bookId: 1342,
          title: 'Pride and Prejudice',
          languageCode: 'en',
          languageLabel: 'English',
          isCurrent: true,
          isOriginal: true,
        },
        {
          bookId: 5012,
          title: 'Orgueil et Préjugés',
          languageCode: 'fr',
          languageLabel: 'French',
          isCurrent: false,
        },
      ],
      isLoading: false,
    } as unknown as ReturnType<typeof useBookTranslationsModule.useBookTranslations>);

    vi.spyOn(useBooksModule, 'useFeaturedQuotes').mockReturnValue({
      data: {
        1342: [
          {
            chapterLabel: 'Chapter 1',
            openingLine: 'Opening',
            quoteExcerpt: 'It is a truth universally acknowledged.',
          },
        ],
      },
      isLoading: false,
    } as unknown as ReturnType<typeof useBooksModule.useFeaturedQuotes>);

    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [sampleBook], count: 1, source: 'supabase' },
      isLoading: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    const onSelectAuthor = vi.fn();
    const onSelectBook = vi.fn();
    const { rerender } = renderWithQuery(
      <CompendiumBookDossier
        bookId={1342}
        initialBook={null}
        onClose={vi.fn()}
        onSelectAuthor={onSelectAuthor}
        onSelectBook={onSelectBook}
      />
    );

    // Cold fetch resolved sampleBook
    expect(screen.getByRole('heading', { name: 'Pride and Prejudice' })).toBeInTheDocument();
    expect(screen.getByText(/It is a truth universally acknowledged/)).toBeInTheDocument();
    expect(screen.getByText('Original').className).toContain('sepia:text-emerald-300');

    // Translator link
    fireEvent.click(screen.getByRole('link', { name: /Constance Garnett/i }));
    expect(onSelectAuthor).toHaveBeenCalledWith('Garnett, Constance');

    // Multilingual edition selection
    fireEvent.click(screen.getByRole('button', { name: /French/i }));
    expect(onSelectBook).toHaveBeenCalledWith(5012);

    // Citation tabs switching
    fireEvent.click(screen.getByRole('button', { name: 'APA' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chicago' }));
    fireEvent.click(screen.getByRole('button', { name: 'MLA' }));

    // Favorites, Bookshelf, Offline Save, Share, and Formats drawer
    fireEvent.click(screen.getByTestId('dossier-favorite-btn'));
    fireEvent.click(screen.getByTestId('dossier-bookshelf-btn'));
    fireEvent.click(screen.getByTestId('dossier-offline-toggle-btn'));
    expect(downloadBook).toHaveBeenCalledWith(sampleBook);

    fireEvent.click(screen.getByTestId('dossier-share-btn-1342'));
    fireEvent.click(screen.getByTestId('dossier-download-btn'));

    // Offline remove branch
    isBookOffline.mockReturnValue(true);
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CompendiumBookDossier
          bookId={1342}
          initialBook={sampleBook}
          onClose={vi.fn()}
          onSelectAuthor={onSelectAuthor}
          onSelectBook={onSelectBook}
        />
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByTestId('dossier-offline-toggle-btn'));
    expect(removeBook).toHaveBeenCalledWith(1342);
  });

  it('applies Sepia contrast token to offline uncached edition warning', () => {
    vi.spyOn(useNetworkStatusModule, 'useNetworkStatus').mockReturnValue({
      isOffline: true,
      isOnline: false,
    });
    vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [], count: 0, source: 'supabase' },
      isLoading: false,
      isFetching: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);

    renderWithQuery(
      <CompendiumBookDossier bookId={999999} initialBook={null} onClose={vi.fn()} />
    );

    const offlineNote = screen.getByText(/Connect to the internet to inspect uncached volumes/i);
    expect(offlineNote.className).toContain('sepia:text-amber-300');
  });

  it('requests includeQuotes: true on cold dossier fetch and skips useFeaturedQuotes when quotes array is present', () => {
    const useBooksSpy = vi.spyOn(useBooksModule, 'useBooks').mockReturnValue({
      data: { results: [{ ...sampleBook, quotes: [] }], count: 1, source: 'supabase' },
      isLoading: false,
      isFetching: false,
    } as unknown as ReturnType<typeof useBooksModule.useBooks>);
    const featuredQuotesSpy = vi.spyOn(useBooksModule, 'useFeaturedQuotes');

    renderWithQuery(
      <CompendiumBookDossier bookId={1342} initialBook={null} onClose={vi.fn()} />
    );

    expect(useBooksSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        ids: 1342,
        includeRestrictedMetadata: true,
        includeQuotes: true,
      }),
      expect.objectContaining({ enabled: true })
    );
    expect(featuredQuotesSpy).toHaveBeenLastCalledWith([]);
    expect(screen.getByRole('heading', { level: 2, name: 'Contributors' })).toBeInTheDocument();
  });
});
