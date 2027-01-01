/**
 * Bookarium Service Worker
 * Provides offline application shell resilience, static asset caching,
 * and seamless fallback for saved IndexedDB book reading in offline mode.
 *
 * @module public/sw
 * @scope Offline App Shell Service Worker managing `CACHE_NAME` precaching, bounded `CACHE_URLS` warmups, and network/cache routing strategies.
 * @invariant Enforce strict same-origin (`url.origin === self.location.origin`) and non-`/auth`, non-`/api`, non-`/covers`, non-`/og` path-only sanitization with zero query/hash strings (`sanitizePrecacheUrl`, bounded by `MAX_MESSAGE_PRECACHE_URLS`), fail closed on `message` events where `event.origin !== self.location.origin`, fetch precache assets with `credentials: 'omit'` (`fetchPrecacheAsset`), write general/navigation entries strictly for `200` `type === 'basic'` responses lacking `no-store`/`no-cache`/`private` `Cache-Control`, wildcard `Vary: *`, or `text/markdown` `Content-Type` headers (`isCacheableSameOriginResponse`) while explicitly permitting anonymous unauthenticated `text/html` shells (`'/'`, `'/compendium'`, `'/account'`, and `/read/<id>`) fetched via `fetchPrecacheAsset` (`isCacheableAnonymousShellPrecache`), protecting cached anonymous route shells inside `isProtectedStaticCacheUrl()` against dynamic FIFO eviction, and deduplicating `/read/` warming across `CACHE_URLS` messages, refresh cached anonymous shells and prune unreferenced `/_next/static/*` chunks (retaining all sanitized shell chunks via `collectAllStaticAssetUrlsFromHtml`) when `refreshAnonymousShellsOnBuildSkew()` detects CSS skew, cached-shell JS skew, or core runtime chunk hash skew (`webpack-*.js`, `framework-*.js`, `main-app-*.js`, `polyfills-*.js`) across root and off-root landings, serve `.svg`/`.ico` alongside static chunks/icons/fonts/images cache-first with `{ ignoreSearch: true }` fallback for precached/versioned icons (`STATIC_PRECACHE_SET` or `/icons/`), lean core install precaching (`STATIC_PRECACHE` keeping icons `< 120 KB`, caching larger icons on demand), track background cache writes inside `trackCacheBackgroundTask` (`event.waitUntil` + fail-safe rejection suppression) and fall back cleanly on static `caches.match()` errors, cap dynamic HTML/RSC/mutable asset/warmed `CACHE_URLS` cache growth at `MAX_DYNAMIC_CACHE_ENTRIES` (`50`) via error-isolated FIFO eviction (`putDynamicCacheEntry`), constrain HTML-extracted chunk warmups strictly to `MAX_EXTRACTED_HTML_ASSETS` (`40`) attribute/flight-quoted `/_next/static/` paths without `..`, query strings, or hash fragments (`sanitizeStaticAssetUrl`), never intercept cross-origin, `/auth` or `/auth/*` requests, or non-navigation `Accept: text/markdown` requests, bypass App Shell caching for `/covers`, `/covers/*`, `/og`, and `/og/*` crawler image routes alongside `/api` and `/api/*`, never return HTML documents for `_rsc`/`RSC: 1` requests, and return `503` JSON for offline `/api/*` fetches.
 * @rationale Bounding message-driven precaching and bypassing `/auth/*`, `/api/*`, `/covers/*`, `/og/*`, and cross-origin origins prevents CSWSH/cache poisoning, stale OAuth loops, and image-cache bloat while allowing anonymous precache shells (`/` and one `/read/<id>`) to store without triggering repeat SSR fetches on every navigation.
 * @adr ADR-016, ADR-020, ADR-073, ADR-080, ADR-091
 */

const CACHE_NAME = 'bookarium-app-shell-v12';
const MAX_MESSAGE_PRECACHE_URLS = 100;
const MAX_DYNAMIC_CACHE_ENTRIES = 50;
const MAX_EXTRACTED_HTML_ASSETS = 40;

const SW_PRECACHE_HEADERS = {
  'x-bookarium-sw-precache': '1',
};

function sanitizePrecacheUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('..') || trimmed.includes('\\')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return null;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.search || parsed.hash) return null;
    if (
      parsed.pathname === '/auth' ||
      parsed.pathname.startsWith('/auth/') ||
      parsed.pathname === '/api' ||
      parsed.pathname.startsWith('/api/') ||
      parsed.pathname === '/covers' ||
      parsed.pathname.startsWith('/covers/') ||
      parsed.pathname === '/og' ||
      parsed.pathname.startsWith('/og/')
    ) {
      return null;
    }
    return parsed.pathname;
  } catch {
    return null;
  }
}

async function fetchPrecacheAsset(rawUrl) {
  return fetch(rawUrl, {
    credentials: 'omit',
    headers: SW_PRECACHE_HEADERS,
  });
}

const STATIC_PRECACHE = [
  '/',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icon.svg',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
];

const STATIC_PRECACHE_SET = new Set(STATIC_PRECACHE);

function isCacheableSameOriginResponse(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  const cacheControl = (response.headers?.get?.('cache-control') || '').toLowerCase();
  if (
    cacheControl.includes('no-store') ||
    cacheControl.includes('no-cache') ||
    cacheControl.includes('private')
  ) {
    return false;
  }
  const vary = response.headers?.get?.('vary') || '';
  if (vary.split(',').some((token) => token.trim() === '*')) {
    return false;
  }
  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  if (contentType.includes('text/markdown')) {
    return false;
  }
  return true;
}

function isAnonymousAppShellPath(rawPath) {
  return (
    rawPath === '/' ||
    rawPath === '/compendium' ||
    rawPath === '/account' ||
    /^\/read\/\d+$/.test(rawPath)
  );
}

function isCacheableAnonymousShellPrecache(rawUrl, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  if (!isAnonymousAppShellPath(rawUrl)) {
    return false;
  }
  const contentType = (response.headers?.get?.('content-type') || '').toLowerCase();
  return contentType.includes('text/html');
}

function isProtectedStaticCacheUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    return (
      STATIC_PRECACHE_SET.has(parsed.pathname) ||
      isAnonymousAppShellPath(parsed.pathname) ||
      parsed.pathname.startsWith('/_next/static/') ||
      parsed.pathname.startsWith('/icons/')
    );
  } catch {
    return false;
  }
}

async function putDynamicCacheEntry(cache, request, response) {
  try {
    await cache.put(request, response);
    const keys = await cache.keys();
    const dynamicKeys = keys.filter((key) => !isProtectedStaticCacheUrl(key.url));
    if (dynamicKeys.length > MAX_DYNAMIC_CACHE_ENTRIES) {
      const overflow = dynamicKeys.length - MAX_DYNAMIC_CACHE_ENTRIES;
      await Promise.allSettled(dynamicKeys.slice(0, overflow).map((key) => cache.delete(key)));
    }
  } catch {
    // Non-blocking dynamic cache write and eviction
  }
}

function trackCacheBackgroundTask(event, promise) {
  const safePromise = Promise.resolve(promise).catch(() => {});
  if (typeof event?.waitUntil === 'function') {
    try {
      event.waitUntil(safePromise);
    } catch {
      // Non-blocking fallback when event lifetime extension is unavailable
    }
  }
}

/**
 * Validates that an HTML-extracted Next.js static asset URL stays strictly inside same-origin
 * `/_next/static/` with zero `..` traversal segments, query strings, or hash fragments.
 */
function sanitizeStaticAssetUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('//') || trimmed.includes('..') || trimmed.includes('\\')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) return null;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.pathname.startsWith('/_next/static/')) return null;
    if (parsed.search || parsed.hash) return null;
    return parsed.pathname;
  } catch {
    return null;
  }
}

function extractDirectStaticAssetUrlsFromHtml(htmlText) {
  if (!htmlText || typeof htmlText !== 'string') return [];
  const discovered = new Set();

  const directAttrMatches = htmlText.matchAll(
    /(?:src|href)=["'](\/_next\/static\/[^"'\s<>\\]+\.(?:js|css|woff2))["']/g
  );
  for (const match of directAttrMatches) {
    if (discovered.size >= MAX_EXTRACTED_HTML_ASSETS) break;
    const safeUrl = sanitizeStaticAssetUrl(match[1]);
    if (safeUrl) {
      discovered.add(safeUrl);
    }
  }

  return Array.from(discovered);
}

