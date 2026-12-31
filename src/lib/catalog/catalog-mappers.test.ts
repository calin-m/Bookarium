import { describe, it, expect } from 'vitest';
import type { DatabaseBook } from '@/types/database.types';
import {
  CATALOG_METADATA_COLUMNS,
  CATALOG_WITH_QUOTES_COLUMNS,
  QUOTE_POOL_COLUMNS,
  DEFAULT_QUOTE_POOL_LIMIT,
  DEFAULT_QUOTE_POOL_WINDOW_MS,
  QUOTE_POOL_ID_SCAN_SPECS,
  isSupportedR2MimeTypeFilter,
  matchesBookMimeTypeFilter,
  isStatementTimeoutError,
  filterValidBookPassages,
  parseAuthorJsonArray,
  mapDatabaseBookToCatalogBook,
  mapQuotePoolRowsToCatalogBooks,
  selectRotatingQuotePoolCandidateIds,
  sortQuoteEnrichedBooksDeterministically,
  type CatalogMetadataRow,
} from './catalog-mappers';

describe('catalog-mappers pure helpers', () => {
  it('evaluates R2 MIME support and book format matching accurately', () => {
    expect(CATALOG_WITH_QUOTES_COLUMNS).toBe(`${CATALOG_METADATA_COLUMNS}, quotes`);
    expect(QUOTE_POOL_COLUMNS).toContain('quote0:quotes->0');

    expect(isSupportedR2MimeTypeFilter(undefined)).toBe(true);
    expect(isSupportedR2MimeTypeFilter('text/plain; charset=utf-8')).toBe(true);
    expect(isSupportedR2MimeTypeFilter('image/jpeg')).toBe(true);
    expect(isSupportedR2MimeTypeFilter('application/epub+zip')).toBe(true);
    expect(isSupportedR2MimeTypeFilter('text/html')).toBe(true);
    expect(isSupportedR2MimeTypeFilter('application/x-mobipocket-ebook')).toBe(false);

    const book = {
      formats: {
        'text/plain; charset=utf-8': '/api/books/content?id=1342',
        'image/jpeg': '/covers/1342.jpg',
      },
    };
    expect(matchesBookMimeTypeFilter(book, undefined)).toBe(true);
    expect(matchesBookMimeTypeFilter(book, 'text/plain')).toBe(true);
    expect(matchesBookMimeTypeFilter(book, 'application/epub+zip, image/jpeg')).toBe(true);
    expect(matchesBookMimeTypeFilter(book, 'application/pdf')).toBe(false);
  });

  it('detects PostgreSQL statement timeout errors across codes and messages', () => {
    expect(isStatementTimeoutError(null)).toBe(false);
    expect(isStatementTimeoutError({ code: '57014' })).toBe(true);
    expect(isStatementTimeoutError({ statusCode: 504 })).toBe(true);
    expect(isStatementTimeoutError(new Error('canceling statement due to statement timeout'))).toBe(true);
    expect(isStatementTimeoutError(new Error('connection reset'))).toBe(false);
  });

  it('filters bibliographic sentinel quotes and maps DatabaseBook rows to CatalogBook', () => {
    const row = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['England -- Social life and customs'],
      bookshelves: ['Best Books Ever Listings'],
      languages: ['en'],
      copyright: false,
      download_count: 55000,
      quotes: [
        { chapterLabel: 'Sentinel', openingLine: 'x', quoteExcerpt: 'y', commentary: 'Bibliographic sentinel record for search' },
        { chapterLabel: 'Chapter I', openingLine: 'It is a truth...', quoteExcerpt: 'It is a truth universally acknowledged...' },
      ],
    } as unknown as DatabaseBook;

    const mapped = mapDatabaseBookToCatalogBook(row);
    expect(mapped.media_type).toBe('Text');
    expect(mapped.formats['text/plain; charset=utf-8']).toContain('/api/books/content?id=1342');
    expect(mapped.quotes).toHaveLength(1);
    expect(mapped.quotes?.[0].chapterLabel).toBe('Chapter I');

    expect(filterValidBookPassages(row.quotes)).toHaveLength(1);
    expect(filterValidBookPassages('not-an-array')).toEqual([]);
  });

  it('rotates quote pool candidate IDs deterministically per 12h window and sorts hero books ahead of popularity', () => {
    const poolIds = [
      1342,
      84,
      ...Array.from({ length: 80 }, (_, idx) => 900000 + idx),
    ];
    const window0 = selectRotatingQuotePoolCandidateIds(poolIds, DEFAULT_QUOTE_POOL_LIMIT, 0);
    const window1 = selectRotatingQuotePoolCandidateIds(
      poolIds,
      DEFAULT_QUOTE_POOL_LIMIT,
      DEFAULT_QUOTE_POOL_WINDOW_MS
    );

    expect(window0).toHaveLength(DEFAULT_QUOTE_POOL_LIMIT);
    expect(window1).toHaveLength(DEFAULT_QUOTE_POOL_LIMIT);
    expect(window0).not.toEqual(window1);

    const makeRow = (id: number, title: string, download_count: number): CatalogMetadataRow => ({
      id,
      title,
      authors: [],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: [],
      copyright: false,
      download_count,
      content_format: 'txt',
    });

    const sorted = sortQuoteEnrichedBooksDeterministically([
      { ...mapDatabaseBookToCatalogBook(makeRow(900002, 'B', 500)) },
      { ...mapDatabaseBookToCatalogBook(makeRow(900001, 'A', 500)) },
      { ...mapDatabaseBookToCatalogBook(makeRow(1342, 'Pride', 100)) },
    ]);
    expect(sorted.map((b) => b.id)).toEqual([1342, 900001, 900002]);
  });

  it('narrows PostgREST Json author arrays while preserving optional lifespan keys strictly when present', () => {
    expect(parseAuthorJsonArray(null)).toEqual([]);
    expect(
      parseAuthorJsonArray([
        { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 },
        { name: 'Homer', birth_year: null },
        { name: 'Anonymous' },
        { missingName: true },
        'invalid-string',
      ])
    ).toEqual([
      { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 },
      { name: 'Homer', birth_year: null },
      { name: 'Anonymous' },
    ]);
  });

  it('maps Quote Pool rows with canonical R2 formats, sentinel filtering, and txtOnly enforcement', () => {
    expect(QUOTE_POOL_ID_SCAN_SPECS).toEqual([
      { col: 'download_count', scanLimit: 500 },
      { col: 'id', scanLimit: 64 },
    ]);

    const mapped = mapQuotePoolRowsToCatalogBooks(
      [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          copyright: false,
          content_format: 'txt',
          quote0: { openingLine: 'Truth', quoteExcerpt: 'Enjoyment' },
          quote1: { openingLine: 'Sentinel', quoteExcerpt: 'Skip', commentary: 'Bibliographic sentinel record' },
        },
        {
          id: 84,
          title: 'Frankenstein',
          copyright: false,
          content_format: 'epub',
          quote0: { openingLine: 'Letter 1', quoteExcerpt: 'Walton' },
        },
      ],
      { txtOnly: true }
    );

    expect(mapped).toHaveLength(1);
    expect(mapped[0].id).toBe(1342);
    expect(mapped[0].quotes).toHaveLength(1);
    expect(mapped[0].formats['text/plain; charset=utf-8']).toBe('/api/books/content?id=1342');

    // Empty/sentinel-only quotes column preserves [] when selected vs undefined when omitted
    const emptyQuotesMapped = mapDatabaseBookToCatalogBook({
      id: 84,
      title: 'Frankenstein',
      authors: [],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      download_count: 1000,
      content_format: 'txt',
      quotes: [],
    });
    expect(emptyQuotesMapped.quotes).toEqual([]);

    const omittedQuotesMapped = mapDatabaseBookToCatalogBook({
      id: 84,
      title: 'Frankenstein',
      authors: [],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      download_count: 1000,
      content_format: 'txt',
    });
    expect(omittedQuotesMapped.quotes).toBeUndefined();
  });
});
