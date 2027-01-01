import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CHUNK_RELOAD_STORAGE_KEY,
  MAX_CLIENT_ERROR_BEACONS_PER_SESSION,
  attemptOneTimeChunkReload,
  installGlobalClientErrorHandlers,
  isChunkLoadError,
  reportClientError,
  resetClientErrorReporterForTests,
} from './client-error-reporter';

describe('src/lib/client-error-reporter', () => {
  const originalSendBeacon = navigator.sendBeacon;
  const originalWebdriver = Object.getOwnPropertyDescriptor(window.navigator, 'webdriver');
  const originalOnLine = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

  beforeEach(() => {
    window.sessionStorage.clear();
    resetClientErrorReporterForTests();
    Object.defineProperty(window.navigator, 'webdriver', {
      value: false,
      configurable: true,
    });
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'sendBeacon', {
      value: originalSendBeacon,
      configurable: true,
      writable: true,
    });
    if (originalWebdriver) {
      Object.defineProperty(window.navigator, 'webdriver', originalWebdriver);
    }
    if (originalOnLine) {
      Object.defineProperty(window.navigator, 'onLine', originalOnLine);
    }
    window.sessionStorage.clear();
    resetClientErrorReporterForTests();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('detects ChunkLoadError and performs at most one online reload per pathname', () => {
    expect(isChunkLoadError(Object.assign(new Error('x'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 12 failed'))).toBe(true);
    expect(isChunkLoadError(new Error('plain error'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);

    const reload = vi.fn();
    const chunkErr = Object.assign(new Error('Loading chunk 12 failed'), {
      name: 'ChunkLoadError',
    });
    expect(attemptOneTimeChunkReload(chunkErr, reload)).toBe(true);
    expect(window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe(window.location.pathname);
    expect(attemptOneTimeChunkReload(chunkErr, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // Offline skips chunk reload cleanly
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    expect(attemptOneTimeChunkReload(chunkErr, reload)).toBe(false);
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  });

  it('handles unhandledrejection events, string reasons, query/hash stripping, and fetch/sendBeacon errors', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('network fail')).mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const sendBeacon = vi.fn().mockImplementation(() => {
      throw new Error('beacon blocked');
    });
    Object.defineProperty(navigator, 'sendBeacon', {
      value: sendBeacon,
      configurable: true,
      writable: true,
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.01);

    const dispose = installGlobalClientErrorHandlers();

    const makeRejectionEvent = (reason: unknown) => {
      const ev = new Event('unhandledrejection') as Event & { reason: unknown };
      Object.defineProperty(ev, 'reason', { value: reason });
      return ev;
    };

    window.dispatchEvent(makeRejectionEvent('Plain rejection https://example.test/x?token=secret'));
    window.dispatchEvent(makeRejectionEvent(new Error('Error rejection')));
    window.dispatchEvent(makeRejectionEvent({ nonError: true }));
    await Promise.resolve();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const firstBody = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit)?.body));
    expect(firstBody.message).toContain('[url]');
    expect(firstBody.message).not.toContain('token=secret');

    // Empty message & relative path handling
    expect(
      reportClientError({
        kind: 'boundary',
        message: 'after-cap',
        path: 'relative-path?a=1#h',
      })
    ).toBe(false);

    dispose();
  });

  it('enforces session beacon cap, dedupe, /auth suppression, webdriver suppression, and 10% minor sampling', () => {
    const sendBeacon = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'sendBeacon', {
      value: sendBeacon,
      configurable: true,
      writable: true,
    });

    // Suppressed on /auth/* and webdriver
    expect(reportClientError({ kind: 'boundary', message: 'secret', path: '/auth/verify' })).toBe(
      false
    );
    Object.defineProperty(window.navigator, 'webdriver', { value: true, configurable: true });
    expect(reportClientError({ kind: 'boundary', message: 'bot', path: '/read/1342' })).toBe(false);
    Object.defineProperty(window.navigator, 'webdriver', { value: false, configurable: true });

    // Minor errors sampled at 10%
    expect(
      reportClientError({
        kind: 'window_error',
        message: 'minor skip',
        path: '/',
        randomValue: 0.5,
      })
    ).toBe(false);
    expect(
      reportClientError({
        kind: 'window_error',
        message: 'minor pass',
        path: '/',
        randomValue: 0.05,
      })
    ).toBe(true);

    // Duplicate fingerprint suppressed
    expect(
      reportClientError({
        kind: 'window_error',
        message: 'minor pass',
        path: '/',
        randomValue: 0.05,
      })
    ).toBe(false);

    // Fatal boundaries fill remaining session cap up to 3
    expect(reportClientError({ kind: 'boundary', message: 'fatal 1', path: '/a' })).toBe(true);
    expect(reportClientError({ kind: 'boundary', message: 'fatal 2', path: '/b' })).toBe(true);
    expect(sendBeacon).toHaveBeenCalledTimes(MAX_CLIENT_ERROR_BEACONS_PER_SESSION);
    expect(reportClientError({ kind: 'boundary', message: 'fatal 3', path: '/c' })).toBe(false);
    expect(sendBeacon).toHaveBeenCalledTimes(MAX_CLIENT_ERROR_BEACONS_PER_SESSION);
  });

  it('falls back to fetch when sendBeacon is unavailable and ignores cross-origin extension scripts', () => {
    Object.defineProperty(navigator, 'sendBeacon', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(Math, 'random').mockReturnValue(0.01);

    const dispose = installGlobalClientErrorHandlers();

    // Cross-origin browser extension script ignored
    window.dispatchEvent(
      new ErrorEvent('error', {
        filename: 'chrome-extension://abcdef/content.js',
        message: 'Extension crash',
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();

    // Same-origin script reported via fetch fallback
    window.dispatchEvent(
      new ErrorEvent('error', {
        filename: `${window.location.origin}/_next/static/chunks/app.js`,
        message: 'Same-origin boom',
      })
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/client-errors');

    dispose();
  });
});
