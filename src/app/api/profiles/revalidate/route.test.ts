import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { profileRevalidateRateLimiter } from '@/lib/rate-limiter';
import * as supabaseClient from '@/lib/supabase/client';
import * as supabaseServer from '@/lib/supabase/server';
import * as nextCache from 'next/cache';
import * as profileLayoutUtils from '@/app/(app)/u/[username]/profile-layout-utils';

vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

describe('POST /api/profiles/revalidate', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(nextCache.revalidateTag).mockClear();
    vi.mocked(nextCache.revalidatePath).mockClear();
    profileRevalidateRateLimiter.reset();
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects unexpected query params with 400 and enforces rate limiting with 429', async () => {
    const badQueryRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate?username=alice', {
        method: 'POST',
      })
    );
    expect(badQueryRes.status).toBe(400);
    expect(badQueryRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    vi.spyOn(profileRevalidateRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 20,
      remaining: 0,
      resetMs: 15_000,
    });

    const limitedRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('Retry-After')).toBe('15');
  });

  it('blocks cross-site Sec-Fetch-Site and mismatched Origin headers with 403', async () => {
    const crossSiteRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'cross-site' },
      })
    );
    expect(crossSiteRes.status).toBe(403);

    const badOriginRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { origin: 'https://evil.example.com' },
      })
    );
    expect(badOriginRes.status).toBe(403);
  });

  it('returns 503 when Supabase is unconfigured and 401 when unauthenticated', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValueOnce(false);
    const unconfiguredRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
      })
    );
    expect(unconfiguredRes.status).toBe(503);

    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
      rpc: vi.fn(),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const unauthRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
      })
    );
    expect(unauthRes.status).toBe(401);
  });

  it('surgically evicts and revalidates caller handle and validated previousUsername only', async () => {
    const evictSpy = vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});
    const rpcMock = vi.fn().mockResolvedValue({
      data: [{ username: 'new_scholar' }],
      error: null,
    });
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
      },
      rpc: rpcMock,
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: 'Old_Scholar' }),
      })
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    const json = (await res.json()) as { revalidated: string[] };
    expect(json.revalidated).toEqual(['old_scholar', 'new_scholar']);
    expect(evictSpy).toHaveBeenCalledWith('old_scholar');
    expect(evictSpy).toHaveBeenCalledWith('new_scholar');
    expect(nextCache.revalidateTag).toHaveBeenCalledWith('scholar-profile:old_scholar', {
      expire: 0,
    });
    expect(nextCache.revalidateTag).toHaveBeenCalledWith('scholar-card:new_scholar', {
      expire: 0,
    });
    expect(nextCache.revalidatePath).toHaveBeenCalledWith('/u/old_scholar', 'layout');
    expect(nextCache.revalidatePath).toHaveBeenCalledWith('/u/new_scholar', 'layout');
  });

  it('ignores malformed previousUsername payloads while still revalidating live handle', async () => {
    const evictSpy = vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
      },
      rpc: vi.fn().mockResolvedValue({ data: { username: 'jane_austen' }, error: null }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ previousUsername: '../bad handle!' }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as { revalidated: string[] };
    expect(json.revalidated).toEqual(['jane_austen']);
    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(evictSpy).toHaveBeenCalledWith('jane_austen');
  });
});
