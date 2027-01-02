import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { ReaderLoadingView } from './ReaderLoadingView';
import { getReaderTheme } from '@/config/reader-themes';

describe('ReaderLoadingView Component', () => {
  it('renders loading indicators and typography text cleanly when metadata is absent', () => {
    const activeTheme = getReaderTheme('light');
    render(<ReaderLoadingView activeTheme={activeTheme} />);

    const loadingMain = screen.getByTestId('reader-loading-view');
    expect(loadingMain).toBeInTheDocument();
    expect(loadingMain).toHaveAttribute('id', 'main-content');
    expect(loadingMain).toHaveAttribute('aria-busy', 'true');
    expect(loadingMain).toHaveClass('overflow-y-auto');
    expect(screen.queryByTestId('reader-loading-metadata')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Fetching Masterwork from Bookarium Archive/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Parsing typography AST, chapters, and volume pagination/i)
    ).toBeInTheDocument();
    const proseSkeleton = screen.getByTestId('reader-loading-prose-skeleton');
    expect(proseSkeleton).toHaveAttribute('aria-hidden', 'true');
    expect(proseSkeleton).toHaveClass('motion-reduce:animate-none');
  });

  it('renders SSR semantic h1 heading, author, genres, opening hook, and crawlable hub/related links', () => {
    const activeTheme = getReaderTheme('sepia');
    render(
      <ReaderLoadingView
        activeTheme={activeTheme}
        bookTitle="Frankenstein"
        bookAuthor="Mary Wollstonecraft Shelley"
        subjects={['Gothic Fiction', 'Science Fiction', 'Horror', 'Extra Tag']}
        openingHook="You will rejoice to hear that no disaster has accompanied the commencement of an enterprise."
        primaryGenreHub={{ slug: 'gothic', label: 'Gothic & Horror Fiction' }}
        primaryAuthorHub={{ slug: 'mary-wollstonecraft-shelley', name: 'Mary Wollstonecraft Shelley' }}
        collectionLinks={[{ slug: 'precursors-of-science-fiction', label: 'Precursors of Science Fiction' }]}
        translations={[{ bookId: 42001, title: 'Frankenstein (FR)', languageCode: 'fr' }]}
        relatedBooks={[{ id: 345, title: 'Dracula', author: 'Bram Stoker' }]}
      />
    );

    expect(screen.getByTestId('reader-loading-metadata')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Frankenstein' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mary Wollstonecraft Shelley' })).toHaveAttribute(
      'href',
      '/authors/mary-wollstonecraft-shelley'
    );
    expect(screen.getByRole('link', { name: 'Gothic & Horror Fiction' })).toHaveAttribute(
      'href',
      '/genres/gothic'
    );
    expect(screen.getByRole('link', { name: 'Precursors of Science Fiction' })).toHaveAttribute(
      'href',
      '/collections/precursors-of-science-fiction'
    );
    expect(screen.getByRole('link', { name: /FR — Frankenstein/i })).toHaveAttribute(
      'href',
      '/read/42001'
    );
    expect(screen.getByRole('link', { name: 'Dracula' })).toHaveAttribute('href', '/read/345');
    expect(screen.getByText('Gothic Fiction')).toBeInTheDocument();
    expect(screen.queryByText('Extra Tag')).not.toBeInTheDocument();
    expect(screen.getByText(/You will rejoice to hear/i)).toBeInTheDocument();
  });
});
