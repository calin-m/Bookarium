import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createOfflineCoverCache } from './offline-cover-cache';

const VALID_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

function makeJpegBlob(extraSize = 0): Blob {
  if (extraSize <= 0) return new Blob([VALID_JPEG_BYTES], { type: 'image/jpeg' });
  const bytes = new Uint8Array(VALID_JPEG_BYTES.length + extraSize);
  bytes.set(VALID_JPEG_BYTES, 0);
  return new Blob([bytes], { type: 'image/jpeg' });
}

function createFakeIdb() {
  const stores = new Map<string, Map<number, unknown>>([
    ['offline_books', new Map()],
    ['cover_cache', new Map()],
  ]);

  const db = {
    objectStoreNames: {
      contains: (name: string) => stores.has(name),
    },
    transaction: (names: string | string[]) => {
      const allowed = Array.isArray(names) ? names : [names];
      const txn: {
        oncomplete: (() => void) | null;
        onerror: (() => void) | null;
        objectStore: (name: string) => Record<string, unknown>;
      } = {
        oncomplete: null,
        onerror: null,
        objectStore: (name: string) => {
          if (!allowed.includes(name)) {
            throw new Error(`Store ${name} not in transaction`);
          }
          const map = stores.get(name)!;
          return {
            get: (key: number) => {
              const req: { result?: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.result = map.get(key);
                req.onsuccess?.();
              });
              return req;
            },
            put: (value: { bookId: number }) => {
              const req: { onsuccess: (() => void) | null; onerror: (() => void) | null; error?: Error } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                map.set(value.bookId, value);
                req.onsuccess?.();
                txn.oncomplete?.();
              });
              return req;
            },
            delete: (key: number) => {
              map.delete(key);
              const req: { onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.onsuccess?.();
                txn.oncomplete?.();
              });
              return req;
            },
            count: () => {
              const req: { result?: number; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.result = map.size;
                req.onsuccess?.();
              });
              return req;
            },
            clear: () => {
              map.clear();
              const req: { onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.onsuccess?.();
                txn.oncomplete?.();
              });
              return req;
            },
            getAll: () => {
              const req: { result?: unknown[]; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.result = Array.from(map.values());
                req.onsuccess?.();
              });
              return req;
            },
          };
        },
      };
      return txn;
    },
  } as unknown as IDBDatabase;

  return { db, stores };
}

