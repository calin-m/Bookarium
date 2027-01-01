import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createServerClient } from '@supabase/ssr';
import { NextRequest } from 'next/server';
import {
  extractSupabaseSessionExpiresAtMs,
  SESSION_REFRESH_MARGIN_MS,
  updateSession,
} from './middleware';

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(),
}));

describe('src/lib/supabase/middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('bypasses Supabase client creation when environment variables are missing', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    try {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      const req = new NextRequest('https://bookarium.app/bookshelf');
      const res = await updateSession(req);

      expect(res.status).toBe(200);
      expect(createServerClient).not.toHaveBeenCalled();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('short-circuits createServerClient when local session cookie expires_at or JWT exp is fresh beyond margin', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    const toBase64Url = (input: string) =>
      Buffer.from(input, 'utf-8').toString('base64url');

    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const freshExpiresAt = nowSec + 3600;
      const freshPayload = `base64-${toBase64Url(JSON.stringify({ access_token: 'tok', expires_at: freshExpiresAt }))}`;

      expect(
        extractSupabaseSessionExpiresAtMs([{ name: 'sb-project-auth-token', value: freshPayload }])
      ).toBe(freshExpiresAt * 1000);

      const freshReq = new NextRequest('https://bookarium.app/', {
        headers: { cookie: `sb-project-auth-token=${freshPayload}` },
      });
      const freshRes = await updateSession(freshReq);
      expect(freshRes.status).toBe(200);
      expect(createServerClient).not.toHaveBeenCalled();

      // Chunked .0/.1 base64- cookie
      const mid = Math.floor(freshPayload.length / 2);
      const chunk0 = freshPayload.slice(0, mid);
      const chunk1 = freshPayload.slice(mid);
      const chunkedReq = new NextRequest('https://bookarium.app/', {
        headers: {
          cookie: `sb-project-auth-token.0=${chunk0}; sb-project-auth-token.1=${chunk1}`,
        },
      });
      expect((await updateSession(chunkedReq)).status).toBe(200);
      expect(createServerClient).not.toHaveBeenCalled();

      // Non-contiguous chunk returns null and fails safe into refresh
      expect(
        extractSupabaseSessionExpiresAtMs([
          { name: 'sb-project-auth-token.0', value: chunk0 },
          { name: 'sb-project-auth-token.2', value: chunk1 },
        ])
      ).toBeNull();

      // JWT payload exp fallback (no expires_at field)
      const jwt = `${toBase64Url('{"alg":"HS256"}')}.${toBase64Url(JSON.stringify({ exp: freshExpiresAt }))}.sig`;
      const jwtOnlyCookie = JSON.stringify({ access_token: jwt });
      expect(
        extractSupabaseSessionExpiresAtMs([{ name: 'sb-project-auth-token', value: jwtOnlyCookie }])
      ).toBe(freshExpiresAt * 1000);

      // SEC-M1: When both expires_at and JWT exp are present, clamp to Math.min(expires_at, jwt.exp)
      const earlierJwtExp = nowSec + 10;
      const earlierJwt = `${toBase64Url('{"alg":"HS256"}')}.${toBase64Url(JSON.stringify({ exp: earlierJwtExp }))}.sig`;
      const inflatedCookie = JSON.stringify({
        access_token: earlierJwt,
        expires_at: nowSec + 7200,
      });
      expect(
        extractSupabaseSessionExpiresAtMs([{ name: 'sb-project-auth-token', value: inflatedCookie }])
      ).toBe(earlierJwtExp * 1000);
      const jwtReq = new NextRequest('https://bookarium.app/', {
        headers: { cookie: `sb-project-auth-token=${encodeURIComponent(jwtOnlyCookie)}` },
      });
      expect((await updateSession(jwtReq)).status).toBe(200);
      expect(createServerClient).not.toHaveBeenCalled();

      // Near-expiry (<= SESSION_REFRESH_MARGIN_MS) calls getSession(), not getUser()
      const nearExpirySec = nowSec + Math.floor(SESSION_REFRESH_MARGIN_MS / 1000) - 10;
      const nearExpiryPayload = `base64-${toBase64Url(JSON.stringify({ access_token: 'tok', expires_at: nearExpirySec }))}`;
      const getSessionMock = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
      const getUserMock = vi.fn();
      vi.mocked(createServerClient).mockImplementationOnce(() => {
        return {
          auth: {
            getSession: getSessionMock,
            getUser: getUserMock,
          },
        } as never;
      });

      const expiringReq = new NextRequest('https://bookarium.app/', {
        headers: { cookie: `sb-project-auth-token=${nearExpiryPayload}` },
      });
      expect((await updateSession(expiringReq)).status).toBe(200);
      expect(createServerClient).toHaveBeenCalledTimes(1);
      expect(getSessionMock).toHaveBeenCalledTimes(1);
      expect(getUserMock).not.toHaveBeenCalled();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('propagates request and response cookies and refreshes auth user session', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    try {
      let capturedCookies: {
        getAll: () => unknown[];
        setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
      } | null = null;

      vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
        capturedCookies = options.cookies as never;
        return {
          auth: {
            getSession: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null }),
          },
        } as never;
      });

      const req = new NextRequest('https://bookarium.app/account', {
        headers: { cookie: 'sb-project-auth-token=jwt-initial' },
      });
      const res = await updateSession(req);

      expect(res.status).toBe(200);
      expect(capturedCookies).not.toBeNull();
      expect(Array.isArray(capturedCookies!.getAll())).toBe(true);

      capturedCookies!.setAll([
        { name: 'sb-project-auth-token.0', value: 'jwt-chunk-0', options: { path: '/' } },
        { name: 'sb-project-auth-token.1', value: '', options: { path: '/', maxAge: 0 } },
      ]);
      expect(req.cookies.get('sb-project-auth-token.0')?.value).toBe('jwt-chunk-0');

      // When all cookie values are empty (failed/raced server refresh), setAll must ignore the deletion
      capturedCookies!.setAll([
        { name: 'sb-project-auth-token.0', value: '', options: { path: '/', maxAge: 0 } },
        { name: 'sb-project-auth-token.1', value: '', options: { path: '/', maxAge: 0 } },
      ]);
      expect(req.cookies.get('sb-project-auth-token.0')?.value).toBe('jwt-chunk-0');
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('bypasses Supabase client creation for anonymous requests or PKCE code-verifier-only cookies', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    try {
      const req = new NextRequest('https://bookarium.app/catalog', {
        headers: {
          cookie:
            'bookarium-geo-country=US; sb-project-auth-token-code-verifier=pkce-verifier-123',
        },
      });
      const res = await updateSession(req);

      expect(res.status).toBe(200);
      expect(createServerClient).not.toHaveBeenCalled();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('suppresses auth.getSession rejections without failing route navigation', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    try {
      vi.mocked(createServerClient).mockImplementationOnce(() => {
        return {
          auth: {
            getSession: vi.fn().mockRejectedValue(new Error('Upstream timeout')),
          },
        } as never;
      });

      const req = new NextRequest('https://bookarium.app/', {
        headers: { cookie: 'sb-project-auth-token=jwt-initial' },
      });
      const res = await updateSession(req);
      expect(res.status).toBe(200);
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('forwards sanitized User-Agent headers and does NOT stamp bookarium-client-ip-sync on rotated SSR auth cookies', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    try {
      let capturedOptions: Record<string, unknown> | undefined;
      vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
        capturedOptions = options as unknown as Record<string, unknown>;
        return {
          auth: {
            getSession: vi.fn(async () => {
              const cookiesAdapter = options.cookies as unknown as {
                setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
              };
              cookiesAdapter.setAll([
                { name: 'sb-project-auth-token', value: 'rotated-jwt', options: { path: '/' } },
              ]);
              return { data: { session: { user: { id: 'u1' } } }, error: null };
            }),
          },
        } as never;
      });

      const req = new NextRequest('https://bookarium.app/account', {
        headers: {
          cookie: 'sb-project-auth-token=jwt-initial',
        },
      });
      const origHeadersGet = req.headers.get.bind(req.headers);
      vi.spyOn(req.headers, 'get').mockImplementation((name) =>
        name.toLowerCase() === 'user-agent'
          ? 'Mozilla/5.0 Chrome/131.0.0.0\r\nInjected: bad'
          : origHeadersGet(name)
      );
      const res = await updateSession(req);

      expect(res.status).toBe(200);
      expect(
        (capturedOptions?.global as { headers?: Record<string, string> })?.headers?.['user-agent']
      ).toBe('Mozilla/5.0 Chrome/131.0.0.0 Injected: bad');
      expect(res.cookies.get('bookarium-client-ip-sync')).toBeUndefined();
      expect(res.cookies.get('sb-project-auth-token')?.value).toBe('rotated-jwt');

      // Deleting-only setAll must NOT set bookarium-client-ip-sync
      vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
        return {
          auth: {
            getSession: vi.fn(async () => {
              const cookiesAdapter = options.cookies as unknown as {
                setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
              };
              cookiesAdapter.setAll([
                { name: 'sb-project-auth-token', value: '', options: { path: '/', maxAge: 0 } },
              ]);
              return { data: { session: null }, error: { status: 403 } };
            }),
          },
        } as never;
      });

      const revokedReq = new NextRequest('https://bookarium.app/account', {
        headers: { cookie: 'sb-project-auth-token=jwt-revoked' },
      });
      const revokedRes = await updateSession(revokedReq);
      expect(revokedRes.cookies.get('bookarium-client-ip-sync')).toBeUndefined();
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });

  it('fails safe to null on malformed URI encoding, invalid base64 JSON, malformed JWTs, and missing .0 chunks', () => {
    const toBase64Url = (input: string) => Buffer.from(input, 'utf-8').toString('base64url');

    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token', value: '%E0%A4%A' },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token', value: 'base64-!!!not-valid-base64!!!' },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token', value: `base64-${toBase64Url('{not-json')}` },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        {
          name: 'sb-project-auth-token',
          value: JSON.stringify({ access_token: `hdr.${toBase64Url('{bad-jwt-json')}.sig` }),
        },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token.1', value: 'chunk-without-zero' },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token', value: JSON.stringify({ access_token: 'opaque-no-exp' }) },
      ])
    ).toBeNull();
    expect(
      extractSupabaseSessionExpiresAtMs([
        { name: 'sb-project-auth-token', value: 'null' },
      ])
    ).toBeNull();
  });

  it('sets secure=true on rotated response cookies when options.secure or HTTPS request requires it', async () => {
    const origUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const origKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';

    try {
      vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
        return {
          auth: {
            getSession: vi.fn(async () => {
              const cookiesAdapter = options.cookies as unknown as {
                setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
              };
              cookiesAdapter.setAll([
                { name: 'sb-project-auth-token', value: 'fresh-jwt', options: { path: '/', secure: true } },
              ]);
              return { data: { session: { user: { id: 'u1' } } }, error: null };
            }),
          },
        } as never;
      });

      const req = new NextRequest('https://bookarium.app/account', {
        headers: {
          cookie: 'sb-project-auth-token=stale-jwt',
          'x-forwarded-proto': 'https',
        },
      });
      const res = await updateSession(req);
      const setCookie = res.headers.get('set-cookie') || '';
      expect(setCookie).toContain('sb-project-auth-token=fresh-jwt');
      expect(setCookie.toLowerCase()).toContain('secure');
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = origUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = origKey;
    }
  });
});

