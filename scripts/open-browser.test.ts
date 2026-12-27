// @vitest-environment node
import { EventEmitter } from 'events';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const {
  DEFAULT_DEV_URL,
  sanitizeLocalDevUrl,
  resolveBrowserCommand,
  launchBrowser,
  startOpenBrowser,
} = require('./open-browser.js');

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('scripts/open-browser', () => {
  it('sanitizes local loopback dev URLs and rejects remote, credentialed, query, or non-HTTP inputs', () => {
    expect(sanitizeLocalDevUrl('http://localhost:3000')).toBe('http://localhost:3000');
    expect(sanitizeLocalDevUrl('https://127.0.0.1:3443/catalog')).toBe(
      'https://127.0.0.1:3443/catalog'
    );
    expect(sanitizeLocalDevUrl('http://[::1]:3000/read/1342')).toBe(
      'http://[::1]:3000/read/1342'
    );
    expect(sanitizeLocalDevUrl('http://localhost:3000/')).toBe('http://localhost:3000');
    // Unsafe characters in pathname strip back to clean origin
    expect(sanitizeLocalDevUrl('http://localhost:3000/bad%20path!@')).toBe(
      'http://localhost:3000'
    );

    const rejected = [
      '',
      '   ',
      null,
      undefined,
      'not-a-url',
      'https://evil.example/catalog',
      'file:///etc/passwd',
      ['java', 'script:alert(1)'].join(''),
      'http://user:pass@localhost:3000',
      'http://localhost:3000?next=https://evil.example',
      'http://localhost:3000#fragment',
    ];
    for (const input of rejected) {
      expect(sanitizeLocalDevUrl(input)).toBe(DEFAULT_DEV_URL);
    }
  });

  it('resolves platform-specific shell-free browser launcher executables', () => {
    expect(resolveBrowserCommand('darwin')).toBe('open');
    expect(resolveBrowserCommand('win32')).toBe('explorer.exe');
    expect(resolveBrowserCommand('linux')).toBe('xdg-open');
  });

  it('launches browser once via shell: false, handles spawn errors, and ignores duplicate calls', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const child = new EventEmitter() as EventEmitter & { unref: ReturnType<typeof vi.fn> };
    child.unref = vi.fn();
    const spawnFn = vi.fn().mockReturnValue(child);
    const state = { hasLaunched: false };

    expect(
      launchBrowser('https://evil.example/x', { spawnFn, platform: 'linux', state })
    ).toBe(true);
    expect(spawnFn).toHaveBeenCalledWith('xdg-open', [DEFAULT_DEV_URL], {
      shell: false,
      stdio: 'ignore',
      detached: true,
    });
    expect(child.unref).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalled();

    // Duplicate invocation is ignored
    expect(launchBrowser('http://localhost:3000', { spawnFn, platform: 'linux', state })).toBe(
      false
    );
    expect(spawnFn).toHaveBeenCalledTimes(1);

    // Child error event warns cleanly
    child.emit('error', new Error('ENOENT'));
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ENOENT'));

    // Synchronous spawn throw warns cleanly without propagating
    const throwingSpawn = vi.fn(() => {
      throw new Error('Spawn failed');
    });
    expect(
      launchBrowser('http://localhost:3000/catalog', {
        spawnFn: throwingSpawn,
        platform: 'win32',
      })
    ).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Spawn failed'));
  });

  it('polls until HTTP readiness, retries on 500/error, and falls back after maxWaitMs timeout', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const makeChild = () => {
      const c = new EventEmitter() as EventEmitter & { unref: ReturnType<typeof vi.fn> };
      c.unref = vi.fn();
      return c;
    };

    // 1. 500 -> error -> 200 launches once on third probe
    let attempt = 0;
    const httpClient = {
      get: vi.fn((_url: string, cb: (res: { statusCode: number; resume: () => void }) => void) => {
        attempt += 1;
        const req = new EventEmitter() as EventEmitter & {
          setTimeout: ReturnType<typeof vi.fn>;
          destroy: ReturnType<typeof vi.fn>;
        };
        req.setTimeout = vi.fn();
        req.destroy = vi.fn();
        if (attempt === 1) {
          cb({ statusCode: 500, resume: vi.fn() });
        } else if (attempt === 2) {
          queueMicrotask(() => req.emit('error', new Error('ECONNREFUSED')));
        } else {
          cb({ statusCode: 200, resume: vi.fn() });
        }
        return req;
      }),
    };
    const spawnFn = vi.fn().mockImplementation(makeChild);

    startOpenBrowser('http://localhost:3000/catalog', {
      httpClient,
      spawnFn,
      platform: 'linux',
      pollIntervalMs: 100,
      maxWaitMs: 5000,
    });
    expect(spawnFn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    await Promise.resolve();
    expect(spawnFn).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(httpClient.get).toHaveBeenCalledTimes(3);
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(spawnFn).toHaveBeenCalledWith('xdg-open', ['http://localhost:3000/catalog'], {
      shell: false,
      stdio: 'ignore',
      detached: true,
    });

    // 2. Request timeout triggers retry until maxWaitMs launches anyway
    const timeoutHttpClient = {
      get: vi.fn(() => {
        const req = new EventEmitter() as EventEmitter & {
          setTimeout: (ms: number, onTimeout: () => void) => void;
          destroy: ReturnType<typeof vi.fn>;
        };
        req.destroy = vi.fn();
        req.setTimeout = (_ms: number, onTimeout: () => void) => {
          onTimeout();
        };
        return req;
      }),
    };
    const timeoutSpawnFn = vi.fn().mockImplementation(makeChild);
    startOpenBrowser('http://localhost:3000', {
      httpClient: timeoutHttpClient,
      spawnFn: timeoutSpawnFn,
      platform: 'darwin',
      pollIntervalMs: 500,
      maxWaitMs: 400,
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(timeoutSpawnFn).toHaveBeenCalledTimes(1);
    expect(timeoutSpawnFn).toHaveBeenCalledWith('open', ['http://localhost:3000'], {
      shell: false,
      stdio: 'ignore',
      detached: true,
    });
  });
});
