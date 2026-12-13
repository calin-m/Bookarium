import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import HomePage from './page';
import { isClientSideNavigation } from '@/lib/server-rsc-nav';
import {
  fetchSsrHomeCatalogData,
  resolveSsrRequestCountry,
} from '@/lib/catalog/seo-hub-data';
import type { CatalogResponse } from '@/types/book.types';

vi.mock('@/lib/server-rsc-nav', () => ({
  isClientSideNavigation: vi.fn().mockResolvedValue(false),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  resolveSsrRequestCountry: vi.fn().mockResolvedValue('US'),
  fetchSsrHomeCatalogData: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/components/presentation/HomeClient', () => ({
  HomeClient: ({ initialCatalogData }: { initialCatalogData?: CatalogResponse | null }) => (
    <div data-testid="mock-home-client">
      {initialCatalogData
        ? `SSR:${initialCatalogData.results.length}:${initialCatalogData.clientCountry}`
        : 'SSR:none'}
    </div>
  ),
}));

describe('HomePage async Server Component (/)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isClientSideNavigation).mockResolvedValue(false);
    vi.mocked(resolveSsrRequestCountry).mockResolvedValue('US');
    vi.mocked(fetchSsrHomeCatalogData).mockResolvedValue(null);
  });

  it('skips DB catalog prefetch on RSC client transitions', async () => {
    vi.mocked(isClientSideNavigation).mockResolvedValueOnce(true);

    const jsx = await HomePage();
    render(jsx);

    expect(fetchSsrHomeCatalogData).not.toHaveBeenCalled();
    expect(screen.getByTestId('mock-home-client')).toHaveTextContent('SSR:none');
  });

  it('hydrates resolved jurisdiction catalog data into HomeClient on direct SSR requests', async () => {
    vi.mocked(resolveSsrRequestCountry).mockResolvedValueOnce('FR');
    vi.mocked(fetchSsrHomeCatalogData).mockResolvedValueOnce({
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: ['Romance'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 50000,
        },
      ],
      source: 'supabase',
      clientCountry: 'FR',
      jurisdictionRule: 'LIFE_70',
    });

    const jsx = await HomePage();
    render(jsx);

    expect(fetchSsrHomeCatalogData).toHaveBeenCalledWith('FR');
    expect(screen.getByTestId('mock-home-client')).toHaveTextContent('SSR:1:FR');
  });
});
