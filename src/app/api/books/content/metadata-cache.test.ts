import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  MAX_METADATA_CACHE_ENTRIES,
  clearBookMetadataCache,
  resolveBookMetadata,
  resolveBookMetadataStatus,
  setBookMetadataCache,
  getBookMetadataCache,
} from './metadata-cache';

describe('metadata-cache', () => {
  beforeEach(() => {
    clearBookMetadataCache();
    vi.restoreAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  });

  afterEach(() => {
    clearBookMetadataCache();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('stores and retrieves cached metadata correctly', () => {
    const mockBook = {
      id: 1234,
      title: 'Sample Book',
      authors: [{ name: 'Author, A.', birth_year: null, death_year: 1940 }],
    };
    setBookMetadataCache(1234, { book: mockBook, expiresAt: Date.now() + 10000 });

    const cached = getBookMetadataCache(1234);
    expect(cached?.book.title).toBe('Sample Book');

    clearBookMetadataCache();
    expect(getBookMetadataCache(1234)).toBeUndefined();
  });

  it('returns cached metadata if not expired without network fetch', async () => {
    const mockBook = {
      id: 999,
      title: 'Cached Title',
      authors: [],
    };
    setBookMetadataCache(999, { book: mockBook, expiresAt: Date.now() + 60000 });

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const result = await resolveBookMetadata(999);

    expect(result).toEqual(mockBook);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('resolves bundled FEATURED_HERO_BOOKS metadata without HTTP fetch when unconfigured, and returns null for unknown IDs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const featured = await resolveBookMetadata(1342);
    expect(featured?.id).toBe(1342);
    expect(featured?.title).toBe('Pride and Prejudice');
    expect(featured?.authors).toEqual([
      { name: 'Jane Austen', birth_year: 1775, death_year: 1817 },
    ]);
    expect(getBookMetadataCache(1342)?.book.title).toBe('Pride and Prejudice');

    const unknown = await resolveBookMetadata(888);
    expect(unknown).toBeNull();
    expect(getBookMetadataCache(888)).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('resolves metadata directly from Supabase when configured and present', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

    const mockSupabaseBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      copyright: false,
    };

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: mockSupabaseBook, error: null });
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
      const result = await resolveBookMetadata(1342);

      expect(result).toEqual(mockSupabaseBook);
      expect(mockFrom).toHaveBeenCalledWith('books');
      expect(mockSelect).toHaveBeenCalledWith('id, title, authors, translators, copyright, content_format');
      expect(mockEq).toHaveBeenCalledWith('id', 1342);
      expect(mockAbortSignal).toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();

      // Verify cached in memory
      const cached = getBookMetadataCache(1342);
      expect(cached?.book.title).toBe('Pride and Prejudice');
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });

  it('fails closed with unavailable status (no hero fallback caching) when Supabase query times out', async () => {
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
      const resolution = await resolveBookMetadataStatus(2600);
      expect(resolution).toEqual({ status: 'unavailable' });
      expect(getBookMetadataCache(2600)).toBeUndefined();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });

  it('fails closed with negative-cached not_found when Supabase record is missing (including featured IDs)', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

    const mockMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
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
      const heroResolution = await resolveBookMetadataStatus(84);
      expect(heroResolution).toEqual({ status: 'not_found' });
      expect(await resolveBookMetadataStatus(84)).toEqual({ status: 'not_found' });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(1);
      expect(getBookMetadataCache(84)).toBeUndefined();

      const missingResult = await resolveBookMetadata(555);
      expect(missingResult).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });

  it('preserves featured translators in unconfigured Mode-0 fallback and keeps country-scoped Vary', async () => {
    const { resolveBookAssetVaryHeader } = await import('./jurisdiction-gate');

    const kafka = await resolveBookMetadata(5200);
    expect(kafka?.translators).toEqual([
      { name: 'David Wyllie', birth_year: null, death_year: null },
    ]);
    expect(resolveBookAssetVaryHeader(kafka)).not.toBe('Accept-Encoding');

    const sunTzu = await resolveBookMetadata(132);
    expect(sunTzu?.translators).toEqual([
      { name: 'Lionel Giles', birth_year: 1875, death_year: 1958 },
    ]);
    expect(resolveBookAssetVaryHeader(sunTzu)).not.toBe('Accept-Encoding');
  });

  it('enriches missing lifespans on Supabase records from FEATURED_HERO_BOOKS', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: 1727,
        title: 'The Odyssey',
        authors: [{ name: 'Homer', birth_year: null, death_year: null }],
        translators: [],
        copyright: false,
      },
      error: null,
    });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });

    const supabaseClientModule = await import('@/lib/supabase/client');
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as any);

    try {
      const enriched = await resolveBookMetadata(1727);
      expect(enriched?.authors).toEqual([
        { name: 'Homer', birth_year: -800, death_year: -750 },
      ]);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });

  it('caps bookMetadataCache at MAX_METADATA_CACHE_ENTRIES and evicts expired entries on lookup', async () => {
    const expiresAt = Date.now() + 60_000;
    for (let id = 1; id <= MAX_METADATA_CACHE_ENTRIES + 2; id++) {
      setBookMetadataCache(id, {
        book: { id, title: `Volume ${id}`, authors: [] },
        expiresAt,
      });
    }
    expect(getBookMetadataCache(1)).toBeUndefined();
    expect(getBookMetadataCache(2)).toBeUndefined();
    expect(getBookMetadataCache(3)?.book.title).toBe('Volume 3');

    // Refreshing existing key preserves entry
    setBookMetadataCache(3, {
      book: { id: 3, title: 'Volume 3 Refreshed', authors: [] },
      expiresAt,
    });
    expect(getBookMetadataCache(3)?.book.title).toBe('Volume 3 Refreshed');

    // Expired entry is evicted on resolveBookMetadata and re-resolved cleanly
    setBookMetadataCache(1342, {
      book: { id: 1342, title: 'Stale Volume', authors: [] },
      expiresAt: Date.now() - 1000,
    });
    const resolved = await resolveBookMetadata(1342);
    expect(resolved?.title).toBe('Pride and Prejudice');

    setBookMetadataCache(7777, {
      book: { id: 7777, title: 'Stale Unknown', authors: [] },
      expiresAt: Date.now() - 1000,
    });
    const resolvedUnknown = await resolveBookMetadata(7777);
    expect(resolvedUnknown).toBeNull();
    expect(getBookMetadataCache(7777)).toBeUndefined();
  });

  it('anchors metadata LRU cache on globalThis to survive Next.js HMR reloads', () => {
    const globalState = globalThis as typeof globalThis & {
      __bookariumMetadataCache?: Map<number, unknown>;
    };

    setBookMetadataCache(4321, {
      book: { id: 4321, title: 'Global Persistent Title', authors: [] },
      expiresAt: Date.now() + 60_000,
    });

    expect(globalState.__bookariumMetadataCache?.has(4321)).toBe(true);
  });

  it('sanitizes malformed or null elements in Supabase authors and translators arrays cleanly', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: 2600,
        title: 'War and Peace',
        authors: [null, { name: null }, ['nested'], { name: 'Tolstoy, Leo', birth_year: 1828, death_year: 1910 }],
        translators: [undefined, 'Maude, Louise'],
        copyright: false,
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
      const sanitized = await resolveBookMetadata(2600);
      expect(sanitized?.authors).toEqual([
        { name: 'Tolstoy, Leo', birth_year: 1828, death_year: 1910 },
      ]);
      expect(sanitized?.translators).toEqual([
        { name: 'Maude, Louise', birth_year: null, death_year: null },
      ]);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });

  it('distinguishes confirmed not_found (negative-cached) from transient unavailable Supabase failures via resolveBookMetadataStatus', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';

    const mockMaybeSingle = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'DB error' } })
      .mockResolvedValueOnce({ data: null, error: null });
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
      expect(await resolveBookMetadataStatus(987654)).toEqual({ status: 'unavailable' });

      expect(await resolveBookMetadataStatus(987655)).toEqual({ status: 'not_found' });
      expect(await resolveBookMetadataStatus(987655)).toEqual({ status: 'not_found' });
      expect(mockMaybeSingle).toHaveBeenCalledTimes(2);

      // Concurrent cold misses coalesce to a single Supabase query
      mockMaybeSingle.mockResolvedValueOnce({
        data: {
          id: 987656,
          title: 'Coalesced Book',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          copyright: false,
          content_format: 'txt',
        },
        error: null,
      });
      const [first, second] = await Promise.all([
        resolveBookMetadataStatus(987656),
        resolveBookMetadataStatus(987656),
      ]);
      expect(first.status).toBe('found');
      expect(second).toEqual(first);
      expect(mockMaybeSingle).toHaveBeenCalledTimes(3);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
    }
  });
});
