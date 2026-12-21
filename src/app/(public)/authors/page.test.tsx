import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import AuthorsDirectoryPage, { metadata } from './page';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';

vi.mock('@/lib/catalog/seo-hub-data', () => ({
  fetchCatalogTaxonomiesByKind: vi.fn().mockResolvedValue([
    {
      kind: 'author',
      slug: 'jane-austen',
      raw_value: 'Austen, Jane',
      label: 'Austen, Jane',
      book_count: 14,
      birth_year: 1775,
      death_year: 1817,
    },
  ]),
}));

describe('AuthorsDirectoryPage (/authors)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exposes canonical metadata, formatted author cards with lifespans, and Schema.org JSON-LD', async () => {
    expect(metadata.alternates?.canonical).toBe('/authors');

    const jsx = await AuthorsDirectoryPage();
    render(jsx);

    expect(fetchCatalogTaxonomiesByKind).toHaveBeenCalledWith('author');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Classic Public Domain Authors/i,
      })
    ).toBeInTheDocument();

    const austenLink = screen.getByRole('link', { name: /Jane Austen/i });
    expect(austenLink).toHaveAttribute('href', '/authors/jane-austen');
    expect(austenLink.textContent).toContain('1775–1817');
    expect(austenLink.textContent).toContain('14 free books');

    const breadcrumbScript = document.getElementById('authors-breadcrumb-jsonld');
    const breadcrumb = JSON.parse(breadcrumbScript?.textContent || '{}');
    expect(breadcrumb.itemListElement).toHaveLength(2);
  });
});
