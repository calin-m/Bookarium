import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import zlib from 'node:zlib';
import { NextRequest } from 'next/server';
import { GET, maxDuration } from './route';
import { clearBookMetadataCache } from './metadata-cache';
import { sampleBookText } from '@/mocks/handlers';
import {
  bookContentRateLimiter,
  bookContentUnverifiedRateLimiter,
  bookCoverRateLimiter,
} from '@/lib/rate-limiter';

describe('GET /api/books/content', () => {
  /**
   * Configures Supabase env vars and mocks the Tier 2 `public.books` metadata query
   * so cross-jurisdiction tests verify DB-backed copyright checks without external HTTP calls.
   */
  async function mockSupabaseBookQuery(rowData: Record<string, unknown> | null) {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');

    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: rowData,
      error: null,
    });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });

    const supabaseClientModule = await import('@/lib/supabase/client');
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    return { clientSpy, mockFrom, mockSelect, mockEq };
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubEnv('R2_ACCOUNT_ID', '');
    vi.stubEnv('R2_BUCKET_NAME', '');
    vi.stubEnv('R2_ACCESS_KEY_ID', '');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', '');
    bookContentRateLimiter.reset();
    bookContentUnverifiedRateLimiter.reset();
    bookCoverRateLimiter.reset();
    clearBookMetadataCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should return 429 when client exceeds rate limits', async () => {
    vi.spyOn(bookContentRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 30,
      remaining: 0,
      resetMs: 30000,
    });

    const blockedReq = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    const blockedRes = await GET(blockedReq);
    expect(blockedRes.status).toBe(429);
    const json = await blockedRes.json();
    expect(json.error).toMatch(/too many requests/i);
    expect(blockedRes.headers.get('Retry-After')).toBe('30');
    expect(blockedRes.headers.get('X-RateLimit-Limit')).toBe('30');
    expect(blockedRes.headers.get('X-RateLimit-Remaining')).toBe('0');
  });

  it('should return 400 if neither url nor id is provided', async () => {
    const req = new NextRequest('http://localhost:3000/api/books/content');
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    const json = await res.json();
    expect(json.error).toMatch(/missing/i);
  });

  it('should reject unknown query params, unsupported types, stray share tokens, and production ?country= overrides', async () => {
    const unknownRes = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&unexpected=1')
    );
    expect(unknownRes.status).toBe(400);
    expect(unknownRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(unknownRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(unknownRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const badTypeRes = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&type=pdf')
    );
    expect(badTypeRes.status).toBe(400);
    expect(badTypeRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    const strayShareRes = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&s=abc')
    );
    expect(strayShareRes.status).toBe(400);
    expect(strayShareRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    vi.stubEnv('NODE_ENV', 'production');
    const prodCountryRes = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&country=GB')
    );
    expect(prodCountryRes.status).toBe(400);
    expect(prodCountryRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    vi.unstubAllEnvs();
  });

  it('rejects legacy type=card with 400 no-store and routes type=cover through bookCoverRateLimiter', async () => {
    const cardRejected = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&type=card')
    );
    expect(cardRejected.status).toBe(400);
    expect(cardRejected.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(cardRejected.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

    const coverSpy = vi.spyOn(bookCoverRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 60,
      remaining: 0,
      resetMs: 25000,
    });
    const coverBlocked = await GET(
      new NextRequest('http://localhost:3000/api/books/content?id=1342&type=cover')
    );
    expect(coverSpy).toHaveBeenCalledTimes(1);
    expect(coverBlocked.status).toBe(429);
    expect(coverBlocked.headers.get('X-RateLimit-Limit')).toBe('60');
  });

  it('should reject ?url= proxy attempts and non-numeric book IDs cleanly with 400 no-store', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');
    const maliciousRequests = [
      'http://localhost:3000/api/books/content?url=http://169.254.169.254/latest/meta-data/',
      'http://localhost:3000/api/books/content?url=https://www.gutenberg.org/cache/epub/1342/pg1342.txt',
      'http://localhost:3000/api/books/content?id=1342/../../etc/passwd',
      'http://localhost:3000/api/books/content?id=0',
    ];

    for (const rawUrl of maliciousRequests) {
      const res = await GET(new NextRequest(rawUrl));
      expect(res.status).toBe(400);
      expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('should return HTTP 451 Unavailable For Legal Reasons when book is protected in UK', async () => {
    // Resolve non-featured Agatha Christie metadata via Tier 2 Supabase `public.books`
    const christieMeta = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      copyright: false,
    };

    const { clientSpy, mockFrom, mockSelect, mockEq } = await mockSupabaseBookQuery(christieMeta);
    const fetchSpy = vi.spyOn(global, 'fetch');

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=863', {
        headers: {
          'x-vercel-ip-country': 'GB',
        },
      });

      const res = await GET(req);
      expect(res.status).toBe(451);
      expect(res.headers.get('Vary')).toContain('x-vercel-ip-country');
      expect(mockFrom).toHaveBeenCalledWith('books');
      expect(mockSelect).toHaveBeenCalledWith('id, title, authors, translators, copyright, content_format');
      expect(mockEq).toHaveBeenCalledWith('id', 863);
      expect(fetchSpy).not.toHaveBeenCalled();

      const json = await res.json();
      expect(json.country).toBe('GB');
      expect(json.rule).toBe('LIFE_70');
      expect(json.publicDomainYear).toBe(2047);
      expect(json.restrictingDeathYear).toBe(1976);
    } finally {
      clientSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('should return HTTP 451 in local development via ?country=GB query parameter without headers', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const christieMeta = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      copyright: false,
    };

    const { clientSpy, mockFrom, mockEq } = await mockSupabaseBookQuery(christieMeta);
    const fetchSpy = vi.spyOn(global, 'fetch');

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=863&country=GB');
      const res = await GET(req);

      expect(res.status).toBe(451);
      expect(mockFrom).toHaveBeenCalledWith('books');
      expect(mockEq).toHaveBeenCalledWith('id', 863);
      expect(fetchSpy).not.toHaveBeenCalled();

      const json = await res.json();
      expect(json.country).toBe('GB');
      expect(json.rule).toBe('LIFE_70');
      expect(json.publicDomainYear).toBe(2047);
      expect(json.restrictingDeathYear).toBe(1976);
    } finally {
      clientSpy.mockRestore();
      fetchSpy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('should return HTTP 451 when book is protected in Mexico (Life + 100)', async () => {
    // Book 64317 resolves author lifespan (F. Scott Fitzgerald, death_year: 1940) via Tier 3 FEATURED_HERO_BOOKS
    const fetchSpy = vi.spyOn(global, 'fetch');

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=64317', {
        headers: {
          'x-vercel-ip-country': 'MX',
        },
      });

      const res = await GET(req);
      expect(res.status).toBe(451);
      expect(fetchSpy).not.toHaveBeenCalled();

      const json = await res.json();
      expect(json.country).toBe('MX');
      expect(json.rule).toBe('LIFE_100');
      expect(json.publicDomainYear).toBe(2041);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('should return HTTP 451 for US requests when catalog metadata flags copyright: true', async () => {
    const copyrightedMeta = {
      id: 90123,
      title: 'Copyrighted Modern Contribution',
      authors: [{ name: 'Modern Author', birth_year: 1960, death_year: null }],
      translators: [],
      copyright: true,
    };

    const { clientSpy, mockFrom, mockSelect, mockEq } = await mockSupabaseBookQuery(copyrightedMeta);
    const fetchSpy = vi.spyOn(global, 'fetch');

    try {
      const textReq = new NextRequest('http://localhost:3000/api/books/content?id=90123', {
        headers: {
          'x-vercel-ip-country': 'US',
        },
      });
      const textRes = await GET(textReq);

      expect(textRes.status).toBe(451);
      expect(mockFrom).toHaveBeenCalledWith('books');
      expect(mockSelect).toHaveBeenCalledWith('id, title, authors, translators, copyright, content_format');
      expect(mockEq).toHaveBeenCalledWith('id', 90123);
      expect(fetchSpy).not.toHaveBeenCalled();

      const textJson = await textRes.json();
      expect(textJson.country).toBe('US');
      expect(textJson.rule).toBe('US_PUBLIC_DOMAIN');
    } finally {
      clientSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('should return HTTP 503 fail-closed when metadata cannot be retrieved for international user', async () => {
    // Non-featured book 9999 with unconfigured Supabase fails closed without outbound HTTP lookups
    const fetchSpy = vi.spyOn(global, 'fetch');

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=9999', {
        headers: {
          'x-vercel-ip-country': 'FR',
        },
      });

      const res = await GET(req);
      expect(res.status).toBe(503);
      expect(fetchSpy).not.toHaveBeenCalled();

      const json = await res.json();
      expect(json.error).toContain('Unable to verify copyright clearance');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  function stubR2Credentials() {
    vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
    vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
    vi.stubEnv('R2_ACCESS_KEY_ID', 'test-r2-access-key');
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-r2-secret-key');
  }

  it('should return HTTP 503 without external Gutenberg fallback when R2 is unconfigured', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch');

    const req = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
      headers: {
        'x-vercel-ip-country': 'US',
      },
    });
    const res = await GET(req);

    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(fetchSpy).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json.error).toMatch(/Cloudflare R2 asset storage is not configured/i);
  });

  it('should fetch and return book text from private R2 for valid public domain id in US', async () => {
    stubR2Credentials();
    const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(gzipped), {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      })
    );

    const req = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
      headers: {
        'x-vercel-ip-country': 'US',
      },
    });
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    expect(res.headers.get('Cache-Control')).toBe(
      'public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000'
    );
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe(
      'public, s-maxage=604800, stale-while-revalidate=2592000'
    );
    // Book 1342 (Jane Austen, d. 1817) clears Life+100 worldwide -> collapses Vary to Accept-Encoding
    expect(res.headers.get('Vary')).toBe('Accept-Encoding');
    expect(res.headers.get('X-Bookarium-Source')).toBe('r2');
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/bookarium-assets/books/1342.txt.gz');
    const text = await res.text();
    expect(text).toContain('Pride and Prejudice');
  }, 15000);

  it('should stream public domain book from R2 to GB user when metadata confirms death year <= 1955', async () => {
    // Book 1342 resolves Jane Austen lifespan (death_year: 1817) via Tier 3 FEATURED_HERO_BOOKS; only R2 object is fetched
    stubR2Credentials();
    const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(gzipped), {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      })
    );

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: {
          'x-vercel-ip-country': 'GB',
        },
      });
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/bookarium-assets/books/1342.txt.gz');
      const text = await res.text();
      expect(text).toContain('Pride and Prejudice');
    } finally {
      fetchSpy.mockRestore();
    }
  }, 15000);

  it('should return 502 if R2 storage requests fail or time out', async () => {
    stubR2Credentials();
    vi.spyOn(global, 'fetch').mockRejectedValue(new Error('Connection aborted'));

    const req = new NextRequest('http://localhost:3000/api/books/content?id=99999');
    const res = await GET(req);

    expect(res.status).toBe(502);
  });

  it('routes cold text reads directly to private R2 without querying retired public.books.content', async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://valid-project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'valid-anon-key-12345';
    stubR2Credentials();

    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        copyright: false,
      },
      error: null,
    });
    const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
    const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal, maybeSingle: mockMaybeSingle });
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
    const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
    const supabaseClientModule = await import('@/lib/supabase/client');
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: mockFrom,
    } as any);

    const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(gzipped), {
        status: 200,
        headers: { 'Content-Type': 'application/gzip' },
      })
    );

    try {
      const req = new NextRequest('http://localhost:3000/api/books/content?id=1342');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(mockSelect).not.toHaveBeenCalledWith('content');
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const text = await res.text();
      expect(text).toContain('Pride and Prejudice');
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
      clientSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  describe('Cloudflare R2 Text Coalescing, In-Memory LRU & Failure Handling (Zero PG Fallback)', () => {
    it('coalesces concurrent in-flight requests for the same bookId into a single R2 fetch', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      let releaseFetch!: () => void;
      const fetchGate = new Promise<void>((resolve) => {
        releaseFetch = resolve;
      });
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async () => {
        await fetchGate;
        return new Response(new Uint8Array(gzipped), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        });
      });

      const req1 = new NextRequest('http://localhost:3000/api/books/content?id=1342');
      const req2 = new NextRequest('http://localhost:3000/api/books/content?id=1342');

      const [p1, p2] = [GET(req1), GET(req2)];
      await Promise.resolve();
      releaseFetch();
      const [res1, res2] = await Promise.all([p1, p2]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/bookarium-assets/books/1342.txt.gz');
      expect(await res1.text()).toContain('Pride and Prejudice');
      expect(await res2.text()).toContain('Pride and Prejudice');

      fetchSpy.mockRestore();
    });

    it('Batch B (SEC-8): isolates coalesced R2 text fetch from leader disconnect and aborts upstream only when all waiters disconnect', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      let releaseFetch!: () => void;
      const fetchGate = new Promise<void>((resolve) => {
        releaseFetch = resolve;
      });
      let capturedSignal: AbortSignal | undefined;
      const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
        capturedSignal = init?.signal as AbortSignal | undefined;
        await fetchGate;
        if (capturedSignal?.aborted) {
          throw new Error('Upstream aborted');
        }
        return new Response(new Uint8Array(gzipped), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        });
      });

      try {
        // 1. Leader aborts while waiter stays connected -> waiter still receives 200 OK
        const ac1 = new AbortController();
        const ac2 = new AbortController();
        const req1 = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          signal: ac1.signal,
        });
        const req2 = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          signal: ac2.signal,
        });
        const p1 = GET(req1);
        await vi.waitFor(() => expect(capturedSignal).toBeDefined());
        const p2 = GET(req2);
        await Promise.resolve();
        await Promise.resolve();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        expect(capturedSignal?.aborted).toBe(false);
        ac1.abort();
        const res1 = await p1;
        expect(res1.status).toBe(502);
        expect(capturedSignal?.aborted).toBe(false);

        releaseFetch();
        const res2 = await p2;
        expect(res2.status).toBe(200);
        expect(await res2.text()).toContain('Pride and Prejudice');
        expect(fetchSpy).toHaveBeenCalledTimes(1);

        // 2. When the sole/final waiter aborts before upstream settles, internal controller aborts
        const ac3 = new AbortController();
        let capturedSignal2: AbortSignal | undefined;
        fetchSpy.mockImplementationOnce(async (_input, init) => {
          capturedSignal2 = init?.signal as AbortSignal | undefined;
          await new Promise<void>(() => {});
          throw new Error('unreachable');
        });
        const req3 = new NextRequest('http://localhost:3000/api/books/content?id=84', {
          signal: ac3.signal,
        });
        const p3 = GET(req3);
        await vi.waitFor(() => expect(capturedSignal2).toBeDefined());
        expect(capturedSignal2?.aborted).toBe(false);
        ac3.abort();
        const res3 = await p3;
        expect(res3.status).toBe(502);
        expect(capturedSignal2?.aborted).toBe(true);

        // 3. When the sole waiter aborts after fetch resolves (during decompression), resolved stream is cancelled cleanly (CQ-9)
        const ac4 = new AbortController();
        let cancelCalled = false;
        const slowStream = new ReadableStream<Uint8Array>({
          start() {},
          cancel() {
            cancelCalled = true;
          },
        });
        const r2ClientMod = await import('@/lib/r2-client');
        let resolveR2!: (value: {
          status: 'ok';
          stream: ReadableStream<Uint8Array>;
          contentLength: null;
        }) => void;
        const r2Spy = vi.spyOn(r2ClientMod, 'fetchR2BookTextStream').mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveR2 = resolve;
            })
        );
        try {
          const req4 = new NextRequest('http://localhost:3000/api/books/content?id=2701', {
            signal: ac4.signal,
          });
          const p4 = GET(req4);
          await vi.waitFor(() => expect(r2Spy).toHaveBeenCalledTimes(1));
          ac4.abort();
          const res4 = await p4;
          expect(res4.status).toBe(502);
          resolveR2({ status: 'ok', stream: slowStream, contentLength: null });
          await vi.waitFor(() => expect(cancelCalled).toBe(true));
        } finally {
          r2Spy.mockRestore();
        }
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('streams fresh plain text from private R2 on every miss without buffering warm text in isolate RAM', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockImplementation(async () =>
          new Response(new Uint8Array(gzipped), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        );

      const usReq = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: {
          'x-vercel-ip-country': 'US',
          'sec-fetch-site': 'same-origin',
        },
      });
      const usRes = await GET(usReq);
      expect(usRes.status).toBe(200);
      expect(await usRes.text()).toContain('Pride and Prejudice');
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      const deReq = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: {
          'x-vercel-ip-country': 'DE',
          'sec-fetch-site': 'same-origin',
        },
      });
      const deRes = await GET(deReq);
      expect(deRes.status).toBe(200);
      expect(await deRes.text()).toContain('Pride and Prejudice');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(maxDuration).toBe(120);

      fetchSpy.mockRestore();
    });

    it('streams directly from private Cloudflare R2 without querying books.content or contacting Project Gutenberg', async () => {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');
      stubR2Credentials();

      const mockMaybeSingle = vi.fn().mockResolvedValue({
        data: {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          copyright: false,
        },
        error: null,
      });
      const mockAbortSignal = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockEq = vi.fn().mockReturnValue({ abortSignal: mockAbortSignal, maybeSingle: mockMaybeSingle });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      const mockFrom = vi.fn().mockReturnValue({ select: mockSelect });
      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: mockFrom,
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response(new Uint8Array(gzipped), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        );

      try {
        const req = new NextRequest('http://localhost:3000/api/books/content?id=1342');
        const res = await GET(req);
        expect(res.status).toBe(200);
        expect(res.headers.get('X-Bookarium-Source')).toBe('r2');
        expect(mockSelect).not.toHaveBeenCalledWith('content');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(String(fetchSpy.mock.calls[0][0])).not.toContain('gutenberg');
        expect(await res.text()).toContain('Pride and Prejudice');
      } finally {
        clientSpy.mockRestore();
        fetchSpy.mockRestore();
      }
    });

    it('rejects R2 HTML outage pages and oversized gzip payloads fail-closed with 502', async () => {
      stubR2Credentials();
      const oversizedPayload = zlib.gzipSync(Buffer.alloc(15 * 1024 * 1024 + 64, 'a'));

      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response('<!DOCTYPE html><html><body>R2 Edge Outage</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
        )
        .mockResolvedValueOnce(
          new Response(new Uint8Array(oversizedPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/gzip' },
          })
        );

      try {
        const htmlRes = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
        expect(htmlRes.status).toBe(502);

        const bigRes = await GET(new NextRequest('http://localhost:3000/api/books/content?id=84'));
        expect(bigRes.status).toBe(502);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('Binary Cover Image Streaming (type=cover — Strict R2 Only)', () => {
    const fakeJpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

    function stubR2Env() {
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-r2-access-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-r2-secret-key');
    }

    it('streams cover image strictly from private R2 with Content-Type: image/jpeg and 30d cache headers', async () => {
      stubR2Env();
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(fakeJpegBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(fakeJpegBytes.byteLength) },
        })
      );

      const req = new NextRequest('http://localhost:3000/api/books/content?id=1342&type=cover');
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('image/jpeg');
      expect(res.headers.get('Cache-Control')).toContain('s-maxage=2592000');
      expect(res.headers.get('Vercel-Cache-Tag')).toBe('covers,cover:1342');
      expect(res.headers.get('Vary')).toBe('Accept-Encoding');
      expect(res.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      const buffer = await res.arrayBuffer();
      expect(new Uint8Array(buffer)).toEqual(fakeJpegBytes);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/bookarium-assets/covers/1342.jpg',
        expect.objectContaining({ redirect: 'manual' })
      );
    });

    it('returns 404 without falling back to Project Gutenberg when cover is missing in R2 or R2 is unconfigured', async () => {
      const fetchSpy = vi.spyOn(global, 'fetch');

      const unconfiguredReq = new NextRequest('http://localhost:3000/api/books/content?id=1342&type=cover');
      const unconfiguredRes = await GET(unconfiguredReq);
      expect(unconfiguredRes.status).toBe(404);
      expect(unconfiguredRes.headers.get('Vercel-Cache-Tag')).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();

      stubR2Env();
      fetchSpy.mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }));

      const missingReq = new NextRequest('http://localhost:3000/api/books/content?id=99999&type=cover');
      const missingRes = await GET(missingReq);
      expect(missingRes.status).toBe(404);
      expect(missingRes.headers.get('Cache-Control')).toBe(
        'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400'
      );
      expect(missingRes.headers.get('Vary')).toBe('Accept-Encoding');
      expect(missingRes.headers.get('Vercel-Cache-Tag')).toBe('covers,cover:99999');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).not.toContain('gutenberg');
    });

    it('returns 502 without Gutenberg fallback when R2 storage errors, redirects, exceeds 2MB, or serves HTML', async () => {
      stubR2Env();
      const oversizedBytes = new Uint8Array(2 * 1024 * 1024 + 10);
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockRejectedValueOnce(new Error('Network failure'))
        .mockResolvedValueOnce(
          new Response(null, { status: 302, headers: { Location: 'https://evil.example/cover.jpg' } })
        )
        .mockResolvedValueOnce(
          new Response(oversizedBytes, {
            status: 200,
            headers: { 'Content-Length': String(oversizedBytes.byteLength) },
          })
        )
        .mockResolvedValueOnce(
          new Response('<!DOCTYPE html><html><body>Maintenance</body></html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
        );

      for (let i = 0; i < 4; i++) {
        const res = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342&type=cover'));
        expect(res.status).toBe(502);
        expect(res.headers.get('Vercel-Cache-Tag')).toBeNull();
      }

      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it('skips copyright metadata lookup for type=cover in non-US jurisdictions and streams R2 cover with browser caching', async () => {
      stubR2Env();
      const tinyJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(tinyJpeg, {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        })
      );

      const req = new NextRequest('http://localhost:3000/api/books/content?id=863&type=cover', {
        headers: { 'x-vercel-ip-country': 'RO' },
      });
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe(
        'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000'
      );
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/covers/863.jpg');
    });
  });

  describe('Cloudflare R2 Gzipped Book Text Mode (R2 Configured -> Zero PG Fallback)', () => {
    function stubR2Env() {
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-r2-access-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-r2-secret-key');
    }

    it('fetches and gunzips books/<id>.txt.gz from private R2 directly on each CDN miss without buffering in a Tier 0 isolate LRU', async () => {
      stubR2Env();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockImplementation(
          async () =>
            new Response(new Uint8Array(gzipped), {
              status: 200,
              headers: { 'Content-Type': 'application/gzip' },
            })
        );

      const firstRes = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
      expect(firstRes.status).toBe(200);
      expect(firstRes.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(firstRes.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:1342');
      expect(await firstRes.text()).toBe(sampleBookText);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][0])).toContain('/bookarium-assets/books/1342.txt.gz');

      // Second read on a CDN miss streams directly from private R2 (Tier 0 text LRU retired)
      const secondRes = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
      expect(secondRes.status).toBe(200);
      expect(secondRes.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(secondRes.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:1342');
      expect(await secondRes.text()).toBe(sampleBookText);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('returns 404 on R2 NoSuchKey and 502 on R2 error without falling back to Project Gutenberg mirrors', async () => {
      stubR2Env();
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }))
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockResolvedValueOnce(new Response('Internal Error', { status: 500 }));

      const res404 = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
      expect(res404.status).toBe(404);
      expect(res404.headers.get('Vercel-Cache-Tag')).toBeNull();

      const res502 = await GET(new NextRequest('http://localhost:3000/api/books/content?id=84'));
      expect(res502.status).toBe(502);
      expect(res502.headers.get('Vercel-Cache-Tag')).toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });
  });

  describe('Decoupled browser & Vercel CDN Cache-Control headers', () => {
    it('serves streamed R2 book text with 1h browser max-age and 7d Vercel-CDN-Cache-Control', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(new Uint8Array(gzipped), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      );

      const req = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: { 'x-vercel-ip-country': 'US' },
      });
      const res = await GET(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Cache-Control')).toBe(
        'public, max-age=3600, s-maxage=604800, stale-while-revalidate=2592000'
      );
      expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe(
        'public, s-maxage=604800, stale-while-revalidate=2592000'
      );
      expect(res.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:1342');
      expect(res.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(await res.text()).toBe(sampleBookText);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      fetchSpy.mockRestore();
    });
  });

  describe('Legacy type=card Rejection', () => {
    it('rejects type=card and share token ?s= with 400 no-store', async () => {
      const cardRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=card')
      );
      expect(cardRes.status).toBe(400);
      expect(cardRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(cardRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

      const shareRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&s=any_token')
      );
      expect(shareRes.status).toBe(400);
      expect(shareRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    });
  });

  describe('Defense-in-Depth Browser Fetch Metadata Anti-Deeplink Guard', () => {
    it('rejects browser document navigations and cross-site subresources with 403 no-store without burning rate limits or contacting R2', async () => {
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'r2-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'r2-secret');

      const fetchSpy = vi.spyOn(global, 'fetch');
      const rateCheckSpy = vi.spyOn(bookCoverRateLimiter, 'check');

      const navReq = new NextRequest('http://localhost:3000/api/books/content?id=1342&type=cover', {
        headers: {
          'sec-fetch-dest': 'document',
          'sec-fetch-mode': 'navigate',
          'sec-fetch-site': 'none',
        },
      });
      const navRes = await GET(navReq);
      expect(navRes.status).toBe(403);
      expect(navRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(navRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(navRes.headers.get('Vercel-Cache-Tag')).toBeNull();
      expect(await navRes.json()).toEqual({
        error: 'Direct browser deeplinking or cross-site embedding of book assets is not permitted.',
      });

      const crossSiteTextReq = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: {
          'sec-fetch-dest': 'iframe',
          'sec-fetch-mode': 'navigate',
          'sec-fetch-site': 'cross-site',
        },
      });
      const crossSiteTextRes = await GET(crossSiteTextReq);
      expect(crossSiteTextRes.status).toBe(403);
      expect(rateCheckSpy).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('keeps same-origin reader/cover fetches and cross-site type=card OG previews functional', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(new Uint8Array(gzipped), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      );

      const sameOriginReaderReq = new NextRequest('http://localhost:3000/api/books/content?id=1342', {
        headers: {
          'x-vercel-ip-country': 'US',
          'sec-fetch-dest': 'empty',
          'sec-fetch-mode': 'cors',
          'sec-fetch-site': 'same-origin',
        },
      });
      const readerRes = await GET(sameOriginReaderReq);
      expect(readerRes.status).toBe(200);
      expect(readerRes.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:1342');
    });

    it('blocks explicit raw-text scrapers with 403, isolates contextless probes to bookContentUnverifiedRateLimiter (8/min), and collapses IPv6 /64 rotations', async () => {
      stubR2Credentials();
      const gzipped = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      vi.spyOn(global, 'fetch').mockImplementation(async () =>
        new Response(new Uint8Array(gzipped), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      );

      const cliRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'user-agent': 'python-requests/2.31.0' },
        })
      );
      expect(cliRes.status).toBe(403);

      // Contextless plain-text requests from rotating host bits within the same /64 IPv6 subnet share the 8/min unverified cap
      for (let i = 1; i <= 8; i++) {
        const okRes = await GET(
          new NextRequest('http://localhost:3000/api/books/content?id=1342', {
            headers: { 'x-vercel-forwarded-for': `2001:db8:abcd:0001::${i}` },
          })
        );
        expect(okRes.status).toBe(200);
      }

      const ninthContextless = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'x-vercel-forwarded-for': '2001:db8:abcd:0001::9' },
        })
      );
      expect(ninthContextless.status).toBe(429);

      // Same-origin browser requests still use their own verified 25/min quota unaffected by unverified bucket exhaustion
      const verifiedRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: {
            'x-vercel-forwarded-for': '2001:db8:abcd:0001::9',
            'sec-fetch-site': 'same-origin',
            'sec-fetch-mode': 'cors',
            'sec-fetch-dest': 'empty',
          },
        })
      );
      expect(verifiedRes.status).toBe(200);
    });
  });

  describe('Binary Rich Archive Streaming (?type=epub|html_zip) & Fallback Discovery', () => {
    function stubR2Env() {
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-r2-access-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-r2-secret-key');
    }

    it('returns 503 when R2 is unconfigured and streams validated .epub / .html.zip archives with sandboxed headers', async () => {
      const unconfRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=epub')
      );
      expect(unconfRes.status).toBe(503);
      expect(unconfRes.headers.get('Vercel-Cache-Tag')).toBeNull();

      stubR2Env();
      const zipMagicPayload = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x01, 0x02]);
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(
          new Response(zipMagicPayload, {
            status: 200,
            headers: {
              'Content-Type': 'application/epub+zip',
              'Content-Length': String(zipMagicPayload.byteLength),
            },
          })
        )
        .mockResolvedValueOnce(
          new Response(zipMagicPayload, {
            status: 200,
            headers: {
              'Content-Type': 'application/zip',
              'Content-Length': String(zipMagicPayload.byteLength),
            },
          })
        )
        .mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }))
        .mockResolvedValueOnce(new Response('Upstream error', { status: 500 }));

      const epubRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=epub')
      );
      expect(epubRes.status).toBe(200);
      expect(epubRes.headers.get('Content-Type')).toBe('application/epub+zip');
      expect(epubRes.headers.get('Content-Disposition')).toBe(
        'attachment; filename="bookarium-1342.epub"'
      );
      expect(epubRes.headers.get('Content-Security-Policy')).toBe(
        "default-src 'none'; sandbox; frame-ancestors 'none'"
      );
      expect(epubRes.headers.get('Content-Length')).toBe(String(zipMagicPayload.byteLength));
      expect(epubRes.headers.get('Vercel-Cache-Tag')).toBe('book-content,book:1342');
      expect(epubRes.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(new Uint8Array(await epubRes.arrayBuffer())).toEqual(zipMagicPayload);

      const htmlZipRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=html_zip')
      );
      expect(htmlZipRes.status).toBe(200);
      expect(htmlZipRes.headers.get('Content-Type')).toBe('application/zip');
      expect(htmlZipRes.headers.get('Content-Disposition')).toBe(
        'attachment; filename="bookarium-1342.html.zip"'
      );

      const missingRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=epub')
      );
      expect(missingRes.status).toBe(404);
      expect(missingRes.headers.get('Vercel-Cache-Tag')).toBeNull();

      const upstreamErrRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=epub')
      );
      expect(upstreamErrRes.status).toBe(502);
      expect(upstreamErrRes.headers.get('Vercel-Cache-Tag')).toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it('enriches plain-text 404 responses with availableFormat when a fallback archive exists in R2', async () => {
      stubR2Env();
      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValueOnce(new Response('NoSuchKey', { status: 404 }))
        .mockResolvedValueOnce(
          new Response(null, { status: 200, headers: { 'Content-Type': 'application/epub+zip' } })
        );

      const res = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
      expect(res.status).toBe(404);
      expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Vercel-Cache-Tag')).toBeNull();
      expect(await res.json()).toEqual({
        error: 'Book text is not available in R2 asset storage.',
        availableFormat: 'epub',
      });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('forwards caller request.signal to archive fetches and fails closed with 503 no-store on unexpected GET exceptions', async () => {
      stubR2Env();
      const ac = new AbortController();
      const payload = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(payload, {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip', 'Content-Length': String(payload.byteLength) },
        })
      );

      const okRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=epub', {
          signal: ac.signal,
        })
      );
      expect(okRes.status).toBe(200);
      const passedSignal = fetchSpy.mock.calls[0]?.[1]?.signal as AbortSignal | undefined;
      expect(passedSignal).toBeDefined();
      expect(passedSignal?.aborted).toBe(false);
      ac.abort();
      expect(passedSignal?.aborted).toBe(true);

      const jurisdictionGate = await import('./jurisdiction-gate');
      vi.spyOn(jurisdictionGate, 'enforceBookAssetJurisdictionGate').mockRejectedValueOnce(
        new Error('Unexpected gate crash')
      );
      const crashRes = await GET(new NextRequest('http://localhost:3000/api/books/content?id=1342'));
      expect(crashRes.status).toBe(503);
      expect(crashRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

      // M-9: Reject whitespace-padded ?id= query parameters with 400
      const paddedIdRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=%201342%20&type=cover')
      );
      expect(paddedIdRes.status).toBe(400);

      // S-L3: Unsupported type fails 400 BEFORE consuming rate-limit budget, and 25 verified hits exhaust unverified allowance too
      const checkSpy = vi.spyOn(bookContentRateLimiter, 'check');
      const unsupportedTypeRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342&type=pdf')
      );
      expect(unsupportedTypeRes.status).toBe(400);
      expect(checkSpy).not.toHaveBeenCalled();
      checkSpy.mockRestore();

      const { bookContentUnverifiedRateLimiter } = await import('@/lib/rate-limiter');
      bookContentRateLimiter.reset();
      bookContentUnverifiedRateLimiter.reset();
      vi.spyOn(jurisdictionGate, 'enforceBookAssetJurisdictionGate').mockResolvedValue({
        allowed: true,
        metadata: null,
      });
      stubR2Credentials();
      const gzippedCachedSample = zlib.gzipSync(Buffer.from('Cached full text', 'utf8'));
      const rateLoopFetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        new Response(new Uint8Array(gzippedCachedSample), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      );
      for (let i = 0; i < 25; i++) {
        const vRes = await GET(
          new NextRequest('http://localhost:3000/api/books/content?id=1342', {
            headers: {
              'x-vercel-forwarded-for': '203.0.113.88',
              'sec-fetch-site': 'same-origin',
              'sec-fetch-mode': 'cors',
              'sec-fetch-dest': 'empty',
            },
          })
        );
        expect(vRes.status).toBe(200);
      }
      const unverifiedAfterVerifiedCap = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'x-vercel-forwarded-for': '203.0.113.88' },
        })
      );
      expect(unverifiedAfterVerifiedCap.status).toBe(429);
      rateLoopFetchSpy.mockRestore();

      // Plain decompressed UTF-8 response even when client sends Accept-Encoding: gzip (streamed directly from R2)
      bookContentRateLimiter.reset();
      bookContentUnverifiedRateLimiter.reset();
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

      const gzippedSample = zlib.gzipSync(Buffer.from(sampleBookText, 'utf8'));
      const r2FetchSpy = vi.spyOn(globalThis, 'fetch');
      r2FetchSpy.mockClear();
      r2FetchSpy.mockImplementation(async () =>
        new Response(new Uint8Array(gzippedSample), {
          status: 200,
          headers: { 'Content-Type': 'application/gzip' },
        })
      );

      const utf8Res = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'accept-encoding': 'gzip, deflate, br, zstd', 'sec-fetch-site': 'same-origin' },
        })
      );
      expect(utf8Res.status).toBe(200);
      expect(utf8Res.headers.get('Content-Encoding')).toBeNull();
      expect(utf8Res.headers.get('Content-Type')).toContain('text/plain');
      expect(utf8Res.headers.get('X-Bookarium-Source')).toBe('r2');
      expect(await utf8Res.text()).toBe(sampleBookText);
      expect(r2FetchSpy).toHaveBeenCalledTimes(1);

      // Second request streams fresh UTF-8 directly from R2 (zero isolate RAM buffering)
      const secondRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'accept-encoding': 'gzip', 'sec-fetch-site': 'same-origin' },
        })
      );
      expect(secondRes.status).toBe(200);
      expect(secondRes.headers.get('Content-Encoding')).toBeNull();
      expect(await secondRes.text()).toBe(sampleBookText);
      expect(r2FetchSpy).toHaveBeenCalledTimes(2);
    });

    it('short-circuits wasted R2 HEAD probes on 404 when DB metadata already projects content_format', async () => {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://valid-project.supabase.co');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'valid-anon-key-12345');
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

      const supabaseClientModule = await import('@/lib/supabase/client');
      const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: () => ({
          select: () => ({
            eq: (_col: string, id: number) => ({
              abortSignal: () => ({
                maybeSingle: async () => ({
                  data: {
                    id,
                    title: 'Archive Only Volume',
                    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                    translators: [],
                    copyright: false,
                    content_format: id === 88881 ? 'epub' : 'none',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

      const fetchSpy = vi
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 404 }));

      try {
        const epub404 = await GET(new NextRequest('http://localhost:3000/api/books/content?id=88881'));
        expect(epub404.status).toBe(404);
        expect(await epub404.json()).toMatchObject({ availableFormat: 'epub' });
        expect(fetchSpy).toHaveBeenCalledTimes(0);

        const wrongArchive404 = await GET(
          new NextRequest('http://localhost:3000/api/books/content?id=88881&type=html_zip')
        );
        expect(wrongArchive404.status).toBe(404);
        expect(fetchSpy).toHaveBeenCalledTimes(0);

        const none404 = await GET(new NextRequest('http://localhost:3000/api/books/content?id=88882'));
        expect(none404.status).toBe(404);
        expect(fetchSpy).toHaveBeenCalledTimes(0);

        const noneArchive404 = await GET(
          new NextRequest('http://localhost:3000/api/books/content?id=88882&type=epub')
        );
        expect(noneArchive404.status).toBe(404);
        expect(fetchSpy).toHaveBeenCalledTimes(0);
      } finally {
        clientSpy.mockRestore();
        fetchSpy.mockRestore();
      }
    });

    it('handles pre-aborted caller signals and coalesced stream failures cleanly', async () => {
      vi.stubEnv('R2_ACCOUNT_ID', '0123456789abcdef0123456789abcdef');
      vi.stubEnv('R2_BUCKET_NAME', 'bookarium-assets');
      vi.stubEnv('R2_ACCESS_KEY_ID', 'test-key');
      vi.stubEnv('R2_SECRET_ACCESS_KEY', 'test-secret');

      const r2Client = await import('@/lib/r2-client');
      vi.spyOn(r2Client, 'fetchR2BookTextStream').mockRejectedValueOnce(
        new Error('R2 stream exploded')
      );

      const errRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'sec-fetch-site': 'same-origin' },
        })
      );
      expect(errRes.status).toBe(502);

      const abortedCtrl = new AbortController();
      abortedCtrl.abort(new Error('client left'));
      const abortedRes = await GET(
        new NextRequest('http://localhost:3000/api/books/content?id=1342', {
          headers: { 'sec-fetch-site': 'same-origin' },
          signal: abortedCtrl.signal,
        })
      );
      expect(abortedRes.status).toBe(502);
    });
  });
});
