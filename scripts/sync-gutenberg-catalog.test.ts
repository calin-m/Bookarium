import { describe, it, expect, vi } from 'vitest';
import { EventEmitter } from 'events';
import { PassThrough, Readable } from 'stream';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const syncGutenbergCatalog = require('./sync-gutenberg-catalog');
const {
  CATALOG_DIFF_SELECT_COLUMNS,
  FEED_RETRY_DELAY_MS,
  FEED_THROTTLE_WARMUP_MS,
  MIN_FEED_BYTES_PER_SEC,
  RSYNC_HOST_OPTIONS,
  parseContributors,
  computeLifespanBounds,
  normalizeCsvRow,
  resolveCatalogRsyncHosts,
  isFileLeadingBytesHtml,
  computeFileSha256Hex,
  isRdfCopyrightedNotice,
  parseRdfCatalogSignalsStream,
  parseRdfDownloadCountsStream,
  parseCsvArchiveFile,
  assertAllowedOfficialPgFeedUrl,
  resolveOfficialPgFeedUrl,
  resolveCatalogFeedSource,
  fetchFeedViaOfficialHttps,
  acquireCatalogFeedToTempDir,
  fetchFeedViaRsync,
  acquireFeedViaRsyncToTempDir,
  streamGutenbergRdfCatalogSignals,
  streamGutenbergRdfDownloadCounts,
  streamGutenbergCatalog,
  areStringArraysEqual,
  areContributorArraysEqual,
  hasCatalogMetadataChanged,
  deduplicateBatchById,
  isTransientDatabaseTimeout,
  filterChangedOrNewBooks,
  getDynamicWriteChunkSize,
  resetDynamicWriteChunkSize,
  upsertBatch,
  reconcileWithdrawnCatalogBooks,
  extractCacheableBookRecord,
  computeSha256Hex,
  parseSha256SidecarText,
  isSha256TimingSafeEqual,
  loadCatalogSnapshotCache,
  appendFormatReconciliationStepSummary,
  reconcileFormatsFromReport,
  saveCatalogSnapshotCache,
  appendCatalogStepSummary,
  computeCatalogQuotePoolDiff,
  reconcileBatchWithoutRdfRights,
} = syncGutenbergCatalog;

