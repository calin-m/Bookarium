import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { permanentRedirect } from 'next/navigation';
import PopularPaginatedPage, { generateMetadata } from './page';
import { fetchPopularBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');
const mockRedirectError = new Error('NEXT_REDIRECT;/popular');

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
  fetchPopularBooks: vi.fn(async (_country: string, page: number) =>
    page === 2
      ? [
          {
            id: 98,
            title: 'A Tale of Two Cities',
            authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
            translators: [],
            subjects: ['Historical fiction'],
            bookshelves: ['Classics'],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 20000,
          },
        ]
      : []
  ),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
}));

describe('PopularPaginatedPage (/popular/page/[page])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('generates canonical metadata for valid page 2 and noindex for out-of-range page', async () => {
    const validMeta = await generateMetadata({ params: Promise.resolve({ page: '2' }) });
    expect(validMeta.alternates?.canonical).toBe('/popular/page/2');

    const badMeta = await generateMetadata({ params: Promise.resolve({ page: '1' }) });
    expect(badMeta.robots).toEqual({ index: false, follow: false });
  });

  it('redirects /popular/page/1, enforces page bounds & empty page 404, and renders page 2', async () => {
    await expect(
      PopularPaginatedPage({ params: Promise.resolve({ page: '1' }) })
    ).rejects.toThrow(mockRedirectError);
    expect(permanentRedirect).toHaveBeenCalledWith('/popular');

    await expect(
      PopularPaginatedPage({ params: Promise.resolve({ page: '6' }) })
    ).rejects.toThrow(mockNotFoundError);
    await expect(
      PopularPaginatedPage({ params: Promise.resolve({ page: '3' }) })
    ).rejects.toThrow(mockNotFoundError);

    const jsx = await PopularPaginatedPage({ params: Promise.resolve({ page: '2' }) });
    render(jsx);
    expect(fetchPopularBooks).toHaveBeenCalledWith('US', 2);
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute('href', '/popular');
    expect(screen.getByRole('link', { name: 'A Tale of Two Cities' })).toHaveAttribute(
      'href',
      '/read/98'
    );
  });
});
