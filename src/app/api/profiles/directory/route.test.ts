import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileDirectoryRateLimiter } from '@/lib/rate-limiter';

const mockRpc = vi.fn();
const mockIsSupabaseConfigured = vi.fn(() => true);

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => mockIsSupabaseConfigured(),
  createClient: () => ({
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

const mockReportServerError = vi.fn();
vi.mock('@/lib/server-error-reporter', () => ({
  reportServerError: (...args: unknown[]) => mockReportServerError(...args),
}));

import { GET } from './route';

function clearDirectoryCache() {
  const g = globalThis as typeof globalThis & {
    __bookariumScholarDirectoryCache?: Map<string, unknown>;
    __bookariumScholarDirectoryInFlight?: Map<string, unknown>;
  };
  g.__bookariumScholarDirectoryCache?.clear();
  g.__bookariumScholarDirectoryInFlight?.clear();
}

describe('GET /api/profiles/directory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    profileDirectoryRateLimiter.reset();
    clearDirectoryCache();
    mockIsSupabaseConfigured.mockReturnValue(true);
  });

  it('blocks disallowed scraper bots with 403 private, no-store', async () => {
    const req = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1', {
      headers: { 'user-agent': 'GPTBot/1.0' },
    });
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  it('rejects unexpected search params and out-of-range page numbers with 400 no-store', async () => {
    const searchReq = new NextRequest(
      'https://bookarium.vercel.app/api/profiles/directory?page=1&q=austen'
    );
    expect((await GET(searchReq)).status).toBe(400);

    const zeroReq = new NextRequest(
      'https://bookarium.vercel.app/api/profiles/directory?page=0'
    );
    expect((await GET(zeroReq)).status).toBe(400);

    const overflowReq = new NextRequest(
      'https://bookarium.vercel.app/api/profiles/directory?page=11'
    );
    expect((await GET(overflowReq)).status).toBe(400);
  });

  it('returns 429 when profileDirectoryRateLimiter is exhausted', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    for (let i = 0; i < 60; i++) {
      profileDirectoryRateLimiter.check('198.51.100.1');
    }
    const req = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1', {
      headers: { 'x-forwarded-for': '198.51.100.1' },
    });
    const res = await GET(req);
    expect(res.status).toBe(429);
  });

  it('returns Edge-cached non-bio scholar cards and serves warm isolate cache hits', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          username: 'alice_scholar',
          display_name: 'Alice Scholar',
          bio: 'Should NEVER be leaked to directory DTO',
          bio_book_id: 1342,
          bio_book_title: 'Pride and Prejudice',
          bio_book_author: 'Jane Austen',
          pinned_accolade_ids: ['seasonal-anthologist'],
          public_shelf_count: 2,
          updated_at: '2027-01-01T12:00:00Z',
          total_count: 30,
        },
      ],
      error: null,
    });

    const req1 = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1');
    const res1 = await GET(req1);
    expect(res1.status).toBe(200);
    expect(res1.headers.get('cache-control')).toContain('s-maxage=600');
    expect(res1.headers.get('vercel-cache-tag')).toBe('scholar-directory');

    const body1 = await res1.json();
    expect(body1.page).toBe(1);
    expect(body1.totalPages).toBe(2);
    expect(body1.hasNextPage).toBe(true);
    expect(body1.scholars).toHaveLength(1);
    expect(body1.scholars[0].username).toBe('alice_scholar');
    expect(body1.scholars[0]).not.toHaveProperty('bio');

    // Second request hits bounded isolate LRU
    const req2 = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1');
    const res2 = await GET(req2);
    expect(res2.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('returns empty 200 no-store in Mode 0 when Supabase is unconfigured', async () => {
    mockIsSupabaseConfigured.mockReturnValue(false);
    const req = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const body = await res.json();
    expect(body.scholars).toEqual([]);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('fails closed with 503 no-store and reports server error on RPC failure', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    const req = new NextRequest('https://bookarium.vercel.app/api/profiles/directory?page=1');
    const res = await GET(req);
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(mockReportServerError).toHaveBeenCalledTimes(1);
  });
});
