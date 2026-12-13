import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import EraHubPage, { generateMetadata } from './page';
import { ERA_HUBS } from '@/lib/seo-hubs';
import { fetchEraHubBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  fetchEraHubBooks: vi.fn().mockResolvedValue([
    {
      id: 1497,
      title: 'The Republic',
      authors: [{ name: 'Plato', birth_year: -428, death_year: -348 }],
      translators: [],
      subjects: ['Philosophy'],
      bookshelves: ['Philosophy'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 32000,
    },
  ]),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
}));

describe('EraHubPage (/eras/[slug])', () => {
  const firstEra = ERA_HUBS[0];

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
  });

  it('generates canonical metadata for valid era slugs and noindex for invalid slugs', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ slug: firstEra.slug }),
    });
    expect(validMeta.alternates?.canonical).toBe(`/eras/${firstEra.slug}`);

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ slug: 'future-era' }),
    });
    expect(invalidMeta.robots).toEqual({ index: false, follow: false });
  });

  it('calls notFound() ahead of queries for invalid eras and renders era works + breadcrumbs', async () => {
    await expect(
      EraHubPage({ params: Promise.resolve({ slug: 'future-era' }) })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(fetchEraHubBooks).not.toHaveBeenCalled();

    const jsx = await EraHubPage({ params: Promise.resolve({ slug: firstEra.slug }) });
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: `Free ${firstEra.label} Classic Books Online` })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'The Republic' })).toHaveAttribute('href', '/read/1497');
    const breadcrumbScript = document.getElementById('era-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement[1].name).toBe('Historical Eras');
  });
});
