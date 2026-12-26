// @vitest-environment node
import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const taxonomy = require('./taxonomy-aggregator');

describe('scripts/lib/catalog/taxonomy-aggregator', () => {
  it('normalizes slugs and formats category, reading-list, and author labels', () => {
    expect(taxonomy.normalizeTaxonomySlug('Science Fiction & Fantasy!')).toBe('science-fiction-fantasy');
    expect(taxonomy.formatTaxonomyLabel('category', 'Category: Horror (Modern)')).toBe('Horror');
    expect(taxonomy.formatTaxonomyLabel('reading_list', 'Banned Books from Australia')).toBe('Banned Books');
    expect(taxonomy.formatTaxonomyLabel('author', 'Dumas, Alexandre, père')).toBe('Alexandre Dumas, père');
  });

  it('builds taxonomy rows honoring MIN_TAXONOMY_BOOK_COUNT and author stats bounds', () => {
    const books = [1, 2, 3].map((id) => ({
      id,
      title: `Work ${id}`,
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      subjects: ['Romance'],
      bookshelves: ['Classics'],
      languages: ['en'],
      download_count: 100 * id,
      copyright: false,
      content_format: 'txt',
      max_author_death_year: 1817,
      min_author_birth_year: 1775,
    }));
    const rows = taxonomy.buildCatalogTaxonomyRows(books, { currentYear: 2026 });
    const authorRow = rows.find((r: { kind: string }) => r.kind === 'author');
    expect(authorRow).toBeDefined();
    expect(authorRow.book_count).toBe(3);
    expect(authorRow.stats?.totalVolumes).toBe(3);
    expect(authorRow.stats?.totalReads).toBe(600);
  });

  it('skips stale pruning when syncCatalogTaxonomies runs on partial scopes', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const select = vi.fn(() => ({
      order: vi.fn(() => ({
        order: vi.fn(() => ({
          range: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
      })),
    }));
    const del = vi.fn();
    const supabase = {
      from: vi.fn(() => ({ upsert, select, delete: del })),
    };
    const res = await taxonomy.syncCatalogTaxonomies(
      supabase,
      [{ kind: 'category', slug: 'classics', label: 'Classics', book_count: 5, stats: null, updated_at: '2026-01-01T00:00:00Z' }],
      { isPartialRun: true, pruneStale: false, logger: null }
    );
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(del).not.toHaveBeenCalled();
    expect(res.upsertedCount).toBe(1);
  });
});