/**
 * Extracts Next.js static chunk, stylesheet, and font URLs referenced inside an HTML document.
 */
function extractStaticAssetUrlsFromHtml(htmlText) {
  if (!htmlText || typeof htmlText !== 'string') return [];
  const discovered = new Set(extractDirectStaticAssetUrlsFromHtml(htmlText));

  const flightChunkMatches = htmlText.matchAll(
    /(?:"|')(static\/chunks\/[^"'\s<>\\]+\.(?:js|css))(?:"|')/g
  );
  for (const match of flightChunkMatches) {
    if (discovered.size >= MAX_EXTRACTED_HTML_ASSETS) break;
    const safeUrl = sanitizeStaticAssetUrl(`/_next/${match[1]}`);
    if (safeUrl) {
      discovered.add(safeUrl);
    }
  }

  return Array.from(discovered);
}

function collectAllStaticAssetUrlsFromHtml(htmlText) {
  if (!htmlText || typeof htmlText !== 'string') return [];
  const discovered = new Set();

  const directAttrMatches = htmlText.matchAll(
    /(?:src|href)=["'](\/_next\/static\/[^"'\s<>\\]+\.(?:js|css|woff2))["']/g
  );
  for (const match of directAttrMatches) {
    const safeUrl = sanitizeStaticAssetUrl(match[1]);
    if (safeUrl) {
      discovered.add(safeUrl);
    }
  }

  const flightChunkMatches = htmlText.matchAll(
    /(?:"|')(static\/chunks\/[^"'\s<>\\]+\.(?:js|css))(?:"|')/g
  );
  for (const match of flightChunkMatches) {
    const safeUrl = sanitizeStaticAssetUrl(`/_next/${match[1]}`);
    if (safeUrl) {
      discovered.add(safeUrl);
    }
  }

  return Array.from(discovered);
}

const CORE_RUNTIME_CHUNK_PREFIXES = ['webpack-', 'framework-', 'main-app-', 'polyfills-'];

function getCoreRuntimeChunkPrefix(assetPath) {
  if (typeof assetPath !== 'string' || !assetPath.endsWith('.js')) return null;
  const fileName = assetPath.slice(assetPath.lastIndexOf('/') + 1);
  for (const prefix of CORE_RUNTIME_CHUNK_PREFIXES) {
    if (fileName.startsWith(prefix)) {
      return prefix;
    }
  }
  return null;
}

function hasCoreRuntimeChunkSkew(incomingJs, cachedJs) {
  if (incomingJs.length === 0 || cachedJs.length === 0) return false;
  const cachedByPrefix = new Map();
  for (const url of cachedJs) {
    const prefix = getCoreRuntimeChunkPrefix(url);
    if (prefix) {
      cachedByPrefix.set(prefix, url);
    }
  }
  for (const url of incomingJs) {
    const prefix = getCoreRuntimeChunkPrefix(url);
    if (!prefix) continue;
    const cachedUrl = cachedByPrefix.get(prefix);
    if (cachedUrl && cachedUrl !== url) {
      return true;
    }
  }
  return false;
}

/**
 * Refreshes cached anonymous app shells and prunes orphaned `/_next/static/*` chunks when incoming
 * loaded asset URLs indicate a newer production deployment than cached HTML shells.
 */
