import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it, expect, vi } from 'vitest';

const SW_SOURCE = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf-8');
const ORIGIN = 'https://bookarium.test';

interface MockHeaders {
  get: (name: string) => string | null;
}

interface MockResponse {
  status: number;
  type: 'basic' | 'cors' | 'opaque' | 'error';
  headers: MockHeaders;
  bodyText: string;
  clone: () => MockResponse;
  text: () => Promise<string>;
  json: () => Promise<unknown>;
}

function makeResponse(
  bodyText: string,
  options: {
    status?: number;
    type?: 'basic' | 'cors' | 'opaque' | 'error';
    headers?: Record<string, string>;
  } = {}
): MockResponse {
  const lowerHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(options.headers ?? {})) {
    lowerHeaders.set(k.toLowerCase(), v);
  }
  const resp: MockResponse = {
    status: options.status ?? 200,
    type: options.type ?? 'basic',
    headers: {
      get: (name: string) => lowerHeaders.get(name.toLowerCase()) ?? null,
    },
    bodyText,
    clone: () => makeResponse(bodyText, options),
    text: async () => bodyText,
    json: async () => JSON.parse(bodyText),
  };
  return resp;
}

function makeRequest(
  rawUrl: string,
  options: { method?: string; mode?: string; headers?: Record<string, string> } = {}
) {
  const fullUrl = new URL(rawUrl, ORIGIN).toString();
  const lowerHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(options.headers ?? {})) {
    lowerHeaders.set(k.toLowerCase(), v);
  }
  return {
    url: fullUrl,
    method: options.method ?? 'GET',
    mode: options.mode ?? 'cors',
    headers: {
      get: (name: string) => lowerHeaders.get(name.toLowerCase()) ?? null,
    },
  };
}

