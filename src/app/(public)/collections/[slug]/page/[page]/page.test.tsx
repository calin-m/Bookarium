import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound, permanentRedirect } from 'next/navigation';
import CollectionPaginatedPage, { generateMetadata } from './page';
import {
  fetchCollectionHubBooks,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');
const mockRedirectError = new Error('NEXT_REDIRECT;/collections/best-books-ever-listings');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
  permanentRedirect: vi.fn(() => {
    throw mockRedirectError;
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
  fetchCollectionHubBooks: vi.fn(async (_raw: string, _country: string, page: number) =>
    page === 2
      ? [
          {
            id: 2701,
            title: 'Moby Dick',
            authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
            translators: [],
            subjects: ['Whaling'],
            bookshelves: ['Best Books Ever Listings'],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 15000,
          },
        ]
      : []
  ),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
}));

describe('CollectionPaginatedPage (/collections/[slug]/page/[page])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('emits self-canonical metadata for valid page >= 2 and noindex for out-of-range pages', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'best-books-ever-listings', page: '2' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/collections/best-books-ever-listings/page/2');

    const overflowMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'best-books-ever-listings', page: '9' }),
    });
    expect(overflowMeta.robots).toEqual({ index: false, follow: false });
  });

  it('permanently redirects /page/1, calls notFound() for invalid/empty slices, and renders page 2 pagination', async () => {
    await expect(
      CollectionPaginatedPage({
        params: Promise.resolve({ slug: 'best-books-ever-listings', page: '1' }),
      })
    ).rejects.toThrow(mockRedirectError);
    expect(permanentRedirect).toHaveBeenCalledWith('/collections/best-books-ever-listings');

    await expect(
      CollectionPaginatedPage({
        params: Promise.resolve({ slug: 'best-books-ever-listings', page: '6' }),
      })
    ).rejects.toThrow(mockNotFoundError);
    await expect(
      CollectionPaginatedPage({
        params: Promise.resolve({ slug: 'best-books-ever-listings', page: '3' }),
      })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(2);

    const jsx = await CollectionPaginatedPage({
      params: Promise.resolve({ slug: 'best-books-ever-listings', page: '2' }),
    });
    render(jsx);
    expect(fetchCollectionHubBooks).toHaveBeenCalledWith('Best Books Ever Listings', 'US', 2);
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/collections/best-books-ever-listings'
    );
    expect(screen.getByRole('link', { name: 'Moby Dick' })).toHaveAttribute('href', '/read/2701');
  });
});
