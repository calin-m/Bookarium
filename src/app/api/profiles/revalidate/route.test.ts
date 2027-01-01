import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST, maxDuration } from './route';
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
    expect(maxDuration).toBe(15);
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

  it('blocks cross-site Sec-Fetch-Site, same-site, mismatched Origin, headerless requests with 403, and non-JSON with 415', async () => {
    const crossSiteRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'cross-site' },
      })
    );
    expect(crossSiteRes.status).toBe(403);

    const sameSiteRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { 'sec-fetch-site': 'same-site' },
      })
    );
    expect(sameSiteRes.status).toBe(403);

    const headerlessRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
      })
    );
    expect(headerlessRes.status).toBe(403);

    const badOriginRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: { origin: 'https://evil.example.com' },
      })
    );
    expect(badOriginRes.status).toBe(403);

    const nonJsonRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'text/plain',
        },
        body: '{}',
      })
    );
    expect(nonJsonRes.status).toBe(415);
  });

  it('returns 503 when Supabase is unconfigured and 401 when unauthenticated', async () => {
    vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValueOnce(false);
    const unconfiguredRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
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
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
      })
    );
    expect(unauthRes.status).toBe(401);
  });

  it('surgically evicts and revalidates caller handle and vacated previousUsername only (blocks live-owner IDOR)', async () => {
    const evictSpy = vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});
    const rpcMock = vi.fn().mockImplementation(async (name: string) => {
      if (name === 'get_own_profile') {
        return { data: [{ username: 'new_scholar' }], error: null };
      }
      if (name === 'get_public_profile_by_username') {
        return { data: [], error: null };
      }
      return { data: null, error: null };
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
    expect(rpcMock).toHaveBeenCalledWith('get_public_profile_by_username', {
      target_username: 'old_scholar',
    });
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

    // Live public owner for previousUsername -> skipped (IDOR blocked)
    evictSpy.mockClear();
    const idorRpc = vi.fn().mockImplementation(async (name: string) => {
      if (name === 'get_own_profile') {
        return { data: [{ username: 'attacker' }], error: null };
      }
      if (name === 'get_public_profile_by_username') {
        return { data: [{ username: 'victim' }], error: null };
      }
      return { data: null, error: null };
    });
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-att' } }, error: null }),
      },
      rpc: idorRpc,
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const idorRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: 'victim' }),
      })
    );
    expect(idorRes.status).toBe(200);
    expect(((await idorRes.json()) as { revalidated: string[] }).revalidated).toEqual(['attacker']);
    expect(evictSpy).not.toHaveBeenCalledWith('victim');

    // RPC error verifying previousUsername -> fails closed (skips previousUsername)
    evictSpy.mockClear();
    const errRpc = vi.fn().mockImplementation(async (name: string) => {
      if (name === 'get_own_profile') {
        return { data: [{ username: 'caller' }], error: null };
      }
      return { data: null, error: { message: 'DB error' } };
    });
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-err' } }, error: null }),
      },
      rpc: errRpc,
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const errRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: 'other_scholar' }),
      })
    );
    expect(errRes.status).toBe(200);
    expect(((await errRes.json()) as { revalidated: string[] }).revalidated).toEqual(['caller']);
    expect(evictSpy).not.toHaveBeenCalledWith('other_scholar');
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
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: '../bad handle!' }),
      })
    );

    expect(res.status).toBe(200);
    const json = (await res.json()) as { revalidated: string[] };
    expect(json.revalidated).toEqual(['jane_austen']);
    expect(evictSpy).toHaveBeenCalledTimes(1);
    expect(evictSpy).toHaveBeenCalledWith('jane_austen');
  });

  it('CQ-10: allows canonical SITE_CONFIG.SITE_URL origin behind self-hosted reverse proxies without TRUSTED_PROXY_HOPS', async () => {
    const { SITE_CONFIG } = await import('@/config/site-config');
    const canonicalOrigin = SITE_CONFIG.SITE_URL.replace(/\/+$/, '');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL', '0');
    vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'false');
    vi.stubEnv('TRUSTED_PROXY_HOPS', '');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', canonicalOrigin);
    const evictSpy = vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-self' } }, error: null }),
      },
      rpc: vi.fn().mockResolvedValue({ data: { username: 'self_host' }, error: null }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    try {
      const res = await POST(
        new NextRequest('http://127.0.0.1:3000/api/profiles/revalidate', {
          method: 'POST',
          headers: {
            host: '127.0.0.1:3000',
            origin: canonicalOrigin,
            'sec-fetch-site': 'same-origin',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        })
      );
      expect(res.status).toBe(200);
      expect(evictSpy).toHaveBeenCalledWith('self_host');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('Batch D (SEC-L11): returns 413 on oversized Content-Length or streamed > 2048B bodies, blocks missing-profile callers from purging previousUsername, and enforces per-user rate limit', async () => {
    const evictSpy = vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-big' } }, error: null }),
      },
      rpc: vi.fn().mockImplementation(async (name: string) => {
        if (name === 'get_own_profile') return { data: [], error: null };
        return { data: [], error: null };
      }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    // 1. Oversized Content-Length header -> 413 no-store
    const clRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'content-length': '4096',
        },
        body: '{}',
      })
    );
    expect(clRes.status).toBe(413);
    expect(clRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');

    // 2. Oversized streamed JSON body (> 2048 bytes) -> 413 no-store
    const hugeBody = JSON.stringify({ previousUsername: 'alice', pad: 'x'.repeat(2500) });
    const streamRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: hugeBody,
      })
    );
    expect(streamRes.status).toBe(413);

    // 3. Authenticated user with no profile row cannot purge arbitrary previousUsername
    const noProfRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: 'vacated_handle' }),
      })
    );
    expect(noProfRes.status).toBe(200);
    expect(((await noProfRes.json()) as { revalidated: string[] }).revalidated).toEqual([]);
    expect(evictSpy).not.toHaveBeenCalled();

    // 4. Per-user rate limit rejects IP-rotating authenticated caller
    vi.spyOn(profileRevalidateRateLimiter, 'check').mockImplementation((key: string) => ({
      success: key !== 'user:u-big',
      limit: 20,
      remaining: key === 'user:u-big' ? 0 : 19,
      resetMs: 12_000,
    }));
    const userLimitRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.99',
        },
        body: '{}',
      })
    );
    expect(userLimitRes.status).toBe(429);
  });

  it('handles invalid JSON, non-object JSON, ownership RPC throw, request.text fallback, and unhandled 503 catch', async () => {
    vi.spyOn(profileLayoutUtils, 'evictServerProfileCache').mockImplementation(() => {});

    // 1. Invalid JSON & array JSON payloads both fall back safely to own handle only
    vi.spyOn(supabaseServer, 'createClient').mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-json' } }, error: null }),
      },
      rpc: vi.fn().mockImplementation(async (name: string) => {
        if (name === 'get_own_profile') return { data: [{ username: 'json_user' }], error: null };
        throw new Error('ownership RPC exploded');
      }),
    } as unknown as Awaited<ReturnType<typeof supabaseServer.createClient>>);

    const badJsonRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: '{not-json',
      })
    );
    expect(badJsonRes.status).toBe(200);
    expect(((await badJsonRes.json()) as { revalidated: string[] }).revalidated).toEqual([
      'json_user',
    ]);

    const arrJsonRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: '["not-an-object"]',
      })
    );
    expect(arrJsonRes.status).toBe(200);

    // 2. Ownership RPC throw fails closed without returning 500
    const throwOwnershipRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ previousUsername: 'other_user' }),
      })
    );
    expect(throwOwnershipRes.status).toBe(200);
    expect(((await throwOwnershipRes.json()) as { revalidated: string[] }).revalidated).toEqual([
      'json_user',
    ]);

    // 3. Outer unhandled error returns 503 no-store
    vi.spyOn(supabaseServer, 'createClient').mockRejectedValueOnce(new Error('auth outage'));
    const outageRes = await POST(
      new NextRequest('http://localhost:3000/api/profiles/revalidate', {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/json',
        },
        body: '{}',
      })
    );
    expect(outageRes.status).toBe(503);
    expect(outageRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });
});
