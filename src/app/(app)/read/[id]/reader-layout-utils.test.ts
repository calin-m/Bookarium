import { describe, it, expect, vi, beforeEach } from 'vitest';
import { headers } from 'next/headers';
import {
  MAX_SERVER_METADATA_CACHE_ENTRIES,
  SERVER_METADATA_TTL_MS,
  serverMetadataCache,
  setServerMetadataCache,
  clearServerMetadataCache,
  isConfirmedMissingBook,
  clearConfirmedNotFoundCache,
  isClientSideNavigation,
  fetchBookData,
  checkBookCoverAvailable,
  buildReaderSeoMetadataPayload,
  buildHreflangAlternates,
  resolveVerifiedBookCollections,
  clearReaderTaxonomyLookupCache,
  MAX_SERP_DESCRIPTION_LENGTH,
  MAX_READER_BOOK_ID,
  parseStrictReaderBookId,
  resolveReaderRequestBook,
  resolveReaderLayoutContext,
} from './reader-layout-utils';
import { resolveBookMetadata } from '@/lib/book-metadata';
import { getSharedBookMetadataCache } from '@/lib/bounded-lru';
import type { CatalogBook } from '@/types/book.types';

vi.mock('next/headers', () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

describe('reader-layout-utils', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearServerMetadataCache();
    vi.mocked(headers).mockResolvedValue(new Headers());
  });

  describe('clearServerMetadataCache', () => {
    it('clears all cached items from serverMetadataCache and enforces LRU eviction at MAX_SERVER_METADATA_CACHE_ENTRIES', () => {
      for (let i = 1; i <= MAX_SERVER_METADATA_CACHE_ENTRIES + 2; i++) {
        setServerMetadataCache(i, { id: i, title: `Book ${i}` } as CatalogBook);
      }
      expect(serverMetadataCache.size).toBe(MAX_SERVER_METADATA_CACHE_ENTRIES);
      expect(serverMetadataCache.has(1)).toBe(false);
      expect(serverMetadataCache.has(2)).toBe(false);
      expect(serverMetadataCache.has(3)).toBe(true);

      // Updating an existing key refreshes its LRU position without growing size
      setServerMetadataCache(3, { id: 3, title: 'Book 3 Updated' } as CatalogBook);
      expect(serverMetadataCache.get(3)?.title).toBe('Book 3 Updated');

      clearServerMetadataCache();
      expect(serverMetadataCache.size).toBe(0);
    });
  });

  describe('isClientSideNavigation', () => {
    it('returns true when rsc header is 1', async () => {
      vi.mocked(headers).mockResolvedValue(new Headers({ rsc: '1' }));
      expect(await isClientSideNavigation()).toBe(true);
    });

    it('returns true when next-router-state-tree is present', async () => {
      vi.mocked(headers).mockResolvedValue(new Headers({ 'next-router-state-tree': '[]' }));
      expect(await isClientSideNavigation()).toBe(true);
    });

    it('returns true when next-router-prefetch is present', async () => {
      vi.mocked(headers).mockResolvedValue(new Headers({ 'next-router-prefetch': '1' }));
      expect(await isClientSideNavigation()).toBe(true);
    });

    it('returns true when accept header includes text/x-component', async () => {
      vi.mocked(headers).mockResolvedValue(new Headers({ accept: 'text/x-component' }));
      expect(await isClientSideNavigation()).toBe(true);
    });

    it('returns false for standard SSR page loads', async () => {
      vi.mocked(headers).mockResolvedValue(new Headers({ accept: 'text/html' }));
      expect(await isClientSideNavigation()).toBe(false);
    });

    it('returns false when headers() throws', async () => {
      vi.mocked(headers).mockRejectedValue(new Error('Outside request context'));
      expect(await isClientSideNavigation()).toBe(false);
    });
  });

  describe('fetchBookData', () => {
    it('returns null for non-numeric or falsy book IDs', async () => {
      expect(await fetchBookData(0)).toBeNull();
      expect(await fetchBookData(NaN)).toBeNull();
    });

    it('returns cached book immediately if present in serverMetadataCache', async () => {
      const mockBook = { id: 42, title: 'Cached Hitchhiker' } as CatalogBook;
      serverMetadataCache.set(42, mockBook);
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const result = await fetchBookData(42);
      expect(result).toBe(mockBook);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('resolves bundled featured book and populates serverMetadataCache without HTTP requests when Supabase is unconfigured', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      try {
        const result = await fetchBookData(84);
        expect(result?.id).toBe(84);
        expect(result?.title).toBe('Frankenstein');
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(serverMetadataCache.get(84)).toEqual(result);
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        fetchSpy.mockRestore();
      }
    });

    it('resolves book directly from Supabase catalog when configured', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const mockDbRow = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Classic Literature'],
        bookshelves: ['Best Books Ever'],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: { 'text/html': 'https://gutenberg.org/1342.html' },
        download_count: 50000,
      };

      const mockMaybeSingle = vi.fn().mockResolvedValue({ data: mockDbRow, error: null });
      const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });

      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: mockFrom,
      } as any);

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      try {
        const result = await fetchBookData(1342);
        expect(result).not.toBeNull();
        expect(result?.title).toBe('Pride and Prejudice');
        expect(mockFrom).toHaveBeenCalledWith('books');
        expect(mockEq).toHaveBeenCalledWith('id', 1342);
        expect(mockAbortSignal).toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();

        // Verify cached in memory
        expect(serverMetadataCache.get(1342)?.title).toBe('Pride and Prejudice');
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
      }
    });

    it('degrades gracefully to bundled FEATURED_HERO_BOOKS when Supabase query times out or fails', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const mockAbortSignal = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockRejectedValue(new Error('TimeoutError: The operation was aborted due to timeout')),
      });
      const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });

      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: mockFrom,
      } as any);

      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      try {
        const result = await fetchBookData(2600);
        expect(result).not.toBeNull();
        expect(result?.title).toBe('War and Peace');
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(serverMetadataCache.get(2600)?.title).toBe('War and Peace');
        expect(isConfirmedMissingBook(2600)).toBe(false);
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
      }
    });

    it('records confirmed missing IDs only when configured Supabase cleanly returns not-found (not on timeouts or unconfigured env)', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      // 1. Unconfigured Supabase returns null without marking confirmed-missing
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      expect(await fetchBookData(888888)).toBeNull();
      expect(isConfirmedMissingBook(888888)).toBe(false);

      // 2. Configured Supabase returning { data: null, error: null } marks confirmed missing
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const mockSuccessMissing = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      });
      const mockErrorLookup = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'Transient read error' } }),
      });

      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi
        .spyOn(supabaseClientModule, 'createClient')
        .mockReturnValueOnce({
          from: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ abortSignal: mockSuccessMissing }) }),
          }),
        } as any)
        .mockReturnValueOnce({
          from: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ abortSignal: mockErrorLookup }) }),
          }),
        } as any);

      try {
        const result = await fetchBookData(999999);
        expect(result).toBeNull();
        expect(isConfirmedMissingBook(999999)).toBe(true);

        clearConfirmedNotFoundCache();
        expect(isConfirmedMissingBook(999999)).toBe(false);

        const erroredResult = await fetchBookData(55555);
        expect(erroredResult).toBeNull();
        expect(isConfirmedMissingBook(55555)).toBe(false);
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
      }
    });
  });

  describe('buildReaderSeoMetadataPayload', () => {
    it('normalizes tags, lifespan contributors, formats, featured opening hooks, and Gutenberg URL without duplicates', () => {
      const meta = resolveBookMetadata({
        id: 2600,
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 2600,
              title: 'War and Peace',
              authors: [
                { name: 'Tolstoy, Leo, graf', birth_year: 1828, death_year: 1910 },
                { name: 'Coauthor, Second', birth_year: 1830, death_year: 1900 },
              ],
              translators: [
                { name: 'Maude, Louise', birth_year: 1855, death_year: 1939 },
                { name: 'Maude, Aylmer', birth_year: 1858, death_year: 1938 },
              ],
              subjects: [
                'Historical fiction',
                'War stories',
                'Russia -- History -- Fiction',
              ],
              bookshelves: [
                'Best Books Ever Listings',
                'Category: Historical Fiction',
              ],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {
                'application/epub+zip': 'https://www.gutenberg.org/ebooks/2600.epub3.images',
                'text/html; charset=utf-8': 'https://www.gutenberg.org/files/2600/2600-h/2600-h.htm',
                'text/plain; charset=utf-8': 'https://www.gutenberg.org/files/2600/2600-0.txt',
              },
              download_count: 12000,
            },
          ],
        },
      });

      const seo = buildReaderSeoMetadataPayload(meta, 2600, {
        'application/epub+zip': 'https://www.gutenberg.org/ebooks/2600.epub3.images',
        'text/html; charset=utf-8': 'https://www.gutenberg.org/files/2600/2600-h/2600-h.htm',
        'text/plain; charset=utf-8': 'https://www.gutenberg.org/files/2600/2600-0.txt',
      });

      expect(seo.authorNames).toEqual(['Leo Tolstoy', 'Second Coauthor']);
      expect(seo.authorsMeta).toEqual([
        { name: 'Leo Tolstoy', birthDate: '1828', deathDate: '1910' },
        { name: 'Second Coauthor', birthDate: '1830', deathDate: '1900' },
      ]);
      expect(seo.translatorsMeta).toEqual([
        { name: 'Louise Maude', birthDate: '1855', deathDate: '1939' },
        { name: 'Aylmer Maude', birthDate: '1858', deathDate: '1938' },
      ]);
      expect(seo.availableFormats).toEqual([
        'application/epub+zip',
        'text/html',
        'text/plain',
      ]);
      expect(seo.translatorNames).toEqual(['Louise Maude', 'Aylmer Maude']);
      expect(seo.genres).toContain('Historical Fiction');
      expect(seo.genres).toContain('War Stories');
      expect(seo.genres).toContain('Historical');
      expect(seo.genres).not.toContain('Best Books Ever Listings');
      expect(seo.description.length).toBeLessThanOrEqual(MAX_SERP_DESCRIPTION_LENGTH);
      expect(seo.description).toContain('War and Peace');
      expect(seo.description).toContain('free online');
      expect(seo.ogDescription).toContain('Genoa and Lucca');
      expect(seo.ogDescription).toContain('War and Peace');
      expect(seo.ogDescription).toContain('free online');
      expect(seo.ogDescription).toContain('translated by Louise Maude, Aylmer Maude');
      expect(seo.ogDescription).toContain('Historical Fiction');
      expect(seo.openingHook).toContain('Genoa and Lucca');
      expect(seo.isUsRestricted).toBe(false);
      expect(seo.openGraphLocale).toBe('en_US');
      expect(seo.primaryGenreHub?.slug).toBe('historical-fiction');
      expect(seo.keywords).toContain('War and Peace');
      expect(seo.keywords).toContain('Read Online');
      expect(seo.keywords).toContain('Historical Fiction');
      expect(seo.keywords).toContain('Public Domain Books');
      expect(seo.gutenbergUrl).toBe('https://www.gutenberg.org/ebooks/2600');
    });

    it('extracts DB quote0 opening excerpts, handles non-English languages, epub fallbacks, and flags US copyright restriction', () => {
      const restrictedFrenchBook: CatalogBook = {
        id: 88801,
        title: 'Les Misérables',
        authors: [{ name: 'Hugo, Victor', birth_year: 1802, death_year: 1885 }],
        translators: [],
        subjects: ['Historical fiction'],
        bookshelves: [],
        languages: ['fr'],
        copyright: true,
        media_type: 'Text',
        formats: {},
        download_count: 1500,
        quotes: [
          {
            chapterLabel: 'Livre I',
            openingLine: 'En 1815, M. Charles-François-Bienvenu Myriel était évêque de Digne.',
            quoteExcerpt: 'Aimer ou avoir aimé, cela suffit.',
          },
        ],
      };
      const meta = resolveBookMetadata({
        id: 88801,
        booksData: { count: 1, next: null, previous: null, results: [restrictedFrenchBook] },
      });
      const seo = buildReaderSeoMetadataPayload(meta, 88801, undefined, restrictedFrenchBook);

      expect(seo.openingHook).toContain('1815');
      expect(seo.description.length).toBeLessThanOrEqual(MAX_SERP_DESCRIPTION_LENGTH);
      expect(seo.description).toContain('free online');
      expect(seo.ogDescription).toContain('(French)');
      expect(seo.openGraphLocale).toBe('fr_FR');
      expect(seo.isUsRestricted).toBe(true);

      const epubBook: CatalogBook = {
        id: 88802,
        title: 'Illustrated Odyssey',
        authors: [{ name: 'Homer', birth_year: -800, death_year: -750 }],
        translators: [],
        subjects: ['Epic poetry'],
        bookshelves: ['Poetry'],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        content_format: 'epub',
        formats: {},
        download_count: 2500,
      };
      const epubMeta = resolveBookMetadata({
        id: 88802,
        booksData: { count: 1, next: null, previous: null, results: [epubBook] },
      });
      const epubSeo = buildReaderSeoMetadataPayload(epubMeta, 88802, undefined, epubBook);
      expect(epubSeo.description).toContain('free online, EPUB & HTML');
    });

    it('falls back safely when subjects, bookshelves, formats, and authentic authors are absent', () => {
      const meta = resolveBookMetadata({ id: 999999 });
      const seo = buildReaderSeoMetadataPayload(meta, 999999);

      expect(seo.authorNames).toEqual([]);
      expect(seo.authorsMeta).toEqual([]);
      expect(seo.translatorNames).toEqual([]);
      expect(seo.translatorsMeta).toEqual([]);
      expect(seo.availableFormats).toEqual([]);
      expect(seo.genres).toEqual(['Classics']);
      expect(seo.description).toContain('Gutenberg Volume #999999');
      expect(seo.keywords).toContain('Classics');
      expect(seo.gutenbergUrl).toBe('https://www.gutenberg.org/ebooks/999999');
    });
  });

  it('anchors serverMetadataCache and confirmedNotFoundIds on globalThis', () => {
    setServerMetadataCache(1342, { id: 1342, title: 'Pride and Prejudice' } as CatalogBook);
    const g = globalThis as typeof globalThis & {
      __bookariumServerMetadataCache?: Map<number, CatalogBook>;
      __bookariumConfirmedNotFoundIds?: Map<number, number>;
    };
    expect(g.__bookariumServerMetadataCache).toBe(serverMetadataCache);
    expect(g.__bookariumConfirmedNotFoundIds).toBeInstanceOf(Map);
    clearServerMetadataCache();
    expect(g.__bookariumServerMetadataCache?.size).toBe(0);
    clearConfirmedNotFoundCache();
    expect(g.__bookariumConfirmedNotFoundIds?.size).toBe(0);

    // Covers application/x-mobipocket-ebook extraction and confirmedNotFoundIds cleanup
    const customMeta = resolveBookMetadata({ id: 77 });
    const customSeo = buildReaderSeoMetadataPayload(customMeta, 77, {
      'application/x-mobipocket-ebook': 'https://example.com/book.mobi',
      'text/plain; charset=utf-8': 'https://example.com/book.txt',
    });
    expect(customSeo.availableFormats).toEqual(['application/x-mobipocket-ebook', 'text/plain']);
  });

  describe('checkBookCoverAvailable', () => {
    it('returns false when R2 is unconfigured and maps HEAD probe statuses safely', async () => {
      vi.unstubAllEnvs();
      expect(await checkBookCoverAvailable(1342)).toBe(false);
      expect(await checkBookCoverAvailable(0)).toBe(false);

      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }))
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockRejectedValueOnce(new Error('R2 timeout'));

      expect(await checkBookCoverAvailable(1342)).toBe(true);
      expect(await checkBookCoverAvailable(99999)).toBe(false);
      expect(await checkBookCoverAvailable(1234)).toBe(false);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      vi.unstubAllEnvs();
    });
  });

  describe('parseStrictReaderBookId & React.cache SSR resolvers', () => {
    it('accepts strictly positive integer IDs up to MAX_READER_BOOK_ID and rejects malformed inputs', () => {
      expect(parseStrictReaderBookId('1342')).toBe(1342);
      expect(parseStrictReaderBookId('  2701  ')).toBe(2701);
      expect(parseStrictReaderBookId('0')).toBeNull();
      expect(parseStrictReaderBookId('-42')).toBeNull();
      expect(parseStrictReaderBookId('1342abc')).toBeNull();
      expect(parseStrictReaderBookId(String(MAX_READER_BOOK_ID + 1))).toBeNull();
    });

    it('resolves request book and layout metadata bundle with cached metadata on full document loads', async () => {
      const sampleBook: CatalogBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Courtship', 'England'],
        bookshelves: ['Best Books Ever Listings'],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: { 'text/plain; charset=utf-8': 'https://cdn.example/1342.txt' },
        download_count: 45000,
      };
      setServerMetadataCache(1342, sampleBook);

      const reqCtx = await resolveReaderRequestBook(1342);
      expect(reqCtx.isClientTransition).toBe(false);
      expect(reqCtx.bookData?.id).toBe(1342);

      const layoutCtx = await resolveReaderLayoutContext(1342);
      expect(layoutCtx.meta.title).toBe('Pride and Prejudice');
      expect(layoutCtx.seo.authorNames).toEqual(['Jane Austen']);
      expect(layoutCtx.hasVerifiedCover).toBe(false);
    });

    it('filters sentinel quote0 entries via filterValidBookPassages inside fetchBookData', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const mockAbortSignal = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            id: 55512,
            title: 'Sentinel Test Volume',
            authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            download_count: 10,
            quote0: {
              chapterLabel: 'Catalog Note',
              openingLine: 'Placeholder',
              quoteExcerpt: 'Placeholder excerpt',
              commentary: 'Bibliographic sentinel record: unextracted',
            },
          },
          error: null,
        }),
      });
      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ abortSignal: mockAbortSignal }),
          }),
        }),
      } as never);

      try {
        const fetched = await fetchBookData(55512);
        expect(fetched?.title).toBe('Sentinel Test Volume');
        expect(fetched?.quotes).toBeUndefined();
      } finally {
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
        clearServerMetadataCache();
      }
    });

    it('expires cached server metadata entries after SERVER_METADATA_TTL_MS and isolates per-request isConfirmedMissing', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-09T12:00:00.000Z'));

      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const staleBook: CatalogBook = {
        id: 1342,
        title: 'Cached Title',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };
      setServerMetadataCache(1342, staleBook);

      const mockMaybeSingle = vi.fn().mockResolvedValue({
        data: {
          id: 1342,
          title: 'Refreshed After TTL',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 200,
        },
        error: null,
      });
      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              abortSignal: vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle }),
            }),
          }),
        }),
      } as never);

      try {
        // Fresh within 24h TTL hits LRU without Supabase call
        const cachedHit = await fetchBookData(1342);
        expect(cachedHit?.title).toBe('Cached Title');
        expect(mockMaybeSingle).not.toHaveBeenCalled();

        // Advance past SERVER_METADATA_TTL_MS to trigger re-fetch
        vi.advanceTimersByTime(SERVER_METADATA_TTL_MS + 1);
        const refreshed = await fetchBookData(1342);
        expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
        expect(refreshed?.title).toBe('Refreshed After TTL');

        // Confirm missing book sets per-request isConfirmedMissing without polluting client transitions
        mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
        const missingCtx = await resolveReaderLayoutContext(999111);
        expect(missingCtx.bookData).toBeNull();
        expect(missingCtx.isConfirmedMissing).toBe(true);
      } finally {
        vi.useRealTimers();
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
        clearServerMetadataCache();
      }
    });

    it('bounds serverMetadataCache on overflow and prevents expired isolate entries from triggering Supabase fetches during client transitions', async () => {
      vi.useFakeTimers();
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

      const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              abortSignal: vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle }),
            }),
          }),
        }),
      } as never);

      try {
        clearServerMetadataCache();
        for (let i = 1; i <= MAX_SERVER_METADATA_CACHE_ENTRIES + 5; i++) {
          setServerMetadataCache(i, {
            id: i,
            title: `Volume ${i}`,
            authors: [{ name: 'Author, Test', birth_year: 1800, death_year: 1870 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 10,
          });
        }
        expect(serverMetadataCache.size).toBe(MAX_SERVER_METADATA_CACHE_ENTRIES);
        expect(serverMetadataCache.has(1)).toBe(false);

        const targetId = MAX_SERVER_METADATA_CACHE_ENTRIES + 5;
        vi.mocked(headers).mockResolvedValue(new Headers({ 'next-router-state-tree': '1' }));

        // Fresh isolate entry resolves without touching Supabase
        const freshCtx = await resolveReaderRequestBook(targetId);
        expect(freshCtx.isClientTransition).toBe(true);
        expect(freshCtx.bookData?.id).toBe(targetId);
        expect(mockMaybeSingle).not.toHaveBeenCalled();

        // Advance past SERVER_METADATA_TTL_MS -> resolveReaderRequestBook skips live DB query on client transition
        vi.advanceTimersByTime(SERVER_METADATA_TTL_MS + 1);
        const expiredCtx = await resolveReaderRequestBook(targetId);
        expect(expiredCtx.isClientTransition).toBe(true);
        expect(expiredCtx.bookData).toBeNull();
        expect(mockMaybeSingle).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
        vi.mocked(headers).mockResolvedValue(new Headers());
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
        clientSpy.mockRestore();
        clearServerMetadataCache();
      }
    });
  });

  describe('buildHreflangAlternates & resolveVerifiedBookCollections', () => {
    it('deduplicates BCP-47 hreflang entries, sets x-default, and suppresses single-language or noindex books', () => {
      expect(
        buildHreflangAlternates(
          1342,
          ['en'],
          [{ bookId: 1342, title: 'Pride and Prejudice', languageCode: 'en', isOriginal: true, isCurrent: true }],
          false
        )
      ).toBeUndefined();

      expect(
        buildHreflangAlternates(
          1342,
          ['en'],
          [
            { bookId: 1342, title: 'Pride and Prejudice', languageCode: 'en', isOriginal: true, isCurrent: true },
            { bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr', isOriginal: false, isCurrent: false },
          ],
          true
        )
      ).toBeUndefined();

      const langs = buildHreflangAlternates(
        1342,
        ['en'],
        [
          { bookId: 1342, title: 'Pride and Prejudice', languageCode: 'EN', isOriginal: true, isCurrent: true },
          { bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr', isOriginal: false, isCurrent: false },
          { bookId: 99999, title: 'Duplicate FR', languageCode: 'FR', isOriginal: false, isCurrent: false },
        ],
        false
      );
      expect(langs).toEqual({
        en: 'https://bookarium.vercel.app/read/1342',
        fr: 'https://bookarium.vercel.app/read/43647',
        'x-default': 'https://bookarium.vercel.app/read/1342',
      });
    });

    it('matches book bookshelves strictly against verified collection taxonomies', () => {
      const matched = resolveVerifiedBookCollections(
        ['Best Books Ever Listings', 'Unverified Shelf'],
        [
          {
            slug: 'best-books-ever-listings',
            raw_value: 'Best Books Ever Listings',
            label: 'Best Books Ever Listings',
          },
        ]
      );
      expect(matched).toEqual([
        { slug: 'best-books-ever-listings', label: 'Best Books Ever Listings' },
      ]);
    });

    it('warms shared content metadata cache inside setServerMetadataCache and keeps translation queries flat at top level', async () => {
      setServerMetadataCache(777, {
        id: 777,
        title: 'Shared Cache Volume',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        media_type: 'Text',
        formats: {},
        download_count: 1,
        copyright: false,
        content_format: 'epub',
      } as CatalogBook);
      expect(getSharedBookMetadataCache().peek(777)).toMatchObject({
        book: { id: 777, title: 'Shared Cache Volume' },
        contentFormat: 'epub',
      });

      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';
      clearServerMetadataCache();

      const supabaseClientModule = await import('@/lib/supabase/client');
      const supabaseProviderModule = await import('@/lib/catalog/supabase-provider');
      const fromMock = vi.fn((table: string) => {
        if (table === 'books') {
          return {
            select: () => ({
              eq: () => ({
                abortSignal: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 778,
                      title: 'Flat Cache Book',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                      subjects: [],
                      bookshelves: [],
                      languages: ['en'],
                      copyright: false,
                      content_format: 'txt',
                      download_count: 100,
                    },
                    error: null,
                  }),
                }),
              }),
              in: vi.fn().mockRejectedValue(new Error('Should not query books for empty cluster')),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });
      const clientSpy = vi
        .spyOn(supabaseClientModule, 'createClient')
        .mockReturnValue({ from: fromMock } as unknown as ReturnType<
          typeof supabaseClientModule.createClient
        >);
      const translationSpy = vi
        .spyOn(supabaseProviderModule, 'resolveBookTranslationClusterEditions')
        .mockResolvedValue([]);

      try {
        const fetched = await fetchBookData(778);
        expect(fetched?.id).toBe(778);
        expect(translationSpy).toHaveBeenCalledTimes(1);
        expect(getSharedBookMetadataCache().peek(778)?.book.title).toBe('Flat Cache Book');
      } finally {
        clientSpy.mockRestore();
        translationSpy.mockRestore();
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      }
    });

    it('filters copyright/none/restricted FRBR editions, sorts surviving translations deterministically, and prunes expiry cache entries', async () => {
      // Trigger serverMetadataExpiresAt pruning above MAX_SERVER_METADATA_CACHE_ENTRIES
      for (let i = 1; i <= MAX_SERVER_METADATA_CACHE_ENTRIES + 5; i++) {
        setServerMetadataCache(i, { id: i, title: `Volume ${i}` } as CatalogBook);
      }
      expect(serverMetadataCache.size).toBe(MAX_SERVER_METADATA_CACHE_ENTRIES);

      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';
      clearServerMetadataCache();

      const supabaseClientModule = await import('@/lib/supabase/client');
      const supabaseProviderModule = await import('@/lib/catalog/supabase-provider');
      const fromMock = vi.fn((table: string) => {
        if (table === 'books') {
          return {
            select: () => ({
              eq: () => ({
                abortSignal: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 901,
                      title: 'Original Edition',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                      subjects: [],
                      bookshelves: [],
                      languages: ['fr'],
                      copyright: false,
                      content_format: 'txt',
                      download_count: 100,
                    },
                    error: null,
                  }),
                }),
              }),
              in: () => ({
                abortSignal: async () => ({
                  data: [
                    {
                      id: 901,
                      title: 'Current FR Edition',
                      download_count: 100,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                    },
                    {
                      id: 902,
                      title: 'Copyrighted Edition',
                      download_count: 9999,
                      copyright: true,
                      content_format: 'txt',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                    },
                    {
                      id: 903,
                      title: 'No Content Format',
                      download_count: 5000,
                      copyright: false,
                      content_format: 'none',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                    },
                    {
                      id: 904,
                      title: 'English Translation High',
                      download_count: 800,
                      copyright: false,
                      content_format: 'epub',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                    },
                    {
                      id: 905,
                      title: 'German Original Edition',
                      download_count: 50,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
                      translators: [],
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const clientSpy = vi
        .spyOn(supabaseClientModule, 'createClient')
        .mockReturnValue({ from: fromMock } as unknown as ReturnType<
          typeof supabaseClientModule.createClient
        >);
      const translationSpy = vi
        .spyOn(supabaseProviderModule, 'resolveBookTranslationClusterEditions')
        .mockResolvedValue([
          { book_id: 901, language: 'fr', is_original: false },
          { book_id: 902, language: 'es', is_original: false },
          { book_id: 903, language: 'it', is_original: false },
          { book_id: 904, language: 'en', is_original: false },
          { book_id: 905, language: 'de', is_original: true },
        ] as never);

      try {
        const ctx = await resolveReaderLayoutContext(901);
        expect(ctx.translations.map((t) => t.bookId)).toEqual([901, 905, 904]);
      } finally {
        clientSpy.mockRestore();
        translationSpy.mockRestore();
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      }
    });

    it('falls back x-default to englishUrl, primaryLang, or selfUrl when no original edition exists', () => {
      const withEnglish = buildHreflangAlternates(
        200,
        ['fr'],
        [
          { bookId: 200, title: 'FR', languageCode: 'fr', isOriginal: false, isCurrent: true },
          { bookId: 201, title: 'EN', languageCode: 'en', isOriginal: false, isCurrent: false },
        ],
        false
      );
      expect(withEnglish?.['x-default']).toBe('https://bookarium.vercel.app/read/201');

      const withPrimaryLang = buildHreflangAlternates(
        300,
        ['fr'],
        [
          { bookId: 300, title: 'FR', languageCode: 'fr', isOriginal: false, isCurrent: true },
          { bookId: 301, title: 'DE', languageCode: 'de', isOriginal: false, isCurrent: false },
        ],
        false
      );
      expect(withPrimaryLang?.['x-default']).toBe('https://bookarium.vercel.app/read/300');

      const withSelfFallback = buildHreflangAlternates(
        400,
        ['es'],
        [
          { bookId: 401, title: 'FR', languageCode: 'fr', isOriginal: false, isCurrent: false },
          { bookId: 402, title: 'DE', languageCode: 'de', isOriginal: false, isCurrent: false },
        ],
        false
      );
      expect(withSelfFallback?.['x-default']).toBe('https://bookarium.vercel.app/read/400');
    });

    it('memoizes verified author and collection taxonomy lookups and clears them via clearReaderTaxonomyLookupCache', async () => {
      clearReaderTaxonomyLookupCache();
      clearServerMetadataCache();

      const seoHubData = await import('@/lib/catalog/seo-hub-data');
      const taxSpy = vi
        .spyOn(seoHubData, 'fetchCatalogTaxonomiesByKind')
        .mockImplementation(async (kind) => {
          if (kind === 'author') {
            return [
              {
                kind: 'author',
                slug: 'jane-austen',
                raw_value: 'Austen, Jane',
                label: 'Jane Austen',
                book_count: 10,
                us_book_count: 10,
                birth_year: 1775,
                death_year: 1817,
              },
            ];
          }
          if (kind === 'reading_list') {
            return [
              {
                kind: 'reading_list',
                slug: 'classic-fiction',
                raw_value: 'Classic Fiction',
                label: 'Classic Fiction',
                book_count: 100,
                us_book_count: 100,
                birth_year: null,
                death_year: null,
              },
            ];
          }
          return [];
        });

      try {
        const sampleBook: CatalogBook = {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: ['Courtship'],
          bookshelves: ['Classic Fiction'],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 45000,
        };
        setServerMetadataCache(1342, sampleBook);

        const first = await resolveReaderLayoutContext(1342);
        expect(first.collectionLinks).toEqual([
          { slug: 'classic-fiction', label: 'Classic Fiction' },
        ]);
        expect(taxSpy).toHaveBeenCalledTimes(3);

        const second = await resolveReaderLayoutContext(1342);
        expect(second.collectionLinks).toEqual([
          { slug: 'classic-fiction', label: 'Classic Fiction' },
        ]);
        // Hits memoized isolate cache without re-fetching taxonomies
        expect(taxSpy).toHaveBeenCalledTimes(3);

        clearReaderTaxonomyLookupCache();
        setServerMetadataCache(1343, { ...sampleBook, id: 1343 });
        await resolveReaderLayoutContext(1343);
        expect(taxSpy).toHaveBeenCalledTimes(6);
      } finally {
        clearReaderTaxonomyLookupCache();
        taxSpy.mockRestore();
      }
    });

    it('hits exact 0-hit quote0 mapping, headR2CoverExists probe, translation downloadCount sorting, and empty/error translation queries', async () => {
      const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response(null, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }));

      const supabaseClientModule = await import('@/lib/supabase/client');
      const supabaseProviderModule = await import('@/lib/catalog/supabase-provider');
      const fromMock = vi.fn((table: string) => {
        if (table === 'books') {
          return {
            select: () => ({
              eq: () => ({
                abortSignal: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 950,
                      title: 'Quote0 & Cover Book',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                      subjects: [],
                      bookshelves: [],
                      languages: ['en'],
                      copyright: false,
                      content_format: 'txt',
                      download_count: 100,
                      quote0: {
                        chapterLabel: 'Chapter I',
                        openingLine: 'It is a truth universally acknowledged.',
                        quoteExcerpt: 'A single man in possession of a good fortune.',
                      },
                    },
                    error: null,
                  }),
                }),
              }),
              in: () => ({
                abortSignal: async () => ({
                  data: [
                    {
                      id: 950,
                      title: 'Main EN',
                      download_count: 100,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                    {
                      id: 951,
                      title: 'Popular FR',
                      download_count: 500,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                    {
                      id: 952,
                      title: 'Less Popular DE',
                      download_count: 200,
                      copyright: false,
                      content_format: 'txt',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      });

      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: fromMock,
      } as never);
      const translationSpy = vi
        .spyOn(supabaseProviderModule, 'resolveBookTranslationClusterEditions')
        .mockResolvedValue([
          { book_id: 950, language: 'en', is_original: false },
          { book_id: 951, language: 'fr', is_original: false },
          { book_id: 952, language: 'de', is_original: false },
        ] as never);

      try {
        clearServerMetadataCache();
        const ctx = await resolveReaderLayoutContext(950);
        expect(ctx.hasVerifiedCover).toBe(true);
        expect(ctx.bookData?.quotes).toHaveLength(1);
        // L299: non-current, non-original editions sorted by downloadCount DESC
        expect(ctx.translations.map((t) => t.bookId)).toEqual([950, 951, 952]);

        // L221: books query error caught cleanly -> translations []
        clearServerMetadataCache();
        fromMock.mockImplementation(
          (() => ({
            select: () => ({
              eq: () => ({
                abortSignal: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: 953,
                      title: 'Err Trans Book',
                      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                      translators: [],
                      subjects: [],
                      bookshelves: [],
                      languages: ['en'],
                      copyright: false,
                      content_format: 'txt',
                      download_count: 10,
                    },
                    error: null,
                  }),
                }),
              }),
              in: () => ({ abortSignal: async () => ({ data: null, error: { message: 'boom' } }) }),
            }),
          })) as never
        );
        const errCtx = await resolveReaderLayoutContext(953);
        expect(errCtx.translations).toEqual([]);
      } finally {
        clearServerMetadataCache();
        clientSpy.mockRestore();
        translationSpy.mockRestore();
        fetchSpy.mockRestore();
        vi.unstubAllEnvs();
        process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      }
    });
  });
});

