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
});