describe('sync-gutenberg-catalog parser', () => {
  describe('parseContributors', () => {
    it('parses empty or missing strings safely', () => {
      expect(parseContributors('')).toEqual({ authors: [], translators: [] });
      expect(parseContributors(null)).toEqual({ authors: [], translators: [] });
      expect(parseContributors(undefined)).toEqual({ authors: [], translators: [] });
    });

    it('parses single author with standard birth and death years', () => {
      const res = parseContributors('Austen, Jane, 1775-1817');
      expect(res.authors).toEqual([
        {
          name: 'Austen, Jane',
          birth_year: 1775,
          death_year: 1817,
        },
      ]);
      expect(res.translators).toEqual([]);
    });

    it('parses multiple authors separated by semicolons', () => {
      const res = parseContributors('Marx, Karl, 1818-1883; Engels, Friedrich, 1820-1895');
      expect(res.authors).toHaveLength(2);
      expect(res.authors[0]).toEqual({
        name: 'Marx, Karl',
        birth_year: 1818,
        death_year: 1883,
      });
      expect(res.authors[1]).toEqual({
        name: 'Engels, Friedrich',
        birth_year: 1820,
        death_year: 1895,
      });
    });

    it('correctly categorizes translators based on role annotations', () => {
      const res = parseContributors(
        'Tolstoy, Leo, graf, 1828-1910; Maude, Aylmer, 1858-1938 [Translator]; Maude, Louise, 1855-1939 [Translator]'
      );
      expect(res.authors).toEqual([
        {
          name: 'Tolstoy, Leo, graf',
          birth_year: 1828,
          death_year: 1910,
        },
      ]);
      expect(res.translators).toEqual([
        {
          name: 'Maude, Aylmer',
          birth_year: 1858,
          death_year: 1938,
        },
        {
          name: 'Maude, Louise',
          birth_year: 1855,
          death_year: 1939,
        },
      ]);
    });

    it('correctly ignores illustrators and visual contributors from authors array', () => {
      const res = parseContributors(
        'Tracy, Louis, 1863-1928; McFall, J. V. [Illustrator]; Parsons, A. W. [Illustrator]'
      );
      expect(res.authors).toEqual([
        {
          name: 'Tracy, Louis',
          birth_year: 1863,
          death_year: 1928,
        },
      ]);
      expect(res.translators).toEqual([]);
    });

    it('handles BCE year dates correctly', () => {
      const res = parseContributors('Plato, 428? BCE-348? BCE');
      expect(res.authors).toEqual([
        {
          name: 'Plato',
          birth_year: -428,
          death_year: -348,
        },
      ]);
    });

    it('handles death-only notation', () => {
      const res = parseContributors('Shakespeare, William, d. 1616');
      expect(res.authors).toEqual([
        {
          name: 'Shakespeare, William',
          birth_year: null,
          death_year: 1616,
        },
      ]);
    });

    it('handles birth-only notation with b., born, or trailing hyphen', () => {
      const res1 = parseContributors('Smith, John, b. 1850');
      expect(res1.authors).toEqual([
        {
          name: 'Smith, John',
          birth_year: 1850,
          death_year: null,
        },
      ]);

      const res2 = parseContributors('Doe, Jane, 1860-');
      expect(res2.authors).toEqual([
        {
          name: 'Doe, Jane',
          birth_year: 1860,
          death_year: null,
        },
      ]);
    });

    it('safely parses authors with single-letter initials without mistaking them for birth years', () => {
      const res1 = parseContributors('Wortham, B. Hale [Translator]');
      expect(res1.translators).toEqual([
        {
          name: 'Wortham, B. Hale',
          birth_year: null,
          death_year: null,
        },
      ]);

      const res2 = parseContributors('Barker, B. (Benjamin); Jones, B. W.');
      expect(res2.authors).toEqual([
        {
          name: 'Barker, B. (Benjamin)',
          birth_year: null,
          death_year: null,
        },
        {
          name: 'Jones, B. W.',
          birth_year: null,
          death_year: null,
        },
      ]);
    });

    it('handles authors without any lifespan dates', () => {
      const res = parseContributors('United States');
      expect(res.authors).toEqual([
        {
          name: 'United States',
          birth_year: null,
          death_year: null,
        },
      ]);
    });
  });

  describe('computeLifespanBounds', () => {
    it('returns nulls for empty inputs', () => {
      expect(computeLifespanBounds([], [])).toEqual({ maxDeath: null, minBirth: null });
    });

    it('calculates min birth and max death spanning authors and translators', () => {
      const authors = [
        { name: 'Author A', birth_year: 1800, death_year: 1860 },
        { name: 'Author B', birth_year: 1810, death_year: 1880 },
      ];
      const translators = [
        { name: 'Translator C', birth_year: 1850, death_year: 1920 },
      ];

      const bounds = computeLifespanBounds(authors, translators);
      expect(bounds.minBirth).toBe(1800);
      expect(bounds.maxDeath).toBe(1920);
    });

    it('sets maxDeath to null when any author or translator has completely unlisted dates under Berne Art. 7bis joint authorship', () => {
      const authors = [
        { name: 'Known Author', birth_year: 1800, death_year: 1860 },
        { name: 'Unlisted Co-Author', birth_year: null, death_year: null },
      ];
      const bounds = computeLifespanBounds(authors, []);
      expect(bounds.maxDeath).toBeNull();
      expect(bounds.minBirth).toBe(1800);

      const translators = [
        { name: 'Unlisted Translator', birth_year: null, death_year: null },
      ];
      const translatorBounds = computeLifespanBounds([{ name: 'Author', birth_year: 1800, death_year: 1850 }], translators);
      expect(translatorBounds.maxDeath).toBeNull();
    });

    it('uses 100-year longevity heuristic when birth year is known but death year is null', () => {
      const authors = [
        { name: 'Long-Lived Author', birth_year: 1820, death_year: null },
      ];
      const bounds = computeLifespanBounds(authors, []);
      expect(bounds.minBirth).toBe(1820);
      expect(bounds.maxDeath).toBe(1920); // 1820 + 100
    });
  });

  describe('normalizeCsvRow', () => {
    it('returns null for malformed or non-text rows', () => {
      expect(normalizeCsvRow([])).toBeNull();
      expect(normalizeCsvRow(['invalid', 'Text', '2020-01-01', 'Test'])).toBeNull();
      expect(normalizeCsvRow(['100', 'Sound', '2020-01-01', 'Audiobook'])).toBeNull();
    });

    it('normalizes valid Gutenberg CSV row into complete Book schema object without formats', () => {
      const row = [
        '1342',
        'Text',
        '1998-06-01',
        'Pride and Prejudice',
        'en',
        'Austen, Jane, 1775-1817',
        'England -- Fiction; Young women -- Fiction; Love stories',
        'PR',
        'Best Books Ever; Harvard Classics',
      ];

      const book = normalizeCsvRow(row);
      expect(book).not.toBeNull();
      expect(book.id).toBe(1342);
      expect(book.title).toBe('Pride and Prejudice');
      expect(book.languages).toEqual(['en']);
      expect(book.authors).toEqual([
        { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 },
      ]);
      expect(book.subjects).toEqual([
        'England -- Fiction',
        'Young women -- Fiction',
        'Love stories',
      ]);
      expect(book.bookshelves).toEqual(['Best Books Ever', 'Harvard Classics']);
      expect(book.copyright).toBe(false);
      expect(book.max_author_death_year).toBe(1817);
      expect(book.min_author_birth_year).toBe(1775);
      expect(book).not.toHaveProperty('formats');
      expect(book).not.toHaveProperty('media_type');
      expect(book).not.toHaveProperty('content');
    });

    it('normalizes multi-line and whitespace title strings cleanly', () => {
      const row = [
        '4',
        'Text',
        '1973-11-01',
        'Lincoln\'s Gettysburg Address\nGiven November 19, 1863 on the battlefield',
        'en',
        'Lincoln, Abraham, 1809-1865',
        'Consecration of cemeteries',
        'E456',
        'US Civil War',
      ];

      const book = normalizeCsvRow(row);
      expect(book.title).toBe('Lincoln\'s Gettysburg Address Given November 19, 1863 on the battlefield');
    });
  });

  describe('upsertBatch', () => {
    it('successfully upserts a batch when Supabase returns no error', async () => {
      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      const mockSupabase = {
        from: () => ({ upsert: upsertMock }),
      };

      const testBatch = [{ id: 1, title: 'Book 1' }, { id: 2, title: 'Book 2' }];
      await upsertBatch(mockSupabase, testBatch, 1);

      expect(upsertMock).toHaveBeenCalledWith(
        [
          expect.objectContaining({ id: 1, title: 'Book 1', updated_at: expect.any(String) }),
          expect.objectContaining({ id: 2, title: 'Book 2', updated_at: expect.any(String) }),
        ],
        {
          onConflict: 'id',
          ignoreDuplicates: true,
        }
      );

      // Explicit overwrite mode
      await upsertBatch(mockSupabase, testBatch, 1, false);
      expect(upsertMock).toHaveBeenLastCalledWith(
        [
          expect.objectContaining({ id: 1, title: 'Book 1', updated_at: expect.any(String) }),
          expect.objectContaining({ id: 2, title: 'Book 2', updated_at: expect.any(String) }),
        ],
        {
          onConflict: 'id',
          ignoreDuplicates: false,
        }
      );
    });

    it('adaptively splits the batch in half when encountering statement timeout', async () => {
      const calls: any[][] = [];
      const mockSupabase = {
        from: () => ({
          upsert: vi.fn().mockImplementation((batch: any[]) => {
            calls.push(batch);
            if (batch.length > 25) {
              return Promise.resolve({ error: new Error('canceling statement due to statement timeout') });
            }
            return Promise.resolve({ error: null });
          }),
        }),
      };

      // 40 items: fails first (>25), then splits into 20 and 20 (both <= 25, so succeed)
      const testBatch = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, title: `Book ${i + 1}` }));
      await upsertBatch(mockSupabase, testBatch, 1);

      expect(calls.length).toBe(3); // 1 failed (40) + 2 succeeded (20 + 20)
      expect(calls[0].length).toBe(40);
      expect(calls[1].length).toBe(20);
      expect(calls[2].length).toBe(20);
    });
  });

  describe('Exact-Diff Catalog Metadata Comparison (hasCatalogMetadataChanged & filterChangedOrNewBooks)', () => {
    const baseBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['England -- Fiction', 'Love stories'],
      bookshelves: ['Best Books Ever'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      max_author_death_year: 1817,
      min_author_birth_year: 1775,
    };

    it('ignores JSONB key-order differences when all catalog fields match byte-for-byte', () => {
      const existingFromPostgres = {
        id: 1342,
        title: 'Pride and Prejudice',
        // PostgreSQL JSONB returns keys sorted alphabetically
        authors: [{ birth_year: 1775, death_year: 1817, name: 'Austen, Jane' }],
        translators: [],
        subjects: ['England -- Fiction', 'Love stories'],
        bookshelves: ['Best Books Ever'],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        max_author_death_year: 1817,
        min_author_birth_year: 1775,
      };

      expect(areStringArraysEqual(['en'], ['en'])).toBe(true);
      expect(areContributorArraysEqual(existingFromPostgres.authors, baseBook.authors)).toBe(true);
      expect(hasCatalogMetadataChanged(existingFromPostgres, baseBook)).toBe(false);
    });

    it('detects even a single-character, single-space, or lifespan year change across any catalog field', () => {
      // Single character / space change in title
      expect(
        hasCatalogMetadataChanged(baseBook, { ...baseBook, title: 'Pride and  Prejudice' })
      ).toBe(true);

      // Author lifespan year added or corrected
      expect(
        hasCatalogMetadataChanged(
          {
            ...baseBook,
            authors: [{ name: 'Austen, Jane', birth_year: null, death_year: null }],
            max_author_death_year: null,
            min_author_birth_year: null,
          },
          baseBook
        )
      ).toBe(true);

      // Single space change inside a subject or bookshelf string
      expect(
        hasCatalogMetadataChanged(baseBook, {
          ...baseBook,
          subjects: ['England -- Fiction', 'Love  stories'],
        })
      ).toBe(true);

      // Translator or language change
      expect(
        hasCatalogMetadataChanged(baseBook, {
          ...baseBook,
          translators: [{ name: 'Maude, Aylmer', birth_year: 1858, death_year: 1938 }],
        })
      ).toBe(true);
      expect(
        hasCatalogMetadataChanged(baseBook, {
          ...baseBook,
          languages: ['en', 'fr'],
        })
      ).toBe(true);

      // Ignore minor weekly download_count jitter to avoid MVCC heap & GIN index bloat
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 12 },
          { ...baseBook, download_count: 13 }
        )
      ).toBe(false);
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 500 },
          { ...baseBook, download_count: 520 }
        )
      ).toBe(false);
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 2000 },
          { ...baseBook, download_count: 2060 }
        )
      ).toBe(false);

      // Persist meaningful download_count transitions (0<->non-zero, >=50 & >=5%, or >=500)
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 0 },
          { ...baseBook, download_count: 1 }
        )
      ).toBe(true);
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 100 },
          { ...baseBook, download_count: 150 }
        )
      ).toBe(true);
      expect(
        hasCatalogMetadataChanged(
          { ...baseBook, download_count: 54000 },
          { ...baseBook, download_count: 55420 }
        )
      ).toBe(true);
    });

    it('deduplicates duplicate book IDs within a batch and filters out unchanged rows while stripping quotes and retired formats/media_type/content', async () => {
      const duplicateBatch = [
        { ...baseBook, id: 1342, title: 'Old Duplicate Row' },
        {
          ...baseBook,
          id: 1342,
          title: 'Pride and Prejudice',
          formats: { 'text/plain': 'https://stale.example/1342.txt' },
          media_type: 'Text',
          content: 'Retired inline text',
        }, // Unchanged vs DB
        { ...baseBook, id: 84, title: 'Frankenstein; Or, The Modern Prometheus (Revised)' }, // Changed title vs DB
        { ...baseBook, id: 78001, title: 'Brand New Release' }, // New book not in DB
      ];

      const deduped = deduplicateBatchById(duplicateBatch);
      expect(deduped).toHaveLength(3);
      const deduped1342 = deduped.find((b: { id: number }) => b.id === 1342);
      expect(deduped1342).not.toHaveProperty('formats');
      expect(deduped1342).not.toHaveProperty('media_type');
      expect(deduped1342).not.toHaveProperty('content');
      expect(CATALOG_DIFF_SELECT_COLUMNS).not.toContain('quotes');
      expect(CATALOG_DIFF_SELECT_COLUMNS).not.toContain('formats');
      expect(CATALOG_DIFF_SELECT_COLUMNS).not.toContain('media_type');
      expect(CATALOG_DIFF_SELECT_COLUMNS).not.toMatch(/\bcontent\b/);
      expect(CATALOG_DIFF_SELECT_COLUMNS).toContain('download_count');

      const inMock = vi.fn().mockResolvedValue({
        data: [
          { ...baseBook, id: 1342, title: 'Pride and Prejudice' },
          { ...baseBook, id: 84, title: 'Frankenstein; Or, The Modern Prometheus' },
        ],
        error: null,
      });
      const selectMock = vi.fn(() => ({ in: inMock }));
      const mockSupabase = {
        from: vi.fn(() => ({ select: selectMock })),
      };

      const result = await filterChangedOrNewBooks(mockSupabase, duplicateBatch, false);
      expect(selectMock).toHaveBeenCalledWith(CATALOG_DIFF_SELECT_COLUMNS);
      expect(inMock).toHaveBeenCalledWith('id', [1342, 84, 78001]);
      expect(result.insertedCount).toBe(1);
      expect(result.updatedCount).toBe(1);
      expect(result.unchangedCount).toBe(1);
      expect(result.toUpsert.map((b: { id: number }) => b.id)).toEqual([84, 78001]);
      for (const row of result.toUpsert) {
        expect(row).not.toHaveProperty('quotes');
      }

      // Force overwrite mode (--update-existing) returns all deduplicated rows
      const forced = await filterChangedOrNewBooks(mockSupabase, duplicateBatch, true);
      expect(forced.toUpsert).toHaveLength(3);
      expect(forced.updatedCount).toBe(3);
    });

    it('retries in place and adaptively splits .in(id, batchIds) when encountering connection pool timeouts', async () => {
      expect(
        isTransientDatabaseTimeout(new Error('Timed out acquiring connection from connection pool.'))
      ).toBe(true);
      expect(isTransientDatabaseTimeout(new Error('canceling statement due to statement timeout'))).toBe(
        true
      );
      expect(isTransientDatabaseTimeout(new Error('syntax error at or near SELECT'))).toBe(false);

      // 1. Small batch (<= 25): retries in place on the exact same batchIds when pool times out once
      let smallCallCount = 0;
      const smallInMock = vi.fn().mockImplementation(async (_col: string, ids: number[]) => {
        smallCallCount++;
        if (smallCallCount === 1) {
          return {
            data: null,
            error: new Error('Timed out acquiring connection from connection pool.'),
          };
        }
        return {
          data: ids.map((id) => ({ ...baseBook, id, title: `Book ${id}` })),
          error: null,
        };
      });
      const smallSupabase = {
        from: vi.fn(() => ({ select: vi.fn(() => ({ in: smallInMock })) })),
      };
      const smallBatch = [
        { ...baseBook, id: 1, title: 'Book 1' },
        { ...baseBook, id: 2, title: 'Book 2 (Updated)' },
      ];
      const smallRes = await filterChangedOrNewBooks(smallSupabase, smallBatch, false, {
        retries: 3,
        baseDelayMs: 0,
      });
      expect(smallCallCount).toBe(2);
      expect(smallRes.unchangedCount).toBe(1);
      expect(smallRes.updatedCount).toBe(1);
      expect(smallRes.toUpsert.map((b: { id: number }) => b.id)).toEqual([2]);

      // 2. Large batch (> 25): adaptively splits batchIds in half when pool times out
      const queriedIdChunks: number[][] = [];
      const largeInMock = vi.fn().mockImplementation(async (_col: string, ids: number[]) => {
        queriedIdChunks.push(ids);
        if (ids.length > 25) {
          return {
            data: null,
            error: new Error('Timed out acquiring connection from connection pool.'),
          };
        }
        return {
          data: ids.map((id) => ({ ...baseBook, id, title: `Book ${id}` })),
          error: null,
        };
      });
      const largeSupabase = {
        from: vi.fn(() => ({ select: vi.fn(() => ({ in: largeInMock })) })),
      };
      const largeBatch = Array.from({ length: 40 }, (_, i) => ({
        ...baseBook,
        id: i + 1,
        title: i === 39 ? 'Book 40 Revised' : `Book ${i + 1}`,
      }));

      const largeRes = await filterChangedOrNewBooks(largeSupabase, largeBatch, false, {
        retries: 2,
        baseDelayMs: 0,
      });
      expect(queriedIdChunks).toHaveLength(3); // 40 (failed) -> 20 + 20 (succeeded)
      expect(queriedIdChunks[0]).toHaveLength(40);
      expect(queriedIdChunks[1]).toHaveLength(20);
      expect(queriedIdChunks[2]).toHaveLength(20);
      expect(largeRes.unchangedCount).toBe(39);
      expect(largeRes.updatedCount).toBe(1);
      expect(largeRes.toUpsert.map((b: { id: number }) => b.id)).toEqual([40]);
    });

    it('re-checks database state before retrying a timed-out upsertBatch so already-updated books are not re-sent', async () => {
      const upsertedBatches: Array<Array<{ id: number; title: string }>> = [];

      // Simulate: Book 10 and Book 20 are sent in attempt 1, which times out AFTER Book 10 was already committed in DB
      const inMock = vi.fn().mockResolvedValue({
        data: [
          { ...baseBook, id: 10, title: 'Book 10 Updated' }, // Already committed before timeout!
          { ...baseBook, id: 20, title: 'Book 20 Old Title' }, // Still needs update
        ],
        error: null,
      });

      let upsertAttempt = 0;
      const upsertMock = vi.fn().mockImplementation(async (rows: Array<{ id: number; title: string }>) => {
        upsertAttempt++;
        upsertedBatches.push(rows);
        if (upsertAttempt === 1) {
          return { error: new Error('Timed out acquiring connection from connection pool.') };
        }
        return { error: null };
      });

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({ in: inMock })),
          upsert: upsertMock,
        })),
      };

      const batchToWrite = [
        { ...baseBook, id: 10, title: 'Book 10 Updated' },
        { ...baseBook, id: 20, title: 'Book 20 New Title' },
      ];

      await upsertBatch(mockSupabase, batchToWrite, 3, false, { baseDelayMs: 0 });

      expect(upsertedBatches).toHaveLength(2);
      expect(upsertedBatches[0].map((b) => b.id)).toEqual([10, 20]);
      // Second attempt only retries Book 20 because Book 10 was verified as already updated in DB!
      expect(upsertedBatches[1].map((b) => b.id)).toEqual([20]);
    });
  });

  describe('Withdrawn-Book Reconciliation & Pruning (reconcileWithdrawnCatalogBooks)', () => {
    it('skips pruning if activeCatalogIds is below the safety floor', async () => {
      const silentLogger = { log: vi.fn(), warn: vi.fn() };
      const mockSupabase = { from: vi.fn() };
      const smallSet = new Set([1, 2, 3]);

      const res = await reconcileWithdrawnCatalogBooks(mockSupabase, smallSet, {
        minCatalogSize: 50000,
        logger: silentLogger,
      });

      expect(res.prunedCount).toBe(0);
      expect(res.skippedReason).toBe('below-min-catalog-floor');
      expect(mockSupabase.from).not.toHaveBeenCalled();
    });

    it('scans public.books via keyset pagination, protects Hero classics, and deletes withdrawn book IDs', async () => {
      const activeIds = new Set([100, 200, 300]);
      const deletedChunks: number[][] = [];

      // DB has: 100 (active), 200 (active), 1342 (protected hero classic), 78050 (withdrawn), 78051 (withdrawn)
      const dbPages = [
        [{ id: 100 }, { id: 200 }, { id: 1342 }],
        [{ id: 78050 }, { id: 78051 }],
      ];
      let pageCall = 0;

      const gtSpy = vi.fn((_col: string, _val: number) => ({
        order: orderSpy,
      }));
      const orderSpy = vi.fn((_col: string, _opts: { ascending: boolean }) => ({
        limit: vi.fn().mockImplementation(async () => ({
          data: dbPages[pageCall++] || [],
          error: null,
        })),
      }));
      const deleteInSpy = vi.fn().mockImplementation(async (_col: string, ids: number[]) => {
        deletedChunks.push(ids);
        return { error: null };
      });

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            gt: gtSpy,
          })),
          delete: vi.fn(() => ({
            in: deleteInSpy,
          })),
        })),
      };

      const ciLogSpy = vi.fn();
      const ciReconcileLogger = { log: ciLogSpy, warn: vi.fn() };
      const res = await reconcileWithdrawnCatalogBooks(mockSupabase, activeIds, {
        minCatalogSize: 3,
        pageSize: 3,
        deleteChunkSize: 1,
        logger: ciReconcileLogger,
        progressOptions: {
          env: { GITHUB_ACTIONS: 'true' },
          ciMinTotalForPercent: 1,
          ciPercentStep: 50,
        },
      });

      expect(gtSpy).toHaveBeenCalledWith('id', 0);
      expect(gtSpy).toHaveBeenCalledWith('id', 1342);
      expect(orderSpy).toHaveBeenCalledWith('id', { ascending: true });
      expect(deleteInSpy).toHaveBeenCalledWith('id', [78050]);
      expect(deleteInSpy).toHaveBeenCalledWith('id', [78051]);
      expect(res.prunedCount).toBe(2);
      expect(res.scannedCount).toBe(5);
      expect(res.remainingCount).toBe(3);
      expect(res.prunedIds).toEqual([78050, 78051]);
      expect(deletedChunks).toEqual([[78050], [78051]]);
      expect(
        ciLogSpy.mock.calls.some((call) => String(call[0]).includes('Scanned: 3 / 3'))
      ).toBe(true);
    });

    it('triggers the maxPrunePerRun safety circuit breaker when candidate removals exceed cap', async () => {
      const silentLogger = { log: vi.fn(), warn: vi.fn() };
      const activeIds = new Set([100, 200, 300]);
      const deleteMock = vi.fn();

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            gt: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({
                  data: [{ id: 78001 }, { id: 78002 }, { id: 78003 }],
                  error: null,
                }),
              })),
            })),
          })),
          delete: deleteMock,
        })),
      };

      const res = await reconcileWithdrawnCatalogBooks(mockSupabase, activeIds, {
        minCatalogSize: 3,
        maxPrunePerRun: 2,
        pageSize: 10,
        logger: silentLogger,
      });

      expect(res.prunedCount).toBe(0);
      expect(res.skippedReason).toBe('exceeded-max-prune-cap');
      expect(deleteMock).not.toHaveBeenCalled();
    });

    it('retries keyset scan and delete chunks in place when encountering transient connection pool timeouts', async () => {
      const silentLogger = { log: vi.fn(), warn: vi.fn() };
      const activeIds = new Set([100, 200]);

      let scanCalls = 0;
      let deleteCalls = 0;

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            gt: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockImplementation(async () => {
                  scanCalls++;
                  if (scanCalls === 1) {
                    return {
                      data: null,
                      error: new Error('Timed out acquiring connection from connection pool.'),
                    };
                  }
                  return {
                    data: [{ id: 100 }, { id: 78099 }],
                    error: null,
                  };
                }),
              })),
            })),
          })),
          delete: vi.fn(() => ({
            in: vi.fn().mockImplementation(async () => {
              deleteCalls++;
              if (deleteCalls === 1) {
                return { error: new Error('Timed out acquiring connection from connection pool.') };
              }
              return { error: null };
            }),
          })),
        })),
      };

      const res = await reconcileWithdrawnCatalogBooks(mockSupabase, activeIds, {
        minCatalogSize: 2,
        pageSize: 10,
        retries: 3,
        baseDelayMs: 0,
        logger: silentLogger,
      });

      expect(scanCalls).toBe(2);
      expect(deleteCalls).toBe(2);
      expect(res.prunedCount).toBe(1);
      expect(res.prunedIds).toEqual([78099]);
    });
  });

  describe('Unified RDF Download Counts & Rights Stream, Mirror Failover & Single-Batch Diff Integration', () => {
    it('extracts bookId, download_count, and <dcterms:rights> copyrighted IDs from multi-chunk RDF XML streams', async () => {
      const rdfChunks = [
        '<?xml version="1.0" encoding="utf-8"?>\n<rdf:RDF>\n  <pgterms:ebook rdf:about="ebooks/1342">\n',
        '    <dcterms:title>Pride and Prejudice</dcterms:title>\n    <dcterms:rights>Public domain in the USA.</dcterms:rights>\n    <pgterms:downloads rdf:datatype="http://www.w3.org/2001/XMLSchema#integer">55420</pgt',
        'erms:downloads>\n  </pgterms:ebook>\n</rdf:RDF>\n<rdf:RDF>\n  <pgterms:ebook rdf:about="ebooks/90123">\n    <dcterms:rights>\n      Copyrighted. Read the copyright notice inside this book for details.\n    </dcterms:rights>\n    <pgterms:downloads rdf:datatype="http://www.w3.org/2001/XMLSchema#integer">120</pgterms:downloads>\n  </pgterms:ebook>\n</rdf:RDF>',
      ];

      expect(isRdfCopyrightedNotice('Copyrighted. Read the copyright notice inside this book for details.')).toBe(true);
      expect(isRdfCopyrightedNotice('Copyright 1995 by Author.')).toBe(true);
      expect(isRdfCopyrightedNotice('Creative Commons Attribution-NonCommercial 4.0')).toBe(true);
      expect(isRdfCopyrightedNotice('Posted with permission of the copyright holder.')).toBe(true);
      expect(isRdfCopyrightedNotice('Public domain in the USA.')).toBe(false);
      expect(isRdfCopyrightedNotice('Not copyrighted in any territory.')).toBe(false);
      expect(isRdfCopyrightedNotice('')).toBe(false);

      const signals = await parseRdfCatalogSignalsStream(Readable.from(rdfChunks));
      expect(signals.downloadCounts.get(1342)).toBe(55420);
      expect(signals.downloadCounts.get(90123)).toBe(120);
      expect(signals.downloadCounts.size).toBe(2);
      expect(signals.copyrightedIds.has(90123)).toBe(true);
      expect(signals.copyrightedIds.has(1342)).toBe(false);

      const countsMap = await parseRdfDownloadCountsStream(Readable.from(rdfChunks));
      expect(countsMap.get(1342)).toBe(55420);
      expect(countsMap.get(90123)).toBe(120);
    });

    it('enforces ftp.ibiblio.org-first rsync ordering, parses RDF archives with progress updates, and preserves cached state if all rsync mirrors fail', async () => {
      expect(FEED_RETRY_DELAY_MS).toBe(5_000);
      expect(FEED_THROTTLE_WARMUP_MS).toBe(45_000);
      expect(MIN_FEED_BYTES_PER_SEC).toBe(64 * 1024);
      expect(Array.from(RSYNC_HOST_OPTIONS)).toEqual(['auto', 'aleph', 'ibiblio']);

      expect(resolveCatalogRsyncHosts('auto')).toEqual([
        'ftp.ibiblio.org',
        'aleph.gutenberg.org',
      ]);
      expect(resolveCatalogRsyncHosts('ibiblio')).toEqual([
        'ftp.ibiblio.org',
        'aleph.gutenberg.org',
      ]);
      expect(resolveCatalogRsyncHosts('aleph')).toEqual([
        'aleph.gutenberg.org',
        'ftp.ibiblio.org',
      ]);
      expect(() => resolveCatalogRsyncHosts('pglaf')).toThrow(/Unsupported --rsync-host/);

      const silentLogger = { log: vi.fn(), warn: vi.fn() };
      const rdfTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-rdf-test-'));
      try {
        const fakeArchive = path.join(rdfTmp, 'rdf-files.tar.bz2');
        fs.writeFileSync(fakeArchive, 'stub-tar-bz2-data', 'utf8');
        const expectedSha = computeSha256Hex(fs.readFileSync(fakeArchive));

        const acquireArchiveFn = vi.fn(
          async ({
            onProgress,
          }: {
            onProgress?: (p: {
              transferredBytes: number;
              totalBytes: number;
              percent: number;
              speedMBps: number;
              elapsedSec: number;
              eta: string;
              host: string;
            }) => void;
          }) => {
            onProgress?.({
              transferredBytes: 63 * 1024 * 1024,
              totalBytes: 121 * 1024 * 1024,
              percent: 52,
              speedMBps: 1.15,
              elapsedSec: 54.0,
              eta: '0:00:50',
              host: 'ftp.ibiblio.org',
            });
            return {
              archivePath: fakeArchive,
              archiveSha256: expectedSha,
              downloadedBytes: fs.statSync(fakeArchive).size,
              transportSource: 'rsync://ftp.ibiblio.org',
              cleanup: vi.fn(),
            };
          }
        );
        const parseRdfArchiveFn = vi.fn().mockResolvedValueOnce({
          downloadCounts: new Map([
            [1342, 55420],
            [90123, 120],
          ]),
          copyrightedIds: new Set([90123]),
        });

        const rdfSignals = await streamGutenbergRdfCatalogSignals({
          rsyncHost: 'auto',
          acquireArchiveFn,
          parseRdfArchiveFn,
          logger: silentLogger,
          progressOptions: { isTTY: true, stream: { write: vi.fn(), isTTY: true } },
        });

        expect(acquireArchiveFn).toHaveBeenCalledTimes(1);
        expect(rdfSignals.hasRightsData).toBe(true);
        expect(rdfSignals.transportSource).toBe('rsync://ftp.ibiblio.org');
        expect(rdfSignals.archiveSha256).toBe(expectedSha);
        expect(rdfSignals.downloadCounts.get(1342)).toBe(55420);
        expect(rdfSignals.copyrightedIds?.has(90123)).toBe(true);

        const countOnlyMap = await streamGutenbergRdfDownloadCounts({
          acquireArchiveFn,
          parseRdfArchiveFn: vi.fn().mockResolvedValueOnce({
            downloadCounts: new Map([[1342, 55420]]),
            copyrightedIds: null,
          }),
          logger: silentLogger,
        });
        expect(countOnlyMap.get(1342)).toBe(55420);

        const outageFallback = await streamGutenbergRdfCatalogSignals({
          acquireArchiveFn: vi.fn().mockRejectedValueOnce(new Error('All rsync hosts timed out')),
          logger: silentLogger,
        });
        expect(outageFallback).toEqual({
          downloadCounts: new Map(),
          copyrightedIds: null,
          hasRightsData: false,
          predictedFormats: new Map(),
          pgFormatsById: new Map(),
        });
      } finally {
        fs.rmSync(rdfTmp, { recursive: true, force: true });
      }
    });

    it('attaches download_count and RDF copyright flags in normalizeCsvRow, preserves cached flags on outage, and detects copyright diffs', () => {
      const sampleRow = [
        '1342',
        'Text',
        '1998-06-01',
        'Pride and Prejudice',
        'en',
        'Austen, Jane, 1775-1817',
        'England -- Fiction',
        'PR',
        'Best Books Ever',
      ];
      const copyrightedRow = [
        '90123',
        'Text',
        '2025-01-01',
        'Donated Copyrighted Work',
        'en',
        'Author, Modern, 1965-',
        'Fiction',
        'PS',
        '',
      ];
      const rdfSignals = {
        downloadCounts: new Map([
          [1342, 55420],
          [90123, 120],
        ]),
        copyrightedIds: new Set([90123]),
      };

      const withSignals = normalizeCsvRow(sampleRow, rdfSignals);
      expect(withSignals.download_count).toBe(55420);
      expect(withSignals.copyright).toBe(false);

      const flaggedCopyrighted = normalizeCsvRow(copyrightedRow, rdfSignals);
      expect(flaggedCopyrighted.download_count).toBe(120);
      expect(flaggedCopyrighted.copyright).toBe(true);

      // Old snapshot cache row with copyright: false upgrades automatically via hasCatalogMetadataChanged
      expect(
        hasCatalogMetadataChanged({ ...flaggedCopyrighted, copyright: false }, flaggedCopyrighted)
      ).toBe(true);

      // On --no-rdf / failed RDF outage, cached copyright: true is preserved rather than wiped to false
      const preservedDuringOutage = normalizeCsvRow(
        copyrightedRow,
        { downloadCounts: new Map(), copyrightedIds: null },
        { id: 90123, copyright: true }
      );
      expect(preservedDuringOutage.copyright).toBe(true);
      expect(preservedDuringOutage).not.toHaveProperty('download_count');

      // Quote pool diff excludes copyrighted volumes from both popular and recent tiers
      const quoteDiff = computeCatalogQuotePoolDiff(
        new Map([
          [1342, extractCacheableBookRecord(withSignals)],
          [90123, extractCacheableBookRecord(flaggedCopyrighted)],
        ])
      );
      expect(quoteDiff.candidatePoolIds).toEqual([1342]);

      const countsMap = new Map([[1342, 55420]]);
      const defaultedZero = normalizeCsvRow(
        ['84', 'Text', '1993-10-01', 'Frankenstein', 'en', 'Shelley, Mary, 1797-1851', '', 'PR', ''],
        countsMap
      );
      expect(defaultedZero.download_count).toBe(0);

      const withoutMap = normalizeCsvRow(sampleRow, null);
      expect(withoutMap).not.toHaveProperty('download_count');

      const existingRow = { ...withSignals, download_count: 54000 };
      expect(hasCatalogMetadataChanged(existingRow, withSignals)).toBe(true);
      expect(hasCatalogMetadataChanged({ ...withSignals, download_count: 55420 }, withSignals)).toBe(
        false
      );
      expect(hasCatalogMetadataChanged(existingRow, withoutMap)).toBe(false);
    });

    it('streams pg_catalog.csv.gz via rsync with host failover and sticky dynamic write chunk sizing in upsertBatch', async () => {
      const csvText =
        'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves\n1342,Text,1998-06-01,Pride and Prejudice,en,"Austen, Jane",England -- Fiction,PR,Best Books Ever\n';
      const gzPayload = zlib.gzipSync(Buffer.from(csvText, 'utf8'));
      const csvTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-csv-test-'));
      try {
        const csvFile = path.join(csvTmp, 'pg_catalog.csv.gz');
        fs.writeFileSync(csvFile, gzPayload);
        const expectedSha = computeSha256Hex(gzPayload);

        const silentLogger = { log: vi.fn(), warn: vi.fn() };
        const emittedRows: string[][] = [];
        const meta = await streamGutenbergCatalog(
          async (row: string[]) => {
            await Promise.resolve();
            emittedRows.push(row);
          },
          {
            rsyncHost: 'auto',
            acquireArchiveFn: vi.fn().mockResolvedValueOnce({
              archivePath: csvFile,
              archiveSha256: expectedSha,
              downloadedBytes: gzPayload.length,
              transportSource: 'rsync://ftp.ibiblio.org',
              cleanup: vi.fn(),
            }),
            logger: silentLogger,
          }
        );
        expect(emittedRows).toHaveLength(1);
        expect(meta.transportSource).toBe('rsync://ftp.ibiblio.org');
        expect(meta.archiveSha256).toBe(expectedSha);
      } finally {
        fs.rmSync(csvTmp, { recursive: true, force: true });
      }

      // Verify sticky dynamicWriteChunkSize steps down when a statement timeout occurs
      resetDynamicWriteChunkSize(100);
      expect(getDynamicWriteChunkSize()).toBe(100);

      let callNum = 0;
      const chunkLengths: number[] = [];
      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
          upsert: vi.fn().mockImplementation(async (rows: Array<{ id: number }>) => {
            callNum++;
            chunkLengths.push(rows.length);
            if (callNum === 1) {
              return { error: new Error('canceling statement due to statement timeout') };
            }
            return { error: null };
          }),
        })),
      };

      const batch80 = Array.from({ length: 80 }, (_, idx) => ({
        id: idx + 1,
        title: `Volume ${idx + 1}`,
      }));

      await upsertBatch(mockSupabase, batch80, 3, false, { baseDelayMs: 0 });
      // 80 failed on attempt 1 -> split into 40 + 40 and sticky dynamicWriteChunkSize stepped down to 40
      expect(chunkLengths).toEqual([80, 40, 40]);
      expect(getDynamicWriteChunkSize()).toBe(40);
      resetDynamicWriteChunkSize(100);
    });
  });

  describe('Permanent Catalog Snapshot Cache & Quote Pool Diff Engine', () => {
    it('saves and loads compressed .json.gz snapshot caches and enforces the minCatalogSize safety floor', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-catalog-cache-'));
      const cacheFile = path.join(tmpDir, 'gutenberg-catalog-cache.json.gz');
      const silentLogger = { log: vi.fn(), warn: vi.fn() };

      try {
        // Missing file returns empty state safely
        const missing = loadCatalogSnapshotCache(cacheFile, { logger: silentLogger });
        expect(missing.loaded).toBe(false);
        expect(missing.booksById.size).toBe(0);

        const booksById = new Map([
          [
            1342,
            extractCacheableBookRecord({
              id: 1342,
              title: 'Pride and Prejudice',
              authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
              languages: ['en'],
              download_count: 90000,
              copyright: false,
            }),
          ],
          [
            84,
            extractCacheableBookRecord({
              id: 84,
              title: 'Frankenstein',
              authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
              languages: ['en'],
              download_count: 80000,
              copyright: false,
            }),
          ],
        ]);

        // Below safety floor -> refuses to overwrite cache
        const blocked = saveCatalogSnapshotCache(cacheFile, booksById, [1342, 84], {
          minCatalogSize: 50000,
          logger: silentLogger,
        });
        expect(blocked.saved).toBe(false);
        expect(blocked.skippedReason).toBe('below-min-catalog-floor');
        expect(fs.existsSync(cacheFile)).toBe(false);

        // Meets safety floor -> writes compressed .json.gz + .sha256 sidecar and round-trips via loadCatalogSnapshotCache
        const saved = saveCatalogSnapshotCache(cacheFile, booksById, [1342, 84], {
          minCatalogSize: 2,
          logger: silentLogger,
        });
        expect(saved.saved).toBe(true);
        expect(saved.count).toBe(2);
        expect(saved.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(fs.existsSync(cacheFile)).toBe(true);
        expect(fs.existsSync(`${cacheFile}.sha256`)).toBe(true);

        const loaded = loadCatalogSnapshotCache(cacheFile, { logger: silentLogger });
        expect(loaded.loaded).toBe(true);
        expect(loaded.checksumVerified).toBe(true);
        expect(loaded.sha256).toBe(saved.sha256);
        expect(loaded.booksById.size).toBe(2);
        expect(loaded.booksById.get(1342).title).toBe('Pride and Prejudice');
        expect(Array.from(loaded.candidatePoolIds)).toEqual([1342, 84]);

        // Tampered .sha256 sidecar -> fails closed cleanly
        const warnLogger = { log: vi.fn(), warn: vi.fn() };
        const originalSha = fs.readFileSync(`${cacheFile}.sha256`, 'utf8');
        fs.writeFileSync(`${cacheFile}.sha256`, `${'f'.repeat(64)}  gutenberg-catalog-cache.json.gz\n`, 'utf8');
        const tamperedShaResult = loadCatalogSnapshotCache(cacheFile, { logger: warnLogger });
        expect(tamperedShaResult.loaded).toBe(false);
        expect(tamperedShaResult.checksumVerified).toBe(false);
        expect(warnLogger.warn).toHaveBeenCalledWith(expect.stringContaining('SHA-256 verification failed'));

        // Legacy snapshot missing .sha256 -> loads with notice unless requireChecksum: true
        fs.unlinkSync(`${cacheFile}.sha256`);
        const legacyLoaded = loadCatalogSnapshotCache(cacheFile, { logger: warnLogger });
        expect(legacyLoaded.loaded).toBe(true);
        expect(legacyLoaded.checksumVerified).toBe(false);
        const strictMissing = loadCatalogSnapshotCache(cacheFile, {
          requireChecksum: true,
          logger: warnLogger,
        });
        expect(strictMissing.loaded).toBe(false);

        // Restore valid sidecar, then tamper gzip archive payload -> rejects
        fs.writeFileSync(`${cacheFile}.sha256`, originalSha, 'utf8');
        fs.writeFileSync(cacheFile, zlib.gzipSync(Buffer.from('{"books":[{"id":999,"title":"Tampered"}]}')));
        const tamperedArchive = loadCatalogSnapshotCache(cacheFile, { logger: warnLogger });
        expect(tamperedArchive.loaded).toBe(false);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('diffs incoming batches and reconciles withdrawn books 100% in RAM without querying Supabase when cachedBooksById is provided', async () => {
      const selectSpy = vi.fn();
      const deleteInSpy = vi.fn().mockResolvedValue({ error: null });
      const mockSupabase = {
        from: vi.fn(() => ({
          select: selectSpy,
          delete: vi.fn(() => ({
            in: deleteInSpy,
          })),
        })),
      };

      const base1342 = extractCacheableBookRecord({
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        languages: ['en'],
        download_count: 90000,
        copyright: false,
      });
      const base84 = extractCacheableBookRecord({
        id: 84,
        title: 'Frankenstein',
        authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
        languages: ['en'],
        download_count: 80000,
        copyright: false,
      });

      const cachedBooksById = new Map([
        [1342, base1342],
        [84, base84],
        [78050, extractCacheableBookRecord({ id: 78050, title: 'Withdrawn Vol' })],
      ]);

      const incomingBatch = [
        { ...base1342 }, // unchanged
        { ...base84, download_count: 82500 }, // updated download_count
        extractCacheableBookRecord({ id: 2701, title: 'Moby Dick', download_count: 65000 }), // newly inserted
      ];

      const diffRes = await filterChangedOrNewBooks(mockSupabase, incomingBatch, false, {
        cachedBooksById,
      });
      expect(selectSpy).not.toHaveBeenCalled();
      expect(diffRes.unchangedCount).toBe(1);
      expect(diffRes.updatedCount).toBe(1);
      expect(diffRes.insertedCount).toBe(1);
      expect(diffRes.toUpsert.map((b: { id: number }) => b.id)).toEqual([84, 2701]);

      const silentLogger = { log: vi.fn(), warn: vi.fn() };
      const reconcileRes = await reconcileWithdrawnCatalogBooks(
        mockSupabase,
        new Set([1342, 84, 2701]),
        {
          minCatalogSize: 3,
          cachedBookIds: new Set(cachedBooksById.keys()),
          logger: silentLogger,
        }
      );
      expect(selectSpy).not.toHaveBeenCalled();
      expect(reconcileRes.prunedCount).toBe(1);
      expect(reconcileRes.prunedIds).toEqual([78050]);
      expect(deleteInSpy).toHaveBeenCalledWith('id', [78050]);
    });

    it('computes Two-Tier quote pool promotedIds, demotedIds, and candidatePoolIds and writes quote-diff.json', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-quote-diff-'));
      const diffFile = path.join(tmpDir, 'quote-diff.json');
      try {
        const booksById = new Map([
          [
            1342,
            extractCacheableBookRecord({
              id: 1342,
              title: 'Pride and Prejudice',
              languages: ['en'],
              download_count: 90000,
            }),
          ],
          [
            84,
            extractCacheableBookRecord({
              id: 84,
              title: 'Frankenstein',
              languages: ['en'],
              download_count: 80000,
            }),
          ],
          [
            79001,
            extractCacheableBookRecord({
              id: 79001,
              title: 'Brand New Release',
              languages: ['en'],
              download_count: 10,
            }),
          ],
        ]);

        const previousPool = new Set([1342, 55555]);
        const diff = computeCatalogQuotePoolDiff(booksById, previousPool, {
          popularPool: 2,
          recentPool: 1,
          diffOutputPath: diffFile,
        });

        expect(diff.popularPoolIds).toEqual([1342, 84]);
        expect(diff.recentPoolIds).toEqual([79001]);
        expect(diff.candidatePoolIds).toEqual([1342, 84, 79001]);
        expect(diff.promotedIds).toEqual([84, 79001]);
        expect(diff.demotedIds).toEqual([55555]);
        expect(fs.existsSync(diffFile)).toBe(true);

        const parsedOnDisk = JSON.parse(fs.readFileSync(diffFile, 'utf8'));
        expect(parsedOnDisk.promotedIds).toEqual([84, 79001]);
        expect(parsedOnDisk.demotedIds).toEqual([55555]);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });

  describe('rsync-Only Feed Freshness Probing, Throttle Failover, Wire SHA-256 & Step Summary', () => {
    it('promotes strictly newer rsync mirrors via --list-only probes under auto, verifies exact size & SHA-256, and streams --progress telemetry', async () => {
      const csvText =
        'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves\n84,Text,1993-10-01,Frankenstein,en,"Shelley, Mary",,,\n';
      const gzPayload = zlib.gzipSync(Buffer.from(csvText, 'utf8'));
      const expectedSha = computeSha256Hex(gzPayload);

      expect(parseSha256SidecarText(`${expectedSha}  gutenberg-catalog-cache.json.gz\n`)).toBe(
        expectedSha
      );
      expect(isSha256TimingSafeEqual(expectedSha, expectedSha)).toBe(true);
      expect(isSha256TimingSafeEqual(expectedSha, '0'.repeat(64))).toBe(false);

      const spawnCalls: Array<{ args: string[]; host: string }> = [];
      const progressEvents: Array<{ transferredBytes: number; totalBytes: number; percent: number }> = [];
      const logger = { log: vi.fn(), warn: vi.fn() };

      const mockSpawn = vi.fn((_cmd: string, args: string[], opts: { cwd?: string }) => {
        const remoteSpec = args.find((a) => a.includes('::gutenberg-epub/feeds/')) || '';
        const host = remoteSpec.split('::')[0];
        const isListOnly = args.includes('--list-only');
        spawnCalls.push({ args, host });

        const child = new EventEmitter() as EventEmitter & {
          stdout: PassThrough;
          stderr: PassThrough;
          kill: ReturnType<typeof vi.fn>;
        };
        child.stdout = new PassThrough();
        child.stderr = new PassThrough();
        child.kill = vi.fn();

        queueMicrotask(() => {
          if (isListOnly) {
            // Simulate aleph holding a strictly newer feed timestamp than ftp.ibiblio.org
            const line =
              host === 'aleph.gutenberg.org'
                ? `-rw-rw-r-- ${gzPayload.length} 2026/11/16 02:00:00 pg_catalog.csv.gz\n`
                : `-rw-rw-r-- ${gzPayload.length} 2026/11/09 00:43:51 pg_catalog.csv.gz\n`;
            child.stdout.emit('data', Buffer.from(line, 'utf8'));
            child.stdout.end();
            child.stderr.end();
            child.emit('close', 0);
            return;
          }
          if (opts?.cwd) {
            fs.writeFileSync(path.join(opts.cwd, 'pg_catalog.csv.gz'), gzPayload);
          }
          child.stdout.emit(
            'data',
            Buffer.from(
              `\r        ${gzPayload.length} 100%    1.16MB/s    0:00:01 (xfr#1, to-chk=0/1)\n`,
              'utf8'
            )
          );
          child.stdout.end();
          child.stderr.end();
          child.emit('close', 0);
        });
        return child;
      });

      const emitted: string[][] = [];
      const meta = await streamGutenbergCatalog(
        (row: string[]) => {
          emitted.push(row);
        },
        {
          rsyncHost: 'auto',
          transferEngine: 'rsync',
          sleepFn: vi.fn().mockResolvedValue(undefined),
          retryDelayMs: 0,
          spawnFn: mockSpawn,
          onDownloadProgress: (p: { transferredBytes: number; totalBytes: number; percent: number }) =>
            progressEvents.push(p),
          logger,
        }
      );

      // Freshness probe promoted aleph first because its server mtime was strictly newer
      const downloadCalls = spawnCalls.filter((c) => !c.args.includes('--list-only'));
      expect(downloadCalls).toHaveLength(1);
      expect(downloadCalls[0].host).toBe('aleph.gutenberg.org');
      expect(meta.transportSource).toBe('rsync://aleph.gutenberg.org');
      expect(meta.archiveSha256).toBe(expectedSha);
      expect(progressEvents[0]).toMatchObject({
        transferredBytes: gzPayload.length,
        totalBytes: gzPayload.length,
        percent: 100,
      });
      expect(emitted).toHaveLength(1);
      expect(emitted[0][0]).toBe('84');
    });

    it('rejects truncated rsync transfers & HTML outage files, aborts throttled hosts <64 KB/s past 45s, and fails over across mirrors', async () => {
      const csvText =
        'Text#,Type,Issued,Title,Language,Authors,Subjects,LoCC,Bookshelves\n1342,Text,1998-06-01,Pride and Prejudice,en,"Austen, Jane",,,\n';
      const gzPayload = zlib.gzipSync(Buffer.from(csvText, 'utf8'));
      const expectedSha = computeSha256Hex(gzPayload);

      let nowClock = 0;
      const downloadAttempts: string[] = [];
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-rsync-failover-'));
      try {
        // Case 1: Primary returns truncated size vs --list-only expectation -> failover succeeds on secondary
        const truncatedProbeFn = vi.fn(async ({ host }: { host: string }) => ({
          ok: true,
          host,
          fileName: 'pg_catalog.csv.gz',
          sizeBytes: gzPayload.length,
          mtimeMs: Date.UTC(2026, 10, 9, 0, 43, 51),
          mtimeLabel: '2026/11/09 00:43:51',
        }));
        const truncatedDownloadFn = vi.fn(async ({ destDir, host }: { destDir: string; host: string }) => {
          downloadAttempts.push(host);
          if (host === 'ftp.ibiblio.org') {
            fs.writeFileSync(path.join(destDir, 'pg_catalog.csv.gz'), gzPayload.subarray(0, 10));
          } else {
            fs.writeFileSync(path.join(destDir, 'pg_catalog.csv.gz'), gzPayload);
          }
          return { exitCode: 0, host };
        });

        const logger = { log: vi.fn(), warn: vi.fn() };
        const failoverMeta = await fetchFeedViaRsync({
          fileName: 'pg_catalog.csv.gz',
          destDir: tmpRoot,
          rsyncHost: 'auto',
          transferEngine: 'rsync',
          retryDelayMs: 0,
          sleepFn: vi.fn().mockResolvedValue(undefined),
          probeFn: truncatedProbeFn,
          downloadFn: truncatedDownloadFn,
          logger,
        });
        expect(downloadAttempts).toEqual(['ftp.ibiblio.org', 'aleph.gutenberg.org']);
        expect(failoverMeta.host).toBe('aleph.gutenberg.org');
        expect(failoverMeta.archiveSha256).toBe(expectedSha);

        // Case 2: Throttled primary mirror via real runRsyncFileDownload fails over cleanly
        const throttleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-rsync-throttle-'));
        try {
          const mockSpawnThrottle = vi.fn((_cmd: string, args: string[], opts: { cwd?: string }) => {
            const remoteSpec = args.find((a) => a.includes('::gutenberg-epub/feeds/')) || '';
            const host = remoteSpec.split('::')[0];
            const child = new EventEmitter() as EventEmitter & {
              stdout: PassThrough;
              stderr: PassThrough;
              kill: ReturnType<typeof vi.fn>;
            };
            child.stdout = new PassThrough();
            child.stderr = new PassThrough();
            child.kill = vi.fn(() => {
              child.emit('close', null);
            });
            queueMicrotask(() => {
              if (host === 'ftp.ibiblio.org') {
                nowClock = 46_000;
                child.stdout.emit('data', Buffer.from('         49,140   0%    9.46kB/s    0:09:46  \r'));
              } else if (opts?.cwd) {
                fs.writeFileSync(path.join(opts.cwd, 'pg_catalog.csv.gz'), gzPayload);
                child.stdout.emit(
                  'data',
                  Buffer.from(`        ${gzPayload.length} 100%    1.16MB/s    0:00:01 (xfr#1, to-chk=0/1)\n`)
                );
                child.stdout.end();
                child.stderr.end();
                child.emit('close', 0);
              }
            });
            return child;
          });

          const recovered = await acquireFeedViaRsyncToTempDir({
            fileName: 'pg_catalog.csv.gz',
            rsyncHost: 'auto',
            transferEngine: 'rsync',
            retryDelayMs: 0,
            throttleWarmupMs: 45_000,
            minBytesPerSec: 64 * 1024,
            sleepFn: vi.fn().mockResolvedValue(undefined),
            probeFn: vi.fn(async ({ host }: { host: string }) => ({
              ok: true,
              host,
              fileName: 'pg_catalog.csv.gz',
              sizeBytes: gzPayload.length,
              mtimeMs: 1000,
              mtimeLabel: '2026/11/09 00:43:51',
            })),
            nowFn: () => nowClock,
            spawnFn: mockSpawnThrottle,
            logger,
          });
          try {
            expect(recovered.transportSource).toBe('rsync://aleph.gutenberg.org');
            expect(recovered.archiveSha256).toBe(expectedSha);
          } finally {
            recovered.cleanup();
          }
        } finally {
          fs.rmSync(throttleDir, { recursive: true, force: true });
        }

        // Case 3: Rejects HTML payload masquerading as rsync archive
        const htmlFile = path.join(tmpRoot, 'outage.gz');
        fs.writeFileSync(htmlFile, '<!DOCTYPE html><html>Maintenance</html>', 'utf8');
        expect(isFileLeadingBytesHtml(htmlFile)).toBe(true);
        await expect(parseCsvArchiveFile(htmlFile, vi.fn())).rejects.toThrow(/HTML outage markup/);

        const computed = await computeFileSha256Hex(path.join(tmpRoot, 'pg_catalog.csv.gz'));
        expect(computed).toBe(expectedSha);
      } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      }
    });

    it('supports official /cache/epub/feeds/ HTTPS primary with SHA-256/truncation/HTML guards and automatic rsync failover', async () => {
      const { createHash } = await import('crypto');
      const gzPayload = zlib.gzipSync(Buffer.from('Text#,Type,Title\n1342,Text,Pride\n', 'utf8'));
      const expectedSha = createHash('sha256').update(gzPayload).digest('hex');

      // Allowlist checks
      expect(resolveOfficialPgFeedUrl('pg_catalog.csv.gz')).toBe(
        'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz'
      );
      expect(resolveOfficialPgFeedUrl('rdf-files.tar.bz2')).toBe(
        'https://www.gutenberg.org/cache/epub/feeds/rdf-files.tar.bz2'
      );
      expect(() => resolveOfficialPgFeedUrl('../ebooks/1342.txt.utf-8')).toThrow(
        /Unsupported official Project Gutenberg feed file/
      );
      expect(resolveCatalogFeedSource('auto')).toBe('auto');
      expect(resolveCatalogFeedSource('https')).toBe('https');
      expect(resolveCatalogFeedSource('rsync')).toBe('rsync');
      expect(() => resolveCatalogFeedSource('ftp')).toThrow(/Unsupported --feed-source/);

      const makeStreamResponse = (bytes: Uint8Array, status = 200, headers: Record<string, string> = {}, url?: string) => {
        let emitted = false;
        return {
          status,
          url: url ?? 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz',
          headers: {
            get: (k: string) => headers[k.toLowerCase()] ?? null,
          },
          body: {
            getReader: () => ({
              read: async () => {
                if (emitted) return { done: true, value: undefined };
                emitted = true;
                return { done: false, value: bytes };
              },
              cancel: async () => undefined,
            }),
          },
        };
      };

      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-https-feed-'));
      try {
        // Happy path
        const progressEvents: number[] = [];
        const okMeta = await fetchFeedViaOfficialHttps({
          fileName: 'pg_catalog.csv.gz',
          destDir: tmpDir,
          fetchFn: vi.fn().mockResolvedValue(
            makeStreamResponse(gzPayload, 200, {
              'content-length': String(gzPayload.length),
              'last-modified': 'Sun, 21 Dec 2026 05:00:00 GMT',
            })
          ),
          onProgress: (p: { transferredBytes: number }) => progressEvents.push(p.transferredBytes),
        });
        expect(okMeta.transport).toBe('https');
        expect(okMeta.archiveSha256).toBe(expectedSha);
        expect(okMeta.downloadedBytes).toBe(gzPayload.length);
        expect(progressEvents.length).toBeGreaterThanOrEqual(1);

        // Truncated Content-Length fails closed
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValue(
              makeStreamResponse(gzPayload.subarray(0, 8), 200, {
                'content-length': String(gzPayload.length),
              })
            ),
          })
        ).rejects.toThrow(/Truncated HTTPS transfer/);

        // HTML outage body fails closed
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValue(
              makeStreamResponse(Buffer.from('<!DOCTYPE html><html>Down</html>', 'utf8'), 200)
            ),
          })
        ).rejects.toThrow(/HTML outage payload/);

        // Non-200 HTTP fails closed
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValue(makeStreamResponse(new Uint8Array(), 503)),
          })
        ).rejects.toThrow(/HTTP 503/);

        // Batch B (SEC-10): manual redirect validation allows allowlisted HTTPS redirects (<= 3 hops)
        expect(() =>
          assertAllowedOfficialPgFeedUrl('https://aleph.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz')
        ).not.toThrow();
        expect(() =>
          assertAllowedOfficialPgFeedUrl('https://evil.example/pg_catalog.csv.gz')
        ).toThrow(/disallowed official PG feed host/);
        expect(() =>
          assertAllowedOfficialPgFeedUrl('http://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz')
        ).toThrow(/non-HTTPS/);
        expect(() =>
          assertAllowedOfficialPgFeedUrl('https://user:pass@www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz')
        ).toThrow(/credentialed/);
        expect(() =>
          assertAllowedOfficialPgFeedUrl('https://www.gutenberg.org:8443/cache/epub/feeds/pg_catalog.csv.gz')
        ).toThrow(/custom-port/);

        const redirectFetch = vi
          .fn()
          .mockResolvedValueOnce({
            status: 302,
            headers: new Headers({
              location: 'https://ftp.ibiblio.org/pub/docs/books/gutenberg/cache/epub/feeds/pg_catalog.csv.gz',
            }),
            body: { cancel: vi.fn().mockResolvedValue(undefined) },
          })
          .mockResolvedValueOnce(
            makeStreamResponse(
              gzPayload,
              200,
              {
                'content-length': String(gzPayload.length),
              },
              'https://ftp.ibiblio.org/pub/docs/books/gutenberg/cache/epub/feeds/pg_catalog.csv.gz'
            )
          );
        const redirectMeta = await fetchFeedViaOfficialHttps({
          fileName: 'pg_catalog.csv.gz',
          destDir: tmpDir,
          fetchFn: redirectFetch,
        });
        expect(redirectMeta.archiveSha256).toBe(expectedSha);
        expect(redirectMeta.host).toBe('ftp.ibiblio.org');
        expect(redirectMeta.url).toBe(
          'https://ftp.ibiblio.org/pub/docs/books/gutenberg/cache/epub/feeds/pg_catalog.csv.gz'
        );
        expect(redirectFetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'manual' });
        expect(redirectFetch).toHaveBeenCalledTimes(2);

        // CQ-14: 304 fails closed & cancels body; oversized Content-Length cancels body; malformed Location fails cleanly
        const bodyCancel304 = vi.fn().mockResolvedValue(undefined);
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValueOnce({
              status: 304,
              headers: new Headers(),
              body: { cancel: bodyCancel304 },
            }),
          })
        ).rejects.toThrow(/HTTP 304/);
        expect(bodyCancel304).toHaveBeenCalledTimes(1);

        const bodyCancelOversized = vi.fn().mockResolvedValue(undefined);
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            maxBytes: 10,
            fetchFn: vi.fn().mockResolvedValueOnce({
              status: 200,
              headers: new Headers({ 'content-length': '9999' }),
              body: { cancel: bodyCancelOversized },
            }),
          })
        ).rejects.toThrow(/exceeds max size/);
        expect(bodyCancelOversized).toHaveBeenCalledTimes(1);

        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValueOnce({
              status: 302,
              headers: new Headers({ location: 'http://[::invalid' }),
              body: { cancel: vi.fn().mockResolvedValue(undefined) },
            }),
          })
        ).rejects.toThrow(/malformed Location header/);

        // Off-allowlist redirect rejected before following
        const badHostFetch = vi.fn().mockResolvedValueOnce({
          status: 302,
          headers: new Headers({ location: 'https://attacker.example/evil.gz' }),
          body: { cancel: vi.fn().mockResolvedValue(undefined) },
        });
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: badHostFetch,
          })
        ).rejects.toThrow(/disallowed official PG feed host/);
        expect(badHostFetch).toHaveBeenCalledTimes(1);

        // Missing Location header rejected
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: vi.fn().mockResolvedValueOnce({
              status: 302,
              headers: new Headers(),
              body: null,
            }),
          })
        ).rejects.toThrow(/without Location header/);

        // Redirect loop > 3 hops rejected
        const loopFetch = vi.fn().mockImplementation(async () => ({
          status: 302,
          headers: new Headers({
            location: 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz',
          }),
          body: { cancel: vi.fn().mockResolvedValue(undefined) },
        }));
        await expect(
          fetchFeedViaOfficialHttps({
            fileName: 'pg_catalog.csv.gz',
            destDir: tmpDir,
            fetchFn: loopFetch,
          })
        ).rejects.toThrow(/exceeded maximum redirects/);
        expect(loopFetch).toHaveBeenCalledTimes(4);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }

      // acquireCatalogFeedToTempDir: auto uses HTTPS primary without invoking rsync
      const rsyncSpy = vi.fn();
      const autoHttps = await acquireCatalogFeedToTempDir({
        fileName: 'pg_catalog.csv.gz',
        feedSource: 'auto',
        httpsDownloadFn: vi.fn().mockResolvedValue({
          archivePath: '/tmp/fake.gz',
          archiveSha256: expectedSha,
          downloadedBytes: gzPayload.length,
          transport: 'https',
          host: 'www.gutenberg.org',
          url: 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz',
        }),
        rsyncFetchFn: rsyncSpy,
      });
      try {
        expect(autoHttps.transportSource).toBe(
          'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz'
        );
        expect(rsyncSpy).not.toHaveBeenCalled();
      } finally {
        autoHttps.cleanup();
      }

      // acquireCatalogFeedToTempDir: auto fails over to rsync when HTTPS fails
      const warnSpy = vi.fn();
      const failover = await acquireCatalogFeedToTempDir({
        fileName: 'pg_catalog.csv.gz',
        feedSource: 'auto',
        httpsDownloadFn: vi.fn().mockRejectedValue(new Error('HTTP 503')),
        rsyncFetchFn: vi.fn().mockResolvedValue({
          archivePath: '/tmp/fake.gz',
          archiveSha256: expectedSha,
          downloadedBytes: gzPayload.length,
          transport: 'rsync',
          host: 'aleph.gutenberg.org',
        }),
        logger: { warn: warnSpy, log: vi.fn() },
      });
      try {
        expect(failover.transportSource).toBe('rsync://aleph.gutenberg.org');
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('failing over to multi-host rsync'));
      } finally {
        failover.cleanup();
      }

      // acquireCatalogFeedToTempDir: rsync-only skips HTTPS
      const httpsSkipSpy = vi.fn();
      const rsyncOnly = await acquireCatalogFeedToTempDir({
        fileName: 'pg_catalog.csv.gz',
        feedSource: 'rsync',
        httpsDownloadFn: httpsSkipSpy,
        rsyncFetchFn: vi.fn().mockResolvedValue({
          archivePath: '/tmp/fake.gz',
          archiveSha256: expectedSha,
          downloadedBytes: gzPayload.length,
          transport: 'rsync',
          host: 'ftp.ibiblio.org',
        }),
      });
      try {
        expect(httpsSkipSpy).not.toHaveBeenCalled();
        expect(rsyncOnly.transportSource).toBe('rsync://ftp.ibiblio.org');
      } finally {
        rsyncOnly.cleanup();
      }
    });

    it('appends Markdown rsync transport & SHA-256 summary rows to GITHUB_STEP_SUMMARY when configured', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-cat-summary-'));
      const summaryFile = path.join(tmpDir, 'summary.md');
      try {
        expect(appendCatalogStepSummary({}, { stepSummaryPath: '' })).toBe(false);
        expect(
          appendCatalogStepSummary(
            {
              totalParsed: 100,
              totalAccepted: 95,
              totalInserted: 2,
              totalUpdated: 3,
              totalUnchanged: 90,
              totalDeferredNew: 1,
              withdrawnPruned: 4,
              formatBreakdown: { txt: 90, epub: 3, html_zip: 1, none: 1 },
              durationSeconds: '12.4',
              csvSha256: 'a'.repeat(64),
              rdfSha256: 'b'.repeat(64),
              restoredCacheSha256: 'c'.repeat(64),
              savedCacheSha256: 'd'.repeat(64),
              csvTransport: 'rsync://ftp.ibiblio.org',
              rdfTransport: 'rsync://aleph.gutenberg.org',
            },
            { stepSummaryPath: summaryFile }
          )
        ).toBe(true);
        const written = fs.readFileSync(summaryFile, 'utf8');
        expect(written).toContain('## 📚 Gutenberg Catalog Sync Integrity Summary');
        expect(written).toContain('`txt`: 90 · `epub`: 3 · `html_zip`: 1 · `none`: 1');
        expect(written).toContain('| Withdrawn Books Pruned | `4` removed |');
        expect(written).toContain('| Deferred New (RDF Outage) | `1` deferred |');
        expect(written).toContain('| Duration | `12.4s` |');
        expect(written).toContain('a'.repeat(64));
        expect(written).toContain('d'.repeat(64));
        expect(written).toContain('rsync://ftp.ibiblio.org');
        expect(written).toContain('rsync://aleph.gutenberg.org');
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('writes H2 Post-R2 Format Reconciliation summary with final patched snapshot SHA-256', async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-cat-reconcile-'));
      try {
        const cachePath = path.join(tmpDir, 'catalog.json.gz');
        const reportPath = path.join(tmpDir, 'r2-format-report.json');
        const summaryPath = path.join(tmpDir, 'summary.md');
        const seedMap = new Map([
          [101, { id: 101, title: 'Book One', copyright: false, content_format: 'txt' }],
          [102, { id: 102, title: 'Book Two', copyright: false, content_format: 'txt' }],
        ]);
        const initialMeta = saveCatalogSnapshotCache(cachePath, seedMap, [], { minCatalogSize: 1 });
        fs.writeFileSync(
          reportPath,
          JSON.stringify({
            updatedAt: '2026-12-05T00:00:00.000Z',
            formats: [
              { id: 101, content_format: 'epub' },
              { id: 102, content_format: 'none' },
            ],
          }),
          'utf8'
        );

        const res = await reconcileFormatsFromReport(reportPath, {
          cacheFilePath: cachePath,
          requireChecksum: true,
          stepSummaryPath: summaryPath,
          minCatalogSize: 1,
          logger: { log: vi.fn(), warn: vi.fn() },
        });
        expect(res.updated).toBe(2);
        expect(res.cachePatched).toBe(2);
        expect(res.finalCacheSha256).toBeTruthy();
        expect(res.finalCacheSha256).not.toBe(initialMeta.sha256);

        const summaryMd = fs.readFileSync(summaryPath, 'utf8');
        expect(summaryMd).toContain('## 🔄 Post-R2 Format Reconciliation');
        expect(summaryMd).toContain('`txt`: 0 · `epub`: 1 · `html_zip`: 0 · `none`: 1');
        expect(summaryMd).toContain(res.finalCacheSha256!);
        expect(appendFormatReconciliationStepSummary(null, { stepSummaryPath: summaryPath })).toBe(false);

        // Deduplicates repeated IDs before issuing DB updates (last-write-wins: 101 -> html_zip)
        const dupReportPath = path.join(tmpDir, 'r2-format-dup.json');
        fs.writeFileSync(
          dupReportPath,
          JSON.stringify({
            formats: [
              { id: 101, content_format: 'none' },
              { id: 101, content_format: 'html_zip' },
            ],
          }),
          'utf8'
        );
        const updateFormatsSeen: string[] = [];
        const dupSupabase = {
          from: () => ({
            update: (payload: { content_format: string }) => {
              updateFormatsSeen.push(payload.content_format);
              return { in: async () => ({ error: null }) };
            },
          }),
        };
        const dupRes = await reconcileFormatsFromReport(dupReportPath, {
          supabase: dupSupabase,
          minCatalogSize: 1,
          logger: { log: vi.fn(), warn: vi.fn() },
        });
        expect(updateFormatsSeen).toEqual(['html_zip']);
        expect(dupRes.updated).toBe(1);

        // normalizeCsvRow preserves cachedBook.download_count when RDF downloadCounts map is empty
        const preserved = normalizeCsvRow(
          ['1342', 'Text', '2026-01-01', 'Pride and Prejudice', 'en', 'Austen, Jane, 1775-1817', '', '', ''],
          { downloadCounts: new Map() },
          { id: 1342, download_count: 54321, copyright: false }
        );
        expect(preserved?.download_count).toBe(54321);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });

    it('preserves cached and live-DB copyright=true flags and defers brand-new unverified volumes during RDF outages', async () => {
      const cachedBooksById = new Map([
        [1342, { id: 1342, copyright: false }],
        [901, { id: 901, copyright: true }],
      ]);
      const batch = [
        { id: 1342, title: 'Pride and Prejudice', copyright: false },
        { id: 901, title: 'Restricted In Cache', copyright: false },
        { id: 902, title: 'Restricted Only In DB', copyright: false },
        { id: 84, title: 'Public Domain In DB', copyright: false },
        { id: 77777, title: 'Brand New Unverified Book', copyright: false },
      ];

      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            in: vi.fn(async (_col: string, ids: number[]) => ({
              data: [
                { id: 902, copyright: true },
                { id: 84, copyright: false },
              ].filter((r) => ids.includes(r.id)),
              error: null,
            })),
          })),
        })),
      };

      const deferredRes = await reconcileBatchWithoutRdfRights({
        batch,
        supabase: mockSupabase,
        cachedBooksById,
        shouldDeferUnverifiedNew: true,
        fetchRowsOptions: { retries: 1, baseDelayMs: 0 },
      });

      expect(deferredRes.deferredIds).toEqual([77777]);
      expect(deferredRes.filteredBatch.map((b: { id: number; copyright: boolean }) => [b.id, b.copyright])).toEqual([
        [1342, false],
        [901, true],
        [902, true],
        [84, false],
      ]);

      const explicitOverrideRes = await reconcileBatchWithoutRdfRights({
        batch,
        supabase: mockSupabase,
        cachedBooksById,
        shouldDeferUnverifiedNew: false,
        fetchRowsOptions: { retries: 1, baseDelayMs: 0 },
      });
      expect(explicitOverrideRes.deferredIds).toEqual([]);
      expect(explicitOverrideRes.filteredBatch).toHaveLength(5);
      expect(explicitOverrideRes.filteredBatch.find((b: { id: number }) => b.id === 902)?.copyright).toBe(true);
    });

    it('rejects oversized RDF streams and overlong XML lines while killing spawned tar on bomb overflow', async () => {
      expect(syncGutenbergCatalog.MAX_RDF_UNCOMPRESSED_BYTES).toBe(6 * 1024 * 1024 * 1024);
      expect(syncGutenbergCatalog.MAX_RDF_LINE_BYTES).toBe(2 * 1024 * 1024);

      await expect(
        parseRdfCatalogSignalsStream(
          Readable.from([Buffer.from('<pgterms:ebook rdf:about="ebooks/1">\n</pgterms:ebook>\n'.repeat(5))]),
          null,
          { maxUncompressedBytes: 40 }
        )
      ).rejects.toThrow(/exceeded maximum uncompressed size/i);

      await expect(
        parseRdfCatalogSignalsStream(Readable.from([Buffer.from('x'.repeat(120))]), null, {
          maxLineBytes: 50,
        })
      ).rejects.toThrow(/exceeded maximum line length/i);

      const bombTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-rdf-bomb-'));
      try {
        const fakeRdfPath = path.join(bombTmp, 'rdf-files.tar.bz2');
        fs.writeFileSync(fakeRdfPath, Buffer.from([0x42, 0x5a, 0x68, 0x39]));
        let killed = false;
        const fakeTarSpawn = vi.fn(() => {
          const child = new EventEmitter() as EventEmitter & {
            stdout: PassThrough;
            stderr: PassThrough;
            kill: ReturnType<typeof vi.fn>;
          };
          child.stdout = new PassThrough();
          child.stderr = new PassThrough();
          child.kill = vi.fn(() => {
            killed = true;
            child.stdout.end();
            child.emit('close', null);
          });
          queueMicrotask(() => {
            child.stdout.write('<pgterms:ebook rdf:about="ebooks/1">\n' + 'a'.repeat(200) + '\n');
          });
          return child;
        });

        await expect(
          syncGutenbergCatalog.parseRdfArchiveFile(fakeRdfPath, {
            spawnFn: fakeTarSpawn,
            maxUncompressedBytes: 64,
          })
        ).rejects.toThrow(/exceeded maximum uncompressed size/i);
        expect(killed).toBe(true);
      } finally {
        fs.rmSync(bombTmp, { recursive: true, force: true });
      }
    });

    it('builds pre-aggregated category, reading_list, and author taxonomies and skips partial-run prune cleanly', async () => {
      const {
        normalizeTaxonomySlug,
        formatTaxonomyLabel,
        buildCatalogTaxonomyRows,
        syncCatalogTaxonomies,
        MIN_TAXONOMY_BOOK_COUNT,
      } = syncGutenbergCatalog;

      expect(MIN_TAXONOMY_BOOK_COUNT).toBe(3);
      expect(normalizeTaxonomySlug('Category: Historical Fiction!')).toBe('category-historical-fiction');
      expect(formatTaxonomyLabel('category', 'Category: Historical Fiction')).toBe('Historical Fiction');
      expect(formatTaxonomyLabel('reading_list', 'Best Books Ever Listings')).toBe('Best Books Ever');

      const snapshotBooksById = new Map([
        [
          1,
          {
            id: 1,
            title: 'Pride and Prejudice',
            download_count: 50000,
            copyright: false,
            content_format: 'txt',
            languages: ['en'],
            subjects: ['Courtship -- Fiction'],
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            max_author_death_year: 1817,
            min_author_birth_year: 1775,
            bookshelves: ['Category: Literature', 'Best Books Ever Listings'],
          },
        ],
        [
          2,
          {
            id: 2,
            title: 'Emma',
            download_count: 20000,
            copyright: false,
            content_format: 'txt',
            languages: ['en', 'fr'],
            subjects: ['Courtship -- Fiction'],
            authors: [
              { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 },
              { name: 'Coauthor, Modern', birth_year: 1900, death_year: 1953 },
            ],
            translators: [{ name: 'Translator, Modern', birth_year: 1900, death_year: 1953 }],
            max_author_death_year: 1953,
            min_author_birth_year: 1775,
            bookshelves: ['Category: Literature', 'Best Books Ever Listings'],
          },
        ],
        [
          3,
          {
            id: 3,
            title: 'Persuasion',
            download_count: 10000,
            copyright: false,
            content_format: 'epub',
            languages: ['en'],
            subjects: ['Fiction'],
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            max_author_death_year: null,
            min_author_birth_year: null,
            bookshelves: ['Category: Literature', 'Best Books Ever Listings'],
          },
        ],
        [4, { id: 4, copyright: false, content_format: 'txt', authors: [{ name: 'One-Book Author' }], bookshelves: ['Tiny Shelf'] }],
      ]);

      const rows = buildCatalogTaxonomyRows(snapshotBooksById.values(), { currentYear: 2026 });
      const catRow = rows.find((r: { kind: string; raw_value: string }) => r.kind === 'category' && r.raw_value === 'Category: Literature');
      const listRow = rows.find((r: { kind: string; raw_value: string }) => r.kind === 'reading_list' && r.raw_value === 'Best Books Ever Listings');
      const authorRow = rows.find((r: { kind: string; slug: string }) => r.kind === 'author' && r.slug === 'jane-austen');

      expect(catRow?.book_count).toBe(3);
      expect(catRow?.stats).toMatchObject({
        version: 1,
        totalVolumes: 3,
        totalReads: 80000,
        uniqueAuthors: 1,
        distinctLanguages: 2,
        formats: { txt: 2, epub: 1 },
        languages: { en: 3, fr: 1 },
        clearance: { us: 3, life70: 2, life80: 1, life100: 1 },
      });
      expect(listRow?.book_count).toBe(3);
      expect(listRow?.stats).toMatchObject({
        version: 1,
        totalVolumes: 3,
        totalReads: 80000,
        uniqueAuthors: 1,
        distinctLanguages: 2,
      });
      expect(authorRow?.book_count).toBe(3);
      expect(authorRow?.stats).toMatchObject({
        version: 1,
        totalVolumes: 3,
        totalReads: 80000,
        formats: { txt: 2, epub: 1 },
        languages: { en: 3, fr: 1 },
        authorship: { solo: 2, coAuthored: 1, translated: 1 },
        // Book 1 (1817): cleared all; Book 2 (1953): cleared life70 (2024<=2026), blocked life80 (2034) & life100 (2054); Book 3 (null): fail-closed internationally
        clearance: { us: 3, life70: 2, life80: 1, life100: 1 },
      });
      expect(authorRow?.stats?.topWorks.map((w: { id: number }) => w.id)).toEqual([1, 2, 3]);
      expect(rows.some((r: { raw_value: string }) => r.raw_value === 'Tiny Shelf')).toBe(false);
      expect(rows.some((r: { label: string }) => r.label === 'One-Book Author')).toBe(false);

      const upsertMock = vi.fn().mockResolvedValue({ error: null });
      const selectMock = vi.fn().mockResolvedValue({
        data: [{ kind: 'category', slug: 'stale-cat' }],
        error: null,
      });
      const deleteInMock = vi.fn().mockResolvedValue({ error: null });
      const deleteEqMock = vi.fn().mockReturnValue({ in: deleteInMock });
      const mockSupabase = {
        from: vi.fn(() => ({
          upsert: upsertMock,
          select: selectMock,
          delete: vi.fn(() => ({ eq: deleteEqMock })),
        })),
      };

      const res = await syncCatalogTaxonomies(mockSupabase, rows, { pruneStale: true });
      expect(res.upsertedCount).toBeGreaterThanOrEqual(3);
      expect(res.prunedCount).toBe(1);
      expect(upsertMock).toHaveBeenCalled();
      expect(deleteInMock).toHaveBeenCalledWith('slug', ['stale-cat']);

      const partialRes = await syncCatalogTaxonomies(mockSupabase, rows, { pruneStale: false });
      expect(partialRes.prunedCount).toBe(0);
      expect(selectMock).toHaveBeenCalledTimes(1);
    });
  });
});

