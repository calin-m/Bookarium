import { describe, expect, it } from 'vitest';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem, CollectionFullStats } from '@/types/catalog.types';
import { buildCollectionStatsSnapshot } from './compendium-collection-stats';

const COLLECTION: CatalogTaxonomyItem = {
  kind: 'reading_list',
  slug: 'best-books-ever',
  raw_value: 'Best Books Ever Listings',
  label: 'Best Books Ever',
  book_count: 120,
  us_book_count: 120,
};

const SIBLINGS: CatalogTaxonomyItem[] = [
  {
    kind: 'reading_list',
    slug: 'harvard-classics',
    raw_value: 'Harvard Classics',
    label: 'Harvard Classics',
    book_count: 200,
    us_book_count: 200,
  },
  COLLECTION,
];

const AUTHORS: CatalogTaxonomyItem[] = [
  {
    kind: 'author',
    slug: 'jane-austen',
    raw_value: 'Austen, Jane',
    label: 'Jane Austen',
    book_count: 42,
    us_book_count: 42,
  },
];

describe('compendium-collection-stats', () => {
  it('prefers full_catalog stats and links verified top authors in-SPA', () => {
    const fullStats: CollectionFullStats = {
      version: 1,
      totalVolumes: 120,
      totalReads: 540000,
      uniqueAuthors: 45,
      distinctLanguages: 14,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
      topAuthors: [
        { name: 'Jane Austen', slug: 'jane-austen', count: 8, reads: 120000 },
        { name: 'Obscure Writer', slug: null, count: 4, reads: 5000 },
      ],
      topSubjects: [{ label: 'Fiction', count: 95 }],
      eras: { c19: 70, c18: 30, antiquity: 20 },
      formats: { txt: 100, epub: 20 },
      languages: { en: 90, fr: 10 },
      clearance: { us: 120, life70: 110, life80: 100, life100: 95 },
    };

    const snapshot = buildCollectionStatsSnapshot({
      books: [],
      collectionTaxonomy: COLLECTION,
      siblingCollections: SIBLINGS,
      allAuthors: AUTHORS,
      fullStats,
    });

    expect(snapshot.sourceMode).toBe('full_catalog');
    expect(snapshot.isSampled).toBe(false);
    expect(snapshot.totalIndexedVolumes).toBe(120);
    expect(snapshot.totalReads).toBe(540000);
    expect(snapshot.catalogRank).toEqual({ rank: 2, total: 2 });
    expect(snapshot.uniqueAuthorsCount).toBe(45);
    expect(snapshot.distinctLanguagesCount).toBe(14);
    expect(snapshot.topAuthorBars[0].rawAuthorValue).toBe('Austen, Jane');
    expect(snapshot.topAuthorBars[1].rawAuthorValue).toBeNull();
    expect(snapshot.eraBars.map((e) => e.label)).toEqual([
      'Antiquity',
      '18th Century',
      '19th Century',
    ]);
    expect(snapshot.clearanceMeters.map((m) => m.clearedCount)).toEqual([120, 110, 100, 95]);
  });

  it('falls back cleanly to loaded sample books when fullStats is absent', () => {
    const books: CatalogBook[] = [
      {
        id: 1,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Fiction', 'Romance'],
        bookshelves: ['Best Books Ever Listings'],
        languages: ['en', 'fr'],
        content_format: 'txt',
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 1000,
      },
      {
        id: 2,
        title: 'Iliad',
        authors: [{ name: 'Homer', birth_year: -800, death_year: -700 }],
        translators: [],
        subjects: ['Epic poetry'],
        bookshelves: ['Best Books Ever Listings'],
        languages: ['el', 'en'],
        content_format: 'epub',
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 500,
      },
    ];

    const snapshot = buildCollectionStatsSnapshot({
      books,
      collectionTaxonomy: COLLECTION,
      siblingCollections: SIBLINGS,
      allAuthors: AUTHORS,
      fullStats: null,
      currentYear: 2026,
    });

    expect(snapshot.sourceMode).toBe('sample');
    expect(snapshot.isSampled).toBe(true);
    expect(snapshot.totalReads).toBe(1500);
    expect(snapshot.uniqueAuthorsCount).toBe(2);
    expect(snapshot.distinctLanguagesCount).toBe(3);
    expect(snapshot.topAuthorBars[0].rawAuthorValue).toBe('Austen, Jane');
    expect(snapshot.eraBars.map((e) => e.label)).toEqual(['Antiquity', '19th Century']);
  });

  it('classifies medieval, c16, c17, c18, c20, birth-year-only, and unknown-lifespan books safely', () => {
    const books: CatalogBook[] = [
      { id: 10, title: 'Medieval', authors: [{ name: 'Dante', birth_year: 1265, death_year: 1321 }], translators: [], subjects: ['Poetry', 'poetry', '  '], bookshelves: [], languages: ['it'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 11, title: 'C16', authors: [{ name: 'Writer A', birth_year: 1500, death_year: 1560 }], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 12, title: 'C17', authors: [{ name: 'Writer B', birth_year: 1600, death_year: 1650 }], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 13, title: 'C18 Birth Only', authors: [{ name: 'Writer C', birth_year: 1700, death_year: null }], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 14, title: 'C20', authors: [{ name: 'Writer D', birth_year: 1870, death_year: 1930 }], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 15, title: 'No Dates', authors: [{ name: 'Anonymous', birth_year: null, death_year: null }], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 10 },
      { id: 16, title: 'Dup Author', authors: [{ name: 'Dante', birth_year: 1265, death_year: 1321 }], translators: [], subjects: [], bookshelves: [], languages: ['it'], copyright: false, media_type: 'Text', formats: {}, download_count: 25 },
    ];
    const snapshot = buildCollectionStatsSnapshot({
      books,
      collectionTaxonomy: null,
      siblingCollections: [],
      allAuthors: [],
      fullStats: null,
      currentYear: 2026,
    });
    expect(snapshot.eraBars.map((e) => e.label)).toEqual([
      'Medieval',
      '16th Century',
      '17th Century',
      '18th Century',
      '20th Century+',
    ]);
    expect(snapshot.totalReads).toBe(85);
  });
});
