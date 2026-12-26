/**
 * @module src/lib/offline-cover-cache
 * @scope Dependency-injected browser cover cache engine (`createOfflineCoverCache`) managing the in-memory `coverObjectUrlCache` MRU map, pinned offline cover protection (`pinnedOfflineCoverIds`), concurrency-bounded background cover warming (`warmCoverCache`, `resetCoverWarmState`), magic-byte raster validation, and bounded IndexedDB `cover_cache` LRU persistence and dual-store reads.
 * @invariant Validate raster cover image magic bytes (`isValidRasterImageBlob`) before persisting cover blobs; lookup cover art in-memory with MRU promotion and across IndexedDB via a single-transaction dual-store read (`[storeName, coverCacheStoreName]`, returning `offline_books.coverBlob` before non-expired `cover_cache.blob` capped at `maxCachedCovers` and `coverCacheTtlMs`); populate via same-origin `/covers/<id>.jpg` (`buildR2CoverUrl`) with `{ cache: 'force-cache' }`; pin downloaded `offline_books` cover `blob:` URLs so LRU eviction never revokes live offline shelf artwork; honor HTTP `429 Retry-After` cooldowns on background warming; and maintain zero imports from `offline-storage.ts`.
 * @rationale Isolating cover LRU caching, `blob:` lifecycle management, and background warming behind a dependency-injected factory decouples `offline-storage.ts` with zero circular imports and enables fast deterministic unit testing.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080, ADR-082, ADR-086, ADR-089
 */

import { buildR2CoverUrl, isValidRasterImageBlob } from '@/lib/utils';

const MAX_COVER_CACHE_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT_COVER_WARMS = 2;
const DEFAULT_COVER_WARM_COOLDOWN_MS = 60_000;

interface CoverCacheRecord {
  bookId: number;
  blob: Blob;
  cachedAt: number;
  byteSize: number;
}

export interface OfflineCoverCacheRecordMeta {
  byteSize: number;
  coverBlob?: Blob;
}

export interface OfflineCoverCacheDeps<TRecord extends OfflineCoverCacheRecordMeta = OfflineCoverCacheRecordMeta> {
  openDB: () => Promise<IDBDatabase>;
  storeName: string;
  coverCacheStoreName: string;
  maxCachedCovers: number;
  coverCacheTtlMs: number;
  getOfflineBookIds: () => Promise<number[]>;
  getOfflineBookRecord: (bookId: number) => Promise<TRecord | null>;
  notifyOfflineStorageChanged: () => void;
}

export interface OfflineCoverCacheInstance {
  getMemoryCachedCoverUrl: (bookId: number) => string | null;
  getOrCreateMemoryCoverUrl: (
    bookId: number,
    blob: Blob,
    options?: { pin?: boolean }
  ) => string | null;
  saveCachedCoverBlob: (bookId: number, blob: Blob) => Promise<void>;
  warmCoverCache: (bookId: number) => void;
  resetCoverWarmState: () => void;
  getOfflineBookCover: (bookId: number) => Promise<Blob | null>;
  patchOfflineBookCover: (bookId: number, coverBlob: Blob) => Promise<void>;
  fetchAndPatchOfflineCover: (bookId: number) => Promise<void>;
  revokeCachedCoverObjectUrl: (bookId: number) => void;
  revokeAllCachedCoverObjectUrls: () => void;
  unpinOfflineCoverId: (bookId: number) => void;
}

/**
 * Creates a self-contained cover cache and `blob:` lifecycle manager bound to injected IndexedDB callbacks.
 */
