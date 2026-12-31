// @vitest-environment node
import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';
import { ERA_HUBS, GENRE_HUBS, LANGUAGE_HUBS } from '@/lib/seo-hubs';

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
    expect(authorRow.stats?.distinctLanguages).toBe(1);

    const listRow = rows.find((r: { kind: string }) => r.kind === 'reading_list');
    expect(listRow).toBeDefined();
    expect(listRow.stats).toMatchObject({
      version: 1,
      totalVolumes: 3,
      totalReads: 600,
      uniqueAuthors: 1,
      distinctLanguages: 1,
      eras: { c19: 3 },
      topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 3, reads: 600 }],
    });
  });

  it('tracks uncapped distinctLanguages on authors and classifies era buckets', () => {
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 400 })).toBe('antiquity');
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 1400 })).toBe('medieval');
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 1550 })).toBe('c16');
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 1650 })).toBe('c17');
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 1750 })).toBe('c18');
    expect(taxonomy.classifyEraBucketId({ max_author_death_year: 1850 })).toBe('c19');
    expect(taxonomy.classifyEraBucketId({ min_author_birth_year: 1900 })).toBe('c20');
    expect(taxonomy.classifyEraBucketId({})).toBeNull();

    const langs = ['en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'sv', 'ru', 'pl', 'fi', 'el'];
    const books = [1, 2, 3].map((id) => ({
      id,
      title: `Polyglot ${id}`,
      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
      subjects: ['Adventure'],
      bookshelves: ['Category: Science Fiction & Fantasy'],
      languages: langs,
      download_count: 500,
      copyright: false,
      content_format: 'txt',
      max_author_death_year: 1905,
      min_author_birth_year: 1828,
    }));
    const rows = taxonomy.buildCatalogTaxonomyRows(books, { currentYear: 2026 });
    const authorRow = rows.find((r: { kind: string }) => r.kind === 'author');
    expect(Object.keys(authorRow.stats.languages)).toHaveLength(10);
    expect(authorRow.stats.distinctLanguages).toBe(12);
    const catRow = rows.find((r: { kind: string }) => r.kind === 'category');
    expect(catRow.stats.distinctLanguages).toBe(12);
    expect(catRow.stats.eras).toEqual({ c20: 3 });
  });

  it('keeps HUB_GENRE_DEFS, HUB_LANGUAGE_DEFS, and HUB_ERA_DEFS in 1:1 parity with seo-hubs.ts and counts hub rows', () => {
    expect(taxonomy.HUB_GENRE_DEFS.map((d: { slug: string }) => d.slug)).toEqual(
      GENRE_HUBS.map((h) => h.slug)
    );
    expect(taxonomy.HUB_LANGUAGE_DEFS.map((d: { slug: string }) => d.slug)).toEqual(
      LANGUAGE_HUBS.map((h) => h.code)
    );
    expect(
      taxonomy.HUB_ERA_DEFS.map((d: { slug: string; startYear: number; endYear: number }) => ({
        slug: d.slug,
        startYear: d.startYear,
        endYear: d.endYear,
      }))
    ).toEqual(
      ERA_HUBS.map((h) => ({
        slug: h.slug,
        startYear: h.startYear,
        endYear: h.endYear,
      }))
    );

    const rows = taxonomy.buildCatalogTaxonomyRows(
      [
        {
          id: 1,
          title: 'Frankenstein; Or, The Modern Prometheus',
          authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
          subjects: ['Gothic fiction', 'Science fiction'],
          bookshelves: ['Gothic Fiction'],
          languages: ['en', 'fr'],
          download_count: 1000,
          copyright: false,
          content_format: 'txt',
          min_author_birth_year: 1797,
          max_author_death_year: 1851,
        },
      ],
      { currentYear: 2026 }
    );

    expect(rows.filter((r: { kind: string }) => r.kind === 'genre')).toHaveLength(32);
    expect(rows.filter((r: { kind: string }) => r.kind === 'language')).toHaveLength(20);
    expect(rows.filter((r: { kind: string }) => r.kind === 'era')).toHaveLength(6);

    const gothic = rows.find((r: { kind: string; slug: string }) => r.kind === 'genre' && r.slug === 'gothic');
    const scifi = rows.find((r: { kind: string; slug: string }) => r.kind === 'genre' && r.slug === 'science-fiction');
    const en = rows.find((r: { kind: string; slug: string }) => r.kind === 'language' && r.slug === 'en');
    const fr = rows.find((r: { kind: string; slug: string }) => r.kind === 'language' && r.slug === 'fr');
    const victorian = rows.find((r: { kind: string; slug: string }) => r.kind === 'era' && r.slug === 'victorian');
    const enlightenment = rows.find((r: { kind: string; slug: string }) => r.kind === 'era' && r.slug === 'enlightenment');
    expect(gothic.book_count).toBe(1);
    expect(scifi.book_count).toBe(1);
    expect(en.book_count).toBe(1);
    expect(fr.book_count).toBe(1);
    expect(victorian.book_count).toBe(1);
    expect(enlightenment.book_count).toBe(1);
    expect(victorian.stats).toBeNull();

    const corpusRow = rows.find(
      (r: { kind: string; slug: string }) => r.kind === 'corpus' && r.slug === 'global'
    );
    expect(corpusRow).toBeDefined();
    expect(corpusRow.book_count).toBe(1);
    expect(corpusRow.stats).toMatchObject({
      version: 1,
      totalVolumes: 1,
      totalReads: 1000,
      distinctLanguages: 2,
      formats: { txt: 1 },
      clearance: { us: 1, life70: 1, life80: 1, life100: 1 },
    });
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
