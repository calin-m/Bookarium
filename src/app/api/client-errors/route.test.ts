import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { clientErrorsRateLimiter } from '@/lib/rate-limiter';
import { reportServerError } from '@/lib/server-error-reporter';
import { POST } from './route';

vi.mock('@/lib/server-error-reporter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/server-error-reporter')>();
  return {
    ...actual,
    reportServerError: vi.fn(),
  };
});

function buildRequest(
  body: string | null,
  headers: Record<string, string> = {}
): NextRequest {
  return new NextRequest('https://bookarium.example/api/client-errors', {
    method: 'POST',
    headers: {
      origin: 'https://bookarium.example',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.10',
      ...headers,
    },
    body: body ?? undefined,
  });
}

describe('POST /api/client-errors', () => {
  beforeEach(() => {
    clientErrorsRateLimiter.reset();
    vi.mocked(reportServerError).mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects bots (403), cross-origin requests (403), invalid content-types (415), and oversized bodies (413)', async () => {
    const botRes = await POST(
      buildRequest(JSON.stringify({ kind: 'boundary', message: 'boom' }), {
        'user-agent': 'GPTBot/1.0',
      })
    );
    expect(botRes.status).toBe(403);

    const crossRes = await POST(
      buildRequest(JSON.stringify({ kind: 'boundary', message: 'boom' }), {
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
      })
    );
    expect(crossRes.status).toBe(403);

    const badTypeRes = await POST(
      buildRequest('kind=boundary', { 'content-type': 'application/x-www-form-urlencoded' })
    );
    expect(badTypeRes.status).toBe(415);

    const bigRes = await POST(buildRequest('x'.repeat(2500)));
    expect(bigRes.status).toBe(413);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('enforces isolated 10 req/min rate limiter', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await POST(
        buildRequest(JSON.stringify({ kind: 'boundary', message: `err-${i}`, path: '/' }))
      );
      expect(res.status).toBe(204);
    }
    const blocked = await POST(
      buildRequest(JSON.stringify({ kind: 'boundary', message: 'err-11', path: '/' }))
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
  });

  it('drops /auth/* paths and malformed payloads silently with 204', async () => {
    const authRes = await POST(
      buildRequest(
        JSON.stringify({ kind: 'boundary', message: 'token leak?', path: '/auth/verify' })
      )
    );
    expect(authRes.status).toBe(204);

    const badJsonRes = await POST(buildRequest('{not-json'));
    expect(badJsonRes.status).toBe(204);

    const badKindRes = await POST(
      buildRequest(JSON.stringify({ kind: 'unknown_kind', message: 'nope', path: '/' }))
    );
    expect(badKindRes.status).toBe(204);

    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('forwards valid sanitized beacons to reportServerError and returns 204 no-store', async () => {
    const res = await POST(
      buildRequest(
        JSON.stringify({
          kind: 'chunk_load',
          boundary: 'app-error',
          name: 'ChunkLoadError',
          message: 'Loading chunk 99 failed https://example.com/path?token=abc',
          digest: 'DIG-1',
          path: '/read/1342?s=secret',
        }),
        { 'content-type': 'text/plain;charset=UTF-8' }
      )
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(reportServerError).toHaveBeenCalledWith({
      event: 'client.runtime_error',
      route: '/read/1342',
      reason: 'chunk_load:app-error',
      digest: 'DIG-1',
      message: 'ChunkLoadError: Loading chunk 99 failed [url]',
      notifyWebhook: true,
    });
  });

  it('handles content-length > limit, fallback request.text() bodies, empty/array/non-slash/blank-message beacons, and stream errors safely', async () => {
    // 1. Content-Length header exceeding MAX_CLIENT_ERROR_BODY_BYTES -> 413 immediately
    const overLenRes = await POST(
      buildRequest('{}', { 'content-length': '99999' })
    );
    expect(overLenRes.status).toBe(413);

    // 2. Missing body / empty body -> 204
    const emptyRes = await POST(buildRequest('   '));
    expect(emptyRes.status).toBe(204);

    // 3. Array JSON payload -> 204
    const arrayRes = await POST(buildRequest('[{"kind":"boundary"}]'));
    expect(arrayRes.status).toBe(204);

    // 4. Blank message -> 204
    const blankMsgRes = await POST(
      buildRequest(JSON.stringify({ kind: 'window_error', message: '   ', path: 'no-slash' }))
    );
    expect(blankMsgRes.status).toBe(204);
    expect(reportServerError).not.toHaveBeenCalled();

    // 5. Fallback request.text() path when request.body is null/missing getReader
    const textFallbackReq = {
      method: 'POST',
      url: 'https://bookarium.example/api/client-errors',
      headers: new Headers({
        origin: 'https://bookarium.example',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.50',
      }),
      body: null,
      text: async () =>
        JSON.stringify({
          kind: 'unhandled_rejection',
          message: 'Promise failed',
          path: 'relative',
          boundary: '   ',
        }),
    } as unknown as NextRequest;
    const textFallbackRes = await POST(textFallbackReq);
    expect(textFallbackRes.status).toBe(204);
    expect(reportServerError).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'client.runtime_error',
        route: '/',
        reason: 'unhandled_rejection',
        message: 'Promise failed',
        notifyWebhook: false,
      })
    );

    // 6. Fallback request.text() oversized -> 413
    const bigTextReq = {
      method: 'POST',
      url: 'https://bookarium.example/api/client-errors',
      headers: new Headers({
        origin: 'https://bookarium.example',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.51',
      }),
      body: null,
      text: async () => 'z'.repeat(2500),
    } as unknown as NextRequest;
    expect((await POST(bigTextReq)).status).toBe(413);

    // 7. Stream read throwing -> 204 safely without crashing
    const errReq = {
      method: 'POST',
      url: 'https://bookarium.example/api/client-errors',
      headers: new Headers({
        origin: 'https://bookarium.example',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.52',
      }),
      body: null,
      text: async () => {
        throw new Error('Aborted stream');
      },
    } as unknown as NextRequest;
    expect((await POST(errReq)).status).toBe(204);
  });
});
