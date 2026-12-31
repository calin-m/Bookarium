import { describe, expect, it } from 'vitest';
import type { CatalogBook } from '@/types/book.types';
import {
  PASSPORT_REPRESENTATIVES,
  buildClearanceMeter,
  buildClearanceMetersFromBooks,
  buildClearanceMetersFromFullStats,
  buildEraBars,
  buildFormatSlices,
  buildLanguageSlices,
  buildPopularityBars,
  buildRankedBars,
  getLanguageDisplayLabel,
  resolveCollectionEraLabel,
} from './compendium-stats-helpers';

describe('compendium-stats-helpers', () => {
  it('exposes the 4 canonical statutory representatives', () => {
    expect(PASSPORT_REPRESENTATIVES.map((rep) => rep.rule)).toEqual([
      'US_PUBLIC_DOMAIN',
      'LIFE_70',
      'LIFE_80',
      'LIFE_100',
    ]);
  });

  it('resolves language labels and rolls up >5 languages into Other (N)', () => {
    expect(getLanguageDisplayLabel('en')).toMatch(/english/i);
    expect(getLanguageDisplayLabel('')).toBe('Unknown');

    const { slices, distinctCount } = buildLanguageSlices([
      ['en', 10],
      ['fr', 5],
      ['de', 4],
      ['es', 3],
      ['it', 2],
      ['la', 1],
      ['el', 1],
      ['empty', 0],
    ]);
    expect(distinctCount).toBe(7);
    expect(slices).toHaveLength(6);
    expect(slices[5]).toMatchObject({ key: 'other', label: 'Other (2)', count: 2 });
  });

  it('builds format slices, ranked bars, and popularity bars cleanly', () => {
    const formats = buildFormatSlices([
      ['txt', 6],
      ['epub', 4],
      ['none', 0],
    ]);
    expect(formats.map((f) => f.label)).toEqual(['Plain Text', 'EPUB']);
    expect(formats[0].percent).toBe(60);

    const ranked = buildRankedBars(
      new Map([
        ['a', { label: 'Fiction', count: 10 }],
        ['b', { label: 'Poetry', count: 5 }],
      ]),
      1
    );
    expect(ranked).toEqual([{ label: 'Fiction', count: 10, percentOfMax: 100 }]);

    expect(buildPopularityBars([{ id: 1, title: 'Zero', downloadCount: 0 }])).toEqual([]);
    const pop = buildPopularityBars([
      { id: 1, title: 'Top', downloadCount: 100 },
      { id: 2, title: 'Half', downloadCount: 50 },
    ]);
    expect(pop.map((p) => p.percentOfMax)).toEqual([100, 50]);
  });

  it('clamps clearance meters and evaluates fullStats and sample books', () => {
    const clamped = buildClearanceMeter('US_PUBLIC_DOMAIN', 'US', 99, 10);
    expect(clamped.clearedCount).toBe(10);
    expect(clamped.restrictedCount).toBe(0);
    expect(clamped.percent).toBe(100);

    const fromFull = buildClearanceMetersFromFullStats(
      { us: 10, life70: 8, life80: 5, life100: 2 },
      10
    );
    expect(fromFull.map((m) => m.clearedCount)).toEqual([10, 8, 5, 2]);

    const books: CatalogBook[] = [
      {
        id: 1,
        title: 'Classic',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      },
      {
        id: 2,
        title: 'Modern',
        authors: [{ name: 'Modern Author', birth_year: 1900, death_year: 1953 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      },
    ];
    const fromBooks = buildClearanceMetersFromBooks(books, 2026);
    expect(fromBooks.map((m) => m.clearedCount)).toEqual([2, 2, 1, 1]);
  });

  it('orders era bars chronologically and ignores zero counts', () => {
    expect(resolveCollectionEraLabel('c19')).toBe('19th Century');
    expect(resolveCollectionEraLabel('unknown_era')).toBe('unknown_era');
    const bars = buildEraBars({ c20: 5, antiquity: 10, medieval: 0 });
    expect(bars.map((b) => b.label)).toEqual(['Antiquity', '20th Century+']);
    expect(bars.map((b) => b.percentOfMax)).toEqual([100, 50]);
  });
});
