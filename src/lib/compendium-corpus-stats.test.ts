import { describe, expect, it } from 'vitest';
import type { CatalogTaxonomyItem, CorpusFullStats } from '@/types/catalog.types';
import { buildCorpusStatsSnapshot } from './compendium-corpus-stats';

const AUTHORS: CatalogTaxonomyItem[] = [
  {
    kind: 'author',
    slug: 'jane-austen',
    raw_value: 'Austen, Jane',
    label: 'Jane Austen',
    book_count: 42,
    us_book_count: 42,
    birth_year: 1775,
    death_year: 1817,
  },
];

const LISTS: CatalogTaxonomyItem[] = [
  {
    kind: 'reading_list',
    slug: 'harvard-classics',
    raw_value: 'Harvard Classics',
    label: 'Harvard Classics',
    book_count: 50,
    us_book_count: 50,
  },
];

const CATEGORIES: CatalogTaxonomyItem[] = [
  {
    kind: 'category',
    slug: 'novels',
    raw_value: 'Category: Novels',
    label: 'Novels',
    book_count: 23000,
    us_book_count: 23000,
  },
];

describe('compendium-corpus-stats', () => {
  it('prefers full_catalog CorpusFullStats and links verified authors in-SPA', () => {
    const fullStats: CorpusFullStats = {
      version: 1,
      totalVolumes: 78215,
      totalReads: 12000000,
      datedAuthorsCount: 480,
      distinctLanguages: 68,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
      topAuthors: [
        { name: 'Jane Austen', slug: 'jane-austen', count: 42, reads: 350000 },
        { name: 'Unranked Author', slug: null, count: 10, reads: 1000 },
      ],
      topSubjects: [{ label: 'Fiction', count: 24000 }],
      centuries: { c20: 19000, antiquity: 800, c19: 38000 },
      formats: { txt: 70000, epub: 8215 },
      languages: { en: 62000, fr: 4000 },
      clearance: { us: 78215, life70: 68000, life80: 62000, life100: 55000 },
    };

    const snap = buildCorpusStatsSnapshot({
      fullStats,
      authors: AUTHORS,
      readingLists: LISTS,
      categories: CATEGORIES,
    });

    expect(snap.sourceMode).toBe('full_catalog');
    expect(snap.totalVolumes).toBe(78215);
    expect(snap.distinctLanguagesCount).toBe(68);
    expect(snap.totalCollectionsCount).toBe(2);
    expect(snap.topAuthorBars[0].rawAuthorValue).toBe('Austen, Jane');
    expect(snap.topAuthorBars[1].rawAuthorValue).toBeNull();
    expect(snap.centuryBars.map((c) => c.label)).toEqual([
      'Antiquity',
      '19th Century',
      '20th Century+',
    ]);
    expect(snap.clearanceMeters.map((m) => m.clearedCount)).toEqual([
      78215, 68000, 62000, 55000,
    ]);
  });

  it('falls back cleanly to directory index metrics when fullStats is absent', () => {
    const snap = buildCorpusStatsSnapshot({
      fullStats: null,
      authors: AUTHORS,
      readingLists: LISTS,
      categories: CATEGORIES,
      languages: [
        { kind: 'language', slug: 'en', raw_value: 'en', label: 'English', book_count: 60000, us_book_count: 60000 },
        { kind: 'language', slug: 'fr', raw_value: 'fr', label: 'French', book_count: 4000, us_book_count: 4000 },
      ],
      eras: [
        { kind: 'era', slug: 'victorian', raw_value: 'victorian', label: '19th Century Victorian', book_count: 25000, us_book_count: 25000 },
      ],
    });

    expect(snap.sourceMode).toBe('directory_fallback');
    expect(snap.totalVolumes).toBe(64000);
    expect(snap.datedAuthorsCount).toBe(1);
    expect(snap.distinctLanguagesCount).toBe(2);
    expect(snap.clearanceMeters).toEqual([]);
    expect(snap.centuryBars[0]).toMatchObject({ label: '19th Century Victorian', count: 25000 });
  });
});