export function createOfflineCoverCache<TRecord extends OfflineCoverCacheRecordMeta>(
  deps: OfflineCoverCacheDeps<TRecord>
): OfflineCoverCacheInstance {
  const {
    openDB,
    storeName,
    coverCacheStoreName,
    maxCachedCovers,
    coverCacheTtlMs,
    getOfflineBookIds,
    getOfflineBookRecord,
    notifyOfflineStorageChanged,
  } = deps;

  const coverObjectUrlCache = new Map<number, { size: number; url: string }>();
  const pinnedOfflineCoverIds = new Set<number>();
  const inFlightCoverWarms = new Set<number>();
  const warmedCoverIds = new Set<number>();
  const coverWarmQueue: number[] = [];
  let activeCoverWarmCount = 0;
  let coverWarmCooldownUntil = 0;

  function revokeCachedCoverObjectUrl(bookId: number): void {
    const cached = coverObjectUrlCache.get(bookId);
    if (cached) {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(cached.url);
        } catch {
          // Ignore environment errors
        }
      }
      coverObjectUrlCache.delete(bookId);
    }
  }

  function revokeAllCachedCoverObjectUrls(): void {
    pinnedOfflineCoverIds.clear();
    for (const bookId of Array.from(coverObjectUrlCache.keys())) {
      revokeCachedCoverObjectUrl(bookId);
    }
  }

  function unpinOfflineCoverId(bookId: number): void {
    pinnedOfflineCoverIds.delete(bookId);
  }

  function getMemoryCachedCoverUrl(bookId: number): string | null {
    const existing = coverObjectUrlCache.get(bookId);
    if (!existing) {
      return null;
    }
    coverObjectUrlCache.delete(bookId);
    coverObjectUrlCache.set(bookId, existing);
    return existing.url;
  }

  function getOrCreateMemoryCoverUrl(
    bookId: number,
    blob: Blob,
    options?: { pin?: boolean }
  ): string | null {
    if (options?.pin) {
      pinnedOfflineCoverIds.add(bookId);
    }
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function' || !blob) {
      return null;
    }
    const existing = coverObjectUrlCache.get(bookId);
    if (existing && existing.size === blob.size) {
      coverObjectUrlCache.delete(bookId);
      coverObjectUrlCache.set(bookId, existing);
      return existing.url;
    }
    if (existing) {
      revokeCachedCoverObjectUrl(bookId);
    }
    while (coverObjectUrlCache.size >= maxCachedCovers) {
      let keyToEvict: number | undefined;
      for (const candidateKey of coverObjectUrlCache.keys()) {
        if (!pinnedOfflineCoverIds.has(candidateKey)) {
          keyToEvict = candidateKey;
          break;
        }
      }
      if (keyToEvict === undefined) break;
      revokeCachedCoverObjectUrl(keyToEvict);
    }
    try {
      const url = URL.createObjectURL(blob);
      coverObjectUrlCache.set(bookId, { size: blob.size, url });
      return url;
    } catch {
      return null;
    }
  }

  function validateCachedCoverRecord(
    db: IDBDatabase,
    bookId: number,
    record: CoverCacheRecord | null
  ): Blob | null {
    if (!record || !record.blob) return null;

    if (Date.now() - record.cachedAt > coverCacheTtlMs) {
      try {
        const cleanupTxn = db.transaction(coverCacheStoreName, 'readwrite');
        cleanupTxn.objectStore(coverCacheStoreName).delete(bookId);
      } catch {
        // Non-blocking TTL cleanup
      }
      return null;
    }

    return record.blob;
  }

  async function saveCachedCoverBlob(bookId: number, blob: Blob): Promise<void> {
    if (
      !Number.isInteger(bookId) ||
      bookId <= 0 ||
      !blob ||
      blob.size <= 0 ||
      blob.size > MAX_COVER_CACHE_BYTES
    ) {
      return;
    }
    if (!(await isValidRasterImageBlob(blob))) {
      return;
    }

    getOrCreateMemoryCoverUrl(bookId, blob);

    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(coverCacheStoreName)) {
        return;
      }

      await new Promise<void>((resolve) => {
        try {
          const transaction = db.transaction(coverCacheStoreName, 'readwrite');
          const store = transaction.objectStore(coverCacheStoreName);
          const entry: CoverCacheRecord = {
            bookId,
            blob,
            cachedAt: Date.now(),
            byteSize: blob.size,
          };
          const req = store.put(entry);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          transaction.onerror = () => resolve();
        } catch {
          resolve();
        }
      });

      // Enforce bounded LRU eviction above maxCachedCovers entries
      const allCached = await new Promise<CoverCacheRecord[]>((resolve) => {
        try {
          const transaction = db.transaction(coverCacheStoreName, 'readonly');
          const store = transaction.objectStore(coverCacheStoreName);
          const req = store.getAll();
          req.onsuccess = () => resolve((req.result as CoverCacheRecord[]) || []);
          req.onerror = () => resolve([]);
        } catch {
          resolve([]);
        }
      });

      if (allCached.length > maxCachedCovers) {
        allCached.sort((a, b) => a.cachedAt - b.cachedAt);
        const overflow = allCached.slice(0, allCached.length - maxCachedCovers);
        const offlineBookIds = new Set(await getOfflineBookIds());

        await new Promise<void>((resolve) => {
          try {
            const transaction = db.transaction(coverCacheStoreName, 'readwrite');
            const store = transaction.objectStore(coverCacheStoreName);
            for (const evicted of overflow) {
              store.delete(evicted.bookId);
              if (!offlineBookIds.has(evicted.bookId)) {
                revokeCachedCoverObjectUrl(evicted.bookId);
              }
            }
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => resolve();
            // Support simplified synchronous-timeout JSDOM mocks lacking oncomplete
            setTimeout(resolve, 0);
          } catch {
            resolve();
          }
        });
      }
    } catch {
      // Non-blocking cache persistence fallback
    }
  }

  async function getOfflineBookCover(bookId: number): Promise<Blob | null> {
    try {
      const db = await openDB();
      const hasBookStore = db.objectStoreNames.contains(storeName);
      const hasCoverStore = db.objectStoreNames.contains(coverCacheStoreName);
      if (!hasBookStore && !hasCoverStore) {
        return null;
      }

      const storeNames =
        hasBookStore && hasCoverStore
          ? [storeName, coverCacheStoreName]
          : hasBookStore
            ? storeName
            : coverCacheStoreName;

      const { bookRecord, coverRecord } = await new Promise<{
        bookRecord: OfflineCoverCacheRecordMeta | null;
        coverRecord: CoverCacheRecord | null;
      }>((resolve) => {
        try {
          const transaction = db.transaction(storeNames, 'readonly');
          let resolvedBook: OfflineCoverCacheRecordMeta | null = null;
          let resolvedCover: CoverCacheRecord | null = null;
          let pending = (hasBookStore ? 1 : 0) + (hasCoverStore ? 1 : 0);

          const settleOne = () => {
            pending -= 1;
            if (pending <= 0) {
              resolve({ bookRecord: resolvedBook, coverRecord: resolvedCover });
            }
          };

          if (hasBookStore) {
            const bookReq = transaction.objectStore(storeName).get(bookId);
            bookReq.onsuccess = () => {
              resolvedBook = (bookReq.result as OfflineCoverCacheRecordMeta | undefined) || null;
              settleOne();
            };
            bookReq.onerror = () => settleOne();
          }

          if (hasCoverStore) {
            const coverReq = transaction.objectStore(coverCacheStoreName).get(bookId);
            coverReq.onsuccess = () => {
              resolvedCover = (coverReq.result as CoverCacheRecord | undefined) || null;
              settleOne();
            };
            coverReq.onerror = () => settleOne();
          }

          transaction.onerror = () => {
            resolve({ bookRecord: resolvedBook, coverRecord: resolvedCover });
          };
        } catch {
          resolve({ bookRecord: null, coverRecord: null });
        }
      });

      if (bookRecord?.coverBlob) {
        return bookRecord.coverBlob;
      }
      return hasCoverStore ? validateCachedCoverRecord(db, bookId, coverRecord) : null;
    } catch {
      return null;
    }
  }

  function drainCoverWarmQueue(): void {
    if (typeof window === 'undefined' || !navigator.onLine) {
      coverWarmQueue.length = 0;
      return;
    }

    while (
      activeCoverWarmCount < MAX_CONCURRENT_COVER_WARMS &&
      coverWarmQueue.length > 0 &&
      Date.now() >= coverWarmCooldownUntil
    ) {
      const nextId = coverWarmQueue.shift();
      if (!nextId || inFlightCoverWarms.has(nextId)) continue;

      inFlightCoverWarms.add(nextId);
      activeCoverWarmCount++;

      void (async () => {
        try {
          const existing = await getOfflineBookCover(nextId);
          if (existing) {
            getOrCreateMemoryCoverUrl(nextId, existing);
            warmedCoverIds.add(nextId);
            return;
          }

          const coverUrl = buildR2CoverUrl(nextId);
          if (!coverUrl) return;
          const res = await fetch(coverUrl, {
            cache: 'force-cache',
          });
          if (res.status === 429) {
            const retryAfterRaw = res.headers?.get('Retry-After');
            const retrySeconds = retryAfterRaw ? parseInt(retryAfterRaw, 10) : NaN;
            coverWarmCooldownUntil =
              Date.now() +
              (Number.isFinite(retrySeconds) && retrySeconds > 0
                ? retrySeconds * 1000
                : DEFAULT_COVER_WARM_COOLDOWN_MS);
            coverWarmQueue.length = 0;
            return;
          }
          if (res.ok) {
            const ct = (res.headers?.get('content-type') || '').toLowerCase();
            if (
              !ct.includes('text/html') &&
              !ct.includes('application/xhtml+xml') &&
              !ct.includes('image/svg')
            ) {
              const blob = await res.blob();
              if (
                blob &&
                blob.size > 0 &&
                blob.size <= MAX_COVER_CACHE_BYTES &&
                (await isValidRasterImageBlob(blob))
              ) {
                await saveCachedCoverBlob(nextId, blob);
                warmedCoverIds.add(nextId);
              }
            }
          }
        } catch {
          // Non-blocking background cover warming fallback
        } finally {
          inFlightCoverWarms.delete(nextId);
          activeCoverWarmCount = Math.max(0, activeCoverWarmCount - 1);
          drainCoverWarmQueue();
        }
      })();
    }
  }

  function warmCoverCache(bookId: number): void {
    if (
      typeof window === 'undefined' ||
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !Number.isInteger(bookId) ||
      bookId <= 0 ||
      Date.now() < coverWarmCooldownUntil ||
      warmedCoverIds.has(bookId) ||
      inFlightCoverWarms.has(bookId) ||
      coverWarmQueue.includes(bookId)
    ) {
      return;
    }

    coverWarmQueue.push(bookId);
    drainCoverWarmQueue();
  }

  function resetCoverWarmState(): void {
    warmedCoverIds.clear();
    inFlightCoverWarms.clear();
    coverWarmQueue.length = 0;
    activeCoverWarmCount = 0;
    coverWarmCooldownUntil = 0;
  }

  async function patchOfflineBookCover(bookId: number, coverBlob: Blob): Promise<void> {
    try {
      if (!(await isValidRasterImageBlob(coverBlob))) {
        return;
      }
      const db = await openDB();
      const existing = await getOfflineBookRecord(bookId);
      if (!existing) return;

      return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readwrite');
        const store = transaction.objectStore(storeName);
        const prevCoverBytes = existing.coverBlob?.size || 0;
        const nextCoverBytes = coverBlob?.size || 0;
        const updated = {
          ...existing,
          coverBlob,
          byteSize: Math.max(0, existing.byteSize - prevCoverBytes) + nextCoverBytes,
        };
        const request = store.put(updated);
        request.onsuccess = () => {
          notifyOfflineStorageChanged();
          resolve();
        };
        request.onerror = (e) => {
          const targetError =
            e?.target && 'error' in e.target ? (e.target as { error?: DOMException }).error : null;
          reject(
            request.error || targetError || new Error(`Failed to patch cover for book ${bookId}.`)
          );
        };
      });
    } catch {
      // Non-blocking fallback
    }
  }

  async function fetchAndPatchOfflineCover(bookId: number): Promise<void> {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    try {
      const coverUrl = buildR2CoverUrl(bookId);
      if (!coverUrl) return;
      const res = await fetch(coverUrl, { cache: 'force-cache' });
      if (res.ok) {
        const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
        if (
          !contentType.includes('text/html') &&
          !contentType.includes('application/xhtml+xml') &&
          !contentType.includes('image/svg')
        ) {
          const blob = await res.blob();
          if (
            blob &&
            blob.size > 0 &&
            blob.size <= MAX_COVER_CACHE_BYTES &&
            (await isValidRasterImageBlob(blob))
          ) {
            await patchOfflineBookCover(bookId, blob);
          }
        }
      }
    } catch {
      // Non-blocking background fetch
    }
  }

  return {
    getMemoryCachedCoverUrl,
    getOrCreateMemoryCoverUrl,
    saveCachedCoverBlob,
    warmCoverCache,
    resetCoverWarmState,
    getOfflineBookCover,
    patchOfflineBookCover,
    fetchAndPatchOfflineCover,
    revokeCachedCoverObjectUrl,
    revokeAllCachedCoverObjectUrls,
    unpinOfflineCoverId,
  };
}
