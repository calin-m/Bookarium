import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import AuthorHubPage, { generateMetadata } from './page';
import { fetchAuthorHubBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  resolveAuthorTaxonomyBySlug: vi.fn(async (slug: string) =>
    slug === 'jane-austen'
      ? {
          kind: 'author',
          slug: 'jane-austen',
          raw_value: 'Austen, Jane',
          label: 'Jane Austen',
          book_count: 14,
          birth_year: 1775,
          death_year: 1817,
        }
      : null
  ),
  fetchAuthorHubBooks: vi.fn().mockResolvedValue([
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

describe('AuthorHubPage (/authors/[slug])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('generates canonical metadata for verified authors and noindex fallback for unknown contributors', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'jane-austen' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/authors/jane-austen');
    expect((validMeta.title as { absolute: string }).absolute).toContain('Jane Austen');

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'nobody-special' }),
    });
    expect(invalidMeta.robots).toEqual({ index: false, follow: false });
  });

  it('calls notFound() for unknown authors ahead of book search and renders author bibliography + breadcrumbs', async () => {
    await expect(
      AuthorHubPage({ params: Promise.resolve({ slug: 'nobody-special' }) })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(fetchAuthorHubBooks).not.toHaveBeenCalled();

    const jsx = await AuthorHubPage({ params: Promise.resolve({ slug: 'jane-austen' }) });
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Books by Jane Austen Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pride and Prejudice' })).toHaveAttribute(
      'href',
      '/read/1342'
    );
    const breadcrumbScript = document.getElementById('author-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement[1].name).toBe('Classic Authors');
  });
});