async function refreshAnonymousShellsOnBuildSkew(cache, sanitizedUrls, sourcePathname) {
  try {
    const incomingStatic = sanitizedUrls.filter((u) => u.startsWith('/_next/static/'));
    if (incomingStatic.length === 0) return;

    const incomingCss = incomingStatic.filter((u) => u.endsWith('.css'));
    const incomingJs = incomingStatic.filter((u) => u.endsWith('.js'));
    const incomingSet = new Set(incomingStatic);

    const cachedHome = await cache.match('/', { ignoreSearch: true });
    let cachedHomeCss = [];
    let cachedHomeJs = [];
    if (cachedHome) {
      const cachedHomeCt = (cachedHome.headers?.get?.('content-type') || '').toLowerCase();
      if (cachedHomeCt.includes('text/html')) {
        const cachedHomeHtml = await cachedHome.clone().text();
        const cachedDirectAssets = extractDirectStaticAssetUrlsFromHtml(cachedHomeHtml);
        cachedHomeCss = cachedDirectAssets.filter((u) => u.endsWith('.css'));
        cachedHomeJs = cachedDirectAssets.filter((u) => u.endsWith('.js'));
      }
    }

    let cachedSourceCss = [];
    let cachedSourceJs = [];
    if (sourcePathname && sourcePathname !== '/' && isAnonymousAppShellPath(sourcePathname)) {
      const cachedSource = await cache.match(sourcePathname, { ignoreSearch: true });
      if (cachedSource) {
        const cachedSourceCt = (cachedSource.headers?.get?.('content-type') || '').toLowerCase();
        if (cachedSourceCt.includes('text/html')) {
          const cachedSourceHtml = await cachedSource.clone().text();
          const cachedSourceAssets = extractDirectStaticAssetUrlsFromHtml(cachedSourceHtml);
          cachedSourceCss = cachedSourceAssets.filter((u) => u.endsWith('.css'));
          cachedSourceJs = cachedSourceAssets.filter((u) => u.endsWith('.js'));
        }
      }
    }

    const hasHomeCssSkew =
      incomingCss.length > 0 &&
      cachedHomeCss.length > 0 &&
      incomingCss.every((u) => !cachedHomeCss.includes(u));
    const hasSourceCssSkew =
      incomingCss.length > 0 &&
      cachedSourceCss.length > 0 &&
      incomingCss.every((u) => !cachedSourceCss.includes(u));
    const hasHomeJsSkew =
      sourcePathname === '/' &&
      incomingJs.length > 0 &&
      cachedHomeJs.length > 0 &&
      cachedHomeJs.some((u) => !incomingSet.has(u));
    const hasSourceJsSkew =
      sourcePathname !== '/' &&
      incomingJs.length > 0 &&
      cachedSourceJs.length > 0 &&
      cachedSourceJs.some((u) => !incomingSet.has(u));
    const hasCoreChunkSkew =
      sourcePathname !== '/' &&
      cachedSourceJs.length === 0 &&
      hasCoreRuntimeChunkSkew(incomingJs, cachedHomeJs);

    if (!hasHomeCssSkew && !hasSourceCssSkew && !hasHomeJsSkew && !hasSourceJsSkew && !hasCoreChunkSkew) {
      return;
    }

    const keys = await cache.keys().catch(() => []);
    const cachedShellPaths = new Set(['/']);
    for (const keyReq of keys) {
      try {
        const keyPath = new URL(keyReq.url, self.location.origin).pathname;
        if (isAnonymousAppShellPath(keyPath)) {
          cachedShellPaths.add(keyPath);
        }
      } catch {
        // Ignore malformed cache keys
      }
    }

    const keepStaticSet = new Set(incomingStatic);
    let refreshedAnyShell = false;

    for (const shellPath of cachedShellPaths) {
      try {
        const freshResp = await fetchPrecacheAsset(shellPath);
        if (isCacheableAnonymousShellPrecache(shellPath, freshResp)) {
          refreshedAnyShell = true;
          await cache.put(shellPath, freshResp.clone());
          const freshHtml = await freshResp.clone().text();
          for (const assetUrl of collectAllStaticAssetUrlsFromHtml(freshHtml)) {
            keepStaticSet.add(assetUrl);
          }
          await warmStaticAssetsFromHtmlResponse(cache, freshResp);
        }
      } catch {
        // Non-blocking individual shell refresh failure
      }
    }

    if (refreshedAnyShell && typeof cache.delete === 'function') {
      const updatedKeys = await cache.keys().catch(() => []);
      for (const keyReq of updatedKeys) {
        try {
          const keyPath = new URL(keyReq.url, self.location.origin).pathname;
          if (keyPath.startsWith('/_next/static/') && !keepStaticSet.has(keyPath)) {
            await cache.delete(keyReq);
          }
        } catch {
          // Non-blocking stale chunk eviction
        }
      }
    }
  } catch {
    // Non-blocking build-skew reconciliation fallback
  }
}

/**
 * Caches any uncached Next.js static assets discovered inside an HTML response.
 */
