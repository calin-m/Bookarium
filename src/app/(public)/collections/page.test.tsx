import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import CollectionsDirectoryPage, { metadata } from './page';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  fetchCatalogTaxonomiesByKind: vi.fn(async (kind: string) =>
    kind === 'reading_list'
      ? [
          {
            kind: 'reading_list',
            slug: 'best-books-ever-listings',
            raw_value: 'Best Books Ever Listings',
            label: 'Best Books Ever Listings',
            book_count: 350,
          },
        ]
      : [
          {
            kind: 'category',
            slug: 'literature',
            raw_value: 'Category: Literature',
            label: 'Literature',
            book_count: 1200,
          },
        ]
  ),
}));

describe('CollectionsDirectoryPage (/collections)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exposes canonical metadata, JSON-LD, reading lists, categories, and cross-directory links', async () => {
    expect(metadata.alternates?.canonical).toBe('/collections');
    const jsx = await CollectionsDirectoryPage();
    render(jsx);

    expect(fetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('reading_list');
    expect(fetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('category');

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Curated Reading Lists & Literature Categories/i,
      })
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Best Books Ever Listings/i })).toHaveAttribute(
      'href',
      '/collections/best-books-ever-listings'
    );
    expect(screen.getByRole('link', { name: /Literature/i })).toHaveAttribute(
      'href',
      '/collections/literature'
    );
    expect(
      within(screen.getByRole('main')).getByRole('link', { name: 'Classic Authors' })
    ).toHaveAttribute('href', '/authors');

    const breadcrumbScript = document.getElementById('collections-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement).toHaveLength(2);
  });
});
