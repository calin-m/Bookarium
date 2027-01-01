import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { dictionaryRateLimiter } from '@/lib/rate-limiter';
import * as r2Client from '@/lib/r2-client';

function clearShardCache() {
  const store = globalThis as Record<string, unknown>;
  if (store.__bookariumDictionaryShardCache instanceof Map) {
    store.__bookariumDictionaryShardCache.clear();
  }
  if (store.__bookariumDictionaryShardInFlight instanceof Map) {
    store.__bookariumDictionaryShardInFlight.clear();
  }
}

describe('GET /api/dictionary', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    dictionaryRateLimiter.reset();
    clearShardCache();
  });

  it('rejects disallowed scraper bots (403), unexpected query params (400), and invalid prefixes (400)', async () => {
    const botReq = new NextRequest('http://localhost:3000/api/dictionary?prefix=al', {
      headers: { 'user-agent': 'GPTBot/1.0' },
    });
    expect((await GET(botReq)).status).toBe(403);

    const extraParamReq = new NextRequest('http://localhost:3000/api/dictionary?prefix=al&word=alack');
    expect((await GET(extraParamReq)).status).toBe(400);

    const badPrefixReq = new NextRequest('http://localhost:3000/api/dictionary?prefix=abc');
    expect((await GET(badPrefixReq)).status).toBe(400);

    const numericPrefixReq = new NextRequest('http://localhost:3000/api/dictionary?prefix=12');
    expect((await GET(numericPrefixReq)).status).toBe(400);
  });

  it('returns 429 when dictionaryRateLimiter ceiling is exceeded', async () => {
    vi.spyOn(dictionaryRateLimiter, 'check').mockReturnValue({
      success: false,
      limit: 60,
      remaining: 0,
      resetMs: 30_000,
    });
    const req = new NextRequest('http://localhost:3000/api/dictionary?prefix=al');
    const res = await GET(req);
    expect(res.status).toBe(429);
  });

  it('serves R2 shards with 30d Edge CDN cache headers, Vercel-Cache-Tag: dictionary, and 5m isolate LRU reuse', async () => {
    const fetchSpy = vi.spyOn(r2Client, 'fetchR2DictionaryShard').mockResolvedValue({
      status: 'ok',
      entries: {
        alack: { pos: 'interj.', defs: ['Alas.'] },
      },
    });

    const first = await GET(new NextRequest('http://localhost:3000/api/dictionary?prefix=AL'));
    expect(first.status).toBe(200);
    expect(first.headers.get('Cache-Control')).toContain('s-maxage=2592000');
    expect(first.headers.get('Vercel-Cache-Tag')).toBe('dictionary');
    expect(first.headers.get('Vary')).toBe('Accept-Encoding');
    expect(first.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    await expect(first.json()).resolves.toMatchObject({
      prefix: 'al',
      source: 'r2',
      entries: { alack: { pos: 'interj.', defs: ['Alas.'] } },
    });

    const second = await GET(new NextRequest('http://localhost:3000/api/dictionary?prefix=al'));
    expect(second.status).toBe(200);
    await expect(second.json()).resolves.toMatchObject({ source: 'cache' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('caches confirmed not_found as 404 (s-maxage=86400) and fails closed 503 no-store on unconfigured/error', async () => {
    vi.spyOn(r2Client, 'fetchR2DictionaryShard')
      .mockResolvedValueOnce({ status: 'not_found' })
      .mockResolvedValueOnce({ status: 'unconfigured' })
      .mockResolvedValueOnce({ status: 'error', reason: 'network' });

    const missing = await GET(new NextRequest('http://localhost:3000/api/dictionary?prefix=zx'));
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toContain('s-maxage=86400');

    const uncfg = await GET(new NextRequest('http://localhost:3000/api/dictionary?prefix=ab'));
    expect(uncfg.status).toBe(503);
    expect(uncfg.headers.get('Cache-Control')).toContain('no-store');

    const err = await GET(new NextRequest('http://localhost:3000/api/dictionary?prefix=cd'));
    expect(err.status).toBe(503);
    expect(err.headers.get('Cache-Control')).toContain('no-store');
  });
});