function createSwHarness(
  fetchImpl: (input: string | { url: string }, init?: Record<string, unknown>) => Promise<MockResponse>
) {
  const cacheMap = new Map<string, Map<string, MockResponse>>();
  const listeners = new Map<string, Array<(event: Record<string, unknown>) => void>>();
  const skipWaiting = vi.fn(async () => {});
  const claim = vi.fn(async () => {});
  const fetchSpy = vi.fn(fetchImpl);

  const normalizeKey = (input: string | { url: string }): string => {
    const raw = typeof input === 'string' ? input : input.url;
    return new URL(raw, ORIGIN).toString();
  };

  const makeCacheObj = (store: Map<string, MockResponse>) => ({
    put: async (req: string | { url: string }, resp: MockResponse) => {
      store.set(normalizeKey(req), resp.clone());
    },
    match: async (req: string | { url: string }, opts?: { ignoreSearch?: boolean }) => {
      const targetUrl = new URL(normalizeKey(req));
      if (store.has(targetUrl.toString())) {
        return store.get(targetUrl.toString())!.clone();
      }
      if (opts?.ignoreSearch) {
        const bare = `${targetUrl.origin}${targetUrl.pathname}`;
        for (const [key, val] of store.entries()) {
          const parsed = new URL(key);
          if (`${parsed.origin}${parsed.pathname}` === bare) {
            return val.clone();
          }
        }
      }
      return undefined;
    },
    keys: async () => Array.from(store.keys()).map((url) => ({ url })),
    delete: async (req: string | { url: string }) => store.delete(normalizeKey(req)),
  });

  const caches = {
    open: async (name: string) => {
      let store = cacheMap.get(name);
      if (!store) {
        store = new Map<string, MockResponse>();
        cacheMap.set(name, store);
      }
      return makeCacheObj(store);
    },
    keys: async () => Array.from(cacheMap.keys()),
    delete: async (name: string) => cacheMap.delete(name),
    match: async (req: string | { url: string }, opts?: { ignoreSearch?: boolean }) => {
      for (const store of cacheMap.values()) {
        const hit = await makeCacheObj(store).match(req, opts);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const selfObj = {
    location: new URL(`${ORIGIN}/sw.js`),
    skipWaiting,
    clients: { claim },
    addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(handler);
      listeners.set(type, list);
    },
  };

  const responseCtor = Object.assign(
    function MockResponseCtor(body: string, init?: { status?: number; headers?: Record<string, string> }) {
      return makeResponse(body, init);
    },
    {
      error: () => makeResponse('', { status: 0, type: 'error' }),
    }
  );

  const context = vm.createContext({
    self: selfObj,
    caches,
    fetch: fetchSpy,
    URL,
    Response: responseCtor,
    Headers,
    Set,
    Array,
    Promise,
    JSON,
    console,
  });

  vm.runInContext(SW_SOURCE, context, { filename: 'public/sw.js' });

  const dispatchInstall = async () => {
    const tasks: Promise<unknown>[] = [];
    for (const fn of listeners.get('install') ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    }
    await Promise.allSettled(tasks);
  };

  const dispatchActivate = async () => {
    const tasks: Promise<unknown>[] = [];
    for (const fn of listeners.get('activate') ?? []) {
      fn({ waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    }
    await Promise.allSettled(tasks);
  };

  const dispatchMessage = async (data: unknown, origin: string = ORIGIN) => {
    const tasks: Promise<unknown>[] = [];
    for (const fn of listeners.get('message') ?? []) {
      fn({ origin, data, waitUntil: (p: Promise<unknown>) => tasks.push(p) });
    }
    await Promise.allSettled(tasks);
  };

  const dispatchFetch = async (
    request: ReturnType<typeof makeRequest>
  ): Promise<{ response: MockResponse | null; intercepted: boolean }> => {
    let captured: Promise<MockResponse> | null = null;
    const capture = (p: Promise<MockResponse>) => {
      captured = Promise.resolve(p);
    };
    const backgroundTasks: Promise<unknown>[] = [];
    for (const fn of listeners.get('fetch') ?? []) {
      fn({
        request,
        respondWith: capture,
        waitUntil: (p: Promise<unknown>) => backgroundTasks.push(p),
      });
    }
    const pending: Promise<MockResponse> | null = captured;
    const response = pending ? await pending : null;
    await Promise.allSettled(backgroundTasks);
    return { response, intercepted: pending !== null };
  };

  return {
    cacheMap,
    caches,
    fetchSpy,
    skipWaiting,
    claim,
    dispatchInstall,
    dispatchActivate,
    dispatchMessage,
    dispatchFetch,
  };
}

describe('public/sw.js runtime behavior', () => {
  it('install precaches static assets with credentials omitted and skips uncacheable responses', async () => {
    const htmlWithChunks = [
      '<html><head>',
      '<script src="/_next/static/chunks/app-123.js"></script>',
      '<script src="/_next/static/chunks/../evil.js"></script>',
      '<link href="/_next/static/css/main.css" rel="stylesheet" />',
      '</head></html>',
    ].join('');

    const harness = createSwHarness(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === '/' || url === `${ORIGIN}/`) {
        return makeResponse(htmlWithChunks, {
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' },
        });
      }
      if (url.includes('icon-1024.png')) {
        return makeResponse('forbidden', { status: 403 });
      }
      return makeResponse('asset', { headers: { 'content-type': 'application/octet-stream' } });
    });

    await harness.dispatchInstall();

    expect(harness.skipWaiting).toHaveBeenCalledTimes(1);
    const cache = harness.cacheMap.get('bookarium-app-shell-v12')!;
    expect(cache.has(`${ORIGIN}/`)).toBe(true);
    expect(cache.has(`${ORIGIN}/icon.svg`)).toBe(true);
    expect(cache.has(`${ORIGIN}/icons/icon-192.png`)).toBe(true);
    // Large icons are excluded from eager install precache and cached on demand
    expect(cache.has(`${ORIGIN}/icons/icon-512.png`)).toBe(false);
    expect(cache.has(`${ORIGIN}/icons/icon-1024.png`)).toBe(false);
    expect(harness.fetchSpy.mock.calls.some(([u]) => String(u).includes('icon-512.png'))).toBe(false);
    expect(harness.fetchSpy.mock.calls.some(([u]) => String(u).includes('icon-1024.png'))).toBe(false);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/app-123.js`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/css/main.css`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/../evil.js`)).toBe(false);

    for (const [, init] of harness.fetchSpy.mock.calls) {
      expect(init).toMatchObject({
        credentials: 'omit',
        headers: { 'x-bookarium-sw-precache': '1' },
      });
    }
  });

  it('activate removes legacy caches while retaining current CACHE_NAME and claims clients', async () => {
    const harness = createSwHarness(async () => makeResponse('ok'));
    await harness.caches.open('bookarium-app-shell-v11');
    await harness.caches.open('bookarium-covers-v1');
    await harness.caches.open('bookarium-app-shell-v12');

    await harness.dispatchActivate();

    expect(harness.cacheMap.has('bookarium-app-shell-v11')).toBe(false);
    expect(harness.cacheMap.has('bookarium-covers-v1')).toBe(false);
    expect(harness.cacheMap.has('bookarium-app-shell-v12')).toBe(true);
    expect(harness.claim).toHaveBeenCalledTimes(1);
  });

  it('message CACHE_URLS sanitizes URLs, caps extracted assets at 40, deduplicates /read/ shells, and applies 50-entry FIFO eviction', async () => {
    const fortyFiveChunks = Array.from(
      { length: 45 },
      (_, idx) => `<script src="/_next/static/chunks/chunk-${idx}.js"></script>`
    ).join('');

    const harness = createSwHarness(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === '/read/1342') {
        return makeResponse(`<html>${fortyFiveChunks}</html>`, {
          headers: { 'content-type': 'text/html', 'cache-control': 'no-store' },
        });
      }
      return makeResponse('page', { headers: { 'content-type': 'text/html' } });
    });

    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      urls: [
        'https://evil.example/steal',
        '//evil.example/proto',
        '/../secret',
        '/bad\\path',
        '/page?query=1',
        '/page#hash',
        '/auth/callback',
        '/api/books',
        '/covers/1342.jpg',
        '/og/books/1342.png',
        '/read/1342',
        '/read/84',
        ...Array.from({ length: 110 }, (_, idx) => `/shelf-${idx}`),
      ],
    });

    const cache = harness.cacheMap.get('bookarium-app-shell-v12')!;
    const fetchedUrls = harness.fetchSpy.mock.calls.map(([u]) => String(u));
    expect(fetchedUrls).not.toContain('https://evil.example/steal');
    expect(fetchedUrls).not.toContain('/auth/callback');
    expect(fetchedUrls).not.toContain('/api/books');
    expect(fetchedUrls).not.toContain('/covers/1342.jpg');
    expect(fetchedUrls).not.toContain('/og/books/1342.png');
    expect(fetchedUrls).toContain('/read/1342');
    expect(fetchedUrls).not.toContain('/read/84');

    const extractedKeys = Array.from(cache.keys()).filter((k) => k.includes('/_next/static/chunks/chunk-'));
    expect(extractedKeys.length).toBe(40);

    const dynamicKeys = Array.from(cache.keys()).filter((k) => {
      const p = new URL(k).pathname;
      return (
        !p.startsWith('/_next/static/') &&
        !p.startsWith('/icons/') &&
        p !== '/' &&
        p !== '/compendium' &&
        p !== '/account' &&
        !/^\/read\/\d+$/.test(p)
      );
    });
    expect(dynamicKeys.length).toBe(50);
    // Protected anonymous /read/1342 shell survives 50-entry dynamic FIFO eviction
    expect(cache.has(`${ORIGIN}/read/1342`)).toBe(true);
  });

  it('protects /compendium and /account shells and refreshes shells + prunes stale chunks on build skew', async () => {
    let buildVersion = 'v1';
    const harness = createSwHarness(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url === '/' || url === '/compendium' || url === '/account' || url === '/read/1342') {
        return makeResponse(
          `<html><head><link href="/_next/static/css/app-${buildVersion}.css" rel="stylesheet" /><script src="/_next/static/chunks/main-${buildVersion}.js"></script></head></html>`,
          { headers: { 'content-type': 'text/html', 'cache-control': 'private, no-store' } }
        );
      }
      return makeResponse('asset', { headers: { 'content-type': 'application/javascript' } });
    });

    await harness.dispatchInstall();
    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      pathname: '/compendium',
      urls: ['/compendium', '/account', '/read/1342'],
    });
    const cache = harness.cacheMap.get('bookarium-app-shell-v12')!;
    expect(cache.has(`${ORIGIN}/compendium`)).toBe(true);
    expect(cache.has(`${ORIGIN}/account`)).toBe(true);
    expect(cache.has(`${ORIGIN}/read/1342`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/css/app-v1.css`)).toBe(true);

    // 60 dynamic pages must not evict /compendium, /account, or /read/1342
    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      urls: Array.from({ length: 60 }, (_, idx) => `/dyn-${idx}`),
    });
    expect(cache.has(`${ORIGIN}/compendium`)).toBe(true);
    expect(cache.has(`${ORIGIN}/account`)).toBe(true);
    expect(cache.has(`${ORIGIN}/read/1342`)).toBe(true);

    // Simulate deploy v2 build skew: incoming CSS hash differs from cached '/' HTML
    buildVersion = 'v2';
    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      pathname: '/',
      urls: ['/_next/static/css/app-v2.css', '/_next/static/chunks/main-v2.js'],
    });
    expect(cache.has(`${ORIGIN}/_next/static/css/app-v2.css`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/main-v2.js`)).toBe(true);
    expect(cache.has(`${ORIGIN}/_next/static/css/app-v1.css`)).toBe(false);
    expect(cache.has(`${ORIGIN}/_next/static/chunks/main-v1.js`)).toBe(false);
    expect(cache.get(`${ORIGIN}/compendium`)?.bodyText).toContain('app-v2.css');
    expect(cache.get(`${ORIGIN}/read/1342`)?.bodyText).toContain('app-v2.css');

    // Simulate off-root JS-only deploy v3 landing on /compendium
    buildVersion = 'v3';
    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      pathname: '/compendium',
      urls: ['/_next/static/chunks/main-v3.js'],
    });
    expect(cache.get(`${ORIGIN}/compendium`)?.bodyText).toContain('main-v3.js');
    expect(cache.has(`${ORIGIN}/_next/static/chunks/main-v2.js`)).toBe(false);
  });

  it('fetch enforces bypass rules, offline /api 503 JSON, RSC HTML-substitution ban, icon ignoreSearch fallback, and /read shell fallback', async () => {
    let online = true;
    const harness = createSwHarness(async (input) => {
      if (!online) {
        throw new Error('Network offline');
      }
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/icon.svg')) {
        return makeResponse('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
      }
      return makeResponse('<html><body>shell</body></html>', {
        headers: { 'content-type': 'text/html' },
      });
    });

    const cache = await harness.caches.open('bookarium-app-shell-v12');
    await cache.put('/icon.svg', makeResponse('<svg>cached</svg>', { headers: { 'content-type': 'image/svg+xml' } }));
    await cache.put('/read/1342', makeResponse('<html>reader shell</html>', { headers: { 'content-type': 'text/html' } }));
    await cache.put('/rsc-target', makeResponse('<html>not-flight</html>', { headers: { 'content-type': 'text/html' } }));

    // Bypass cross-origin, non-GET, and /auth/*
    expect((await harness.dispatchFetch(makeRequest('https://other.example/x'))).intercepted).toBe(false);
    expect((await harness.dispatchFetch(makeRequest('/api/books', { method: 'POST' }))).intercepted).toBe(false);
    expect((await harness.dispatchFetch(makeRequest('/auth/callback'))).intercepted).toBe(false);

    // Cache-first versioned static icon fallback with ignoreSearch: true
    const iconRes = await harness.dispatchFetch(makeRequest('/icon.svg?v=4'));
    expect(iconRes.response?.bodyText).toBe('<svg>cached</svg>');

    // Offline cases
    online = false;

    // /api/* returns 503 offline JSON
    const apiRes = await harness.dispatchFetch(makeRequest('/api/books'));
    expect(apiRes.response?.status).toBe(503);
    expect(await apiRes.response?.json()).toMatchObject({ offline: true });

    // /covers/ and /og/ bypass App Shell cache and return network error when offline
    const coverRes = await harness.dispatchFetch(makeRequest('/covers/1342.jpg'));
    expect(coverRes.response?.type).toBe('error');

    // _rsc and RSC: 1 never substitute cached text/html documents
    const rscQueryRes = await harness.dispatchFetch(makeRequest('/rsc-target?_rsc=abc'));
    expect(rscQueryRes.response?.type).toBe('error');
    const rscHeaderRes = await harness.dispatchFetch(makeRequest('/rsc-target', { headers: { RSC: '1' } }));
    expect(rscHeaderRes.response?.type).toBe('error');

    // /read/<other-id> navigation falls back to cached /read/1342 shell
    const readRes = await harness.dispatchFetch(makeRequest('/read/999', { mode: 'navigate' }));
    expect(readRes.response?.bodyText).toBe('<html>reader shell</html>');
  });

  it('Batch C (SEC-L5): rejects cross-origin/empty message origins, skips no-cache/Vary:*/markdown responses, bypasses exact prefixes, and avoids root text/markdown collisions', async () => {
    const harness = createSwHarness(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/no-cache')) {
        return makeResponse('fresh', {
          headers: { 'content-type': 'text/html', 'cache-control': 'no-cache' },
        });
      }
      if (url.includes('/vary-star')) {
        return makeResponse('vary', {
          headers: { 'content-type': 'text/html', vary: 'Accept, *' },
        });
      }
      if (url.includes('/as-md')) {
        return makeResponse('# Bookarium', {
          headers: { 'content-type': 'text/markdown; charset=utf-8' },
        });
      }
      return makeResponse('<html>root</html>', {
        headers: { 'content-type': 'text/html' },
      });
    });

    // Reject cross-origin and empty event.origin messages
    await harness.dispatchMessage({ type: 'CACHE_URLS', urls: ['/evil-msg'] }, 'https://evil.example');
    await harness.dispatchMessage({ type: 'CACHE_URLS', urls: ['/empty-origin'] }, '');
    expect(harness.fetchSpy).not.toHaveBeenCalled();

    // Reject exact /auth, /api, /covers, /og paths in CACHE_URLS and fetch handler
    await harness.dispatchMessage({
      type: 'CACHE_URLS',
      urls: ['/auth', '/api', '/covers', '/og', '/no-cache', '/vary-star', '/as-md'],
    });
    const fetchedUrls = harness.fetchSpy.mock.calls.map(([u]) => String(u));
    expect(fetchedUrls).not.toContain('/auth');
    expect(fetchedUrls).not.toContain('/api');
    expect(fetchedUrls).not.toContain('/covers');
    expect(fetchedUrls).not.toContain('/og');
    const cache = harness.cacheMap.get('bookarium-app-shell-v12')!;
    expect(cache.has(`${ORIGIN}/no-cache`)).toBe(false);
    expect(cache.has(`${ORIGIN}/vary-star`)).toBe(false);
    expect(cache.has(`${ORIGIN}/as-md`)).toBe(false);

    // Exact /auth bypasses fetch interception; non-navigation Accept: text/markdown bypasses '/'
    expect((await harness.dispatchFetch(makeRequest('/auth'))).intercepted).toBe(false);
    expect(
      (
        await harness.dispatchFetch(
          makeRequest('/', { mode: 'cors', headers: { Accept: 'text/markdown' } })
        )
      ).intercepted
    ).toBe(false);
  });
});
