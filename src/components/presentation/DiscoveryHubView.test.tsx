import { expect, describe, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { DiscoveryHubView } from './DiscoveryHubView';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 84,
  title: 'Frankenstein',
  authors: [{ name: 'Mary Wollstonecraft Shelley', birth_year: 1797, death_year: 1851 }],
  translators: [],
  subjects: ['Gothic fiction', 'Science fiction'],
  bookshelves: ['Gothic Fiction'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

describe('DiscoveryHubView component', () => {
  it('renders breadcrumbs, h1, sibling collection links, and crawlable Read Free Online book cards', () => {
    render(
      <DiscoveryHubView
        hubType="genre"
        eyebrow="Genre Collection • Gothic"
        title="Free Gothic & Horror Fiction Books Online"
        description="Read classic Gothic books online."
        books={[sampleBook]}
        filterCatalogHref="/?topic=gothic"
        filterCatalogLabel="Filter All Gothic Books"
        siblingLinks={[
          { href: '/genres/gothic', label: 'Gothic & Horror Fiction', isCurrent: true },
          { href: '/genres/poetry', label: 'Poetry' },
        ]}
        verifiedAuthors={[
          { slug: 'mary-wollstonecraft-shelley', label: 'Mary Wollstonecraft Shelley' },
        ]}
        pagination={{
          currentPage: 1,
          maxPage: 5,
          hasNextPage: true,
          buildPageHref: (p) => (p <= 1 ? '/genres/gothic' : `/genres/gothic/page/${p}`),
        }}
      />
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Gothic & Horror Fiction Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Collections' })).toHaveAttribute('href', '/genres');
    expect(screen.getByRole('link', { name: 'Poetry' })).toHaveAttribute('href', '/genres/poetry');
    expect(screen.getByRole('link', { name: /Mary Wollstonecraft Shelley/i })).toHaveAttribute(
      'href',
      '/authors/mary-wollstonecraft-shelley'
    );
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/genres/gothic/page/2');
    expect(screen.getByRole('link', { name: /Filter All Gothic Books/i })).toHaveAttribute(
      'href',
      '/?topic=gothic'
    );
    expect(screen.getByRole('link', { name: 'Read Free Online' })).toHaveAttribute('href', '/read/84');

    const img = screen.getByAltText('Frankenstein cover');
    fireEvent.error(img);
    expect(screen.queryByAltText('Frankenstein cover')).not.toBeInTheDocument();
  });

  it('renders helpful catalog filter CTA when books list is empty', () => {
    render(
      <DiscoveryHubView
        hubType="language"
        eyebrow="Language Edition • Romanian"
        title="Free Romanian Classic Books Online"
        description="Read classic Romanian books online."
        books={[]}
        filterCatalogHref="/?languages=ro"
        filterCatalogLabel="Filter All Romanian Books"
        siblingLinks={[]}
      />
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Romanian Classic Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Interactive Catalog Filter/i })).toHaveAttribute(
      'href',
      '/?languages=ro'
    );
  });
});