describe('offline-cover-cache', () => {
  let urlCounter = 0;
  let createObjectURLSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    urlCounter = 0;
    createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockImplementation(() => `blob:test-${++urlCounter}`);
    revokeObjectURLSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reuses pinned object URLs and skips pinned entries during LRU eviction', () => {
    const { db } = createFakeIdb();
    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    const url1 = cache.getOrCreateMemoryCoverUrl(1, makeJpegBlob(), { pin: true });
    const url2 = cache.getOrCreateMemoryCoverUrl(2, makeJpegBlob());
    const url3 = cache.getOrCreateMemoryCoverUrl(3, makeJpegBlob());

    expect(url1).toBe('blob:test-1');
    expect(url2).toBe('blob:test-2');
    expect(url3).toBe('blob:test-3');
    // Book 2 (unpinned oldest) is evicted, book 1 (pinned) remains warm
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:test-2');
    expect(cache.getMemoryCachedCoverUrl(1)).toBe('blob:test-1');
    expect(cache.getMemoryCachedCoverUrl(2)).toBeNull();

    cache.unpinOfflineCoverId(1);
    cache.revokeAllCachedCoverObjectUrls();
    expect(cache.getMemoryCachedCoverUrl(1)).toBeNull();
    expect(createObjectURLSpy).toHaveBeenCalledTimes(3);
  });

  it('validates raster magic bytes and evicts expired/overflow cover_cache records', async () => {
    const { db, stores } = createFakeIdb();
    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 1_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    await cache.saveCachedCoverBlob(1, new Blob(['<svg></svg>'], { type: 'image/svg+xml' }));
    expect(stores.get('cover_cache')!.size).toBe(0);

    await cache.saveCachedCoverBlob(1, makeJpegBlob());
    await cache.saveCachedCoverBlob(2, makeJpegBlob());
    await cache.saveCachedCoverBlob(3, makeJpegBlob());
    expect(stores.get('cover_cache')!.size).toBe(2);

    // Expire book 3 manually and verify read returns null & deletes expired row
    stores.get('cover_cache')!.set(3, {
      bookId: 3,
      blob: makeJpegBlob(),
      cachedAt: Date.now() - 10_000,
      byteSize: VALID_JPEG_BYTES.length,
    });
    expect(await cache.getOfflineBookCover(3)).toBeNull();
  });

  it('patches offline book cover byteSize and notifies listeners', async () => {
    const { db, stores } = createFakeIdb();
    const notify = vi.fn();
    stores.get('offline_books')!.set(42, { bookId: 42, byteSize: 100 });

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 10,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [42],
      getOfflineBookRecord: async (id) =>
        (stores.get('offline_books')!.get(id) as { byteSize: number; coverBlob?: Blob }) ?? null,
      notifyOfflineStorageChanged: notify,
    });

    const blob = makeJpegBlob(20);
    await cache.patchOfflineBookCover(42, blob);
    expect(notify).toHaveBeenCalledTimes(1);
    const updated = stores.get('offline_books')!.get(42) as { byteSize: number; coverBlob?: Blob };
    expect(updated.byteSize).toBe(100 + blob.size);
    expect(await cache.getOfflineBookCover(42)).toBe(blob);
  });

  it('warms covers cleanly, skips 429 cooldowns, and resets warm state', async () => {
    const { db } = createFakeIdb();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '120' } })
      );

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 10,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    cache.warmCoverCache(7);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Cooldown prevents immediate retry until resetCoverWarmState()
    cache.warmCoverCache(8);
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    cache.resetCoverWarmState();
    fetchSpy.mockResolvedValueOnce(
      new Response(makeJpegBlob(), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    );
    cache.warmCoverCache(8);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
  });

  it('aborts queue drain offline, falls back on invalid Retry-After header, rejects non-raster blobs, and survives IDB write errors', async () => {
    const { db, stores } = createFakeIdb();
    const originalOnline = navigator.onLine;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 10,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async (id) =>
        (stores.get('offline_books')!.get(id) as { byteSize: number; coverBlob?: Blob }) ?? null,
      notifyOfflineStorageChanged: () => {},
    });

    // 1. Offline mode clears queue without fetching
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    cache.warmCoverCache(11);
    await Promise.resolve();
    expect(fetchSpy).not.toHaveBeenCalled();

    // 2. Online with invalid Retry-After header triggers default cooldown fallback
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    fetchSpy.mockResolvedValueOnce(
      new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': 'not-a-number' } })
    );
    cache.warmCoverCache(12);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // 3. Rejects spoofed HTML/non-raster responses during warmCoverCache
    cache.resetCoverWarmState();
    fetchSpy.mockResolvedValueOnce(
      new Response('<html>outage</html>', { status: 200, headers: { 'content-type': 'image/jpeg' } })
    );
    cache.warmCoverCache(13);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(stores.get('cover_cache')!.has(13)).toBe(false);

    // 4. patchOfflineBookCover propagates IDB put onerror rejection cleanly
    stores.get('offline_books')!.set(99, { bookId: 99, byteSize: 50 });
    const failingDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => ({
        objectStore: () => ({
          put: () => {
            const req: { onsuccess: (() => void) | null; onerror: ((e?: unknown) => void) | null; error: Error } = {
              onsuccess: null,
              onerror: null,
              error: new Error('Disk full'),
            };
            queueMicrotask(() => req.onerror?.({ target: { error: req.error } }));
            return req;
          },
        }),
      }),
    } as unknown as IDBDatabase;
    const errorCache = createOfflineCoverCache({
      openDB: async () => failingDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 10,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [99],
      getOfflineBookRecord: async () => ({ bookId: 99, byteSize: 50 }),
      notifyOfflineStorageChanged: () => {},
    });
    try {
      await expect(errorCache.patchOfflineBookCover(99, makeJpegBlob())).rejects.toThrow('Disk full');
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
    }
  });

  it('guards getAll() behind count(), refreshes stale LRU cachedAt, and clears non-pinned covers via clearCoverCache()', async () => {
    const { db, stores } = createFakeIdb();
    const coverMap = stores.get('cover_cache')!;
    const origTransaction = db.transaction.bind(db);
    const getAllSpy = vi.fn();

    const spiedDb = {
      ...db,
      transaction: (names: string | string[], mode?: IDBTransactionMode) => {
        const txn = origTransaction(names, mode);
        const origObjectStore = txn.objectStore.bind(txn);
        txn.objectStore = (name: string) => {
          const store = origObjectStore(name);
          const origGetAll = store.getAll;
          store.getAll = () => {
            getAllSpy(name);
            return origGetAll();
          };
          return store;
        };
        return txn;
      },
    } as unknown as IDBDatabase;

    const cache = createOfflineCoverCache({
      openDB: async () => spiedDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 24 * 60 * 60 * 1000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    // Within maxCachedCovers (2): count() short-circuits getAll()
    await cache.saveCachedCoverBlob(1, makeJpegBlob(10));
    await cache.saveCachedCoverBlob(2, makeJpegBlob(20));
    expect(getAllSpy).not.toHaveBeenCalled();

    // Overflow (3 > 2): triggers getAll() and evicts oldest cover
    const cover1 = coverMap.get(1) as { bookId: number; blob: Blob; cachedAt: number; byteSize: number };
    const cover2 = coverMap.get(2) as { bookId: number; blob: Blob; cachedAt: number; byteSize: number };
    cover1.cachedAt = Date.now() - 2 * 60 * 60 * 1000;
    cover2.cachedAt = Date.now() - 5 * 60 * 1000;

    // Touching stale cover 1 (> 1h) refreshes its cachedAt LRU timestamp
    await cache.getOfflineBookCover(1);
    await Promise.resolve();
    await Promise.resolve();
    expect((coverMap.get(1) as { cachedAt: number }).cachedAt).toBeGreaterThan(Date.now() - 10_000);

    await cache.saveCachedCoverBlob(3, makeJpegBlob(30));
    expect(getAllSpy).toHaveBeenCalledWith('cover_cache');
    expect(coverMap.has(1)).toBe(true);
    expect(coverMap.has(2)).toBe(false);
    expect(coverMap.has(3)).toBe(true);

    // Pin offline book 100's cover URL; clearCoverCache() frees transient covers without revoking pinned URLs
    const pinnedUrl = cache.getOrCreateMemoryCoverUrl(100, makeJpegBlob(40), { pin: true });
    expect(pinnedUrl).not.toBeNull();
    const freedBytes = await cache.clearCoverCache();
    expect(freedBytes).toBeGreaterThan(0);
    expect(coverMap.size).toBe(0);
    expect(cache.getMemoryCachedCoverUrl(100)).toBe(pinnedUrl);
    expect(cache.getMemoryCachedCoverUrl(3)).toBeNull();
  });

  it('Batch C (SEC-M6): resetCoverWarmState aborts in-flight fetch and discards stale resolved blobs across epoch boundaries', async () => {
    const { db, stores } = createFakeIdb();
    let capturedSignal: AbortSignal | undefined;
    let resolveFetch!: (res: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 10,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    cache.warmCoverCache(99);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(capturedSignal?.aborted).toBe(false);

    cache.resetCoverWarmState();
    expect(capturedSignal?.aborted).toBe(true);

    // Late resolution from aborted pre-wipe fetch must not populate cover_cache or memory URLs
    resolveFetch(
      new Response(makeJpegBlob(16), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    );
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(stores.get('cover_cache')!.size).toBe(0);
    expect(cache.getMemoryCachedCoverUrl(99)).toBeNull();
  });

  it('handles 429 cooldown, invalid HTML/SVG content-type, missing stores, and clearCoverCache fallback', async () => {
    const emptyDb = {
      objectStoreNames: { contains: () => false },
    } as unknown as IDBDatabase;
    const emptyCache = createOfflineCoverCache({
      openDB: async () => emptyDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 5,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });
    expect(await emptyCache.getOfflineBookCover(1)).toBeNull();
    expect(await emptyCache.clearCoverCache()).toBe(0);

    const { db, stores } = createFakeIdb();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('<html>blocked</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        })
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { 'Retry-After': '10' } })
      );

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 5,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    // Invalid IDs ignored
    cache.warmCoverCache(0);
    cache.warmCoverCache(-1);
    expect(fetchSpy).not.toHaveBeenCalled();

    // HTML response rejected + 429 triggers cooldown
    cache.warmCoverCache(51);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    cache.warmCoverCache(52);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    // During cooldown, additional warms do not fetch
    cache.warmCoverCache(53);
    await Promise.resolve();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(stores.get('cover_cache')!.size).toBe(0);
    cache.resetCoverWarmState();
  });

  it('evicts oldest covers beyond maxCachedCovers, falls back to getAll in clearCoverCache, and patches valid online covers', async () => {
    const { db, stores } = createFakeIdb();
    const coverStore = stores.get('cover_cache')!;
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const jpegBlob = new Blob([jpegBytes], { type: 'image/jpeg' });

    const offlineBooks = stores.get('offline_books')!;
    offlineBooks.set(99, { bookId: 99, title: 'No Cover Book', text: 'Hi' });

    const cache = createOfflineCoverCache({
      openDB: async () => db,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [99],
      getOfflineBookRecord: async (id: number) =>
        (offlineBooks.get(id) as { bookId: number; title: string; text: string; byteSize: number } | undefined) ?? null,
      notifyOfflineStorageChanged: () => {},
    });

    // Save 3 covers with maxCachedCovers=2 -> oldest (bookId=1) evicted via LRU
    await cache.saveCachedCoverBlob(1, jpegBlob);
    await new Promise((r) => setTimeout(r, 5));
    await cache.saveCachedCoverBlob(2, jpegBlob);
    await new Promise((r) => setTimeout(r, 5));
    await cache.saveCachedCoverBlob(3, jpegBlob);
    expect(coverStore.size).toBeLessThanOrEqual(2);
    expect(coverStore.has(1)).toBe(false);

    // clearCoverCache frees bytes via getAll fallback when openCursor is absent
    const freed = await cache.clearCoverCache();
    expect(freed).toBeGreaterThan(0);
    expect(coverStore.size).toBe(0);

    // fetchAndPatchOfflineCover saves valid raster cover for offline book
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'image/jpeg' }),
      blob: async () => jpegBlob,
    } as Response);
    await cache.fetchAndPatchOfflineCover(99);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((offlineBooks.get(99) as { coverBlob?: Blob })?.coverBlob).toBeDefined();
    fetchSpy.mockRestore();
  });

  it('hits exact 0-hit IDB error callbacks, missing count/openCursor/getAll fallbacks, and offline/invalid fetchAndPatchOfflineCover guards', async () => {
    const jpegBlob = makeJpegBlob();
    const makeErrDb = (mode: 'put-err' | 'no-count' | 'cursor-ok' | 'cursor-err' | 'getall-err' | 'empty-ops') => ({
      objectStoreNames: { contains: () => true },
      transaction: () => {
        const txn: { oncomplete: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null; objectStore: () => Record<string, unknown> } = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: () => {
            if (mode === 'put-err') {
              return {
                put: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.onerror?.(); txn.onerror?.(); });
                  return r;
                },
                count: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => r.onerror?.());
                  return r;
                },
                getAll: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => r.onerror?.());
                  return r;
                },
                clear: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.onerror?.(); txn.onerror?.(); });
                  return r;
                },
              };
            }
            if (mode === 'no-count') {
              return {
                put: () => {
                  const r: { onsuccess: (() => void) | null } = { onsuccess: null };
                  queueMicrotask(() => r.onsuccess?.());
                  return r;
                },
                getAll: () => {
                  const r: { result: unknown[]; onsuccess: (() => void) | null } = { result: [], onsuccess: null };
                  queueMicrotask(() => r.onsuccess?.());
                  return r;
                },
              };
            }
            if (mode === 'cursor-ok') {
              let yielded = false;
              return {
                openCursor: () => {
                  const r: { result: unknown; onsuccess: ((e: unknown) => void) | null; onerror: (() => void) | null } = {
                    result: null, onsuccess: null, onerror: null,
                  };
                  const emit = () => {
                    if (!yielded) {
                      yielded = true;
                      r.result = { value: { bookId: 1, byteSize: 123, blob: jpegBlob }, continue: () => queueMicrotask(emit) };
                      r.onsuccess?.({ target: r });
                    } else {
                      r.result = null;
                      r.onsuccess?.({ target: r });
                    }
                  };
                  queueMicrotask(emit);
                  return r;
                },
                clear: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.onsuccess?.(); txn.oncomplete?.(); });
                  return r;
                },
              };
            }
            if (mode === 'cursor-err') {
              return {
                openCursor: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.onerror?.(); txn.onerror?.(); });
                  return r;
                },
                clear: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => txn.oncomplete?.());
                  return r;
                },
              };
            }
            if (mode === 'getall-err') {
              return {
                getAll: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => { r.onerror?.(); txn.onerror?.(); });
                  return r;
                },
                clear: () => {
                  const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                  queueMicrotask(() => txn.oncomplete?.());
                  return r;
                },
              };
            }
            return {
              clear: () => {
                const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
                queueMicrotask(() => txn.oncomplete?.());
                return r;
              },
            };
          },
        };
        return txn;
      },
    });

    const mkCache = (db: unknown) =>
      createOfflineCoverCache({
        openDB: async () => db as IDBDatabase,
        storeName: 'offline_books',
        coverCacheStoreName: 'cover_cache',
        maxCachedCovers: 2,
        coverCacheTtlMs: 60_000,
        getOfflineBookIds: async () => [],
        getOfflineBookRecord: async () => null,
        notifyOfflineStorageChanged: () => {},
      });

    await mkCache(makeErrDb('put-err')).saveCachedCoverBlob(1, jpegBlob);
    await mkCache(makeErrDb('no-count')).saveCachedCoverBlob(2, jpegBlob);
    expect(await mkCache(makeErrDb('cursor-ok')).clearCoverCache()).toBe(123);
    expect(await mkCache(makeErrDb('cursor-err')).clearCoverCache()).toBe(0);
    expect(await mkCache(makeErrDb('getall-err')).clearCoverCache()).toBe(0);
    expect(await mkCache(makeErrDb('empty-ops')).clearCoverCache()).toBe(0);

    // Offline & invalid bookId guards in fetchAndPatchOfflineCover
    const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    try {
      await mkCache(makeErrDb('empty-ops')).fetchAndPatchOfflineCover(0);
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      await mkCache(makeErrDb('empty-ops')).fetchAndPatchOfflineCover(11);
    } finally {
      if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
    }
  });

  it('hits exact 0-hit warmedCoverIds LRU eviction, memory cache miss, missing store put guard, and offline warm queue clear', async () => {
    const missingStoreDb = {
      objectStoreNames: { contains: () => false },
    } as unknown as IDBDatabase;
    const cache = createOfflineCoverCache({
      openDB: async () => missingStoreDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 1,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    // L142: memory cache miss returns null
    expect(cache.getMemoryCachedCoverUrl(999)).toBeNull();
    // L224: saveCachedCoverBlob returns early when cover_cache store missing
    await cache.saveCachedCoverBlob(1, makeJpegBlob());

    // L88-92: warmCoverCache evicts oldest warmedCoverIds when exceeding MAX_WARMED_COVER_IDS (2 * 1 = 2)
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'image/jpeg' }),
      blob: async () => makeJpegBlob(),
    } as Response);
    cache.warmCoverCache(10);
    cache.warmCoverCache(11);
    cache.warmCoverCache(12);
    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));

    // L390-391: offline drain clears queued IDs without fetching
    const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    try {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      cache.warmCoverCache(13);
      await Promise.resolve();
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    } finally {
      if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
      fetchSpy.mockRestore();
      cache.resetCoverWarmState();
    }
  });

  it('keeps pinned slots when memory cache is saturated and survives synchronous db.transaction throws across read/write/overflow paths', async () => {
    // L161: all slots pinned at capacity breaks cleanly without revoking pinned URLs
    const throwingDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => {
        throw new Error('tx fail');
      },
    } as unknown as IDBDatabase;
    const cache = createOfflineCoverCache({
      openDB: async () => throwingDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });

    const p1 = cache.getOrCreateMemoryCoverUrl(1, makeJpegBlob(1), { pin: true });
    const p2 = cache.getOrCreateMemoryCoverUrl(2, makeJpegBlob(2), { pin: true });
    const p3 = cache.getOrCreateMemoryCoverUrl(3, makeJpegBlob(3));
    expect(p1).not.toBeNull();
    expect(p2).not.toBeNull();
    expect(p3).not.toBeNull();
    expect(cache.getMemoryCachedCoverUrl(1)).toBe(p1);
    expect(cache.getMemoryCachedCoverUrl(2)).toBe(p2);

    // L242, L261, L281, L375: synchronous transaction throws are handled non-blockingly
    await cache.saveCachedCoverBlob(10, makeJpegBlob(4));
    expect(await cache.getOfflineBookCover(10)).toBeNull();
    expect(await cache.clearCoverCache()).toBe(0);

    // L311: overflow eviction transaction throw settles cleanly
    let txCall = 0;
    const overflowThrowDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => {
        txCall += 1;
        if (txCall === 4) {
          throw new Error('overflow tx fail');
        }
        return {
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: () => ({
            put: () => {
              const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
              queueMicrotask(() => r.onsuccess?.());
              return r;
            },
            count: () => {
              const r: { result?: number; onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
              queueMicrotask(() => {
                r.result = 5;
                r.onsuccess?.();
              });
              return r;
            },
            getAll: () => {
              const r: { result?: unknown[]; onsuccess: (() => void) | null; onerror: (() => void) | null } = { onsuccess: null, onerror: null };
              queueMicrotask(() => {
                r.result = [
                  { bookId: 1, blob: makeJpegBlob(), cachedAt: 1, byteSize: 8 },
                  { bookId: 2, blob: makeJpegBlob(), cachedAt: 2, byteSize: 8 },
                  { bookId: 3, blob: makeJpegBlob(), cachedAt: 3, byteSize: 8 },
                ];
                r.onsuccess?.();
              });
              return r;
            },
          }),
        };
      },
    } as unknown as IDBDatabase;
    const overflowCache = createOfflineCoverCache({
      openDB: async () => overflowThrowDb,
      storeName: 'offline_books',
      coverCacheStoreName: 'cover_cache',
      maxCachedCovers: 2,
      coverCacheTtlMs: 60_000,
      getOfflineBookIds: async () => [],
      getOfflineBookRecord: async () => null,
      notifyOfflineStorageChanged: () => {},
    });
    await overflowCache.saveCachedCoverBlob(20, makeJpegBlob(5));
  });
});
