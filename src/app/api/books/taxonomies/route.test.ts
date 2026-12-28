import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { catalogTaxonomiesRateLimiter } from '@/lib/rate-limiter';

describe('GET /api/books/taxonomies', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    (globalThis as { __bookariumTaxonomiesCache?: Map<string, unknown> }).__bookariumTaxonomiesCache?.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting', async () => {
    const rateSpy = vi.spyOn(catalogTaxonomiesRateLimiter, 'check');
    const botRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'user-agent': 'Bytespider' },
      })
    );
    expect(botRes.status).toBe(403);
    expect(botRes.headers.get('cache-control')).toBe('private, no-store, max-age=0');
    expect(rateSpy).not.toHaveBeenCalled();
  });

  it('rejects unexpected query params and invalid taxonomy kinds with 400 no-store', async () => {
    const badParamReq = new NextRequest('https://bookarium.example/api/books/taxonomies?foo=bar', {
      headers: { 'x-forwarded-for': '198.51.100.11' },
    });
    const badParamRes = await GET(badParamReq);
    expect(badParamRes.status).toBe(400);
    expect(badParamRes.headers.get('cache-control')).toContain('no-store');
    expect(badParamRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');

    const badKindReq = new NextRequest('https://bookarium.example/api/books/taxonomies?kind=invalid', {
      headers: { 'x-forwarded-for': '198.51.100.12' },
    });
    const badKindRes = await GET(badKindReq);
    expect(badKindRes.status).toBe(400);
    expect(badKindRes.headers.get('cache-control')).toContain('no-store');
  });

  it('enforces catalogTaxonomiesRateLimiter with 429 fail-closed headers', async () => {
    vi.spyOn(catalogTaxonomiesRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 60,
      remaining: 0,
      resetMs: 30000,
    });

    const req = new NextRequest('https://bookarium.example/api/books/taxonomies', {
      headers: { 'x-forwarded-for': '198.51.100.13' },
    });
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('returns curated Mode-0 fallback taxonomies with no-store headers when Supabase is unconfigured', async () => {
    const req = new NextRequest('https://bookarium.example/api/books/taxonomies?kind=reading_list', {
      headers: { 'x-forwarded-for': '198.51.100.14' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');

    const body = await res.json();
    expect(body.source).toBe('cache');
    expect(body.readingLists.length).toBeGreaterThan(0);
    expect(body.categories).toEqual([]);
    expect(body.authors).toEqual([]);
  });

  it('serves live Supabase rows with 24h Edge cache headers, falls back to no-store when empty, and returns 503 no-store on errors', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const sampleRows = [
      {
        kind: 'category',
        slug: 'literature',
        raw_value: 'Category: Literature',
        label: 'Literature',
        book_count: 1500,
        us_book_count: 1480,
      },
      {
        kind: 'reading_list',
        slug: 'best-books-ever-listings',
        raw_value: 'Best Books Ever Listings',
        label: 'Best Books Ever Listings',
        book_count: 350,
        us_book_count: 340,
      },
      {
        kind: 'author',
        slug: 'jane-austen',
        raw_value: 'Austen, Jane',
        label: 'Jane Austen',
        book_count: 12,
        us_book_count: 12,
        birth_year: 1775,
        death_year: 1817,
      },
    ];

    const supabaseClientModule = await import('@/lib/supabase/client');
    const mockAbortSignal = vi
      .fn()
      .mockResolvedValueOnce({ data: sampleRows, error: null })
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'DB unavailable' } });

    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                abortSignal: mockAbortSignal,
              }),
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const liveRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.15' },
      })
    );
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get('cache-control')).toContain('s-maxage=86400');
    expect(liveRes.headers.get('vary')).toBe('Accept-Encoding');
    expect(liveRes.headers.get('vercel-cache-tag')).toBe('catalog');
    const liveBody = await liveRes.json();
    expect(liveBody.source).toBe('supabase');
    expect(liveBody.categories).toHaveLength(1);
    expect(liveBody.readingLists).toHaveLength(1);
    expect(liveBody.authors).toHaveLength(1);

    (globalThis as { __bookariumTaxonomiesCache?: Map<string, unknown> }).__bookariumTaxonomiesCache?.clear();
    const emptyRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.16' },
      })
    );
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers.get('cache-control')).toBe('no-store, max-age=0');
    const emptyBody = await emptyRes.json();
    expect(emptyBody.source).toBe('cache');

    const errorRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.17' },
      })
    );
    expect(errorRes.status).toBe(503);
    expect(errorRes.headers.get('cache-control')).toContain('no-store');
    expect(
      (globalThis as { __bookariumTaxonomiesCache?: Map<string, unknown> }).__bookariumTaxonomiesCache?.size ?? 0
    ).toBe(0);
  });

  it('serves repeated live requests from L4 cache and coalesces concurrent cold misses into one query', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const sampleRows = [
      {
        kind: 'author',
        slug: 'jane-austen',
        raw_value: 'Austen, Jane',
        label: 'Jane Austen',
        book_count: 12,
        us_book_count: 12,
      },
    ];

    let resolveQuery: ((val: { data: typeof sampleRows; error: null }) => void) | null = null;
    const mockAbortSignal = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve;
        })
    );

    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          order: vi.fn().mockReturnValue({
            order: vi.fn().mockReturnValue({
              limit: vi.fn().mockReturnValue({
                abortSignal: mockAbortSignal,
              }),
            }),
          }),
        }),
      }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const req1 = GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.20' },
      })
    );
    const req2 = GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.21' },
      })
    );

    resolveQuery!({ data: sampleRows, error: null });
    const [res1, res2] = await Promise.all([req1, req2]);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(mockAbortSignal).toHaveBeenCalledTimes(1);

    // Third request within TTL hits the L4 BoundedLruCache without calling Supabase again
    const res3 = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies', {
        headers: { 'x-forwarded-for': '198.51.100.22' },
      })
    );
    expect(res3.status).toBe(200);
    expect(res3.headers.get('cache-control')).toContain('s-maxage=86400');
    expect(mockAbortSignal).toHaveBeenCalledTimes(1);
  });

  it('serves on-demand single-row ?author_slug= full-corpus stats with strict validation and dedicated L4 cache', async () => {
    const cacheGlobal = globalThis as { __bookariumAuthorStatsCache?: Map<string, unknown> };
    cacheGlobal.__bookariumAuthorStatsCache?.clear();

    // Rejects invalid author_slug and combining kind + author_slug
    const badSlugRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=BAD_SLUG!', {
        headers: { 'x-forwarded-for': '198.51.100.30' },
      })
    );
    expect(badSlugRes.status).toBe(400);

    const combinedRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?kind=author&author_slug=jane-austen', {
        headers: { 'x-forwarded-for': '198.51.100.31' },
      })
    );
    expect(combinedRes.status).toBe(400);

    // Mode 0 unconfigured fallback
    const fallbackRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=jane-austen', {
        headers: { 'x-forwarded-for': '198.51.100.32' },
      })
    );
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(await fallbackRes.json()).toEqual({ slug: 'jane-austen', stats: null, source: 'cache' });

    // Live PK lookup with 24h Edge caching and L4 reuse
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const fullStats = {
      version: 1,
      totalVolumes: 12,
      totalReads: 125000,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
      topSubjects: [{ label: 'Fiction', count: 12 }],
      topBookshelves: [{ label: 'Classics', count: 10 }],
      formats: { txt: 10, epub: 2 },
      languages: { en: 12 },
      authorship: { solo: 11, coAuthored: 1, translated: 0 },
      clearance: { us: 12, life70: 11, life80: 10, life100: 9 },
    };

    const maybeSingleMock = vi.fn().mockResolvedValue({
      data: { slug: 'jane-austen', stats: fullStats },
      error: null,
    });
    const eqSlugMock = vi.fn().mockReturnValue({
      abortSignal: vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock }),
    });
    const eqKindMock = vi.fn().mockReturnValue({ eq: eqSlugMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqKindMock });

    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({ select: selectMock }),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const liveRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=jane-austen', {
        headers: { 'x-forwarded-for': '198.51.100.33' },
      })
    );
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get('cache-control')).toContain('s-maxage=86400');
    expect(selectMock).toHaveBeenCalledWith('slug, stats');
    expect(eqKindMock).toHaveBeenCalledWith('kind', 'author');
    expect(eqSlugMock).toHaveBeenCalledWith('slug', 'jane-austen');
    expect(await liveRes.json()).toEqual({
      slug: 'jane-austen',
      stats: fullStats,
      source: 'supabase',
    });

    // Cached repeat skips DB
    const cachedRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=jane-austen', {
        headers: { 'x-forwarded-for': '198.51.100.34' },
      })
    );
    expect(cachedRes.status).toBe(200);
    expect(maybeSingleMock).toHaveBeenCalledTimes(1);

    // Live error fails closed with 503 no-store
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    const errRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=mark-twain', {
        headers: { 'x-forwarded-for': '198.51.100.35' },
      })
    );
    expect(errRes.status).toBe(503);
    expect(errRes.headers.get('cache-control')).toContain('no-store');

    // Existing author row with stats: null gets shorter s-maxage=300 (never blocks weekly rollup refresh)
    maybeSingleMock.mockResolvedValueOnce({ data: { slug: 'pending-author', stats: null }, error: null });
    const pendingRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=pending-author', {
        headers: { 'x-forwarded-for': '198.51.100.36' },
      })
    );
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.headers.get('cache-control')).toContain('s-maxage=300');
    // Cached hit preserves s-maxage=300
    const pendingCachedRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=pending-author', {
        headers: { 'x-forwarded-for': '198.51.100.37' },
      })
    );
    expect(pendingCachedRes.status).toBe(200);
    expect(pendingCachedRes.headers.get('cache-control')).toContain('s-maxage=300');

    // Missing author row (data: null) keeps s-maxage=86400 to shield bogus-slug probes
    maybeSingleMock.mockResolvedValueOnce({ data: null, error: null });
    const missingRes = await GET(
      new NextRequest('https://bookarium.example/api/books/taxonomies?author_slug=missing-author', {
        headers: { 'x-forwarded-for': '198.51.100.38' },
      })
    );
    expect(missingRes.status).toBe(200);
    expect(missingRes.headers.get('cache-control')).toContain('s-maxage=86400');
  });
});
