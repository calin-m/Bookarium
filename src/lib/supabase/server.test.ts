import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { createClient } from './server';

vi.mock('@supabase/ssr', () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: vi.fn() },
  })),
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn(),
  headers: vi.fn(),
}));

describe('src/lib/supabase/server', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    vi.mocked(headers).mockResolvedValue(new Headers() as never);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('wires Next.js cookieStore getAll and setAll into createServerClient', async () => {
    const mockGetAll = vi.fn().mockReturnValue([{ name: 'sb-auth', value: 'token' }]);
    const mockSet = vi.fn();
    vi.mocked(cookies).mockResolvedValue({
      getAll: mockGetAll,
      set: mockSet,
    } as never);

    let capturedCookiesAdapter: {
      getAll: () => unknown[];
      setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
    } | null = null;

    vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
      capturedCookiesAdapter = options.cookies as never;
      return { auth: { getUser: vi.fn() } } as never;
    });

    const client = await createClient();
    expect(client).toBeDefined();
    expect(capturedCookiesAdapter).not.toBeNull();

    expect(capturedCookiesAdapter!.getAll()).toEqual([{ name: 'sb-auth', value: 'token' }]);
    capturedCookiesAdapter!.setAll([
      { name: 'sb-refresh', value: 'val-1', options: { path: '/' } },
    ]);
    expect(mockSet).toHaveBeenCalledWith('sb-refresh', 'val-1', { path: '/', secure: false });

    // Explicit secure: true enforces Secure flag on auth cookies over HTTPS
    vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
      capturedCookiesAdapter = options.cookies as never;
      return { auth: { getUser: vi.fn() } } as never;
    });
    await createClient({ secure: true });
    capturedCookiesAdapter!.setAll([
      { name: 'sb-refresh', value: 'val-https', options: { path: '/' } },
    ]);
    expect(mockSet).toHaveBeenLastCalledWith('sb-refresh', 'val-https', { path: '/', secure: true });
  });

  it('gracefully ignores cookieStore.set errors when called from a Server Component', async () => {
    vi.mocked(cookies).mockResolvedValue({
      getAll: vi.fn().mockReturnValue([]),
      set: vi.fn(() => {
        throw new Error('Cookies can only be modified in a Server Action or Route Handler');
      }),
    } as never);

    let capturedCookiesAdapter: {
      setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
    } | null = null;

    vi.mocked(createServerClient).mockImplementationOnce((_url, _key, options) => {
      capturedCookiesAdapter = options.cookies as never;
      return { auth: { getUser: vi.fn() } } as never;
    });

    await createClient();
    expect(() =>
      capturedCookiesAdapter!.setAll([{ name: 'sb-token', value: 'val', options: {} }])
    ).not.toThrow();
    const firstCallOptions = vi.mocked(createServerClient).mock.calls.at(-1)?.[2] as Record<
      string,
      unknown
    >;
    expect(firstCallOptions).not.toHaveProperty('global');
  });

  it('forwards sanitized User-Agent headers when server client options specify userAgent', async () => {
    vi.mocked(createServerClient).mockClear();
    await createClient({ userAgent: 'Mozilla/5.0\r\nTestAgent' });

    const callOptions = vi.mocked(createServerClient).mock.calls[0]?.[2] as {
      global?: { headers?: Record<string, string> };
    };
    const forwardedUa = callOptions?.global?.headers?.['user-agent'];
    expect(forwardedUa).toBeTruthy();
    expect(forwardedUa).not.toMatch(/[\r\n]/);
    expect(forwardedUa).toContain('Mozilla/5.0');
    expect(forwardedUa).toContain('TestAgent');
  });

  it('resolves protocol-aware secure cookie defaults across x-forwarded-proto, loopback hosts, production env, and rejected headers()', async () => {
    const setupCookieCapture = async (options?: { secure?: boolean }) => {
      const mockSet = vi.fn();
      vi.mocked(cookies).mockResolvedValueOnce({
        getAll: vi.fn().mockReturnValue([]),
        set: mockSet,
      } as never);
      let adapter: {
        setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
      } | null = null;
      vi.mocked(createServerClient).mockImplementationOnce((_url, _key, clientOpts) => {
        adapter = clientOpts.cookies as never;
        return { auth: { getUser: vi.fn() } } as never;
      });
      await createClient(options);
      adapter!.setAll([{ name: 'sb-test', value: 'v', options: { path: '/' } }]);
      return mockSet.mock.calls[0]?.[2] as { secure?: boolean };
    };

    // 1. x-forwarded-proto takes precedence when present
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ 'x-forwarded-proto': 'https', host: 'bookarium.app' }) as never
    );
    expect(await setupCookieCapture()).toEqual({ path: '/', secure: true });

    vi.stubEnv('NODE_ENV', 'production');
    vi.mocked(headers).mockResolvedValueOnce(
      new Headers({ 'x-forwarded-proto': 'http', host: 'bookarium.app' }) as never
    );
    expect(await setupCookieCapture()).toEqual({ path: '/', secure: false });

    // 2. Loopback hostnames force secure: false even in production without x-forwarded-proto
    for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) {
      vi.mocked(headers).mockResolvedValueOnce(new Headers({ host }) as never);
      expect(await setupCookieCapture()).toEqual({ path: '/', secure: false });
    }

    // 3. Non-loopback host in production falls back to secure: true
    vi.mocked(headers).mockResolvedValueOnce(new Headers({ host: 'bookarium.app' }) as never);
    expect(await setupCookieCapture()).toEqual({ path: '/', secure: true });

    // 4. Outside request scope (headers() rejects) falls back safely to NODE_ENV === 'production'
    vi.mocked(headers).mockRejectedValueOnce(new Error('Outside request scope'));
    expect(await setupCookieCapture()).toEqual({ path: '/', secure: true });

    vi.stubEnv('NODE_ENV', 'test');
    vi.mocked(headers).mockRejectedValueOnce(new Error('Outside request scope'));
    expect(await setupCookieCapture()).toEqual({ path: '/', secure: false });
  });
});

