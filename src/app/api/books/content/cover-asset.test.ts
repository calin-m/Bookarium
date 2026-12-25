import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CONTENT_COVER_CACHE_CONTROL,
  DEFAULT_R2_COVER_HEADERS,
  fetchR2CoverAssetResponse,
} from './cover-asset';
import * as r2Client from '@/lib/r2-client';

describe('cover-asset standalone R2 cover streaming helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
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

  it('streams verified R2 cover bytes and maps missing, unconfigured, and upstream failure states cleanly', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    vi.spyOn(r2Client, 'fetchR2CoverBytes')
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

    const missRes = await fetchR2CoverAssetResponse(1342);
    expect(missRes.status).toBe(404);
    expect(missRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    const unconfiguredRes = await fetchR2CoverAssetResponse(1342);
    expect(unconfiguredRes.status).toBe(404);

    const errRes = await fetchR2CoverAssetResponse(1342);
    expect(errRes.status).toBe(502);

    const rejectRes = await fetchR2CoverAssetResponse(1342, () => ({}));
    expect(rejectRes.status).toBe(502);
  });
});
