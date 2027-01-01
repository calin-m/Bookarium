/**
 * @module src/lib/offline-cover-cache
 * @scope Dependency-injected browser cover cache engine (`createOfflineCoverCache`) managing the in-memory `coverObjectUrlCache` MRU map, pinned offline cover protection (`pinnedOfflineCoverIds`), concurrency-bounded background cover warming (`warmCoverCache`, `resetCoverWarmState`), magic-byte raster validation, and bounded IndexedDB `cover_cache` LRU persistence, `clearCoverCache()`, and dual-store reads.
 * @invariant Validate raster cover image magic bytes (`isValidRasterImageBlob`) before persisting cover blobs; lookup cover art in-memory with MRU promotion and across IndexedDB via a single-transaction dual-store read (`[storeName, coverCacheStoreName]`, returning `offline_books.coverBlob` before non-expired `cover_cache.blob` capped at `maxCachedCovers` and `coverCacheTtlMs` with throttled `cachedAt` LRU touch past `COVER_LRU_TOUCH_THRESHOLD_MS`); guard overflow `store.getAll()` reads behind `store.count()` when supported, settle overflow deletes on `transaction.oncomplete`/`onerror`/`onabort`, and bound `warmedCoverIds` at `MAX_WARMED_COVER_IDS`; protect `drainCoverWarmQueue` and `fetchAndPatchOfflineCover` with a monotonic reset epoch (`coverWarmEpoch`) and `AbortController` cancellation inside `resetCoverWarmState()` so wiped sessions never receive stale cover blobs; expose `clearCoverCache()` freeing transient covers while keeping pinned offline shelf artwork; populate via same-origin `/covers/<id>.jpg` (`buildR2CoverUrl`) with `{ cache: 'force-cache' }`; pin downloaded `offline_books` cover `blob:` URLs so LRU eviction never revokes live offline shelf artwork; honor HTTP `429 Retry-After` cooldowns on background warming; and maintain zero imports from `offline-storage.ts`.
 * @rationale Isolating cover LRU caching, `blob:` lifecycle management, and background warming behind a dependency-injected factory decouples `offline-storage.ts` with zero circular imports and enables fast deterministic unit testing.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080, ADR-082, ADR-086, ADR-089
 */

import { buildR2CoverUrl, isValidRasterImageBlob } from '@/lib/utils';

