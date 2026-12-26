import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CONTENT_COVER_CACHE_CONTROL,
  CONTENT_COVER_NOT_FOUND_CACHE_CONTROL,
  DEFAULT_R2_COVER_HEADERS,
  clearCoverNotFoundCache,
  fetchR2CoverAssetResponse,
} from './cover-asset';
import * as r2Client from '@/lib/r2-client';

describe('cover-asset standalone R2 cover streaming helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    clearCoverNotFoundCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exports 30d CDN cover cache directives and same-origin headers', () => {
    expect(CONTENT_COVER_CACHE_CONTROL).toBe(
      'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000'
    );
    expect(DEFAULT_R2_COVER_HEADERS).toMatchObject({
      'Content-Type': 'image/jpeg',
      'Cache-Control': CONTENT_COVER_CACHE_CONTROL,
      Vary: 'Accept-Encoding',
      'Vercel-Cache-Tag': 'covers',
      'X-Bookarium-Source': 'r2',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
  });

  it('streams verified R2 cover bytes, caches confirmed not_found at Edge and in isolate LRU, coalesces concurrent requests, and keeps unconfigured/errors uncached', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const r2Spy = vi
      .spyOn(r2Client, 'fetchR2CoverBytes')
      .mockResolvedValueOnce({
        status: 'ok',
        bytes: jpegBytes.buffer,
        contentType: 'image/jpeg',
      })
      .mockResolvedValueOnce({ status: 'not_found' })
      .mockResolvedValueOnce({ status: 'unconfigured' })
      .mockResolvedValueOnce({ status: 'error' })
      .mockRejectedValueOnce(new Error('R2 abort'));

    const okRes = await fetchR2CoverAssetResponse(1342);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Cache-Control')).toBe(CONTENT_COVER_CACHE_CONTROL);
    expect(okRes.headers.get('Vercel-Cache-Tag')).toBe('covers,cover:1342');
    expect(okRes.headers.get('X-Bookarium-Source')).toBe('r2');

    // Concurrent not_found lookups coalesce and cache for 24h at Edge + 5m in isolate LRU
    const [missRes1, missRes2] = await Promise.all([
      fetchR2CoverAssetResponse(9991),
      fetchR2CoverAssetResponse(9991),
    ]);
    expect(missRes1.status).toBe(404);
    expect(missRes2.status).toBe(404);
    expect(missRes1.headers.get('Cache-Control')).toBe(CONTENT_COVER_NOT_FOUND_CACHE_CONTROL);
    expect(missRes1.headers.get('Vary')).toBe('Accept-Encoding');
    expect(missRes1.headers.get('Vercel-Cache-Tag')).toBe('covers,cover:9991');

    const missResCached = await fetchR2CoverAssetResponse(9991);
    expect(missResCached.status).toBe(404);
    expect(missResCached.headers.get('Cache-Control')).toBe(CONTENT_COVER_NOT_FOUND_CACHE_CONTROL);
    expect(r2Spy).toHaveBeenCalledTimes(2);

    const unconfiguredRes = await fetchR2CoverAssetResponse(9992);
    expect(unconfiguredRes.status).toBe(404);
    expect(unconfiguredRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(unconfiguredRes.headers.get('Vercel-Cache-Tag')).toBeNull();

    const errRes = await fetchR2CoverAssetResponse(9993);
    expect(errRes.status).toBe(502);
    expect(errRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(errRes.headers.get('Vercel-Cache-Tag')).toBeNull();

    const rejectRes = await fetchR2CoverAssetResponse(9994, () => ({}));
    expect(rejectRes.status).toBe(502);
    expect(rejectRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });
});
