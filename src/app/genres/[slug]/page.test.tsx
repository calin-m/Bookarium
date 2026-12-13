import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import GenreHubPage, { generateMetadata } from './page';
import { fetchGenreHubBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  SSR_HUB_BOOK_LIMIT: 32,
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
  fetchGenreHubBooks: vi.fn().mockResolvedValue([
    {
      id: 84,
      title: 'Frankenstein',
      authors: [{ name: 'Mary Wollstonecraft Shelley', birth_year: 1797, death_year: 1851 }],
      translators: [],
      subjects: ['Gothic fiction'],
      bookshelves: ['Gothic Fiction'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
    },
  ]),
}));

describe('GenreHubPage (/genres/[slug])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('generates canonical metadata and noindex fallback for invalid slugs', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'gothic' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/genres/gothic');
    expect((validMeta.title as { absolute: string }).absolute).toContain(
      'Free Gothic & Horror Fiction Books Online'
    );

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'unknown-slug' }),
    });
    expect(invalidMeta.robots).toEqual({ index: false, follow: false });
  });

  it('calls notFound() for unknown genre slugs and renders CollectionPage JSON-LD + books for valid slugs', async () => {
    await expect(
      GenreHubPage({ params: Promise.resolve({ slug: 'does-not-exist' }) })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(fetchGenreHubBooks).not.toHaveBeenCalled();

    const jsx = await GenreHubPage({ params: Promise.resolve({ slug: 'gothic' }) });
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: /Free Gothic & Horror Fiction Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Frankenstein' })).toHaveAttribute('href', '/read/84');

    const breadcrumbScript = document.getElementById('genre-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement).toHaveLength(3);
  });
});
