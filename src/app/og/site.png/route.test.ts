import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { bookCardRateLimiter } from '@/lib/rate-limiter';

describe('GET /og/site.png crawler-accessible site OpenGraph card handler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    bookCardRateLimiter.reset();
    (
      globalThis as { __bookariumSiteCardPngLru?: Map<string, ArrayBuffer> }
    ).__bookariumSiteCardPngLru?.clear();
    (
      globalThis as { __bookariumSiteCardInFlight?: Map<string, Promise<ArrayBuffer | null>> }
    ).__bookariumSiteCardInFlight?.clear();
  });

  it('renders 1200x630 PNG brand card with cross-origin CORP and CDN caching headers', async () => {
    const res = await GET(new NextRequest('http://localhost:3000/og/site.png'));

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('image/png');
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=604800');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');

    // Second request serves from isolate-local LRU cache cleanly
    const cachedRes = await GET(new NextRequest('http://localhost:3000/og/site.png'));
    expect(cachedRes.status).toBe(200);
    expect(cachedRes.headers.get('Content-Type')).toContain('image/png');
  });

  it('rejects unexpected query parameters, rate-limit excess, and unexpected runtime failures cleanly', async () => {
    const badParam = await GET(new NextRequest('http://localhost:3000/og/site.png?foo=bar'));
    expect(badParam.status).toBe(400);
    expect(badParam.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(badParam.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

    vi.spyOn(bookCardRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 20,
      remaining: 0,
      resetMs: 2000,
    });
    const res429 = await GET(new NextRequest('http://localhost:3000/og/site.png'));
    expect(res429.status).toBe(429);

    const rendererModule = await import('@/lib/og-card-renderer');
    vi.spyOn(rendererModule, 'renderCachedOgCardPng').mockRejectedValueOnce(
      new Error('Unexpected Satori failure')
    );
    const res503 = await GET(new NextRequest('http://localhost:3000/og/site.png'));
    expect(res503.status).toBe(503);
    expect(res503.headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });
});
