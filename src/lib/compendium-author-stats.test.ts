import { describe, it, expect } from 'vitest';
import type { CatalogBook } from '@/types/book.types';
import type { AuthorFullStats, CatalogTaxonomyItem } from '@/types/catalog.types';
import {
  PASSPORT_REPRESENTATIVES,
  buildAuthorStatsSnapshot,
} from './compendium-author-stats';

const AUTHOR_TAXONOMY: CatalogTaxonomyItem = {
  kind: 'author',
  slug: 'dickens-charles',
  label: 'Dickens, Charles',
  raw_value: 'Dickens, Charles',
  book_count: 100,
  us_book_count: 95,
  birth_year: 1812,
  death_year: 1870,
};

const CONTEMPORARY: CatalogTaxonomyItem = {
  kind: 'author',
  slug: 'bronte-charlotte',
  label: 'Bronte, Charlotte',
  raw_value: 'Bronte, Charlotte',
  book_count: 20,
  us_book_count: 18,
  birth_year: 1816,
  death_year: 1855,
};

const SAMPLE_BOOKS: CatalogBook[] = [
  {
    id: 1,
    title: 'Great Expectations',
    authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
    translators: [],
    subjects: ['Fiction', 'Bildungsromans'],
    bookshelves: ['Best Books Ever'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    content_format: 'epub',
    formats: {},
    download_count: 5000,
  },
  {
    id: 2,
    title: 'A Tale of Two Cities',
    authors: [
      { name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 },
      { name: 'Collaborator, Test', birth_year: 1820, death_year: 1890 },
    ],
    translators: [{ name: 'Translator, A.', birth_year: 1850, death_year: 1920 }],
    subjects: ['Fiction'],
    bookshelves: ['Historical Fiction'],
    languages: ['fr'],
    copyright: false,
    media_type: 'Text',
    content_format: 'txt',
    formats: {},
    download_count: 2500,
  },
];

describe('compendium-author-stats', () => {
  it('defines all four statutory passport representatives', () => {
    expect(PASSPORT_REPRESENTATIVES.map((r) => r.rule)).toEqual([
      'US_PUBLIC_DOMAIN',
      'LIFE_70',
      'LIFE_80',
      'LIFE_100',
    ]);
  });

  it('builds sampled stats snapshot in memory with clearance meters and timeline', () => {
    const snap = buildAuthorStatsSnapshot({
      worksByAuthor: SAMPLE_BOOKS,
      relatedWorksCount: 3,
      authorTaxonomy: AUTHOR_TAXONOMY,
      allAuthors: [AUTHOR_TAXONOMY, CONTEMPORARY],
      contemporaries: [CONTEMPORARY],
      authorDisplayName: 'Charles Dickens',
      currentYear: 2026,
    });

    expect(snap.sourceMode).toBe('sample');
    expect(snap.isSampled).toBe(true);
    expect(snap.catalogRank).toEqual({ rank: 1, total: 2 });
    expect(snap.sampleReadsTotal).toBe(7500);
    expect(snap.popularityBars[0]).toMatchObject({ id: 1, percentOfMax: 100 });
    expect(snap.subjectBars[0]).toMatchObject({ label: 'Fiction', count: 2, percentOfMax: 100 });
    expect(snap.authorshipSplit).toEqual({ solo: 1, coAuthored: 1, translated: 1 });
    expect(snap.formatSlices.map((s) => s.label)).toEqual(['EPUB', 'Plain Text']);
    expect(snap.clearanceMeters).toHaveLength(4);
    expect(snap.lifespanTimeline?.statutoryReleases.map((s) => s.year)).toEqual([1941, 1951, 1971]);
  });

  it('prefers pre-aggregated fullStats when version === 1 and totalVolumes > 0', () => {
    const fullStats: AuthorFullStats = {
      version: 1,
      totalVolumes: 100,
      totalReads: 250_000,
      distinctLanguages: 14,
      topWorks: [{ id: 99, title: 'Oliver Twist', downloadCount: 80_000 }],
      topSubjects: [{ label: 'Victorian', count: 40 }],
      topBookshelves: [{ label: 'Classics', count: 30 }],
      formats: { txt: 70, epub: 25, html_zip: 5 },
      languages: { en: 80, fr: 10, de: 4, es: 3, it: 2, pt: 1 },
      authorship: { solo: 90, coAuthored: 10, translated: 15 },
      clearance: { us: 95, life70: 100, life80: 98, life100: 90 },
    };

    const snap = buildAuthorStatsSnapshot({
      worksByAuthor: SAMPLE_BOOKS,
      relatedWorksCount: 0,
      authorTaxonomy: AUTHOR_TAXONOMY,
      allAuthors: [AUTHOR_TAXONOMY],
      contemporaries: [],
      authorDisplayName: 'Charles Dickens',
      fullStats,
      currentYear: 2026,
    });

    expect(snap.sourceMode).toBe('full_catalog');
    expect(snap.isSampled).toBe(false);
    expect(snap.sampleReadsTotal).toBe(250_000);
    expect(snap.distinctLanguagesCount).toBe(14);
    expect(snap.languageSlices.at(-1)?.key).toBe('other');
    expect(snap.clearanceMeters.find((m) => m.rule === 'LIFE_100')).toMatchObject({
      clearedCount: 90,
      restrictedCount: 10,
      percent: 90,
      restrictedPercent: 10,
    });
  });
});
