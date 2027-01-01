import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchSsrHomeCatalogData,
  fetchGenreHubBooks,
  fetchLanguageHubBooks,
  fetchCatalogTaxonomiesByKind,
  resolveCollectionTaxonomyBySlug,
  resolveAuthorTaxonomyBySlug,
  fetchCollectionHubBooks,
  fetchAuthorHubBooks,
  fetchEraHubBooks,
  fetchPopularBooks,
  fetchRelatedBooksForReader,
  resolveSsrRequestCountry,
  clearSsrTaxonomyCache,
} from './seo-hub-data';
import { ERA_HUBS } from '@/lib/seo-hubs';

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(),
}));

describe('seo-hub-data SSR discovery gateways', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    clearSsrTaxonomyCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    clearSsrTaxonomyCache();
  });

  it('resolves request country defensively via headers/cookies and falls back to US outside request scope', async () => {
    const nextHeaders = await import('next/headers');
    vi.mocked(nextHeaders.headers).mockResolvedValueOnce(
      new Headers({ 'x-vercel-ip-country': 'FR' }) as unknown as Awaited<
        ReturnType<typeof nextHeaders.headers>
      >
    );
    vi.mocked(nextHeaders.cookies).mockResolvedValueOnce({
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as Awaited<ReturnType<typeof nextHeaders.cookies>>);

    expect(await resolveSsrRequestCountry()).toBe('FR');

    vi.mocked(nextHeaders.headers).mockRejectedValueOnce(new Error('No request scope'));
    expect(await resolveSsrRequestCountry()).toBe('US');
  });

  it('returns null on homepage SSR fetch when Supabase is unconfigured and hydrates index-aligned rows when configured', async () => {
    expect(await fetchSsrHomeCatalogData('US')).toBeNull();

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const sampleRow = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Love stories'],
      bookshelves: ['Best Books Ever Listings'],
      languages: ['en'],
      copyright: false,
      download_count: 50000,
      content_format: 'txt',
    };

    const mockAbortSignal = vi
      .fn()
      .mockResolvedValue({ data: [sampleRow], count: 45498, error: null });
    const mockLimit = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockOrder = vi.fn().mockReturnValue({ limit: mockLimit });
    const mockLte = vi.fn().mockReturnValue({ order: mockOrder });
    const mockNeq = vi.fn().mockReturnValue({ lte: mockLte, order: mockOrder });
    const mockEq = vi.fn().mockReturnValue({ neq: mockNeq });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({ select: mockSelect }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const homeUs = await fetchSsrHomeCatalogData('US');
    expect(homeUs?.results).toHaveLength(1);
    expect(homeUs?.count).toBe(45498);
    expect(homeUs?.jurisdictionRule).toBe('US_PUBLIC_DOMAIN');
    expect(homeUs?.latencyMs).toBeGreaterThanOrEqual(1);
    expect(mockSelect).toHaveBeenCalledWith(expect.any(String), { count: 'estimated' });
    expect(mockOrder).toHaveBeenCalledWith('id', { ascending: false });

    const homeFr = await fetchSsrHomeCatalogData('FR');
    expect(homeFr?.results).toHaveLength(1);
    expect(homeFr?.count).toBe(45498);
    expect(homeFr?.jurisdictionRule).toBe('LIFE_70');
    expect(homeFr?.latencyMs).toBeGreaterThanOrEqual(1);
    expect(mockLte).toHaveBeenCalledWith('max_author_death_year', expect.any(Number));
  });

  it('fetches genre, language, and related reader books with curated fallbacks and strict allowlists', async () => {
    expect(await fetchGenreHubBooks('invalid-slug', 'US')).toEqual([]);
    expect(await fetchLanguageHubBooks('zz', 'US')).toEqual([]);

    const gothicFallback = await fetchGenreHubBooks('gothic', 'US');
    expect(gothicFallback.length).toBeGreaterThan(0);
    expect(gothicFallback.some((b) => b.id === 84)).toBe(true);

    const englishFallback = await fetchLanguageHubBooks('en', 'US');
    expect(englishFallback.length).toBeGreaterThan(0);

    const relatedTo84 = await fetchRelatedBooksForReader(84, 'gothic', 'US');
    expect(relatedTo84.some((r) => r.id === 84)).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const genreRow = {
      id: 345,
      title: 'Dracula',
      authors: [{ name: 'Stoker, Bram', birth_year: 1847, death_year: 1912 }],
      translators: [],
      subjects: ['Gothic fiction'],
      bookshelves: ['Gothic Fiction'],
      languages: ['en'],
      copyright: false,
      download_count: 25000,
      content_format: 'txt',
    };

    const mockOrder = vi.fn().mockReturnValue({
      limit: vi.fn().mockReturnValue({
        abortSignal: vi.fn().mockResolvedValue({ data: [genreRow], error: null }),
      }),
    });
    const mockTextSearch = vi.fn().mockReturnValue({ order: mockOrder });
    const mockOverlaps = vi.fn().mockReturnValue({ order: mockOrder });
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            neq: vi.fn().mockReturnValue({
              textSearch: mockTextSearch,
              overlaps: mockOverlaps,
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const dbGenreBooks = await fetchGenreHubBooks('gothic', 'US');
    expect(dbGenreBooks[0]?.id).toBe(345);
    expect(mockOrder).toHaveBeenCalledWith('download_count', { ascending: false });

    const dbLangBooks = await fetchLanguageHubBooks('en', 'US');
    expect(dbLangBooks[0]?.id).toBe(345);
  });

  it('supports bounded genre pagination, taxonomies, collections, authors, eras, popular, and SSR translation caches', async () => {
    expect(await fetchGenreHubBooks('gothic', 'US', 0)).toEqual([]);
    expect(await fetchGenreHubBooks('gothic', 'US', 6)).toEqual([]);

    const mode0Categories = await fetchCatalogTaxonomiesByKind('category');
    expect(mode0Categories.length).toBeGreaterThan(0);
    expect(await resolveCollectionTaxonomyBySlug('best-books-ever-listings')).not.toBeNull();
    expect(await resolveAuthorTaxonomyBySlug('jane-austen')).not.toBeNull();
    expect(await fetchPopularBooks('US', 1)).not.toEqual([]);
    expect(await fetchCollectionHubBooks('Gothic Science Fiction & Horror', 'US', 1)).not.toEqual([]);
    expect(await fetchAuthorHubBooks('jane-austen', 'Jane Austen', 'US')).not.toEqual([]);
    expect(await fetchEraHubBooks(ERA_HUBS[0].slug, 'US')).toBeDefined();

    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const draculaRow = {
      id: 345,
      title: 'Dracula',
      authors: [{ name: 'Stoker, Bram', birth_year: 1847, death_year: 1912 }],
      translators: [],
      subjects: ['Gothic fiction'],
      bookshelves: ['Gothic Fiction'],
      languages: ['en'],
      copyright: false,
      download_count: 25000,
      content_format: 'txt',
    };
    const unrelatedRow = {
      ...draculaRow,
      id: 999999,
      title: 'Unrelated Volume',
      authors: [{ name: 'Someone Else', birth_year: 1840, death_year: 1900 }],
    };

    const mockAbortSignal = vi.fn().mockResolvedValue({ data: [draculaRow, unrelatedRow], error: null });
    const mockRange = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockLimit = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockOrder = vi.fn().mockReturnValue({ limit: mockLimit, range: mockRange });
    const mockGte = vi.fn().mockReturnValue({ order: mockOrder });
    const mockLte = vi.fn().mockReturnValue({ gte: mockGte, order: mockOrder });
    const mockOverlaps = vi.fn().mockReturnValue({ lte: mockLte, order: mockOrder });
    const mockTextSearch = vi.fn().mockReturnValue({ lte: mockLte, order: mockOrder });
    const mockNeq = vi.fn().mockReturnValue({
      textSearch: mockTextSearch,
      overlaps: mockOverlaps,
      lte: mockLte,
      order: mockOrder,
    });
    const mockEq = vi.fn().mockReturnValue({
      neq: mockNeq,
      order: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({ limit: mockLimit }),
      }),
    });

    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: mockEq }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const page2Genre = await fetchGenreHubBooks('gothic', 'US', 2);
    expect(page2Genre.length).toBeGreaterThanOrEqual(1);
    expect(mockRange).toHaveBeenCalledWith(24, 47);

    const collectionBooks = await fetchCollectionHubBooks('Gothic Fiction', 'US', 1);
    expect(collectionBooks.length).toBeGreaterThanOrEqual(1);
    expect(mockOverlaps).toHaveBeenCalledWith('bookshelves', ['Gothic Fiction']);

    const authorBooks = await fetchAuthorHubBooks('bram-stoker', 'Bram Stoker', 'US');
    expect(authorBooks.map((b) => b.id)).toEqual([345]);

    const eraBooks = await fetchEraHubBooks(ERA_HUBS[0].slug, 'US');
    expect(eraBooks.length).toBeGreaterThanOrEqual(1);

    const popularBooks = await fetchPopularBooks('US', 1);
    expect(popularBooks.length).toBeGreaterThanOrEqual(1);
  });

  it('handles Mode-0 page>1 guards, invalid slugs/rows, taxonomy DB responses, and partial author lifespans cleanly', async () => {
    // 1. Mode-0 invalid slugs, out-of-bounds pages, and page > 1 boundaries
    expect(await fetchGenreHubBooks('gothic', 'US', 2)).toEqual([]);
    expect(await fetchCollectionHubBooks('', 'US', 1)).toEqual([]);
    expect(await fetchCollectionHubBooks('Gothic Fiction', 'US', 2)).toEqual([]);
    expect(await fetchCollectionHubBooks('Gothic Fiction', 'US', 99)).toEqual([]);
    expect(await fetchPopularBooks('US', 0)).toEqual([]);
    expect(await fetchPopularBooks('US', 2)).toEqual([]);
    expect(await resolveCollectionTaxonomyBySlug('')).toBeNull();
    expect(await resolveCollectionTaxonomyBySlug('  ')).toBeNull();
    expect(await resolveAuthorTaxonomyBySlug('')).toBeNull();
    expect(await resolveAuthorTaxonomyBySlug('   ')).toBeNull();
    expect(await fetchAuthorHubBooks('   ', '   ', 'US')).toEqual([]);
    expect(await fetchEraHubBooks('nonexistent-era', 'US')).toEqual([]);

    // 2. Mode-0 category resolution (non-reading-list entry)
    const curatedCategories = await fetchCatalogTaxonomiesByKind('category');
    expect(curatedCategories.length).toBeGreaterThan(0);
    expect(await resolveCollectionTaxonomyBySlug(curatedCategories[0].slug)).toEqual(
      curatedCategories[0]
    );
    expect(await resolveCollectionTaxonomyBySlug('nonexistent-collection-slug')).toBeNull();

    // 3. Configured Supabase rows: test DB taxonomy hydration, malformed/copyrighted row skipping, and error fallbacks
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const taxonomyRows = [
      {
        kind: 'category',
        slug: 'history',
        raw_value: 'Category: History',
        label: 'History',
        book_count: 120,
        us_book_count: 118,
        birth_year: null,
        death_year: null,
        updated_at: '2026-12-13T00:00:00Z',
      },
    ];
    const copyrightedOrEmptyRow = {
      id: 9991,
      title: 'Copyrighted',
      authors: [{ name: 'Modern', birth_year: 1950, death_year: null }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: true,
      download_count: 100,
      content_format: 'txt',
    };
    const noneFormatRow = {
      ...copyrightedOrEmptyRow,
      id: 9992,
      copyright: false,
      content_format: 'none',
    };

    const supabaseClientModule = await import('@/lib/supabase/client');
    const mockAbortTax = vi.fn().mockResolvedValue({ data: taxonomyRows, error: null });
    const mockTaxOrder2 = vi
      .fn()
      .mockReturnValue({ limit: vi.fn().mockReturnValue({ abortSignal: mockAbortTax }) });
    const mockTaxOrder1 = vi.fn().mockReturnValue({ order: mockTaxOrder2 });

    const mockAbortBooks = vi
      .fn()
      .mockResolvedValue({ data: [null, copyrightedOrEmptyRow, noneFormatRow], error: null });
    const mockLimitBooks = vi.fn().mockReturnValue({ abortSignal: mockAbortBooks });
    const mockOrderBooks = vi.fn().mockReturnValue({ limit: mockLimitBooks });
    const mockNeqBooks = vi.fn().mockReturnValue({ order: mockOrderBooks });
    const mockEqBooks = vi.fn().mockReturnValue({ neq: mockNeqBooks });

    vi.spyOn(supabaseClientModule, 'createClient').mockImplementation(
      () =>
        ({
          from: vi.fn((table: string) =>
            table === 'catalog_taxonomies'
              ? { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ order: mockTaxOrder1 }) }) }
              : { select: vi.fn().mockReturnValue({ eq: mockEqBooks }) }
          ),
        }) as unknown as ReturnType<typeof supabaseClientModule.createClient>
    );

    const dbCategories = await fetchCatalogTaxonomiesByKind('category');
    expect(dbCategories).toEqual(taxonomyRows);
    expect(await fetchSsrHomeCatalogData('US')).toBeNull();

    // 4. Error responses across Supabase hub queries fall back gracefully without throwing
    const errorAbort = vi.fn().mockResolvedValue({ data: null, error: { message: 'DB timeout' } });
    const errorRange = vi.fn().mockReturnValue({ abortSignal: errorAbort });
    const errorLimit = vi.fn().mockReturnValue({ abortSignal: errorAbort });
    const errorOrder = vi.fn().mockReturnValue({ limit: errorLimit, range: errorRange });
    const errorGte = vi.fn().mockReturnValue({ order: errorOrder });
    const errorLte = vi.fn().mockReturnValue({ gte: errorGte, order: errorOrder });
    const errorOverlaps = vi.fn().mockReturnValue({ lte: errorLte, order: errorOrder });
    const errorTextSearch = vi.fn().mockReturnValue({ lte: errorLte, order: errorOrder });
    const errorNeq = vi.fn().mockReturnValue({
      textSearch: errorTextSearch,
      overlaps: errorOverlaps,
      lte: errorLte,
      order: errorOrder,
    });
    vi.spyOn(supabaseClientModule, 'createClient').mockImplementation(
      () =>
        ({
          from: vi.fn((table: string) =>
            table === 'catalog_taxonomies'
              ? {
                  select: vi.fn().mockReturnValue({
                    eq: vi.fn().mockReturnValue({
                      order: vi.fn().mockReturnValue({
                        order: vi.fn().mockReturnValue({
                          limit: errorLimit,
                        }),
                      }),
                    }),
                  }),
                }
              : { select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ neq: errorNeq }) }) }
          ),
        }) as unknown as ReturnType<typeof supabaseClientModule.createClient>
    );

    expect(await fetchSsrHomeCatalogData('US')).toBeNull();
    expect(await fetchGenreHubBooks('gothic', 'US', 2)).toEqual([]);
    expect((await fetchGenreHubBooks('gothic', 'US', 1)).length).toBeGreaterThan(0);
    expect((await fetchLanguageHubBooks('en', 'US')).length).toBeGreaterThan(0);
    expect((await fetchCatalogTaxonomiesByKind('reading_list')).length).toBeGreaterThan(0);
    expect(await fetchCatalogTaxonomiesByKind('genre')).toEqual([]);
    expect(await fetchCatalogTaxonomiesByKind('language')).toEqual([]);
    expect(await fetchCatalogTaxonomiesByKind('era')).toEqual([]);
    expect(await fetchCollectionHubBooks('Gothic Fiction', 'US', 2)).toEqual([]);
    expect((await fetchAuthorHubBooks('jane-austen', 'Jane Austen', 'US')).length).toBeGreaterThan(0);
    expect((await fetchEraHubBooks(ERA_HUBS[0].slug, 'US'))).toBeDefined();
    expect(await fetchPopularBooks('US', 2)).toEqual([]);
    expect((await fetchPopularBooks('US', 1)).length).toBeGreaterThan(0);
  });

  it('routes non-English language hubs and collection hubs through query_books_by_facet with PGRST202 fallback while keeping English on direct table scans', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');
    const supabaseClientModule = await import('@/lib/supabase/client');
    const rpcAbort = vi.fn().mockResolvedValue({
      data: [
        {
          id: 1342,
          title: 'Collection Match',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: ['Punch'],
          languages: ['en'],
          copyright: false,
          download_count: 500,
          content_format: 'txt',
          total_count: null,
        },
      ],
      error: null,
    });
    const rpcSpy = vi.fn().mockReturnValue({ abortSignal: rpcAbort });

    const tableAbort = vi.fn().mockResolvedValue({
      data: [
        {
          id: 11,
          title: 'Alice in Wonderland',
          authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 1000,
          content_format: 'txt',
        },
      ],
      error: null,
    });
    const fromSpy = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          neq: vi.fn().mockReturnValue({
            overlaps: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({ abortSignal: tableAbort }),
              }),
            }),
          }),
        }),
      }),
    });

    vi.spyOn(supabaseClientModule, 'createClient').mockImplementation(
      () =>
        ({ rpc: rpcSpy, from: fromSpy }) as unknown as ReturnType<
          typeof supabaseClientModule.createClient
        >
    );

    const collectionBooks = await fetchCollectionHubBooks('Punch', 'US', 1);
    expect(rpcSpy).toHaveBeenCalledWith(
      'query_books_by_facet',
      expect.objectContaining({
        p_bookshelves: ['Punch'],
        p_languages: null,
        p_offset: 0,
        p_include_total: false,
      })
    );
    expect(collectionBooks.map((b) => b.id)).toEqual([1342]);

    const frBooks = await fetchLanguageHubBooks('fr', 'US');
    expect(rpcSpy).toHaveBeenCalledWith(
      'query_books_by_facet',
      expect.objectContaining({
        p_languages: ['fr'],
        p_bookshelves: null,
        p_include_total: false,
      })
    );
    expect(frBooks.map((b) => b.id)).toEqual([1342]);

    rpcSpy.mockClear();
    const enBooks = await fetchLanguageHubBooks('en', 'US');
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(fromSpy).toHaveBeenCalledWith('books');
    expect(enBooks.map((b) => b.id)).toEqual([11]);

    // PGRST202 falls back transparently to direct table scan
    rpcSpy.mockReturnValueOnce({
      abortSignal: vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'PGRST202', message: 'Function missing' },
      }),
    });
    const fallbackBooks = await fetchLanguageHubBooks('de', 'US');
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(fallbackBooks.map((b) => b.id)).toEqual([11]);
  });

  it('coalesces and memoizes taxonomy lookups in isolate LRU and re-throws transient timeouts only during static export workers', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const supabaseClientModule = await import('@/lib/supabase/client');
    const abortSignalMock = vi.fn().mockResolvedValue({
      data: [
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
      ],
      error: null,
    });
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              order: vi.fn().mockReturnValue({
                limit: vi.fn().mockReturnValue({ abortSignal: abortSignalMock }),
              }),
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const [a, b] = await Promise.all([
      fetchCatalogTaxonomiesByKind('author'),
      fetchCatalogTaxonomiesByKind('author'),
    ]);
    const c = await fetchCatalogTaxonomiesByKind('author');
    expect(a).toHaveLength(1);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(abortSignalMock).toHaveBeenCalledTimes(1);

    // Build export worker re-throws transient AbortError/57014 instead of swallowing into fallback
    clearSsrTaxonomyCache();
    vi.stubEnv('NEXT_IS_EXPORT_WORKER', 'true');
    const timeoutErr = Object.assign(new Error('canceling statement due to statement timeout 57014'), {
      name: 'AbortError',
    });
    abortSignalMock.mockRejectedValueOnce(timeoutErr);
    await expect(fetchCatalogTaxonomiesByKind('author')).rejects.toThrow(/57014/);

    // Runtime SSR still falls back gracefully to curated constants
    vi.stubEnv('NEXT_IS_EXPORT_WORKER', '');
    abortSignalMock.mockRejectedValueOnce(timeoutErr);
    const runtimeFallback = await fetchCatalogTaxonomiesByKind('author');
    expect(runtimeFallback.length).toBeGreaterThan(0);
  });

  it('handles non-PGRST202 RPC errors and empty/degraded Supabase page > 1 responses gracefully', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const supabaseClientModule = await import('@/lib/supabase/client');
    const rpcMock = vi.fn().mockReturnValue({
      abortSignal: vi.fn().mockResolvedValue({
        data: null,
        error: { code: '57014', message: 'statement timeout' },
      }),
    });
    const emptyAbort = vi.fn().mockResolvedValue({ data: [], error: null });
    const tableMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          neq: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              range: vi.fn().mockReturnValue({ abortSignal: emptyAbort }),
              limit: vi.fn().mockReturnValue({ abortSignal: emptyAbort }),
            }),
            lte: vi.fn().mockReturnValue({
              gte: vi.fn().mockReturnValue({
                order: vi.fn().mockReturnValue({
                  limit: vi.fn().mockReturnValue({ abortSignal: emptyAbort }),
                }),
              }),
            }),
          }),
        }),
      }),
    });
    vi.spyOn(supabaseClientModule, 'createClient').mockImplementation(
      () =>
        ({ rpc: rpcMock, from: tableMock }) as unknown as ReturnType<
          typeof supabaseClientModule.createClient
        >
    );

    // Non-PGRST202 error on collection/language hubs falls back to curated books (empty for non-curated 'fr' / page 2)
    expect(await fetchCollectionHubBooks('Nonexistent Collection', 'US', 2)).toEqual([]);
    expect(await fetchLanguageHubBooks('fr', 'US')).toEqual([]);
    expect(rpcMock).toHaveBeenCalled();

    // Empty Supabase rows for popular page 2 return [] cleanly
    expect(await fetchPopularBooks('US', 2)).toEqual([]);

    // Empty era query falls back to curated matches using birth/death/missing lifespan heuristics
    const eraResult = await fetchEraHubBooks(ERA_HUBS[0].slug, 'US');
    expect(Array.isArray(eraResult)).toBe(true);
  });
});
