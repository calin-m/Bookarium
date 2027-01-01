import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SupabaseCatalogProvider,
  MAX_IN_MEMORY_TRANSLATION_ROWS,
  clearBookTranslationIndexCache,
  isSupabaseConfigured,
  isStatementTimeoutError,
  mapDatabaseBookToCatalogBook,
  resolveBookTranslationClusterEditions,
  CATALOG_METADATA_COLUMNS,
  CATALOG_WITH_QUOTES_COLUMNS,
  QUOTE_POOL_COLUMNS,
} from './supabase-provider';
import type { DatabaseBook } from '@/types/database.types';
import type { CatalogQueryOptions } from '@/types/catalog.types';
import { CatalogProviderError } from '@/types/catalog.types';

describe('SupabaseCatalogProvider', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('isSupabaseConfigured', () => {
    it('returns true when valid non-placeholder URL and key are set', () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://xyzcompany.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'eyJhGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validkey';

      expect(isSupabaseConfigured()).toBe(true);
    });

    it('returns false when NEXT_PUBLIC_SUPABASE_URL contains placeholder', () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://placeholder.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'validkey123';

      expect(isSupabaseConfigured()).toBe(false);
    });

    it('returns false when NEXT_PUBLIC_SUPABASE_ANON_KEY contains placeholder', () => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://xyzcompany.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'placeholder-anon-key';

      expect(isSupabaseConfigured()).toBe(false);
    });

    it('returns false when credentials are missing or empty', () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      expect(isSupabaseConfigured()).toBe(false);
    });
  });

  describe('mapDatabaseBookToCatalogBook', () => {
    it('correctly maps all fields and defaults nullish values', () => {
      const dbRow: DatabaseBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Courtship -- Fiction', 'Sisters -- Fiction'],
        bookshelves: ['Best Books Ever'],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 54321,
        max_author_death_year: 1817,
        min_author_birth_year: 1775,
        search_vector: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };

      const mapped = mapDatabaseBookToCatalogBook(dbRow);

      expect(mapped.id).toBe(1342);
      expect(mapped.title).toBe('Pride and Prejudice');
      expect(mapped.authors).toEqual([{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }]);
      expect(mapped.translators).toEqual([]);
      expect(mapped.subjects).toEqual(['Courtship -- Fiction', 'Sisters -- Fiction']);
      expect(mapped.bookshelves).toEqual(['Best Books Ever']);
      expect(mapped.languages).toEqual(['en']);
      expect(mapped.copyright).toBe(false);
      expect(mapped.media_type).toBe('Text');
      expect(mapped.formats).toEqual({
        'text/plain; charset=utf-8': '/api/books/content?id=1342',
        'image/jpeg': '/covers/1342.jpg',
      });
      expect(mapped.download_count).toBe(54321);

      // Strips 1-item bibliographic sentinel spreads while preserving genuine quote spreads
      const sentinelOnlyRow = {
        ...dbRow,
        quotes: [
          {
            chapterLabel: 'Archival Edition • Vol. #1342',
            openingLine: '“Pride and Prejudice — preserved in the Project Gutenberg Literary Archive.”',
            quoteExcerpt: '“Unabridged public domain edition by Austen, Jane (Vol. #1342).”',
            commentary: 'Bibliographic sentinel record for Vol. #1342.',
          },
        ],
      } as unknown as DatabaseBook;
      expect(mapDatabaseBookToCatalogBook(sentinelOnlyRow).quotes).toEqual([]);
    });

    it('handles non-array or nullish authors and download count while deriving uniform R2 formats', () => {
      const dbRow = {
        id: 9999,
        title: 'Unknown Fragment',
        authors: null,
        translators: null,
        subjects: null,
        bookshelves: null,
        languages: null,
        copyright: false,
        media_type: null,
        download_count: null,
        max_author_death_year: null,
        min_author_birth_year: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      } as unknown as DatabaseBook;

      const mapped = mapDatabaseBookToCatalogBook(dbRow);

      expect(mapped.authors).toEqual([]);
      expect(mapped.translators).toEqual([]);
      expect(mapped.subjects).toEqual([]);
      expect(mapped.bookshelves).toEqual([]);
      expect(mapped.languages).toEqual([]);
      expect(mapped.media_type).toBe('Text');
      expect(mapped.formats).toEqual({
        'text/plain; charset=utf-8': '/api/books/content?id=9999',
        'image/jpeg': '/covers/9999.jpg',
      });
      expect(mapped.download_count).toBe(0);
    });
  });

  describe('isHealthy', () => {
    it('returns false when Supabase is not configured and no client was injected', async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      const provider = new SupabaseCatalogProvider();

      const healthy = await provider.isHealthy();
      expect(healthy).toBe(false);
    });

    it('returns true when client returns count > 0 without error and passes estimated head count with abortSignal', async () => {
      const abortSignalMock = vi.fn().mockResolvedValue({ count: 120, error: null });
      const selectMock = vi.fn().mockReturnValue({
        abortSignal: abortSignalMock,
      });
      const mockClient = {
        from: vi.fn().mockReturnValue({
          select: selectMock,
        }),
      };

      const provider = new SupabaseCatalogProvider(mockClient as any);
      const healthy = await provider.isHealthy();

      expect(healthy).toBe(true);
      expect(mockClient.from).toHaveBeenCalledWith('books');
      expect(selectMock).toHaveBeenCalledWith('id', { count: 'estimated', head: true });
      expect(abortSignalMock).toHaveBeenCalledTimes(1);
      expect(abortSignalMock).toHaveBeenCalledWith(expect.any(AbortSignal));
    });

    it('returns false when table has count === 0 (unseeded)', async () => {
      const selectMock = vi.fn().mockResolvedValue({ count: 0, error: null });
      const mockClient = {
        from: vi.fn().mockReturnValue({
          select: selectMock,
        }),
      };

      const provider = new SupabaseCatalogProvider(mockClient as any);
      const healthy = await provider.isHealthy();

      expect(healthy).toBe(false);
      expect(selectMock).toHaveBeenCalledWith('id', { count: 'estimated', head: true });
    });

    it('returns false when select returns an error or rejects', async () => {
      const selectMock = vi
        .fn()
        .mockResolvedValueOnce({ count: null, error: { message: 'relation does not exist' } })
        .mockRejectedValueOnce(new Error('Network socket hang up'));
      const mockClient = {
        from: vi.fn().mockReturnValue({
          select: selectMock,
        }),
      };

      const provider = new SupabaseCatalogProvider(mockClient as any);
      const healthyError = await provider.isHealthy();
      expect(healthyError).toBe(false);

      provider.resetHealthCache();
      const healthyRejected = await provider.isHealthy();
      expect(healthyRejected).toBe(false);
      expect(selectMock).toHaveBeenCalledTimes(2);
    });

    it('caches health check result for 60 seconds without re-querying Supabase', async () => {
      const selectMock = vi.fn().mockResolvedValue({ count: 500, error: null });
      const mockClient = {
        from: vi.fn().mockReturnValue({ select: selectMock }),
      };

      const provider = new SupabaseCatalogProvider(mockClient as any);

      const firstCheck = await provider.isHealthy();
      expect(firstCheck).toBe(true);
      expect(selectMock).toHaveBeenCalledTimes(1);

      // Second consecutive check within TTL window: reuses cache without calling selectMock again
      const secondCheck = await provider.isHealthy();
      expect(secondCheck).toBe(true);
      expect(selectMock).toHaveBeenCalledTimes(1);

      // Reset cache: forces re-query
      provider.resetHealthCache();
      const thirdCheck = await provider.isHealthy();
      expect(thirdCheck).toBe(true);
      expect(selectMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('searchBooks', () => {
    const sampleDbRows: DatabaseBook[] = [
      {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Courtship -- Fiction', 'Sisters -- Fiction'],
        bookshelves: ['Best Books Ever'],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 50000,
        max_author_death_year: 1817,
        min_author_birth_year: 1775,
        search_vector: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 863,
        title: 'The Mysterious Affair at Styles',
        authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
        translators: [],
        subjects: ['Detective and mystery stories'],
        bookshelves: ['Mystery'],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 30000,
        max_author_death_year: 1976,
        min_author_birth_year: 1890,
        search_vector: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    function createMockQueryBuilder(rows: DatabaseBook[], count = rows.length, error: any = null) {
      const builder: any = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve) => resolve({ data: rows, count, error })),
      };

      const client = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue(builder),
        }),
      };

      return { client, builder };
    }

    it('successfully queries books and applies US public domain rules', async () => {
      const { client, builder } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        search: 'Jane Austen',
        topic: 'Fiction',
        languages: ['en'],
        page: 1,
        limit: 32,
        authorYearStart: 1750,
        authorYearEnd: 1850,
        sort: 'popular',
        country: 'US',
      };

      const result = await provider.searchBooks(options);

      expect(result.source).toBe('supabase');
      expect(result.count).toBe(2);
      expect(result.results).toHaveLength(2);
      expect(result.clientCountry).toBe('US');
      expect(result.jurisdictionRule).toBe('US_PUBLIC_DOMAIN');
      expect(client.from().select).toHaveBeenCalledWith(CATALOG_METADATA_COLUMNS, { count: 'planned' });
      expect(CATALOG_METADATA_COLUMNS).not.toContain('quotes');
      expect(CATALOG_METADATA_COLUMNS).not.toMatch(/\bcontent\b/);
      expect(CATALOG_WITH_QUOTES_COLUMNS).toContain('quotes');
      expect(CATALOG_WITH_QUOTES_COLUMNS).not.toMatch(/\bcontent\b/);
      expect(QUOTE_POOL_COLUMNS).toContain('quote0:quotes->0');
      expect(QUOTE_POOL_COLUMNS).toContain('quote1:quotes->1');
      expect(builder.eq).toHaveBeenCalledWith('copyright', false);
      expect(builder.textSearch).toHaveBeenCalledWith('search_vector', 'Jane Austen', {
        type: 'websearch',
        config: 'english',
      });
      expect(builder.textSearch).toHaveBeenCalledWith('search_vector', 'fiction', {
        type: 'plain',
        config: 'english',
      });
      expect(builder.overlaps).toHaveBeenCalledWith('languages', ['en']);
      expect(builder.gte).toHaveBeenCalledWith('max_author_death_year', 1750);
      expect(builder.lte).toHaveBeenCalledWith('min_author_birth_year', 1850);
      expect(builder.order).toHaveBeenCalledWith('download_count', { ascending: false });
      expect(builder.order).not.toHaveBeenCalledWith('id', { ascending: true });
      expect(builder.range).toHaveBeenCalledWith(0, 32);
    });

    it('queries books using GIN search_vector when only topic is provided', async () => {
      const { client, builder } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        topic: 'philosophy',
        page: 1,
        limit: 32,
        country: 'US',
      };

      const result = await provider.searchBooks(options);

      expect(result.source).toBe('supabase');
      expect(builder.textSearch).toHaveBeenCalledWith('search_vector', 'philosophy or ethics', {
        type: 'websearch',
        config: 'english',
      });
    });

    it('queries books using GIN search_vector with OR union when multiple topics are provided', async () => {
      const { client, builder } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        topic: 'philosophy,science',
        page: 1,
        limit: 32,
        country: 'US',
      };

      const result = await provider.searchBooks(options);

      expect(result.source).toBe('supabase');
      expect(builder.textSearch).toHaveBeenCalledWith(
        'search_vector',
        'philosophy or ethics or science or nature',
        {
          type: 'websearch',
          config: 'english',
        }
      );
    });

    it('filters out authors protected under Life + 70 when client is in GB and applies SQL B-Tree cutoff', async () => {
      const { client, builder } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);
      const currentYear = new Date().getFullYear();

      const options: CatalogQueryOptions = {
        page: 1,
        limit: 32,
        country: 'GB',
      };

      const result = await provider.searchBooks(options);

      // Christie (1976) should be filtered out under Life + 70
      expect(result.jurisdictionRule).toBe('LIFE_70');
      expect(builder.lte).toHaveBeenCalledWith('max_author_death_year', currentYear - 70 - 1);
      expect(result.totalFiltered).toBe(1);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].title).toBe('Pride and Prejudice');
      expect(result.count).toBe(1);
    });

    it('applies SQL B-Tree cutoff bounds for Life + 80 (CO) and Life + 100 (MX) jurisdictions', async () => {
      const currentYear = new Date().getFullYear();

      const { client: clientCo, builder: builderCo } = createMockQueryBuilder(sampleDbRows, 2);
      const providerCo = new SupabaseCatalogProvider(clientCo as any);
      const resultCo = await providerCo.searchBooks({ page: 1, limit: 32, country: 'CO' });
      expect(resultCo.jurisdictionRule).toBe('LIFE_80');
      expect(builderCo.lte).toHaveBeenCalledWith('max_author_death_year', currentYear - 80 - 1);
      expect(resultCo.results).toHaveLength(1);

      const { client: clientMx, builder: builderMx } = createMockQueryBuilder(sampleDbRows, 2);
      const providerMx = new SupabaseCatalogProvider(clientMx as any);
      const resultMx = await providerMx.searchBooks({ page: 1, limit: 32, country: 'MX' });
      expect(resultMx.jurisdictionRule).toBe('LIFE_100');
      expect(builderMx.lte).toHaveBeenCalledWith('max_author_death_year', currentYear - 100 - 1);
      expect(resultMx.results).toHaveLength(1);
    });

    it('uses limit + 1 probing for exact next/previous pagination links without phantom empty pages', async () => {
      // Page 2 with limit 32 probes range(32, 64) = 33 rows; returning 33 rows proves page 3 exists
      const fullPlusOneRows: DatabaseBook[] = Array.from({ length: 33 }, (_, idx) => ({
        ...sampleDbRows[0],
        id: 2000 + idx,
        title: `Classic Volume ${idx + 1}`,
      }));
      const { client, builder } = createMockQueryBuilder(fullPlusOneRows, 100);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        page: 2,
        limit: 32,
        country: 'US',
      };

      const result = await provider.searchBooks(options);

      expect(builder.range).toHaveBeenCalledWith(32, 64);
      expect(result.results).toHaveLength(32);
      expect(result.previous).toBe('/api/books?page=1');
      expect(result.next).toBe('/api/books?page=3');

      // When SQL returns fewer than limit + 1 rows (e.g. 2 rows on page 2), next is null even if estimated count is high
      const { client: clientExhausted } = createMockQueryBuilder(sampleDbRows, 100);
      const providerExhausted = new SupabaseCatalogProvider(clientExhausted as any);
      const exhaustedResult = await providerExhausted.searchBooks(options);
      expect(exhaustedResult.previous).toBe('/api/books?page=1');
      expect(exhaustedResult.next).toBeNull();
      expect(exhaustedResult.count).toBe(34);

      // Clamps excessive limit > 100 to 100 (probes range 0..100 for limit + 1 = 101 rows)
      const { client: clientClamp, builder: builderClamp } = createMockQueryBuilder(sampleDbRows, 250);
      const providerClamp = new SupabaseCatalogProvider(clientClamp as any);
      await providerClamp.searchBooks({ page: 1, limit: 250, country: 'US' });
      expect(builderClamp.range).toHaveBeenCalledWith(0, 100);

      // Short-circuits high offset pagination >= 160,000 before querying PostgreSQL
      const { client: clientHighOffset } = createMockQueryBuilder(sampleDbRows, 250);
      const providerHighOffset = new SupabaseCatalogProvider(clientHighOffset as any);
      const emptyHighOffset = await providerHighOffset.searchBooks({
        page: 5000,
        limit: 100,
        country: 'US',
      });
      expect(emptyHighOffset.results).toEqual([]);
      expect(emptyHighOffset.count).toBe(0);
      expect(emptyHighOffset.next).toBeNull();
      expect(emptyHighOffset.previous).toBe('/api/books?page=4999');
      expect(clientHighOffset.from).not.toHaveBeenCalled();
    });

    it('filters results when supported R2 mimeType filters are specified', async () => {
      const { client } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);

      const imageResult = await provider.searchBooks({
        page: 1,
        limit: 32,
        mimeType: 'image/jpeg',
        country: 'US',
      });
      expect(client.from).toHaveBeenCalledTimes(1);
      expect(imageResult.results).toHaveLength(2);

      const mixedResult = await provider.searchBooks({
        page: 1,
        limit: 32,
        mimeType: 'application/epub+zip,text/plain',
        country: 'US',
      });
      expect(mixedResult.results).toHaveLength(2);
    });

    it('short-circuits unsupported mimeType filters before querying Supabase to avoid query amplification', async () => {
      const { client } = createMockQueryBuilder(sampleDbRows, 2);
      const provider = new SupabaseCatalogProvider(client as any);

      const singleUnsupported = await provider.searchBooks({
        page: 1,
        limit: 32,
        mimeType: 'application/x-mobipocket-ebook',
        country: 'US',
      });
      expect(singleUnsupported.results).toEqual([]);
      expect(singleUnsupported.count).toBe(0);
      expect(singleUnsupported.next).toBeNull();
      expect(singleUnsupported.previous).toBeNull();

      const multiUnsupported = await provider.searchBooks({
        page: 1,
        limit: 32,
        mimeType: 'application/x-mobipocket-ebook,application/pdf',
        country: 'US',
      });
      expect(multiUnsupported.results).toEqual([]);
      expect(client.from).not.toHaveBeenCalled();
    });

    it('matches plain text formats across charset variations (e.g. text/plain; charset=us-ascii vs utf-8)', async () => {
      const { client } = createMockQueryBuilder([sampleDbRows[0]], 1);
      const provider = new SupabaseCatalogProvider(client as any);

      const result = await provider.searchBooks({
        page: 1,
        limit: 32,
        mimeType: 'text/plain; charset=us-ascii',
        country: 'US',
      });

      expect(result.results).toHaveLength(1);
      expect(result.results[0].id).toBe(1342);
    });

    it('filters by comma-delimited book IDs', async () => {
      const { client, builder } = createMockQueryBuilder([sampleDbRows[0]], 1);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        ids: '1342, 863',
        page: 1,
        limit: 32,
        country: 'US',
      };

      const result = await provider.searchBooks(options);
      expect(builder.in).toHaveBeenCalledWith('id', [1342, 863]);
      expect(result.results).toHaveLength(1);
    });

    it('applies ascending and descending sort directions', async () => {
      const { client: clientAsc, builder: builderAsc } = createMockQueryBuilder(sampleDbRows, 2);
      const providerAsc = new SupabaseCatalogProvider(clientAsc as any);
      await providerAsc.searchBooks({ page: 1, limit: 32, sort: 'ascending', country: 'US' });
      expect(builderAsc.order).toHaveBeenCalledWith('id', { ascending: true });

      const { client: clientDesc, builder: builderDesc } = createMockQueryBuilder(sampleDbRows, 2);
      const providerDesc = new SupabaseCatalogProvider(clientDesc as any);
      await providerDesc.searchBooks({ page: 1, limit: 32, sort: 'descending', country: 'US' });
      expect(builderDesc.order).toHaveBeenCalledWith('id', { ascending: false });
    });

    it('retries once on transient initial query error and throws CatalogProviderError when retry also fails', async () => {
      // 1. Transient failure on attempt 1 followed by success on attempt 2
      let attempt = 0;
      const transientBuilder = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve: (val: unknown) => void) => {
          attempt++;
          if (attempt === 1) {
            resolve({ data: null, count: 0, error: { message: 'Transient connection reset' } });
          } else {
            resolve({ data: [sampleDbRows[0]], count: 1, error: null });
          }
        }),
      };
      const transientClient = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue(transientBuilder),
        }),
      } as unknown as ConstructorParameters<typeof SupabaseCatalogProvider>[0];

      const retryProvider = new SupabaseCatalogProvider(transientClient);
      const retried = await retryProvider.searchBooks({ page: 1, limit: 32, country: 'US' });
      expect(attempt).toBe(2);
      expect(retried.results.map((b) => b.id)).toEqual([1342]);

      // 2. Persistent error exhausts single retry and throws CatalogProviderError
      const { client } = createMockQueryBuilder([], 0, { message: 'Database connection terminated' });
      const provider = new SupabaseCatalogProvider(client as any);

      await expect(
        provider.searchBooks({ page: 1, limit: 32, country: 'US' })
      ).rejects.toThrow(CatalogProviderError);
    });

    it('detects SQLSTATE 57014 statement timeout errors and fails fast with 504 without retrying', async () => {
      expect(isStatementTimeoutError({ code: '57014', message: 'canceling statement due to statement timeout' })).toBe(true);
      expect(isStatementTimeoutError({ message: 'canceling statement due to statement timeout' })).toBe(true);
      expect(isStatementTimeoutError({ code: '08006', message: 'connection failure' })).toBe(false);
      expect(isStatementTimeoutError(null)).toBe(false);

      const { client } = createMockQueryBuilder([], 0, {
        code: '57014',
        message: 'canceling statement due to statement timeout',
      });
      const provider = new SupabaseCatalogProvider(client as any);

      await expect(
        provider.searchBooks({ page: 1, limit: 32, country: 'US', search: 'sherlock' })
      ).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 504,
        source: 'supabase',
      });

      expect(client.from).toHaveBeenCalledTimes(1);
    });

    it('bypasses copyright filtering when includeRestrictedMetadata is true', async () => {
      // sampleDbRows[1] is Agatha Christie (restricted in GB)
      const { client, builder } = createMockQueryBuilder([sampleDbRows[1]], 1);
      const provider = new SupabaseCatalogProvider(client as any);

      const options: CatalogQueryOptions = {
        ids: '863',
        page: 1,
        limit: 32,
        country: 'GB',
        includeRestrictedMetadata: true,
      };

      const result = await provider.searchBooks(options);
      // B-tree bounds filtering was skipped:
      expect(builder.lte).not.toHaveBeenCalled();
      // Runtime pass did not strip the book:
      expect(result.results).toHaveLength(1);
      expect(result.results[0].id).toBe(863);
    });

    it('filters by non-empty quotes JSONB column and excludes sentinel-only or quoteless rows when hasQuotes is true', async () => {
      const quotedRow: DatabaseBook = {
        ...sampleDbRows[0],
        quotes: [
          {
            chapterLabel: 'Chapter I',
            openingLine: 'It is a truth universally acknowledged...',
            quoteExcerpt: 'I declare after all there is no enjoyment like reading!',
          },
        ],
      };
      const sentinelOnlyRow: DatabaseBook = {
        ...sampleDbRows[0],
        id: 1400,
        title: 'Great Expectations',
        quotes: [
          {
            chapterLabel: 'Archival Edition • Vol. #1400',
            openingLine: 'Great Expectations — preserved in the Project Gutenberg Literary Archive.',
            quoteExcerpt: 'Unabridged public domain edition (Vol. #1400).',
            commentary: 'Bibliographic sentinel record for Vol. #1400.',
          },
        ],
      };
      const quotelessRow: DatabaseBook = {
        ...sampleDbRows[0],
        id: 98,
        title: 'A Tale of Two Cities',
      };

      const { client, builder } = createMockQueryBuilder(
        [quotedRow, sentinelOnlyRow, quotelessRow],
        3
      );
      const provider = new SupabaseCatalogProvider(client as any);

      const result = await provider.searchBooks({
        page: 1,
        limit: 32,
        country: 'US',
        hasQuotes: true,
      });

      expect(client.from().select).toHaveBeenCalledWith(CATALOG_WITH_QUOTES_COLUMNS, { count: 'estimated' });
      expect(builder.neq).toHaveBeenCalledWith('quotes', '[]');
      expect(result.results).toHaveLength(1);
      expect(result.results[0].id).toBe(1342);
      expect(result.results[0].quotes).toHaveLength(1);
      expect(result.results[0].quotes?.[0].chapterLabel).toBe('Chapter I');
      expect(result.count).toBe(1);
    });

    it('caches searchBooks results for 5 minutes and pre-warms globalThis bookMetadataCache', async () => {
      const { client } = createMockQueryBuilder([sampleDbRows[0]], 1);
      const provider = new SupabaseCatalogProvider(client as any);

      const first = await provider.searchBooks({ page: 1, limit: 32, country: 'US' });
      const second = await provider.searchBooks({ page: 1, limit: 32, country: 'US' });

      expect(client.from).toHaveBeenCalledTimes(1);
      expect(first.results.map((b) => b.id)).toEqual([1342]);
      expect(second.results.map((b) => b.id)).toEqual([1342]);

      const globalMeta = (
        globalThis as typeof globalThis & {
          __bookariumMetadataCache?: Map<number, { book: { id: number; title: string } }>;
        }
      ).__bookariumMetadataCache;
      expect(globalMeta?.get(1342)?.book.title).toBe('Pride and Prejudice');

      provider.resetHealthCache();
      await provider.searchBooks({ page: 1, limit: 32, country: 'US' });
      expect(client.from).toHaveBeenCalledTimes(2);
    });

    it('automatically backfills toward limit + 1 when runtime copyright filtering withholds rows and SQL has not reached EOF', async () => {
      const validRow1: DatabaseBook = { ...sampleDbRows[0], id: 101, title: 'Book 101' };
      const validRow2: DatabaseBook = { ...sampleDbRows[0], id: 102, title: 'Book 102' };
      const restrictedRow1: DatabaseBook = { ...sampleDbRows[1], id: 103, title: 'Book 103' }; // Agatha Christie (d. 1976)
      const restrictedRow2: DatabaseBook = { ...sampleDbRows[1], id: 104, title: 'Book 104' }; // Agatha Christie (d. 1976)
      const restrictedRow3: DatabaseBook = { ...sampleDbRows[1], id: 105, title: 'Book 105' }; // Agatha Christie (d. 1976)
      const backfillRow1: DatabaseBook = { ...sampleDbRows[0], id: 106, title: 'Book 106' };
      const backfillRow2: DatabaseBook = { ...sampleDbRows[0], id: 107, title: 'Book 107' };
      const backfillRow3: DatabaseBook = { ...sampleDbRows[0], id: 108, title: 'Book 108' };

      // limit=4 -> initial probe fetches limit + 1 = 5 rows (.range(0, 4)) -> 2 valid, 3 restricted, not EOF
      const initialBatch = [validRow1, restrictedRow1, validRow2, restrictedRow2, restrictedRow3];
      const backfillBatch = [backfillRow1, backfillRow2, backfillRow3];

      let callCount = 0;
      const builder: any = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve) => {
          callCount++;
          if (callCount === 1) {
            resolve({ data: initialBatch, count: 10, error: null });
          } else {
            resolve({ data: backfillBatch, count: 10, error: null });
          }
        }),
      };

      const selectMock = vi.fn().mockReturnValue(builder);
      const client = {
        from: vi.fn().mockReturnValue({
          select: selectMock,
        }),
      };

      const provider = new SupabaseCatalogProvider(client as any);
      const result = await provider.searchBooks({
        page: 1,
        limit: 4,
        country: 'GB', // LIFE_70
      });

      expect(result.results).toHaveLength(4);
      expect(result.results.map((b) => b.id)).toEqual([101, 102, 106, 107]);
      expect(result.count).toBe(4);
      expect(result.next).toBe('/api/books?page=2');
      expect(callCount).toBe(2);
      expect(builder.range).toHaveBeenNthCalledWith(1, 0, 4);
      expect(builder.range).toHaveBeenNthCalledWith(2, 5, 28);
      expect(selectMock).toHaveBeenNthCalledWith(1, CATALOG_METADATA_COLUMNS, { count: 'estimated' });
      expect(selectMock).toHaveBeenNthCalledWith(2, CATALOG_METADATA_COLUMNS);
    });

    it('keeps estimated total count stable when runtime filtering occurs and SQL is not exhausted', async () => {
      const restrictedRow: DatabaseBook = { ...sampleDbRows[1], id: 201, title: 'Restricted Volume' };
      const initialBatch: DatabaseBook[] = [
        { ...sampleDbRows[0], id: 202, title: 'Valid 1' },
        restrictedRow,
        { ...sampleDbRows[0], id: 203, title: 'Valid 2' },
        { ...sampleDbRows[0], id: 204, title: 'Valid 3' },
        { ...sampleDbRows[0], id: 205, title: 'Valid 4' },
      ];
      // Return a full 32-row backfill batch (fetchBatch = max(deficit * 2, 32)) so sqlExhausted stays false
      const backfillBatch: DatabaseBook[] = Array.from({ length: 32 }, (_, idx) => ({
        ...sampleDbRows[0],
        id: 300 + idx,
        title: `Backfill ${idx + 1}`,
      }));

      let callCount = 0;
      const builder: any = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve) => {
          callCount++;
          resolve({ data: callCount === 1 ? initialBatch : backfillBatch, count: 100, error: null });
        }),
      };
      const client = { from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(builder) }) };
      const provider = new SupabaseCatalogProvider(client as any);

      const result = await provider.searchBooks({ page: 1, limit: 4, country: 'GB' });
      expect(result.totalFiltered).toBe(1);
      expect(result.results).toHaveLength(4);
      expect(result.next).toBe('/api/books?page=2');
      expect(result.count).toBe(100);
    });

    it('handles pool === "quotes" by querying candidate pool, slicing quotes to 2 spreads, and sorting deterministically', async () => {
      const mockQuotesData = [
        {
          id: 84,
          title: 'Frankenstein',
          authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: ['Science fiction', 'Gothic'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 50000,
          quotes: [
            { chapterLabel: 'Passage I', openingLine: 'Line 1', quoteExcerpt: 'Quote 1', commentary: 'Com 1' },
            { chapterLabel: 'Passage II', openingLine: 'Line 2', quoteExcerpt: 'Quote 2', commentary: 'Com 2' },
            { chapterLabel: 'Passage III', openingLine: 'Line 3', quoteExcerpt: 'Quote 3', commentary: 'Com 3' },
            { chapterLabel: 'Passage IV', openingLine: 'Line 4', quoteExcerpt: 'Quote 4', commentary: 'Com 4' },
          ],
        },
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: ['Romance'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 65000,
          quotes: [
            { chapterLabel: 'Passage I', openingLine: 'P&P Line 1', quoteExcerpt: 'P&P Quote 1', commentary: 'P&P Com 1' },
            { chapterLabel: 'Passage II', openingLine: 'P&P Line 2', quoteExcerpt: 'P&P Quote 2', commentary: 'P&P Com 2' },
            { chapterLabel: 'Passage III', openingLine: 'P&P Line 3', quoteExcerpt: 'P&P Quote 3', commentary: 'P&P Com 3' },
          ],
        },
      ];

      const poolLimitSpy = vi.fn().mockResolvedValue({ data: mockQuotesData, error: null });
      const client = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'books') {
            return {
              select: vi.fn().mockImplementation((cols: string) => {
                if (cols === 'id') {
                  return {
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockResolvedValue({ data: [{ id: 1342 }, { id: 84 }] }),
                    }),
                  };
                }
                // Scoped select
                return {
                  in: vi.fn().mockReturnValue({
                    neq: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        limit: poolLimitSpy,
                      }),
                    }),
                  }),
                };
              }),
            };
          }
          return {};
        }),
      };

      const provider = new SupabaseCatalogProvider(client as any);
      const result = await provider.searchBooks({
        page: 1,
        limit: 600,
        pool: 'quotes',
        country: 'US',
      });

      expect(poolLimitSpy).toHaveBeenCalledWith(48);
      expect(result.source).toBe('supabase');
      expect(result.results).toHaveLength(2);
      // Deterministically sorted: Pride and Prejudice (Vol. 1342, first hero book) ahead of Frankenstein (Vol. 84)
      expect(result.results[0].id).toBe(1342);
      expect(result.results[1].id).toBe(84);
      // Both books must have quotes trimmed to exactly 2 spreads for quota safety
      expect(result.results[0].quotes).toHaveLength(2);
      expect(result.results[1].quotes).toHaveLength(2);
      expect(result.results[0].quotes![0].chapterLabel).toBe('Passage I');
      expect(result.results[0].quotes![1].chapterLabel).toBe('Passage II');
    });

    it('handles pool === "quotes" with native PostgREST quote0 and quote1 aliased projection', async () => {
      const mockAliasedData = [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: ['Romance'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 65000,
          quote0: { chapterLabel: 'Passage I', openingLine: 'P&P Line 1', quoteExcerpt: 'P&P Quote 1', commentary: 'P&P Com 1' },
          quote1: { chapterLabel: 'Passage II', openingLine: 'P&P Line 2', quoteExcerpt: 'P&P Quote 2', commentary: 'P&P Com 2' },
        },
      ];

      let requestedColumns = '';
      const client = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'books') {
            return {
              select: vi.fn().mockImplementation((cols: string) => {
                requestedColumns = cols;
                if (cols === 'id') {
                  return {
                    order: vi.fn().mockReturnValue({
                      limit: vi.fn().mockResolvedValue({ data: [{ id: 1342 }] }),
                    }),
                  };
                }
                return {
                  in: vi.fn().mockReturnValue({
                    neq: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        limit: vi.fn().mockResolvedValue({ data: mockAliasedData, error: null }),
                      }),
                    }),
                  }),
                };
              }),
            };
          }
          return {};
        }),
      };

      const provider = new SupabaseCatalogProvider(client as any);
      const result = await provider.searchBooks({
        page: 1,
        limit: 600,
        pool: 'quotes',
        country: 'US',
      });

      expect(requestedColumns).toBe(QUOTE_POOL_COLUMNS);
      expect(result.results).toHaveLength(1);
      expect(result.results[0].quotes).toHaveLength(2);
      expect(result.results[0].quotes![0].quoteExcerpt).toBe('P&P Quote 1');
      expect(result.results[0].quotes![1].quoteExcerpt).toBe('P&P Quote 2');
    });

    it('excludes books flagged with copyright === true from pool === "quotes"', async () => {
      const mixedPoolRows = [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: ['Romance'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 65000,
          quote0: { chapterLabel: 'Passage I', openingLine: 'Line 1', quoteExcerpt: 'Quote 1' },
        },
        {
          id: 90123,
          title: 'Copyrighted Donation Title',
          authors: [{ name: 'Living Author', birth_year: 1965, death_year: null }],
          translators: [],
          subjects: ['Sci-Fi'],
          bookshelves: [],
          languages: ['en'],
          copyright: true,
          download_count: 90000,
          quote0: { chapterLabel: 'Chapter 1', openingLine: 'Protected', quoteExcerpt: 'Blocked quote' },
        },
      ];

      const client = {
        from: vi.fn().mockImplementation(() => ({
          select: vi.fn().mockImplementation((cols: string) => {
            if (cols === 'id') {
              return {
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockResolvedValue({ data: [{ id: 1342 }, { id: 90123 }] }),
                }),
              };
            }
            return {
              in: vi.fn().mockReturnValue({
                neq: vi.fn().mockReturnValue({
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue({ data: mixedPoolRows, error: null }),
                  }),
                }),
              }),
            };
          }),
        })),
      };

      const provider = new SupabaseCatalogProvider(client as any);
      const result = await provider.searchBooks({
        page: 1,
        limit: 48,
        pool: 'quotes',
        country: 'US',
      });

      expect(result.results.map((b) => b.id)).toEqual([1342]);
    });
  });

  describe('getBookTranslations', () => {
    it('returns empty array for invalid bookId', async () => {
      const provider = new SupabaseCatalogProvider({} as any);
      expect(await provider.getBookTranslations(0)).toEqual([]);
      expect(await provider.getBookTranslations(-5)).toEqual([]);
    });

    it('returns translations when cluster exists, verifies query args, and sorts by isCurrent -> isOriginal -> download_count DESC', async () => {
      const translationsEqMock = vi.fn().mockResolvedValue({
        data: [{ work_id: 'Q170583' }],
        error: null,
      });
      const translationsInMock = vi.fn().mockResolvedValue({
        data: [
          { book_id: 50001, language: 'de', is_original: false },
          { book_id: 43647, language: 'fr', is_original: false },
          { book_id: 60002, language: 'es', is_original: false },
          { book_id: 1342, language: 'en', is_original: true },
        ],
        error: null,
      });
      const translationsSelectMock = vi.fn().mockReturnValue({
        eq: translationsEqMock,
        in: translationsInMock,
      });

      const booksInMock = vi.fn().mockResolvedValue({
        data: [
          { id: 50001, title: 'Stolz und Vorurteil', download_count: 800 },
          { id: 43647, title: 'Orgueil et Préjugé', download_count: 1200 },
          { id: 60002, title: 'Orgullo y Prejuicio', download_count: 3500 },
          { id: 1342, title: 'Pride and Prejudice', download_count: 50000 },
        ],
        error: null,
      });
      const booksSelectMock = vi.fn().mockReturnValue({
        in: booksInMock,
      });

      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'book_translations') {
            return {
              select: translationsSelectMock,
            };
          }
          if (table === 'books') {
            return {
              select: booksSelectMock,
            };
          }
          return {};
        }),
      };

      const provider = new SupabaseCatalogProvider(mockSupabase as any);
      // Query for French edition 43647 (isCurrent: true, isOriginal: false)
      const results = await provider.getBookTranslations(43647);

      expect(translationsSelectMock).toHaveBeenNthCalledWith(1, 'work_id');
      expect(translationsEqMock).toHaveBeenCalledWith('book_id', 43647);
      expect(translationsSelectMock).toHaveBeenNthCalledWith(2, 'book_id, language, is_original');
      expect(translationsInMock).toHaveBeenCalledWith('work_id', ['Q170583']);
      expect(booksSelectMock).toHaveBeenCalledWith(
        'id, title, download_count, copyright, content_format, authors, translators'
      );
      expect(booksInMock).toHaveBeenCalledWith('id', [50001, 43647, 60002, 1342]);

      // Sorted order: 1) Current (43647), 2) Original (1342), 3) Higher download_count (60002: 3500), 4) Lower download_count (50001: 800)
      expect(results).toHaveLength(4);
      expect(results.map((r) => r.bookId)).toEqual([43647, 1342, 60002, 50001]);
      expect(results[0].isCurrent).toBe(true);
      expect(results[0].isOriginal).toBe(false);
      expect(results[0].languageCode).toBe('fr');
      expect(results[1].isCurrent).toBe(false);
      expect(results[1].isOriginal).toBe(true);
      expect(results[1].languageCode).toBe('en');
    });

    it('throws CatalogProviderError (503) instead of caching or returning [] on database error', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockRejectedValue(new Error('DB Timeout')),
          }),
        }),
      };

      const provider = new SupabaseCatalogProvider(mockSupabase as any);
      await expect(provider.getBookTranslations(1342)).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 503,
      });
    });

    it('filters out translation editions that are copyrighted or restricted in the caller jurisdiction', async () => {
      const mockSupabase = {
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({
                  data: [{ work_id: 'Q170583' }],
                  error: null,
                }),
                in: vi.fn().mockResolvedValue({
                  data: [
                    { book_id: 1342, language: 'en', is_original: true },
                    { book_id: 43647, language: 'fr', is_original: false },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'books') {
            return {
              select: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: 1342,
                      title: 'Pride and Prejudice',
                      download_count: 50000,
                      copyright: false,
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                    {
                      id: 43647,
                      title: 'Orgueil et Préjugé (Modern Translation)',
                      download_count: 1200,
                      copyright: false,
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [{ name: 'Modern Translator', birth_year: 1920, death_year: 1995 }],
                    },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {};
        }),
      };

      const provider = new SupabaseCatalogProvider(mockSupabase as any);
      // In GB (Life + 70), a translator who died in 1995 is protected until 2066
      const gbResults = await provider.getBookTranslations(1342, 'GB');
      expect(gbResults).toHaveLength(1);
      expect(gbResults[0].bookId).toBe(1342);
    });

    it('maps optional quotes JSONB array in mapDatabaseBookToCatalogBook when present', async () => {
      const { mapDatabaseBookToCatalogBook } = await import('./supabase-provider');
      const mappedWithQuotes = mapDatabaseBookToCatalogBook({
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Classic'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 1000,
        max_author_death_year: 1817,
        min_author_birth_year: 1775,
        quotes: [
          {
            chapterLabel: 'Chapter I',
            openingLine: 'It is a truth universally acknowledged...',
            quoteExcerpt: 'I declare after all there is no enjoyment like reading!',
          },
        ],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      });

      expect(mappedWithQuotes.quotes).toHaveLength(1);
      expect(mappedWithQuotes.quotes?.[0].chapterLabel).toBe('Chapter I');
    });

    it('projects only mapped catalog metadata columns and rotates 12-hour quote pool candidate slices deterministically', async () => {
      const {
        CATALOG_METADATA_COLUMNS,
        DEFAULT_QUOTE_POOL_LIMIT,
        QUOTE_POOL_CACHE_TTL_MS,
        selectRotatingQuotePoolCandidateIds,
      } = await import('./supabase-provider');

      expect(CATALOG_METADATA_COLUMNS).not.toContain('max_author_death_year');
      expect(CATALOG_METADATA_COLUMNS).not.toContain('min_author_birth_year');
      expect(CATALOG_METADATA_COLUMNS).not.toContain('created_at');
      expect(CATALOG_METADATA_COLUMNS).not.toContain('updated_at');

      // When candidate count <= limit, returns all unique positive IDs unchanged
      expect(selectRotatingQuotePoolCandidateIds([1342, 84, 1342, -5], 48)).toEqual([1342, 84]);

      // When candidate count > limit, slices hero + dynamic IDs deterministically per 12h window
      const heroAndDynamicIds = [
        1342,
        84,
        2701,
        ...Array.from({ length: 120 }, (_, i) => 10000 + i),
      ];
      const window0Ids = selectRotatingQuotePoolCandidateIds(
        heroAndDynamicIds,
        DEFAULT_QUOTE_POOL_LIMIT,
        0
      );
      const window1Ids = selectRotatingQuotePoolCandidateIds(
        heroAndDynamicIds,
        DEFAULT_QUOTE_POOL_LIMIT,
        QUOTE_POOL_CACHE_TTL_MS
      );
      expect(window0Ids).toHaveLength(DEFAULT_QUOTE_POOL_LIMIT);
      expect(window1Ids).toHaveLength(DEFAULT_QUOTE_POOL_LIMIT);
      expect(window0Ids).not.toEqual(window1Ids);

      // Exercises top-up loop when dynamicIds are fewer than remaining slots
      const mostlyHeroIds = [
        1342, 84, 2701, 64317, 11, 174, 1661, 345, 98, 35, 2600, 135, 2554, 1400, 1260, 768, 43,
        1952, 2542, 1232,
      ];
      const toppedUp = selectRotatingQuotePoolCandidateIds(mostlyHeroIds, 16, 0);
      expect(toppedUp).toHaveLength(16);
    });

    it('hits Quote Pool cache, expires stale TTL entries, handles partial scan chains, skips invalid rows, and wraps Quote Pool failures', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-16T00:00:00Z'));

      try {
        const { QUOTE_POOL_CACHE_TTL_MS } = await import('./supabase-provider');
        let quoteQueryError: { message: string } | null = null;
        let shouldThrow = false;

        const mockSupabase = {
          from: vi.fn().mockImplementation(() => {
            if (shouldThrow) {
              throw new Error('Socket reset during quote pool fetch');
            }
            return {
              select: vi.fn().mockImplementation((cols: string) => {
                if (cols === 'id') {
                  // Deliberately return shape without .order() so fallback { data: null } is exercised
                  return {};
                }
                return {
                  in: vi.fn().mockReturnValue({
                    neq: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        limit: vi.fn().mockImplementation(async () => {
                          if (quoteQueryError) {
                            return { data: null, error: quoteQueryError };
                          }
                          return {
                            data: [
                              null,
                              {
                                id: 1342,
                                title: 'Pride and Prejudice',
                                authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                                copyright: false,
                                download_count: 5000,
                                quotes: [],
                              },
                              {
                                id: 84,
                                title: 'Frankenstein',
                                authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
                                translators: [],
                                subjects: ['Science Fiction'],
                                bookshelves: [],
                                languages: ['en'],
                                copyright: false,
                                download_count: 4200,
                                quote0: {
                                  chapterLabel: 'Letter 1',
                                  openingLine: 'To Mrs. Saville, England',
                                  quoteExcerpt: 'I am already far north of London.',
                                },
                              },
                            ],
                            error: null,
                          };
                        }),
                      }),
                    }),
                  }),
                };
              }),
            };
          }),
        };

        const provider = new SupabaseCatalogProvider(mockSupabase as never);
        const first = await provider.searchBooks({ page: 1, pool: 'quotes', country: 'US', limit: 12 });
        expect(first.results).toHaveLength(1);
        expect(first.results[0].id).toBe(84);

        // Second call within 12h window hits cached Quote Pool with zero extra queries
        const callsAfterFirst = mockSupabase.from.mock.calls.length;
        const cached = await provider.searchBooks({ page: 1, pool: 'quotes', country: 'US', limit: 12 });
        expect(cached.latencyMs).toBe(0);
        expect(cached.results).toHaveLength(1);
        expect(mockSupabase.from.mock.calls.length).toBe(callsAfterFirst);

        // Advance past QUOTE_POOL_CACHE_TTL_MS -> cached entry expires and is evicted
        vi.advanceTimersByTime(QUOTE_POOL_CACHE_TTL_MS + 1000);
        const refreshed = await provider.searchBooks({ page: 1, pool: 'quotes', country: 'US', limit: 12 });
        expect(refreshed.results).toHaveLength(1);
        expect(mockSupabase.from.mock.calls.length).toBeGreaterThan(callsAfterFirst);

        // Provider query error wraps into CatalogProviderError (reset L4 quote cache before fault injection)
        provider.resetHealthCache();
        quoteQueryError = { message: 'Pool RPC failed' };
        await expect(
          provider.searchBooks({ page: 1, pool: 'quotes', country: 'DE', limit: 12 })
        ).rejects.toThrow(CatalogProviderError);

        // Unexpected synchronous throw wraps into CatalogProviderError
        quoteQueryError = null;
        shouldThrow = true;
        await expect(
          provider.searchBooks({ page: 1, pool: 'quotes', country: 'FR', limit: 12 })
        ).rejects.toThrow(/Supabase Quote Pool error: Socket reset/);
      } finally {
        vi.useRealTimers();
      }
    });

    it('handles backfill error/empty/saturation break paths, LRU cache eviction, and unexpected search exceptions', async () => {
      const makeBookRow = (id: number, valid: boolean): DatabaseBook => ({
        id,
        title: `Volume ${id}`,
        authors: [
          valid
            ? { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }
            : { name: 'Protected Author', birth_year: 1940, death_year: 2005 },
        ],
        translators: [],
        subjects: ['Classic'],
        bookshelves: [],
        languages: ['en'],
        copyright: valid ? false : true,
        content_format: 'txt',
        download_count: 1000 - id,
        max_author_death_year: valid ? 1817 : 2005,
        min_author_birth_year: valid ? 1775 : 1940,
        search_vector: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      });

      let rangeMode: 'saturate' | 'empty_backfill' | 'error_backfill' | 'throw_unexpected' | 'bulk' =
        'saturate';
      let bulkBatchIndex = 0;

      const buildChain = () => {
        const chain: Record<string, unknown> = {
          range: vi.fn().mockImplementation(async (from: number) => {
            if (rangeMode === 'throw_unexpected') {
              throw new Error('Unexpected socket drop');
            }
            if (rangeMode === 'bulk') {
              const base = bulkBatchIndex * 20 + 10000;
              return {
                data: Array.from({ length: 20 }, (_, i) => makeBookRow(base + i, true)),
                count: 20,
                error: null,
              };
            }
            if (from === 0) {
              // Initial limit=2 probe returns limit+1 (3) rows, 2 restricted + 1 valid -> triggers backfill
              return {
                data: [
                  makeBookRow(1, false),
                  makeBookRow(2, false),
                  makeBookRow(3, true),
                ],
                count: 10,
                error: null,
              };
            }
            if (rangeMode === 'saturate') {
              // Returns more valid rows than needed so targetValidCount break is reached
              return {
                data: [
                  makeBookRow(4, true),
                  makeBookRow(5, true),
                  makeBookRow(6, true),
                  makeBookRow(7, true),
                ],
                count: 10,
                error: null,
              };
            }
            if (rangeMode === 'empty_backfill') {
              return { data: [], count: 10, error: null };
            }
            return { data: null, count: 10, error: { message: 'Backfill timeout' } };
          }),
        };
        chain.select = vi.fn().mockReturnValue(chain);
        chain.eq = vi.fn().mockReturnValue(chain);
        chain.neq = vi.fn().mockReturnValue(chain);
        chain.textSearch = vi.fn().mockReturnValue(chain);
        chain.lte = vi.fn().mockReturnValue(chain);
        chain.order = vi.fn().mockReturnValue(chain);
        return chain;
      };

      const mockSupabase = {
        from: vi.fn().mockImplementation(() => buildChain()),
      };

      const provider = new SupabaseCatalogProvider(mockSupabase as never);

      // 1. Saturated backfill breaks once targetValidCount is reached
      rangeMode = 'saturate';
      const saturated = await provider.searchBooks({ page: 1, limit: 2, country: 'US' });
      expect(saturated.results.map((b) => b.id)).toEqual([3, 4]);
      expect(saturated.next).toBe('/api/books?page=2');

      // 2. Empty backfill marks sqlExhausted
      rangeMode = 'empty_backfill';
      const exhaustedFresh = await provider.searchBooks({
        page: 1,
        limit: 2,
        country: 'CA',
      });
      expect(exhaustedFresh.results.map((b) => b.id)).toEqual([3]);
      expect(exhaustedFresh.next).toBeNull();

      // 3. Backfill query error stops loop cleanly without failing initial batch
      rangeMode = 'error_backfill';
      const backfillErrRes = await provider.searchBooks({
        page: 1,
        limit: 2,
        country: 'AU',
      });
      expect(backfillErrRes.results.map((b) => b.id)).toEqual([3]);

      // 4. Unexpected non-CatalogProviderError during probe wraps as CatalogProviderError
      provider.resetHealthCache();
      rangeMode = 'throw_unexpected';
      await expect(
        provider.searchBooks({ page: 1, limit: 2, country: 'NZ' })
      ).rejects.toThrow(/Supabase Catalog unexpected failure: Unexpected socket drop/);

      // 5. Evict LRU entries across >64 queries and >1000 shared metadata entries
      rangeMode = 'bulk';
      for (let i = 0; i < 66; i++) {
        bulkBatchIndex = i;
        await provider.searchBooks({ page: 1, search: `evictquery${i}`, limit: 20, country: 'US' });
      }
      expect(mockSupabase.from).toHaveBeenCalled();

      // Default singleton provider resetHealthCache clears module-level cache cleanly
      const defaultProvider = new SupabaseCatalogProvider();
      expect(() => defaultProvider.resetHealthCache()).not.toThrow();
    });

    it('throws CatalogProviderError (503/504) on translation step errors and filters copyright=true editions in getBookTranslations', async () => {
      // Case 1: workErr (503) or timeout workErr (504)
      const workErrProvider = new SupabaseCatalogProvider({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi
              .fn()
              .mockResolvedValueOnce({ data: null, error: { message: 'work error' } })
              .mockResolvedValueOnce({
                data: null,
                error: { code: '57014', message: 'canceling statement due to statement timeout' },
              }),
          }),
        }),
      } as never);
      await expect(workErrProvider.getBookTranslations(1342, 'US')).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 503,
      });
      await expect(workErrProvider.getBookTranslations(1342, 'US')).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 504,
      });

      // Case 2: clusterErr on book_translations IN query
      const clusterErrProvider = new SupabaseCatalogProvider({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [{ work_id: 'Q1' }], error: null }),
            in: vi.fn().mockResolvedValue({ data: null, error: { message: 'cluster error' } }),
          }),
        }),
      } as never);
      await expect(clusterErrProvider.getBookTranslations(1342, 'US')).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 503,
      });

      // Case 3: booksErr on books IN query
      const booksErrProvider = new SupabaseCatalogProvider({
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [{ work_id: 'Q1' }], error: null }),
                in: vi.fn().mockResolvedValue({
                  data: [{ book_id: 1342, language: 'en', is_original: true }],
                  error: null,
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({ data: null, error: { message: 'books error' } }),
            }),
          };
        }),
      } as never);
      await expect(booksErrProvider.getBookTranslations(1342, 'US')).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 503,
      });

      // Case 4: skips b.copyright === true
      const copyrightedEditionProvider = new SupabaseCatalogProvider({
        from: vi.fn().mockImplementation((table: string) => {
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [{ work_id: 'Q1' }], error: null }),
                in: vi.fn().mockResolvedValue({
                  data: [
                    { book_id: 1342, language: 'en', is_original: true },
                    { book_id: 99999, language: 'es', is_original: false },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 1342,
                    title: 'Pride and Prejudice',
                    download_count: 5000,
                    copyright: false,
                    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                    translators: [],
                  },
                  {
                    id: 99999,
                    title: 'Protected Edition',
                    download_count: 200,
                    copyright: true,
                    authors: [],
                    translators: [],
                  },
                ],
                error: null,
              }),
            }),
          };
        }),
      } as never);
      const translations = await copyrightedEditionProvider.getBookTranslations(1342, 'US');
      expect(translations.map((t) => t.bookId)).toEqual([1342]);
    });

    it('shares L4 searchBooks across countries with identical jurisdictionRule, shares quotePool globally, coalesces concurrent misses, and caches non-error getBookTranslations', async () => {
      const baseRow: DatabaseBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Fiction'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 50000,
        max_author_death_year: 1817,
        min_author_birth_year: 1775,
        search_vector: null,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };

      // 1. searchBooks shares LIFE_70 cache across DE and FR while cloning clientCountry
      const searchChain: Record<string, unknown> = {
        range: vi.fn().mockResolvedValue({ data: [baseRow], count: 1, error: null }),
      };
      searchChain.select = vi.fn().mockReturnValue(searchChain);
      searchChain.eq = vi.fn().mockReturnValue(searchChain);
      searchChain.neq = vi.fn().mockReturnValue(searchChain);
      searchChain.lte = vi.fn().mockReturnValue(searchChain);
      searchChain.order = vi.fn().mockReturnValue(searchChain);
      const searchClient = { from: vi.fn(() => searchChain) };

      const searchProvider = new SupabaseCatalogProvider(searchClient as never);
      const [deRes, frRes] = await Promise.all([
        searchProvider.searchBooks({ page: 1, limit: 32, country: 'DE' }),
        searchProvider.searchBooks({ page: 1, limit: 32, country: 'FR' }),
      ]);
      expect(searchClient.from).toHaveBeenCalledTimes(1);
      expect(deRes.clientCountry).toBe('DE');
      expect(frRes.clientCountry).toBe('FR');
      expect(frRes.results.map((b) => b.id)).toEqual([1342]);

      // Subsequent DE/FR hit uses L4 LRU with latencyMs: 0; US hits distinct jurisdictionRule
      const frHit = await searchProvider.searchBooks({ page: 1, limit: 32, country: 'FR' });
      expect(searchClient.from).toHaveBeenCalledTimes(1);
      expect(frHit.latencyMs).toBe(0);
      await searchProvider.searchBooks({ page: 1, limit: 32, country: 'US' });
      expect(searchClient.from).toHaveBeenCalledTimes(2);

      // 2. fetchQuoteEnrichedPool shares L4 cache across countries and coalesces concurrent misses
      let poolSelectCalls = 0;
      const poolRow = {
        ...baseRow,
        quote0: { chapterLabel: 'Ch 1', openingLine: 'Opening', quoteExcerpt: 'Excerpt' },
        quote1: null,
      };
      const poolClient = {
        from: vi.fn(() => {
          poolSelectCalls += 1;
          const chain: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
              if (cols === 'id') {
                return {
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue({ data: [{ id: 1342 }], error: null }),
                  }),
                };
              }
              return chain;
            }),
            in: vi.fn().mockReturnThis(),
            neq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [poolRow], error: null }),
          };
          return chain;
        }),
      };
      const poolProvider = new SupabaseCatalogProvider(poolClient as never);
      const [usPool, jpPool] = await Promise.all([
        poolProvider.fetchQuoteEnrichedPool(
          { page: 1, pool: 'quotes', limit: 24, country: 'US' },
          'US_PUBLIC_DOMAIN'
        ),
        poolProvider.fetchQuoteEnrichedPool(
          { page: 1, pool: 'quotes', limit: 24, country: 'JP' },
          'LIFE_70'
        ),
      ]);
      expect(poolSelectCalls).toBe(3); // 2 id scans + 1 quote select executed once for both concurrent callers
      expect(jpPool.clientCountry).toBe('JP');
      expect(jpPool.jurisdictionRule).toBe('LIFE_70');
      expect(usPool.results).toHaveLength(1);
      const cachedDePool = await poolProvider.fetchQuoteEnrichedPool(
        { page: 1, pool: 'quotes', limit: 24, country: 'DE' },
        'LIFE_70'
      );
      expect(poolSelectCalls).toBe(3);
      expect(cachedDePool.latencyMs).toBe(0);
      expect(cachedDePool.clientCountry).toBe('DE');

      // 3. getBookTranslations caches valid results per [bookId, jurisdictionRule], skips error caching, and clears on resetHealthCache
      let translationQueryAttempts = 0;
      const transClient = {
        from: vi.fn().mockImplementation((table: string) => {
          translationQueryAttempts += 1;
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [{ work_id: 'Q1' }], error: null }),
                in: vi.fn().mockResolvedValue({
                  data: [{ book_id: 1342, language: 'en', is_original: true }],
                  error: null,
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 1342,
                    title: 'Pride and Prejudice',
                    download_count: 5000,
                    copyright: false,
                    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                    translators: [],
                  },
                ],
                error: null,
              }),
            }),
          };
        }),
      };
      const transProvider = new SupabaseCatalogProvider(transClient as never);
      const [tDe, tFr] = await Promise.all([
        transProvider.getBookTranslations(1342, 'DE'),
        transProvider.getBookTranslations(1342, 'FR'),
      ]);
      expect(tDe.map((t) => t.bookId)).toEqual([1342]);
      expect(tFr.map((t) => t.bookId)).toEqual([1342]);
      expect(translationQueryAttempts).toBe(3);

      // Cached hit without incrementing queries; resetHealthCache invalidates
      await transProvider.getBookTranslations(1342, 'DE');
      expect(translationQueryAttempts).toBe(3);
      transProvider.resetHealthCache();
      await transProvider.getBookTranslations(1342, 'DE');
      expect(translationQueryAttempts).toBe(6);

      // Error responses are never cached in L4 translation LRU
      let failingCalls = 0;
      const errRecoveryProvider = new SupabaseCatalogProvider({
        from: vi.fn(() => {
          failingCalls += 1;
          if (failingCalls === 1) {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: null, error: { message: 'transient error' } }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          };
        }),
      } as never);
      await expect(errRecoveryProvider.getBookTranslations(1342, 'US')).rejects.toMatchObject({
        name: 'CatalogProviderError',
        statusCode: 503,
      });
      expect(await errRecoveryProvider.getBookTranslations(1342, 'US')).toEqual([]);
      expect(failingCalls).toBe(2); // Second call re-queried instead of hitting poisoned error cache
    });

    it('hydrates books by ID via fetchCatalogBooksByIds with deduplication, chunking, and featured fallback on failure', async () => {
      const { fetchCatalogBooksByIds, CATALOG_METADATA_COLUMNS } = await import('./supabase-provider');
      const selectSpy = vi.fn().mockReturnValue({
        in: vi.fn().mockResolvedValue({
          data: [
            {
              id: 84,
              title: 'Frankenstein',
              authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
              translators: [],
              subjects: ['Gothic fiction'],
              bookshelves: [],
              languages: ['en'],
              copyright: false,
              download_count: 25000,
            },
          ],
          error: null,
        }),
      });
      const mockClient = {
        from: vi.fn().mockReturnValue({ select: selectSpy }),
      } as never;

      // Empty or invalid IDs short-circuit without querying
      expect((await fetchCatalogBooksByIds(mockClient, [0, -1, 1.5])).size).toBe(0);
      expect(selectSpy).not.toHaveBeenCalled();

      // Deduplicates IDs and hydrates from public.books + featured hero fallback for missing hero ID 1342
      const hydrated = await fetchCatalogBooksByIds(mockClient, [84, 84, 1342]);
      expect(selectSpy).toHaveBeenCalledWith(CATALOG_METADATA_COLUMNS);
      expect(hydrated.get(84)?.title).toBe('Frankenstein');
      expect(hydrated.get(84)?.authors[0].death_year).toBe(1851);
      expect(hydrated.get(1342)?.title).toBe('Pride and Prejudice');

      // Fail-open when Supabase throws -> still returns featured hero fallback
      const failingClient = {
        from: vi.fn(() => {
          throw new Error('offline');
        }),
      } as never;
      const offlineHydrated = await fetchCatalogBooksByIds(failingClient, [1342, 999999]);
      expect(offlineHydrated.get(1342)?.title).toBe('Pride and Prejudice');
      expect(offlineHydrated.has(999999)).toBe(false);
    });

    it('normalizes mixed-case search, topic, and sort keys in L4 catalog query cache', async () => {
      let queryCalls = 0;
      const chainResult = {
        data: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            subjects: ['Fiction'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            download_count: 65000,
          },
        ],
        count: 1,
        error: null,
      };
      const queryBuilder = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        ilike: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        not: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockImplementation(async () => {
          queryCalls += 1;
          return chainResult;
        }),
        limit: vi.fn().mockResolvedValue({ data: [{ id: 1342 }], error: null }),
        abortSignal: vi.fn().mockReturnThis(),
      };
      const caseProvider = new SupabaseCatalogProvider({
        from: vi.fn(() => queryBuilder),
      } as never);

      await caseProvider.searchBooks({
        page: 1,
        limit: 32,
        search: 'Pride',
        topic: 'Fiction',
        country: 'US',
      });
      await caseProvider.searchBooks({
        page: 1,
        limit: 32,
        search: 'pride',
        topic: 'fiction',
        country: 'US',
      });

      expect(queryCalls).toBe(1);
    });
  });

  describe('fetchCatalogBooksByIdsEdgeFirst', () => {
    it('resolves localMap hits, queries sorted 100-ID chunks via /api/books Edge CDN, caches for 10m, and falls back to direct Supabase on Edge failure', async () => {
      vi.stubGlobal('window', {});
      const { fetchCatalogBooksByIdsEdgeFirst, clearClientCatalogHydrationCache } = await import(
        './supabase-provider'
      );
      clearClientCatalogHydrationCache();

      const localBook = {
        id: 11,
        title: 'Local Alice',
        authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [
            {
              id: 84,
              title: 'Edge Frankenstein',
              authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
              translators: [],
              subjects: ['Gothic'],
              bookshelves: [],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 4200,
            },
            {
              id: 2701,
              title: 'Edge Moby Dick',
              authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
              translators: [],
              subjects: ['Sea'],
              bookshelves: [],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 3000,
            },
          ],
        }),
      } as Response);

      const directInSpy = vi.fn().mockResolvedValue({
        data: [
          {
            id: 5555,
            title: 'Fallback Classic',
            authors: [{ name: 'Direct Author', birth_year: 1800, death_year: 1860 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            download_count: 50,
          },
        ],
        error: null,
      });
      const mockSupabase = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({ in: directInSpy })),
        })),
      } as any;

      try {
        // 1. Local hit (11) skips network; remaining IDs (2701, 84) sorted ascending -> 84,2701
        const firstMap = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [2701, 11, 84, 84], {
          localBookMap: new Map([[11, localBook]]),
        });
        expect(firstMap.get(11)?.title).toBe('Local Alice');
        expect(firstMap.get(84)?.title).toBe('Edge Frankenstein');
        expect(firstMap.get(2701)?.title).toBe('Edge Moby Dick');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/books?ids=84,2701&include_restricted_metadata=true'
        );
        expect(directInSpy).not.toHaveBeenCalled();

        // 2. Immediate repeat hits 10m client cache with 0 network calls
        const cachedMap = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [84, 2701]);
        expect(cachedMap.get(84)?.title).toBe('Edge Frankenstein');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(directInSpy).not.toHaveBeenCalled();

        // 3. Edge 503 failure falls back seamlessly to direct fetchCatalogBooksByIds
        fetchSpy.mockResolvedValueOnce({ ok: false, status: 503 } as Response);
        const fallbackMap = await fetchCatalogBooksByIdsEdgeFirst(mockSupabase, [5555]);
        expect(fallbackMap.get(5555)?.title).toBe('Fallback Classic');
        expect(directInSpy).toHaveBeenCalledWith('id', [5555]);
      } finally {
        fetchSpy.mockRestore();
        clearClientCatalogHydrationCache();
      }
    });

    it('deduplicates multi-work edition IDs in getBookTranslations and preserves content_format in fetchQuoteEnrichedPool', async () => {
      const booksInCalls: number[][] = [];
      const dedupeClient = {
        from: vi.fn((table: string) => {
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [{ work_id: 'Q1' }, { work_id: 'Q2' }], error: null }),
                in: vi.fn().mockResolvedValue({
                  data: [
                    { book_id: 1342, language: 'en', is_original: true },
                    { book_id: 1342, language: 'en', is_original: true },
                    { book_id: 43647, language: 'fr', is_original: false },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn((_col: string, ids: number[]) => {
                booksInCalls.push(ids);
                return Promise.resolve({
                  data: [
                    {
                      id: 1342,
                      title: 'Pride and Prejudice',
                      download_count: 5000,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                    {
                      id: 43647,
                      title: 'Unarchived French Edition',
                      download_count: 100,
                      copyright: false,
                      content_format: 'none',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                  ],
                  error: null,
                });
              }),
            }),
          };
        }),
      };
      const dedupeProvider = new SupabaseCatalogProvider(dedupeClient as never);
      const translations = await dedupeProvider.getBookTranslations(1342, 'US');
      expect(booksInCalls).toEqual([[1342, 43647]]);
      expect(translations.map((t) => t.bookId)).toEqual([1342]);

      const epubQuoteRow = {
        id: 2600,
        title: 'War and Peace',
        authors: [{ name: 'Tolstoy, Leo', birth_year: 1828, death_year: 1910 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        download_count: 12000,
        content_format: 'epub' as const,
        quote0: { chapterLabel: 'Book I', openingLine: 'Well, Prince...', quoteExcerpt: 'Genoa and Lucca.' },
        quote1: null,
      };
      const poolClient = {
        from: vi.fn(() => {
          const chain: Record<string, unknown> = {
            select: vi.fn((cols: string) => {
              if (cols === 'id') {
                return {
                  order: vi.fn().mockReturnValue({
                    limit: vi.fn().mockResolvedValue({ data: [{ id: 2600 }], error: null }),
                  }),
                };
              }
              return chain;
            }),
            in: vi.fn().mockReturnThis(),
            neq: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [epubQuoteRow], error: null }),
          };
          return chain;
        }),
      };
      const poolProvider = new SupabaseCatalogProvider(poolClient as never);
      const poolRes = await poolProvider.fetchQuoteEnrichedPool(
        { page: 1, pool: 'quotes', limit: 24, country: 'US' },
        'US_PUBLIC_DOMAIN'
      );
      expect(poolRes.results[0].formats['application/epub+zip']).toBeDefined();
      expect(poolRes.results[0].formats['text/plain; charset=utf-8']).toBeUndefined();
    });

    it('treats plain PostgREST abort/timeout objects as fail-fast 504s and OR-merges is_original across duplicate work_ids', async () => {
      // H-6: Plain PostgREST error objects carrying AbortError / timeout hints in getBookTranslations fail fast as 504
      const workTimeoutClient = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'AbortError: The operation was aborted due to timeout' },
            }),
          })),
        })),
      };
      await expect(
        new SupabaseCatalogProvider(workTimeoutClient as never).getBookTranslations(1342, 'US')
      ).rejects.toMatchObject({ name: 'CatalogProviderError', statusCode: 504 });

      const transTimeoutClient = {
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: null,
              error: { hint: 'DOMException: The request was aborted.' },
            }),
          })),
        })),
      };
      await expect(
        new SupabaseCatalogProvider(transTimeoutClient as never).getBookTranslations(1342, 'US')
      ).rejects.toMatchObject({ name: 'CatalogProviderError', statusCode: 504 });

      // L-5: Deduplicating repeated book_id across multiple work_ids preserves isOriginal=true when any link sets it
      const orMergeClient = {
        from: vi.fn((table: string) => {
          if (table === 'book_translations') {
            return {
              select: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({
                  data: [{ work_id: 'Q1' }, { work_id: 'Q2' }],
                  error: null,
                }),
                in: vi.fn().mockResolvedValue({
                  data: [
                    { book_id: 1342, language: 'en', is_original: false },
                    { book_id: 1342, language: 'en', is_original: true },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {
            select: vi.fn().mockReturnValue({
              in: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: 1342,
                    title: 'Pride and Prejudice',
                    download_count: 5000,
                    copyright: false,
                    content_format: 'txt',
                    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                    translators: [],
                  },
                ],
                error: null,
              }),
            }),
          };
        }),
      };
      const merged = await new SupabaseCatalogProvider(orMergeClient as never).getBookTranslations(
        1342,
        'US'
      );
      expect(merged).toHaveLength(1);
      expect(merged[0].isOriginal).toBe(true);
    });

    it('routes pure bookshelf and non-English language queries via query_books_by_facet RPC and falls back on PGRST202', async () => {
      const rpcMock = vi.fn().mockResolvedValueOnce({
        data: [
          {
            id: 70001,
            title: 'Az arany ember',
            authors: [{ name: 'Jókai, Mór', birth_year: 1825, death_year: 1904 }],
            translators: [],
            subjects: ['Fiction'],
            bookshelves: ['Hungarian'],
            languages: ['hu'],
            copyright: false,
            download_count: 150,
            content_format: 'txt',
            total_count: 654,
          },
          {
            id: 70003,
            title: 'Egri csillagok',
            authors: [{ name: 'Gárdonyi, Géza', birth_year: 1863, death_year: 1922 }],
            translators: [],
            subjects: ['Fiction'],
            bookshelves: ['Hungarian'],
            languages: ['hu'],
            copyright: false,
            download_count: 120,
            content_format: 'txt',
            total_count: 654,
          },
        ],
        error: null,
      });
      const fromMock = vi.fn();
      const provider = new SupabaseCatalogProvider({ rpc: rpcMock, from: fromMock } as never);

      const rpcResult = await provider.searchBooks({
        page: 1,
        limit: 1,
        languages: ['hu'],
        country: 'US',
      });
      expect(rpcMock).toHaveBeenCalledWith('query_books_by_facet', {
        p_languages: ['hu'],
        p_bookshelves: null,
        p_max_death_year: null,
        p_min_death_year: null,
        p_max_birth_year: null,
        p_content_formats: null,
        p_sort: 'popular',
        p_limit: 2,
        p_offset: 0,
        p_include_total: true,
      });
      expect(fromMock).not.toHaveBeenCalled();
      expect(rpcResult.count).toBe(654);
      expect(rpcResult.results.map((b) => b.id)).toEqual([70001]);

      // Transparent PGRST202 fallback to direct table query when RPC is not yet deployed
      const fallbackRange = vi.fn().mockResolvedValue({
        data: [
          {
            id: 70002,
            title: 'Punch Issue 1',
            authors: [{ name: 'Various', birth_year: 1800, death_year: 1880 }],
            translators: [],
            subjects: [],
            bookshelves: ['Punch'],
            languages: ['en'],
            copyright: false,
            download_count: 80,
            content_format: 'txt',
          },
          {
            id: 70004,
            title: 'Punch Issue 2',
            authors: [{ name: 'Various', birth_year: 1800, death_year: 1880 }],
            translators: [],
            subjects: [],
            bookshelves: ['Punch'],
            languages: ['en'],
            copyright: false,
            download_count: 75,
            content_format: 'txt',
          },
        ],
        count: 493,
        error: null,
      });
      const fallbackOrder = vi.fn().mockReturnValue({ range: fallbackRange });
      const fallbackOverlaps = vi.fn().mockReturnValue({ order: fallbackOrder });
      const fallbackNeq = vi.fn().mockReturnValue({ overlaps: fallbackOverlaps });
      const fallbackEq = vi.fn().mockReturnValue({ neq: fallbackNeq });
      const fallbackSelect = vi.fn().mockReturnValue({ eq: fallbackEq });
      const fallbackRpc = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Not found' } });

      const fallbackProvider = new SupabaseCatalogProvider({
        rpc: fallbackRpc,
        from: vi.fn(() => ({ select: fallbackSelect })),
      } as never);
      const fallbackResult = await fallbackProvider.searchBooks({
        page: 1,
        limit: 1,
        bookshelf: 'Punch',
        country: 'US',
      });
      expect(fallbackRpc).toHaveBeenCalledTimes(1);
      expect(fallbackOverlaps).toHaveBeenCalledWith('bookshelves', ['Punch']);
      expect(fallbackResult.count).toBe(493);
      expect(fallbackResult.results.map((b) => b.id)).toEqual([70002]);
    });
  });

  describe('resolveBookTranslationClusterEditions (24h cached index)', () => {
    beforeEach(() => {
      clearBookTranslationIndexCache();
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://xyzcompany.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'eyJhGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.validkey';
    });

    afterEach(() => {
      clearBookTranslationIndexCache();
    });

    it('loads book_translations once via range(), caches hits and misses, and OR-merges is_original across work_ids', async () => {
      const rangeMock = vi.fn().mockResolvedValue({
        data: [
          { work_id: 'Q100', book_id: 1342, language: 'en', is_original: false },
          { work_id: 'Q100', book_id: 9001, language: 'fr', is_original: false },
          { work_id: 'Q101', book_id: 1342, language: 'en', is_original: true },
          { work_id: 'Q101', book_id: 9002, language: 'de', is_original: false },
        ],
        error: null,
      });
      const selectMock = vi.fn().mockReturnValue({ range: rangeMock });
      const fromMock = vi.fn().mockReturnValue({ select: selectMock });
      const client = { from: fromMock };

      // Cold load resolves translated cluster with is_original OR-merge
      const first = await resolveBookTranslationClusterEditions(client as never, 1342, {
        useGlobalCache: true,
      });
      expect(rangeMock).toHaveBeenCalledTimes(1);
      expect(rangeMock).toHaveBeenCalledWith(0, 999);
      expect(first).toEqual([
        { book_id: 1342, language: 'en', is_original: true },
        { book_id: 9001, language: 'fr', is_original: false },
        { book_id: 9002, language: 'de', is_original: false },
      ]);

      // Missing ID and sibling ID reuse cache with zero extra Supabase queries
      expect(
        await resolveBookTranslationClusterEditions(client as never, 999999, {
          useGlobalCache: true,
        })
      ).toEqual([]);
      expect(
        await resolveBookTranslationClusterEditions(client as never, 9001, {
          useGlobalCache: true,
        })
      ).toEqual([
        { book_id: 1342, language: 'en', is_original: false },
        { book_id: 9001, language: 'fr', is_original: false },
      ]);
      expect(rangeMock).toHaveBeenCalledTimes(1);
      expect(selectMock).toHaveBeenCalledWith('work_id', { count: 'estimated', head: true });
      expect(fromMock).toHaveBeenCalledTimes(2);
    });

    it('falls back to 2-step indexed query when table overflows maxRows and when useGlobalCache is false', async () => {
      expect(MAX_IN_MEMORY_TRANSLATION_ROWS).toBe(50_000);
      const rangeMock = vi.fn().mockResolvedValue({
        data: [
          { work_id: 'Q1', book_id: 1, language: 'en', is_original: true },
          { work_id: 'Q2', book_id: 2, language: 'fr', is_original: false },
          { work_id: 'Q3', book_id: 3, language: 'de', is_original: false },
        ],
        error: null,
      });
      const inMock = vi.fn().mockResolvedValue({
        data: [{ book_id: 1342, language: 'en', is_original: true }],
        error: null,
      });
      const eqMock = vi.fn().mockResolvedValue({
        data: [{ work_id: 'Q100' }],
        error: null,
      });
      const fromMock = vi.fn().mockReturnValue({
        select: vi.fn((cols: string) => {
          if (cols === 'work_id') return { eq: eqMock };
          if (cols === 'book_id, language, is_original') return { in: inMock };
          return { range: rangeMock };
        }),
      });
      const client = { from: fromMock };

      // Overflowed index (3 > maxRows=2) triggers fallback without throwing
      const overflowRes = await resolveBookTranslationClusterEditions(client as never, 1342, {
        useGlobalCache: true,
        maxRows: 2,
      });
      expect(rangeMock).toHaveBeenCalledTimes(1);
      expect(eqMock).toHaveBeenCalledWith('book_id', 1342);
      expect(inMock).toHaveBeenCalledWith('work_id', ['Q100']);
      expect(overflowRes).toEqual([{ book_id: 1342, language: 'en', is_original: true }]);

      // Subsequent call stays on indexed fallback without re-scanning full table
      await resolveBookTranslationClusterEditions(client as never, 1342, {
        useGlobalCache: true,
        maxRows: 2,
      });
      expect(rangeMock).toHaveBeenCalledTimes(1);
      expect(eqMock).toHaveBeenCalledTimes(2);

      // useGlobalCache: false skips full-table range scan entirely
      clearBookTranslationIndexCache();
      rangeMock.mockClear();
      await resolveBookTranslationClusterEditions(client as never, 1342, {
        useGlobalCache: false,
      });
      expect(rangeMock).not.toHaveBeenCalled();
    });

    it('does not cache transient DB errors from the full-table load', async () => {
      const rangeMock = vi
        .fn()
        .mockResolvedValueOnce({ data: null, error: { message: 'Temporary outage' } })
        .mockResolvedValueOnce({
          data: [{ work_id: 'Q50', book_id: 50, language: 'en', is_original: true }],
          error: null,
        });
      const client = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({ range: rangeMock }),
        }),
      };

      await expect(
        resolveBookTranslationClusterEditions(client as never, 50, { useGlobalCache: true })
      ).rejects.toMatchObject({ statusCode: 503 });

      const recovered = await resolveBookTranslationClusterEditions(client as never, 50, {
        useGlobalCache: true,
      });
      expect(rangeMock).toHaveBeenCalledTimes(2);
      expect(recovered).toEqual([{ book_id: 50, language: 'en', is_original: true }]);
    });

    it('canonicalizes comma-separated ids in searchCacheKey so permutations share one L4 LRU entry', async () => {
      const sampleRows = [
        {
          id: 84,
          title: 'Frankenstein',
          authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          content_format: 'txt',
          download_count: 5000,
        },
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          content_format: 'txt',
          download_count: 10000,
        },
      ];
      const builder: Record<string, unknown> = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve: (val: unknown) => unknown) =>
          resolve({ data: sampleRows, count: 2, error: null })
        ),
      };
      const selectSpy = vi.fn().mockReturnValue(builder);
      const client = {
        from: vi.fn().mockReturnValue({ select: selectSpy }),
      };

      const provider = new SupabaseCatalogProvider(client as never);
      const first = await provider.searchBooks({ ids: '1342,84', page: 1, limit: 32, country: 'US' });
      const second = await provider.searchBooks({ ids: '84, 1342', page: 1, limit: 32, country: 'US' });
      const withQuotes = await provider.searchBooks({
        ids: '84, 1342',
        page: 1,
        limit: 32,
        includeQuotes: true,
        country: 'US',
      });
      expect(first.results.map((b) => b.id).sort((a, b) => a - b)).toEqual([84, 1342]);
      expect(second.results.map((b) => b.id).sort((a, b) => a - b)).toEqual([84, 1342]);
      expect(withQuotes.results.map((b) => b.id).sort((a, b) => a - b)).toEqual([84, 1342]);
      expect(selectSpy).toHaveBeenCalledTimes(2);
    });

    it('Batch D (F-11.2): runs a single GIN prefix-rescue query on page 1 when Pass 1 search returns zero rows', async () => {
      const textSearchCalls: Array<{ q: string; opts?: Record<string, unknown> }> = [];
      let attempt = 0;
      const rescuedRow = {
        id: 2554,
        title: 'Crime and Punishment',
        authors: [{ name: 'Dostoevsky, Fyodor', birth_year: 1821, death_year: 1881 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        content_format: 'txt',
        download_count: 25000,
      };
      const builder: Record<string, unknown> = {
        eq: vi.fn().mockReturnThis(),
        neq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        textSearch: vi.fn((_col: string, q: string, opts?: Record<string, unknown>) => {
          textSearchCalls.push({ q, opts });
          return builder;
        }),
        or: vi.fn().mockReturnThis(),
        overlaps: vi.fn().mockReturnThis(),
        gte: vi.fn().mockReturnThis(),
        lte: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockReturnThis(),
        then: vi.fn((resolve: (val: unknown) => unknown) => {
          attempt += 1;
          return resolve(
            attempt === 1
              ? { data: [], count: 0, error: null }
              : { data: [rescuedRow], count: 1, error: null }
          );
        }),
      };
      const client = {
        from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue(builder) }),
      };

      const provider = new SupabaseCatalogProvider(client as never);
      const result = await provider.searchBooks({
        search: 'Dostoev',
        page: 1,
        limit: 24,
        country: 'US',
      });

      expect(attempt).toBe(2);
      expect(textSearchCalls[0]).toEqual({
        q: 'Dostoev',
        opts: { type: 'websearch', config: 'english' },
      });
      expect(textSearchCalls[1]).toEqual({
        q: 'dostoev:*',
        opts: { config: 'english' },
      });
      expect(result.results.map((b) => b.id)).toEqual([2554]);
    });
  });
});

