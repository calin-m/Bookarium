import { expect, describe, it } from 'vitest';
import { render, screen } from '@testing-library/react';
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
  it('renders breadcrumbs, h1, Compendium nav, archival spine bookplates with zero cover images, and Dossier links', () => {
    const { container } = render(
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
          basePath: '/genres/gothic',
        }}
      />
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Gothic & Horror Fiction Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('link', { name: 'Compendium' })).toHaveAttribute('href', '/compendium');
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
    expect(
      screen.getByRole('link', { name: 'Inspect bibliographic dossier for Frankenstein' })
    ).toHaveAttribute('href', '/compendium?book=84');

    // COMP-6: Zero runtime /covers/<id>.jpg <img> requests on (public) hubs
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(screen.getByText('#84')).toBeInTheDocument();
    expect(screen.getByText('TXT')).toBeInTheDocument();
    expect(screen.getByText('50,000 reads')).toBeInTheDocument();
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

  it('omits duplicate middle breadcrumb when hideDirectoryBreadcrumb is set and adapts secondary CTA to directoryLabel', () => {
    render(
      <DiscoveryHubView
        hubType="era"
        eyebrow="Historical Era • 800 BCE–500"
        title="Classical Antiquity"
        description="Ancient classics."
        books={[]}
        directoryHref="/eras"
        directoryLabel="Historical Eras"
        hideDirectoryBreadcrumb
        filterCatalogHref="/?era=antiquity"
        filterCatalogLabel="Filter Era"
        siblingLinks={[]}
      />
    );

    expect(screen.getByRole('link', { name: 'Browse All Historical Eras' })).toHaveAttribute(
      'href',
      '/eras'
    );
    const breadcrumbNav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(breadcrumbNav).not.toHaveTextContent('Historical Eras');
  });
});