async function warmStaticAssetsFromHtmlResponse(cache, response) {
  try {
    if (!response) return;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return;

    const htmlText = await response.clone().text();
    const assetUrls = extractStaticAssetUrlsFromHtml(htmlText);
    for (const assetUrl of assetUrls) {
      try {
        const existingAsset = await cache.match(assetUrl);
        if (!existingAsset) {
          const assetResp = await fetchPrecacheAsset(assetUrl);
          if (isCacheableSameOriginResponse(assetResp)) {
            await cache.put(assetUrl, assetResp);
          }
        }
      } catch {
        // Ignore individual chunk warm failures
      }
    }
  } catch {
    // Non-blocking HTML asset extraction fallback
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(
          STATIC_PRECACHE.map(async (rawUrl) => {
            const response = await fetchPrecacheAsset(rawUrl);
            if (
              isCacheableSameOriginResponse(response) ||
              isCacheableAnonymousShellPrecache(rawUrl, response)
            ) {
              await cache.put(rawUrl, response);
            }
          })
        );
        for (const htmlRoute of ['/']) {
          const cachedHtml = await cache.match(htmlRoute, { ignoreSearch: true });
          if (cachedHtml) {
            await warmStaticAssetsFromHtmlResponse(cache, cachedHtml);
          }
        }
      })
      .then(() => self.skipWaiting())
      .catch(() => {
        // Non-blocking install fallback
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.origin !== self.location.origin) {
    return;
  }
  const data = event.data;
  if (!data) return;

  if (data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) {
    return;
  }

  const sanitizedUrls = data.urls
    .slice(0, MAX_MESSAGE_PRECACHE_URLS)
    .map(sanitizePrecacheUrl)
    .filter(Boolean);

  if (sanitizedUrls.length === 0) {
    return;
  }

  // Purge any legacy cover cache if present
  void caches.delete('bookarium-covers-v1').catch(() => {});

  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        const sourcePathname =
          typeof data.pathname === 'string' ? sanitizePrecacheUrl(data.pathname) : null;
        await refreshAnonymousShellsOnBuildSkew(cache, sanitizedUrls, sourcePathname);

        const cachedKeys = await cache.keys().catch(() => []);
        let hasCachedReaderShell = cachedKeys.some((req) => {
          try {
            return new URL(req.url).pathname.startsWith('/read/');
          } catch {
            return false;
          }
        });
        for (const rawUrl of sanitizedUrls) {
          try {
            const isReaderShellRoute = /^\/read\/\d+$/.test(rawUrl);
            if (isReaderShellRoute && hasCachedReaderShell) {
              continue;
            }
            const existing = await cache.match(rawUrl);
            if (!existing) {
              const response = await fetchPrecacheAsset(rawUrl);
              if (isCacheableAnonymousShellPrecache(rawUrl, response)) {
                await cache.put(rawUrl, response.clone());
                if (isReaderShellRoute) {
                  hasCachedReaderShell = true;
                }
                await warmStaticAssetsFromHtmlResponse(cache, response);
              } else if (isCacheableSameOriginResponse(response)) {
                await putDynamicCacheEntry(cache, rawUrl, response.clone());
                await warmStaticAssetsFromHtmlResponse(cache, response);
              }
            } else {
              await warmStaticAssetsFromHtmlResponse(cache, existing);
            }
          } catch {
            // Ignore individual asset warm failures
          }
        }
      })
      .catch(() => {})
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle HTTP/HTTPS GET requests
  if (request.method !== 'GET' || !request.url.startsWith('http')) {
    return;
  }

  const url = new URL(request.url);

  // Ignore all cross-origin requests (e.g., Supabase REST/Auth APIs, external CDNs)
  // Same-origin cover artwork (/covers/<id>.jpg) is cached in IndexedDB via offline-storage.ts
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never intercept authentication handshake or redirect routes
  if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) {
    return;
  }

  // 1. Dynamic API routes: Network-only with graceful offline fallback
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() =>
        new Response(
          JSON.stringify({
            error: 'Network unavailable. Stored offline data remains accessible in local storage.',
            offline: true,
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }
        )
      )
    );
    return;
  }

  // 1b. Crawler/shared image routes: Bypass App Shell cache (covers cache cleanly in IndexedDB)
  if (
    url.pathname === '/covers' ||
    url.pathname.startsWith('/covers/') ||
    url.pathname === '/og' ||
    url.pathname.startsWith('/og/')
  ) {
    event.respondWith(fetch(request).catch(() => Response.error()));
    return;
  }

  // 1c. Never serve or overwrite App Shell HTML cache entries with agent Markdown representations
  if (
    request.mode !== 'navigate' &&
    (request.headers?.get?.('accept') || '').toLowerCase().includes('text/markdown')
  ) {
    return;
  }

  // 2. Navigation requests: Network-first, fallback to cached document or App Shell ('/')
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableSameOriginResponse(response)) {
            const copy = response.clone();
            const warmCopy = response.clone();
            trackCacheBackgroundTask(
              event,
              caches.open(CACHE_NAME).then(async (cache) => {
                await putDynamicCacheEntry(cache, request, copy);
                await warmStaticAssetsFromHtmlResponse(cache, warmCopy);
              })
            );
          }
          return response;
        })
        .catch(async () => {
          try {
            const cached = await caches.match(request);
            if (cached) return cached;
            const cachedWithoutSearch = await caches.match(url.pathname, { ignoreSearch: true });
            if (cachedWithoutSearch) {
              const contentType = cachedWithoutSearch.headers.get('content-type') || '';
              if (contentType.includes('text/html')) {
                return cachedWithoutSearch;
              }
            }
            if (url.pathname.startsWith('/read/')) {
              const shellCache = await caches.open(CACHE_NAME);
              const cachedKeys = await shellCache.keys();
              for (const cachedReq of cachedKeys) {
                try {
                  const cachedUrl = new URL(cachedReq.url);
                  if (cachedUrl.pathname.startsWith('/read/')) {
                    const readerShell = await shellCache.match(cachedReq);
                    if (readerShell) {
                      const readerCt = readerShell.headers.get('content-type') || '';
                      if (readerCt.includes('text/html')) {
                        return readerShell;
                      }
                    }
                  }
                } catch {
                  // Ignore malformed cached request URLs
                }
              }
            }
            const shell = await caches.match('/');
            return shell || Response.error();
          } catch {
            return Response.error();
          }
        })
    );
    return;
  }

  // 3. Static Next.js chunks, fonts, and assets: Cache-first with network populate
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js')
  ) {
    event.respondWith(
      caches
        .match(request)
        .catch(() => null)
        .then((exactMatch) => {
          if (exactMatch) return exactMatch;
          if ((STATIC_PRECACHE_SET.has(url.pathname) || url.pathname.startsWith('/icons/')) && url.search) {
            return caches.match(url.pathname, { ignoreSearch: true }).catch(() => null);
          }
          return null;
        })
        .then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (isCacheableSameOriginResponse(response)) {
                const copy = response.clone();
                const isProtectedImmutableAsset =
                  url.pathname.startsWith('/_next/static/') ||
                  url.pathname.startsWith('/icons/') ||
                  STATIC_PRECACHE_SET.has(url.pathname);
                trackCacheBackgroundTask(
                  event,
                  caches.open(CACHE_NAME).then((cache) =>
                    isProtectedImmutableAsset
                      ? cache.put(request, copy)
                      : putDynamicCacheEntry(cache, request, copy)
                  )
                );
              }
              return response;
            })
            .catch(() => Response.error());
        })
    );
    return;
  }

  // 4. Default (including Next.js RSC Flight requests): Network-first with exact cache match fallback
  // Never substitute text/html documents for RSC Flight requests (_rsc / RSC: 1)
  const isRscRequest = url.searchParams.has('_rsc') || request.headers.get('RSC') === '1';

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (isCacheableSameOriginResponse(networkResponse)) {
          const copy = networkResponse.clone();
          trackCacheBackgroundTask(
            event,
            caches.open(CACHE_NAME).then((cache) => putDynamicCacheEntry(cache, request, copy))
          );
        }
        return networkResponse;
      })
      .catch(async () => {
        try {
          const cached = await caches.match(request);
          if (cached) {
            if (isRscRequest) {
              const ct = cached.headers.get('content-type') || '';
              if (!ct.includes('text/html')) {
                return cached;
              }
              return Response.error();
            }
            return cached;
          }
        } catch {
          // Ignore CacheStorage lookup failures
        }
        return Response.error();
      })
  );
});
