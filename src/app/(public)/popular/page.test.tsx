import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import PopularBooksPage, { metadata } from './page';
import { fetchPopularBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  SSR_HUB_BOOK_LIMIT: 1,
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  fetchPopularBooks: vi.fn().mockResolvedValue([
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
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([
    { kind: 'author', slug: 'jane-austen', raw_value: 'Austen, Jane', label: 'Jane Austen', book_count: 14 },
  ]),
}));

describe('PopularBooksPage (/popular)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('exposes canonical metadata, ranked works, verified author link, and page 2 pagination', async () => {
    expect(metadata.alternates?.canonical).toBe('/popular');
    const jsx = await PopularBooksPage();
    render(jsx);

    expect(fetchPopularBooks).toHaveBeenCalledWith('US', 1);
    expect(
      screen.getByRole('heading', { level: 1, name: /Most Popular Free Classic Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pride and Prejudice' })).toHaveAttribute(
      'href',
      '/read/1342'
    );
    expect(screen.getByRole('link', { name: 'Jane Austen' })).toHaveAttribute(
      'href',
      '/authors/jane-austen'
    );
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/popular/page/2');
  });
});
