import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CompendiumBookDossier } from './CompendiumBookDossier';
import * as useBooksModule from '@/hooks/queries/useBooks';
import * as useBookTranslationsModule from '@/hooks/queries/useBookTranslations';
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

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
    expect(screen.getByText('Plain Text (.txt) (Source)')).toBeInTheDocument();
    expect(screen.getByTestId('dossier-copyright-passport')).toBeInTheDocument();
    expect(screen.getByTestId('dossier-citations')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /Jane Austen/i }));
    expect(onSelectAuthor).toHaveBeenCalledWith('Austen, Jane');

    fireEvent.click(screen.getByRole('button', { name: 'BibTeX' }));
    fireEvent.click(screen.getByTestId('dossier-copy-citation-btn'));
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('@book{austen_pg1342'));

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes when clicking the backdrop overlay', () => {
    const onClose = vi.fn();
    renderWithQuery(
      <CompendiumBookDossier bookId={1342} initialBook={sampleBook} onClose={onClose} />
    );
    fireEvent.click(screen.getByTestId('compendium-book-dossier-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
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

    fireEvent.click(screen.getByTestId('dossier-copy-link-1342'));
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
});
