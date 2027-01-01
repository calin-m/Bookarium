import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SERVER_ALERT_COOLDOWN_MS,
  SERVER_ALERT_GLOBAL_MAX_PER_WINDOW,
  extractSanitizedErrorMessage,
  parseSafeAlertWebhookUrl,
  reportServerError,
  resetServerErrorAlertThrottleForTests,
  shouldEmitWebhookAlert,
  stripPathQueryAndHash,
} from './server-error-reporter';

describe('src/lib/server-error-reporter', () => {
  const originalWebhook = process.env.ERROR_ALERT_WEBHOOK_URL;

  beforeEach(() => {
    resetServerErrorAlertThrottleForTests();
    delete process.env.ERROR_ALERT_WEBHOOK_URL;
  });

  afterEach(() => {
    if (originalWebhook === undefined) {
      delete process.env.ERROR_ALERT_WEBHOOK_URL;
    } else {
      process.env.ERROR_ALERT_WEBHOOK_URL = originalWebhook;
    }
    vi.restoreAllMocks();
  });

  it('strips query strings and hashes and sanitizes error messages', () => {
    expect(stripPathQueryAndHash('/auth/callback?token_hash=abc#frag')).toBe('/auth/callback');
    expect(stripPathQueryAndHash('?only=query')).toBe('/');
    expect(stripPathQueryAndHash('/page#only-hash')).toBe('/page');
    expect(stripPathQueryAndHash('')).toBe('/');
    expect(extractSanitizedErrorMessage(new Error('Line1\nLine2\tLine3'))).toBe('Line1 Line2 Line3');
    expect(extractSanitizedErrorMessage('   ', 'empty-fallback')).toBe('empty-fallback');
    expect(extractSanitizedErrorMessage('string boom')).toBe('string boom');
    expect(extractSanitizedErrorMessage(null, 'fallback')).toBe('fallback');
  });

  it('validates webhook URLs strictly to public HTTPS hosts without credentials', () => {
    expect(parseSafeAlertWebhookUrl(undefined)).toBeNull();
    expect(parseSafeAlertWebhookUrl('')).toBeNull();
    expect(parseSafeAlertWebhookUrl('not-a-valid-url')).toBeNull();
    expect(parseSafeAlertWebhookUrl('http://alerts.example.test/webhook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://user:pass@alerts.example.test/webhook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://localhost/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://127.0.0.1/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://10.0.0.5/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://100.64.0.1/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://172.16.0.1/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://192.168.1.10/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://169.254.169.254/latest/meta-data')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://[::1]/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://[fd00::1]/hook')).toBeNull();
    expect(parseSafeAlertWebhookUrl('https://[2606:4700::1]/hook')?.hostname).toBe(
      '[2606:4700::1]'
    );
    expect(parseSafeAlertWebhookUrl('https://alerts.example.test/webhook')?.hostname).toBe(
      'alerts.example.test'
    );
  });

  it('enforces per-fingerprint 15m cooldown, evicts oldest fingerprints past 256 entries, and enforces global 3/15m ceiling', () => {
    const t0 = 1_700_000_000_000;
    expect(shouldEmitWebhookAlert('fp-a', t0)).toBe(true);
    expect(shouldEmitWebhookAlert('fp-a', t0 + 1000)).toBe(false);
    expect(shouldEmitWebhookAlert('fp-b', t0 + 2000)).toBe(true);
    expect(shouldEmitWebhookAlert('fp-c', t0 + 3000)).toBe(true);
    expect(SERVER_ALERT_GLOBAL_MAX_PER_WINDOW).toBe(3);
    expect(shouldEmitWebhookAlert('fp-d', t0 + 4000)).toBe(false);

    // After cooldown expires, alerts resume and stale fingerprints are pruned
    expect(shouldEmitWebhookAlert('fp-a', t0 + SERVER_ALERT_COOLDOWN_MS + 1)).toBe(true);

    // Evicts oldest active fingerprint when map exceeds 256 entries
    const g = globalThis as typeof globalThis & {
      __bookariumServerAlertThrottle?: {
        byFingerprint: Map<string, number>;
        globalTimestamps: number[];
      };
    };
    const state = g.__bookariumServerAlertThrottle!;
    state.byFingerprint.clear();
    state.globalTimestamps = [];
    for (let i = 0; i < 256; i += 1) {
      state.byFingerprint.set(`seed-${i}`, t0 + SERVER_ALERT_COOLDOWN_MS + 10);
    }
    expect(shouldEmitWebhookAlert('fp-overflow', t0 + SERVER_ALERT_COOLDOWN_MS + 20)).toBe(true);
    expect(state.byFingerprint.size).toBe(256);
    expect(state.byFingerprint.has('fp-overflow')).toBe(true);
  });

  it('logs sanitized JSON and dispatches webhook only when configured and safe', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    reportServerError({
      event: 'api.books_error',
      route: '/api/books?search=secret',
      method: 'GET',
      reason: 'supabase_timeout',
      status: 504,
      error: new Error('statement timeout'),
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const firstLog = JSON.parse(String(errorSpy.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(firstLog.route).toBe('/api/books');
    expect(firstLog.status).toBe(504);
    expect(fetchMock).not.toHaveBeenCalled();

    process.env.ERROR_ALERT_WEBHOOK_URL = 'https://alerts.example.test/webhook';
    reportServerError({
      event: 'api.books_error',
      route: '/api/books',
      method: 'GET',
      reason: 'supabase_timeout',
      status: 504,
      message: 'DB timeout',
    });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://alerts.example.test/webhook');

    // Duplicate fingerprint suppressed
    reportServerError({
      event: 'api.books_error',
      route: '/api/books',
      method: 'GET',
      reason: 'supabase_timeout',
      status: 504,
      message: 'DB timeout',
    });
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Webhook network failure never throws
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    expect(() =>
      reportServerError({
        event: 'api.other_error',
        route: '/api/books/content',
        reason: 'r2_down',
        message: 'R2 error',
      })
    ).not.toThrow();
    await Promise.resolve();
    vi.unstubAllGlobals();
  });
});
