import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const mockIsClientSideNavigation = vi.fn<() => Promise<boolean>>();
const mockIsServiceWorkerPrecacheRequest = vi.fn<() => Promise<boolean>>();
const mockFetchCatalogTaxonomiesByKind = vi.fn();

vi.mock('@/lib/server-rsc-nav', () => ({
  isClientSideNavigation: () => mockIsClientSideNavigation(),
  isServiceWorkerPrecacheRequest: () => mockIsServiceWorkerPrecacheRequest(),
}));

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  fetchCatalogTaxonomiesByKind: (kind: string) => mockFetchCatalogTaxonomiesByKind(kind),
}));

vi.mock('@/components/compendium/CompendiumClient', () => ({
  CompendiumClient: ({ initialTaxonomies }: { initialTaxonomies: { authors?: unknown[] } | null }) => (
    <div data-testid="mock-compendium-client">
      {initialTaxonomies ? `hydrated:${initialTaxonomies.authors?.length ?? 0}` : 'client-nav'}
    </div>
  ),
}));

import CompendiumPage from './page';

describe('CompendiumPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsServiceWorkerPrecacheRequest.mockResolvedValue(false);
  });

  it('hydrates 24h-cached taxonomies on cold SSR document loads', async () => {
    mockIsClientSideNavigation.mockResolvedValue(false);
    mockFetchCatalogTaxonomiesByKind.mockImplementation(async (kind: string) =>
      kind === 'author'
        ? [{ kind: 'author', slug: 'jane-austen', raw_value: 'Austen, Jane', label: 'Jane Austen', book_count: 10, us_book_count: 10 }]
        : []
    );

    const element = await CompendiumPage();
    render(element);

    expect(mockFetchCatalogTaxonomiesByKind).toHaveBeenCalledTimes(6);
    expect(mockFetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('genre');
    expect(mockFetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('language');
    expect(mockFetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('era');
    expect(screen.getByTestId('mock-compendium-client')).toHaveTextContent('hydrated:1');
  });

  it('skips SSR taxonomy fetches on client RSC transitions', async () => {
    mockIsClientSideNavigation.mockResolvedValue(true);

    const element = await CompendiumPage();
    render(element);

    expect(mockFetchCatalogTaxonomiesByKind).not.toHaveBeenCalled();
    expect(screen.getByTestId('mock-compendium-client')).toHaveTextContent('client-nav');
  });

  it('skips SSR taxonomy fetches on Service Worker precache requests', async () => {
    mockIsClientSideNavigation.mockResolvedValue(false);
    mockIsServiceWorkerPrecacheRequest.mockResolvedValue(true);

    const element = await CompendiumPage();
    render(element);

    expect(mockFetchCatalogTaxonomiesByKind).not.toHaveBeenCalled();
    expect(screen.getByTestId('mock-compendium-client')).toHaveTextContent('client-nav');
  });

  it('degrades gracefully when SSR taxonomy fetch throws', async () => {
    mockIsClientSideNavigation.mockResolvedValue(false);
    mockFetchCatalogTaxonomiesByKind.mockRejectedValue(new Error('DB down'));

    const element = await CompendiumPage();
    render(element);

    expect(screen.getByTestId('mock-compendium-client')).toHaveTextContent('client-nav');
  });
});
