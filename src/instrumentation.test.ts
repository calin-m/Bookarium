import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatSanitizedRequestErrorLog,
  onRequestError,
  register,
} from './instrumentation';

describe('src/instrumentation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes a no-op register() hook', () => {
    expect(() => register()).not.toThrow();
  });

  it('strips query strings and hashes and omits headers/cookies from formatted error logs', () => {
    const err = Object.assign(new Error('Database timeout'), { digest: 'DIGEST_123' });
    const log = formatSanitizedRequestErrorLog(
      err,
      {
        path: '/auth/callback?token_hash=secret-token&code=pkce-code&next=/account#frag',
        method: 'get',
        headers: {
          cookie: 'sb-access-token=super-secret',
          authorization: 'Bearer secret',
        },
      },
      {
        routerKind: 'App Router',
        routePath: '/auth/callback?foo=bar',
        routeType: 'route',
      }
    );

    expect(log).toEqual({
      level: 'error',
      event: 'nextjs.request_error',
      method: 'GET',
      path: '/auth/callback',
      routerKind: 'App Router',
      routePath: '/auth/callback',
      routeType: 'route',
      digest: 'DIGEST_123',
      message: 'Database timeout',
    });
    expect(JSON.stringify(log)).not.toContain('secret-token');
    expect(JSON.stringify(log)).not.toContain('pkce-code');
    expect(JSON.stringify(log)).not.toContain('sb-access-token');
  });

  it('emits single-line structured JSON via console.error in onRequestError() and normalizes non-Error values', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    onRequestError(
      'plain string failure',
      { path: '/read/1342?s=token', method: 'GET' },
      { routerKind: 'App Router', routePath: '/read/[id]', routeType: 'render' }
    );

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const parsed = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(parsed.level).toBe('error');
    expect(parsed.event).toBe('nextjs.request_error');
    expect(parsed.path).toBe('/read/1342');
    expect(parsed.digest).toBeNull();
    expect(parsed.message).toBe('plain string failure');
  });
});
