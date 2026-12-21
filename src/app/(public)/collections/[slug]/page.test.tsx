import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import CollectionHubPage, { generateMetadata } from './page';
import {
  fetchCollectionHubBooks,
  resolveCollectionTaxonomyBySlug,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  SSR_HUB_BOOK_LIMIT: 32,
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  resolveCollectionTaxonomyBySlug: vi.fn(async (slug: string) =>
    slug === 'best-books-ever-listings'
      ? {
          kind: 'reading_list',
          slug: 'best-books-ever-listings',
          raw_value: 'Best Books Ever Listings',
          label: 'Best Books Ever Listings',
          book_count: 350,
        }
      : null
  ),
  fetchCollectionHubBooks: vi.fn().mockResolvedValue([
    {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Love stories'],
      bookshelves: ['Best Books Ever Listings'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 65000,
    },
  ]),
  fetchCatalogTaxonomiesByKind: vi.fn(async (kind: string) =>
    kind === 'author'
      ? [{ kind: 'author', slug: 'jane-austen', raw_value: 'Austen, Jane', label: 'Jane Austen', book_count: 12 }]
      : [
          {
            kind: 'reading_list',
            slug: 'best-books-ever-listings',
            raw_value: 'Best Books Ever Listings',
            label: 'Best Books Ever Listings',
            book_count: 350,
          },
        ]
  ),
}));

describe('CollectionHubPage (/collections/[slug])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('generates canonical metadata for verified slugs and noindex for unknown slugs', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'best-books-ever-listings' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/collections/best-books-ever-listings');

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'missing-list' }),
    });
    expect(invalidMeta.robots).toEqual({ index: false, follow: false });
  });

  it('calls notFound() ahead of book queries for missing slugs and renders books + JSON-LD for verified slugs', async () => {
    await expect(
      CollectionHubPage({ params: Promise.resolve({ slug: 'missing-list' }) })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(resolveCollectionTaxonomyBySlug).toHaveBeenCalledWith('missing-list');
    expect(fetchCollectionHubBooks).not.toHaveBeenCalled();

    const jsx = await CollectionHubPage({
      params: Promise.resolve({ slug: 'best-books-ever-listings' }),
    });
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Best Books Ever Listings Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pride and Prejudice' })).toHaveAttribute(
      'href',
      '/read/1342'
    );
    expect(screen.getByRole('link', { name: 'Jane Austen' })).toHaveAttribute(
      'href',
      '/authors/jane-austen'
    );
    const breadcrumbScript = document.getElementById('collection-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement[1].name).toBe('Reading Lists & Categories');
  });
});
