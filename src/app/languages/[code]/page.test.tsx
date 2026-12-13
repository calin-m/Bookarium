import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { notFound } from 'next/navigation';
import LanguageHubPage, { generateMetadata } from './page';
import { fetchLanguageHubBooks, resolveSsrRequestCountry } from '@/lib/catalog/seo-hub-data';

const mockNotFoundError = new Error('NEXT_HTTP_ERROR_FALLBACK;404');

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw mockNotFoundError;
  }),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('FR'),
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([]),
  fetchLanguageHubBooks: vi.fn().mockResolvedValue([
    {
      id: 17489,
      title: 'Les Misérables',
      authors: [{ name: 'Victor Hugo', birth_year: 1802, death_year: 1885 }],
      translators: [],
      subjects: ['Historical fiction'],
      bookshelves: [],
      languages: ['fr'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 15000,
    },
  ]),
}));

describe('LanguageHubPage (/languages/[code])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('FR');
  });

  it('generates localized OpenGraph metadata and noindex fallback for invalid language codes', async () => {
    const validMeta = await generateMetadata({
      params: Promise.resolve({ code: 'fr' }),
    });
    expect(validMeta.alternates?.canonical).toBe('/languages/fr');
    expect((validMeta.openGraph as { locale?: string })?.locale).toBe('fr_FR');

    const invalidMeta = await generateMetadata({
      params: Promise.resolve({ code: 'invalid' }),
    });
    expect(invalidMeta.robots).toEqual({ index: false, follow: false });
  });

  it('calls notFound() for unknown language codes and renders CollectionPage JSON-LD + books for valid codes', async () => {
    await expect(
      LanguageHubPage({ params: Promise.resolve({ code: 'zz' }) })
    ).rejects.toThrow(mockNotFoundError);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(fetchLanguageHubBooks).not.toHaveBeenCalled();

    const jsx = await LanguageHubPage({ params: Promise.resolve({ code: 'fr' }) });
    render(jsx);

    expect(
      screen.getByRole('heading', { level: 1, name: /Free French Classic Books Online/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Les Misérables' })).toHaveAttribute(
      'href',
      '/read/17489'
    );
  });
});
