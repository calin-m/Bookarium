import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { supabaseCatalogProvider } from '@/lib/catalog/supabase-provider';
import { booksApiRateLimiter } from '@/lib/rate-limiter';

vi.mock('@/lib/catalog/supabase-provider', () => ({
  supabaseCatalogProvider: {
    getBookTranslations: vi.fn(),
    getBookTranslationsWithClearance: vi.fn(),
  },
}));

vi.mock('@/lib/rate-limiter', () => ({
  booksApiRateLimiter: {
    check: vi.fn(),
  },
}));

describe('GET /api/books/translations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(booksApiRateLimiter.check).mockReturnValue({
      success: true,
      limit: 60,
      remaining: 59,
      resetMs: 60000,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting', async () => {
    const botRes = await GET(
      new NextRequest('http://localhost:3000/api/books/translations?id=1342', {
        headers: { 'user-agent': 'ClaudeBot/1.0' },
      })
    );
    expect(botRes.status).toBe(403);
    expect(botRes.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
    expect(booksApiRateLimiter.check).not.toHaveBeenCalled();
  });

  it('returns 400 with no-store cache when id is missing or invalid', async () => {
    const req1 = new NextRequest('http://localhost:3000/api/books/translations');
    const res1 = await GET(req1);
    expect(res1.status).toBe(400);
    const json1 = await res1.json();
    expect(json1.error).toContain('Valid positive numeric book id is required');
    expect(res1.headers.get('Cache-Control')).toContain('no-store');
    expect(res1.headers.get('Vercel-Cache-Tag')).toBeNull();
    expect(res1.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(res1.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const req2 = new NextRequest('http://localhost:3000/api/books/translations?id=abc');
    const res2 = await GET(req2);
    expect(res2.status).toBe(400);

    const req3 = new NextRequest('http://localhost:3000/api/books/translations?id=-5');
    const res3 = await GET(req3);
    expect(res3.status).toBe(400);

    const reqMixed = new NextRequest('http://localhost:3000/api/books/translations?id=1342abc');
    expect((await GET(reqMixed)).status).toBe(400);

    const reqOverMax = new NextRequest('http://localhost:3000/api/books/translations?id=99999999');
    expect((await GET(reqOverMax)).status).toBe(400);

    const reqExtraParam = new NextRequest('http://localhost:3000/api/books/translations?id=1342&extra=1');
    const resExtraParam = await GET(reqExtraParam);
    expect(resExtraParam.status).toBe(400);
    expect(resExtraParam.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    vi.stubEnv('NODE_ENV', 'production');
    const reqProdCountry = new NextRequest('http://localhost:3000/api/books/translations?id=1342&country=DE');
    expect((await GET(reqProdCountry)).status).toBe(400);
  });

  it('returns 200 with edge caching when translations are retrieved successfully', async () => {
    const mockTranslations = [
      {
        bookId: 1342,
        title: 'Pride and Prejudice',
        languageCode: 'en',
        isOriginal: true,
        isCurrent: true,
      },
      {
        bookId: 43647,
        title: 'Orgueil et Préjugé',
        languageCode: 'fr',
        isOriginal: false,
        isCurrent: false,
      },
    ];

    vi.mocked(supabaseCatalogProvider.getBookTranslationsWithClearance).mockResolvedValue({
      translations: mockTranslations,
      isGloballyPublicDomain: false,
    });

    const req = new NextRequest('http://localhost:3000/api/books/translations?id=1342', {
      headers: { 'x-vercel-ip-country': 'DE' },
    });
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toContain('max-age=86400');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=604800');
    expect(res.headers.get('Vary')).toBe('x-vercel-ip-country, Accept-Encoding');
    expect(res.headers.get('Vercel-Cache-Tag')).toBe('translations');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(supabaseCatalogProvider.getBookTranslationsWithClearance).toHaveBeenCalledWith(1342, 'DE');
    const json = await res.json();
    expect(json.results).toEqual(mockTranslations);

    // Globally public-domain clusters collapse Vary to Accept-Encoding
    vi.mocked(supabaseCatalogProvider.getBookTranslationsWithClearance).mockResolvedValueOnce({
      translations: mockTranslations,
      isGloballyPublicDomain: true,
    });
    const globalRes = await GET(
      new NextRequest('http://localhost:3000/api/books/translations?id=1342', {
        headers: { 'x-vercel-ip-country': 'DE' },
      })
    );
    expect(globalRes.status).toBe(200);
    expect(globalRes.headers.get('Vary')).toBe('Accept-Encoding');
  });

  it('returns 429 when rate limited', async () => {
    vi.mocked(booksApiRateLimiter.check).mockReturnValue({
      success: false,
      limit: 60,
      remaining: 0,
      resetMs: 45000,
    });

    const req = new NextRequest('http://localhost:3000/api/books/translations?id=1342');
    const res = await GET(req);

    expect(res.status).toBe(429);
  });

  it('rejects whitespace-padded book IDs with 400 no-store', async () => {
    const req = new NextRequest('http://localhost:3000/api/books/translations?id=%201342');
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
  });

  it('returns 503 with no-store cache on generic provider outage and 504 on timeout', async () => {
    const { CatalogProviderError } = await import('@/types/catalog.types');
    vi.mocked(supabaseCatalogProvider.getBookTranslationsWithClearance).mockRejectedValueOnce(
      new Error('Connection terminated')
    );

    const req = new NextRequest('http://localhost:3000/api/books/translations?id=1342');
    const res = await GET(req);

    expect(res.status).toBe(503);
    expect(res.headers.get('Cache-Control')).toContain('no-store');
    expect(res.headers.get('Vercel-Cache-Tag')).toBeNull();
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const json = await res.json();
    expect(json.error).toBe('Failed to fetch translations');
    expect(json.results).toEqual([]);

    vi.mocked(supabaseCatalogProvider.getBookTranslationsWithClearance).mockRejectedValueOnce(
      new CatalogProviderError('Translations query timed out', 504, 'supabase')
    );
    const timeoutRes = await GET(
      new NextRequest('http://localhost:3000/api/books/translations?id=1342')
    );
    expect(timeoutRes.status).toBe(504);
    expect(timeoutRes.headers.get('Cache-Control')).toContain('no-store');
    expect(timeoutRes.headers.get('Vercel-Cache-Tag')).toBeNull();
  });
});
