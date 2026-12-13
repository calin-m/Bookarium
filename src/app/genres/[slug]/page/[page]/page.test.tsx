import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { permanentRedirect } from 'next/navigation';
import GenrePaginatedPage, { generateMetadata } from './page';
import { fetchGenreHubBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');
const mockRedirectError = new Error('NEXT_REDIRECT;/genres/gothic');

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
  fetchGenreHubBooks: vi.fn(async (_slug: string, _country: string, page: number) =>
    page === 2
      ? [
          {
            id: 345,
            title: 'Dracula',
            authors: [{ name: 'Stoker, Bram', birth_year: 1847, death_year: 1912 }],
            translators: [],
            subjects: ['Gothic fiction'],
            bookshelves: ['Gothic Fiction'],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 25000,
          },
        ]
      : []
  ),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
}));

describe('GenrePaginatedPage (/genres/[slug]/page/[page])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('emits self-canonical metadata for valid page 2 and noindex for /page/1 or invalid page', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'gothic', page: '2' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/genres/gothic/page/2');

    const pageOneMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'gothic', page: '1' }),
    });
    expect(pageOneMeta.robots).toEqual({ index: false, follow: false });
  });

  it('redirects /page/1, enforces MAX_HUB_PAGE bounds, rejects empty pages, and renders page 2', async () => {
    await expect(
      GenrePaginatedPage({ params: Promise.resolve({ slug: 'gothic', page: '1' }) })
    ).rejects.toThrow(mockRedirectError);
    expect(permanentRedirect).toHaveBeenCalledWith('/genres/gothic');

    await expect(
      GenrePaginatedPage({ params: Promise.resolve({ slug: 'gothic', page: 'abc' }) })
    ).rejects.toThrow(mockNotFoundError);
    await expect(
      GenrePaginatedPage({ params: Promise.resolve({ slug: 'gothic', page: '99' }) })
    ).rejects.toThrow(mockNotFoundError);
    await expect(
      GenrePaginatedPage({ params: Promise.resolve({ slug: 'gothic', page: '3' }) })
    ).rejects.toThrow(mockNotFoundError);

    const jsx = await GenrePaginatedPage({
      params: Promise.resolve({ slug: 'gothic', page: '2' }),
    });
    render(jsx);

    expect(fetchGenreHubBooks).toHaveBeenCalledWith('gothic', 'US', 2);
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute('href', '/genres/gothic');
    expect(screen.getByRole('link', { name: 'Dracula' })).toHaveAttribute('href', '/read/345');
  });
});