const MAX_COVER_CACHE_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT_COVER_WARMS = 2;
const DEFAULT_COVER_WARM_COOLDOWN_MS = 60_000;
const COVER_LRU_TOUCH_THRESHOLD_MS = 60 * 60 * 1000;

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
  clearCoverCache: () => Promise<number>;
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
  const MAX_WARMED_COVER_IDS = Math.max(1, maxCachedCovers * 2);
  const activeCoverWarmControllers = new Set<AbortController>();
  let activeCoverWarmCount = 0;
  let coverWarmCooldownUntil = 0;
  let coverWarmEpoch = 0;

  function markCoverIdWarmed(bookId: number): void {
    if (warmedCoverIds.has(bookId)) {
      warmedCoverIds.delete(bookId);
    } else if (warmedCoverIds.size >= MAX_WARMED_COVER_IDS) {
      const oldest = warmedCoverIds.values().next().value;
      if (oldest !== undefined) {
        warmedCoverIds.delete(oldest);
      }
    }
    warmedCoverIds.add(bookId);
  }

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

    if (Date.now() - record.cachedAt > COVER_LRU_TOUCH_THRESHOLD_MS) {
      try {
        const touchTxn = db.transaction(coverCacheStoreName, 'readwrite');
        touchTxn.objectStore(coverCacheStoreName).put({
          ...record,
          cachedAt: Date.now(),
        });
      } catch {
        // Non-blocking LRU timestamp refresh
      }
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

      // Check lightweight count() first to skip full-store Blob reads when within maxCachedCovers
      let shouldCheckOverflow = true;
      const countCheck = await new Promise<number | null>((resolve) => {
        try {
          const transaction = db.transaction(coverCacheStoreName, 'readonly');
          const store = transaction.objectStore(coverCacheStoreName);
          if (typeof store.count !== 'function') {
            resolve(null);
            return;
          }
          const req = store.count();
          req.onsuccess = () =>
            resolve(typeof req.result === 'number' ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
      if (countCheck !== null && countCheck <= maxCachedCovers) {
        shouldCheckOverflow = false;
      }

      if (!shouldCheckOverflow) {
        return;
      }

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
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          try {
            const transaction = db.transaction(coverCacheStoreName, 'readwrite');
            const store = transaction.objectStore(coverCacheStoreName);
            transaction.oncomplete = finish;
            transaction.onerror = finish;
            transaction.onabort = finish;
            for (const evicted of overflow) {
              store.delete(evicted.bookId);
              warmedCoverIds.delete(evicted.bookId);
              if (!offlineBookIds.has(evicted.bookId)) {
                revokeCachedCoverObjectUrl(evicted.bookId);
              }
            }
          } catch {
            finish();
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
      const runEpoch = coverWarmEpoch;
      const controller =
        typeof AbortController !== 'undefined' ? new AbortController() : null;
      if (controller) {
        activeCoverWarmControllers.add(controller);
      }

      void (async () => {
        try {
          const existing = await getOfflineBookCover(nextId);
          if (runEpoch !== coverWarmEpoch) return;
          if (existing) {
            getOrCreateMemoryCoverUrl(nextId, existing);
            markCoverIdWarmed(nextId);
            return;
          }

          const coverUrl = buildR2CoverUrl(nextId);
          if (!coverUrl) return;
          const res = await fetch(coverUrl, {
            cache: 'force-cache',
            ...(controller ? { signal: controller.signal } : {}),
          });
          if (runEpoch !== coverWarmEpoch) return;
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
              if (runEpoch !== coverWarmEpoch) return;
              if (
                blob &&
                blob.size > 0 &&
                blob.size <= MAX_COVER_CACHE_BYTES &&
                (await isValidRasterImageBlob(blob))
              ) {
                if (runEpoch !== coverWarmEpoch) return;
                await saveCachedCoverBlob(nextId, blob);
                if (runEpoch !== coverWarmEpoch) return;
                markCoverIdWarmed(nextId);
              }
            }
          }
        } catch {
          // Non-blocking background cover warming fallback
        } finally {
          if (controller) {
            activeCoverWarmControllers.delete(controller);
          }
          if (runEpoch === coverWarmEpoch) {
            inFlightCoverWarms.delete(nextId);
            activeCoverWarmCount = Math.max(0, activeCoverWarmCount - 1);
            drainCoverWarmQueue();
          }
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
    coverWarmEpoch += 1;
    for (const controller of activeCoverWarmControllers) {
      try {
        controller.abort();
      } catch {
        // Non-blocking abort isolation
      }
    }
    activeCoverWarmControllers.clear();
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
    const runEpoch = coverWarmEpoch;
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) {
      activeCoverWarmControllers.add(controller);
    }
    try {
      const coverUrl = buildR2CoverUrl(bookId);
      if (!coverUrl) return;
      const res = await fetch(coverUrl, {
        cache: 'force-cache',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (runEpoch !== coverWarmEpoch) return;
      if (res.ok) {
        const contentType = (res.headers?.get?.('content-type') || '').toLowerCase();
        if (
          !contentType.includes('text/html') &&
          !contentType.includes('application/xhtml+xml') &&
          !contentType.includes('image/svg')
        ) {
          const blob = await res.blob();
          if (runEpoch !== coverWarmEpoch) return;
          if (
            blob &&
            blob.size > 0 &&
            blob.size <= MAX_COVER_CACHE_BYTES &&
            (await isValidRasterImageBlob(blob))
          ) {
            if (runEpoch !== coverWarmEpoch) return;
            await patchOfflineBookCover(bookId, blob);
          }
        }
      }
    } catch {
      // Non-blocking background fetch
    } finally {
      if (controller) {
        activeCoverWarmControllers.delete(controller);
      }
    }
  }

  async function clearCoverCache(): Promise<number> {
    let freedBytes = 0;
    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(coverCacheStoreName)) {
        return 0;
      }

      freedBytes = await new Promise<number>((resolve) => {
        try {
          const transaction = db.transaction(coverCacheStoreName, 'readonly');
          const store = transaction.objectStore(coverCacheStoreName);
          if (typeof store.openCursor === 'function') {
            let total = 0;
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = (event) => {
              const cursor =
                (cursorReq.result as IDBCursorWithValue | null | undefined) ??
                ((event?.target as { result?: IDBCursorWithValue | null } | null)?.result ?? null);
              if (!cursor) {
                resolve(total);
                return;
              }
              const record = cursor.value as CoverCacheRecord | undefined;
              const size =
                record && typeof record.byteSize === 'number' && Number.isFinite(record.byteSize) && record.byteSize > 0
                  ? record.byteSize
                  : record?.blob?.size || 0;
              total += size;
              cursor.continue();
            };
            cursorReq.onerror = () => resolve(total);
            transaction.onerror = () => resolve(total);
            return;
          }

          if (typeof store.getAll === 'function') {
            const req = store.getAll();
            req.onsuccess = () => {
              const records = (req.result as CoverCacheRecord[]) || [];
              const total = records.reduce((sum, rec) => {
                const size =
                  rec && typeof rec.byteSize === 'number' && Number.isFinite(rec.byteSize) && rec.byteSize > 0
                    ? rec.byteSize
                    : rec?.blob?.size || 0;
                return sum + size;
              }, 0);
              resolve(total);
            };
            req.onerror = () => resolve(0);
            transaction.onerror = () => resolve(0);
            return;
          }

          resolve(0);
        } catch {
          resolve(0);
        }
      });

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        try {
          const transaction = db.transaction(coverCacheStoreName, 'readwrite');
          const store = transaction.objectStore(coverCacheStoreName);
          transaction.oncomplete = finish;
          transaction.onerror = finish;
          transaction.onabort = finish;
          const clearReq = store.clear();
          clearReq.onerror = finish;
        } catch {
          finish();
        }
      });

      warmedCoverIds.clear();
      for (const bookId of Array.from(coverObjectUrlCache.keys())) {
        if (!pinnedOfflineCoverIds.has(bookId)) {
          revokeCachedCoverObjectUrl(bookId);
        }
      }
      return freedBytes;
    } catch {
      return 0;
    }
  }

  return {
    getMemoryCachedCoverUrl,
    getOrCreateMemoryCoverUrl,
    saveCachedCoverBlob,
    clearCoverCache,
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
