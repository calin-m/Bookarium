/**
 * Native, zero-dependency IndexedDB storage engine for offline book content.
 * Allows storing full text of classic literature beyond localStorage's 5MB quota.
 *
 * @module src/lib/offline-storage
 * @scope Browser IndexedDB persistence (`BookariumOfflineDB` / `offline_books` for both `.txt` prose and binary `epub`/`html_zip` `archiveBlob` payloads + bounded `cover_cache` LRU), `OfflineStorageLimitError` device quota enforcement, `coverObjectUrlCache` reuse, background cover warming, batched change notifications (`withBatchedOfflineStorageNotifications`), Rule-9 cache reset listeners (`registerOfflineCacheResetListener`), and non-regressive author metadata healing.
 * @invariant Never overwrite authentic author metadata with placeholder names (`isPlaceholderAuthor`, e.g., `"Anonymous"`); heal missing contributor lifespans via `patchOfflineBookAuthors` and persist optional contributor `translators?: Author[]` alongside `authors`.
 * @invariant Store optional binary `archiveBlob?: Blob` alongside `contentFormat?: 'txt' | 'epub' | 'html_zip'` and optional catalog taxonomy metadata (`subjects?: string[]`, `bookshelves?: string[]`, `languages?: string[]`) cleanly in `offline_books`, enumerate metadata via `openCursor()` (`O(1)` peak text/archive RAM, falling back cleanly when `openCursor` is unavailable in mocks), propagate `contentFormat`, `translators`, `subjects`, `bookshelves`, `languages`, plus exact `usageBytes` across `getAllOfflineBooks()`, `getAllOfflineBookMetasAndUsage()`, and `getAllOfflineBookMetas()`, surface `isPersisted` and deduplicated `requestPersistentOfflineStorage()` (`navigator.storage.persist()`), and enforce explicit `maxStorageBytes` device limits (`OfflineStorageLimitError`) plus origin storage quota checks in `saveOfflineBook()` ahead of committing writes.
 * @invariant Validate raster cover image magic bytes (`isValidRasterImageBlob`) before persisting cover blobs in `saveOfflineBook()`, `saveCachedCoverBlob()`, `patchOfflineBookCover()`, `fetchAndPatchOfflineCover()`, and `drainCoverWarmQueue()`; lookup cover art in-memory (`getMemoryCachedCoverUrl` with MRU promotion) and across IndexedDB via a single-transaction dual-store read (`[offline_books, cover_cache]`, returning `offline_books.coverBlob` before non-expired `cover_cache.blob` capped at `MAX_CACHED_COVERS` and `COVER_CACHE_TTL_MS`), populate via same-origin `/api/books/content?id=...&type=cover` with `{ cache: 'force-cache' }`, pin downloaded `offline_books` cover `blob:` URLs (`pinnedOfflineCoverIds`) so `coverObjectUrlCache` LRU eviction never revokes live offline shelf artwork, manage `coverObjectUrlCache` revocation and `byteSize` deltas cleanly, coalesce multi-book updates via `withBatchedOfflineStorageNotifications`, clear both stores plus all registered module-level reset listeners (`registerOfflineCacheResetListener`) and rethrow any post-`openDB()` erasure failure (including real browser `DOMException`s) inside `clearAllOfflineBooks()`, and broadcast changes through `OFFLINE_BOOKS_UPDATED_EVENT` (`bookarium:offline-updated`).
 * @rationale Cross-origin Service Worker image caching triggers CSP `connect-src`/CORS failures, whereas a bounded canonical `bookId`-keyed IndexedDB cover cache using single-transaction reads and browser HTTP cache reuse prevents repeat downloads across refreshes while raster magic-byte checks reject spoofed HTML/SVG payloads and registered reset listeners guarantee unmounted hook caches wipe cleanly on Rule-9 account deletion or guest teardown.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080, ADR-082, ADR-086, ADR-089
 */

import type { Author, CatalogBook } from '@/types/book.types';
import {
  isPlaceholderAuthor,
  normalizeAuthorWithLifespans,
  resolveBestAuthorListFromPools,
} from '@/lib/book-metadata';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { buildR2BookFormats, buildR2CoverUrl, isValidRasterImageBlob } from '@/lib/utils';

const DB_NAME = 'BookariumOfflineDB';
const DB_VERSION = 2;
const STORE_NAME = 'offline_books';
const COVER_CACHE_STORE = 'cover_cache';
export const MAX_CACHED_COVERS = 300;
export const COVER_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_COVER_CACHE_BYTES = 2 * 1024 * 1024;
const MAX_CONCURRENT_COVER_WARMS = 2;
const DEFAULT_COVER_WARM_COOLDOWN_MS = 60_000;

interface CoverCacheRecord {
  bookId: number;
  blob: Blob;
  cachedAt: number;
  byteSize: number;
}

const coverObjectUrlCache = new Map<number, { size: number; url: string }>();
const pinnedOfflineCoverIds = new Set<number>();
const inFlightCoverWarms = new Set<number>();
const warmedCoverIds = new Set<number>();
const coverWarmQueue: number[] = [];
let activeCoverWarmCount = 0;
let coverWarmCooldownUntil = 0;

/**
 * Synchronously resolves an already-hydrated in-memory cover object URL for a book ID,
 * promoting active hits to MRU tail so rendered artwork stays warm during LRU eviction.
 */
export function getMemoryCachedCoverUrl(bookId: number): string | null {
  const existing = coverObjectUrlCache.get(bookId);
  if (!existing) {
    return null;
  }
  coverObjectUrlCache.delete(bookId);
  coverObjectUrlCache.set(bookId, existing);
  return existing.url;
}

/**
 * Registers (or reuses) a cached object URL for a cover blob in the shared in-memory lookup map.
 */
export function getOrCreateMemoryCoverUrl(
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
  while (coverObjectUrlCache.size >= MAX_CACHED_COVERS) {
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

export const OFFLINE_BOOKS_UPDATED_EVENT = 'bookarium:offline-updated';

const offlineCacheResetListeners = new Set<() => void>();
let offlineNotificationBatchDepth = 0;
let offlineNotificationPendingInBatch = false;

/**
 * Registers an in-memory snapshot reset callback executed whenever `clearAllOfflineBooks()` runs
 * (ensuring Rule 9 account deletion and guest device wipes clear module-level hook caches even when unmounted).
 */
export function registerOfflineCacheResetListener(listener: () => void): () => void {
  offlineCacheResetListeners.add(listener);
  return () => {
    offlineCacheResetListeners.delete(listener);
  };
}

/**
 * Broadcasts an update event so all mounted useOfflineBooks() hooks re-synchronize.
 * Coalesces into a single event when executed inside `withBatchedOfflineStorageNotifications()`.
 */
export function notifyOfflineStorageChanged(): void {
  if (offlineNotificationBatchDepth > 0) {
    offlineNotificationPendingInBatch = true;
    return;
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_BOOKS_UPDATED_EVENT));
  }
}

/**
 * Executes a batch of offline storage mutations while coalescing all `OFFLINE_BOOKS_UPDATED_EVENT`
 * broadcasts into a single trailing dispatch once the outermost batch completes.
 */
export async function withBatchedOfflineStorageNotifications<T>(
  work: () => Promise<T>
): Promise<T> {
  offlineNotificationBatchDepth++;
  try {
    return await work();
  } finally {
    offlineNotificationBatchDepth = Math.max(0, offlineNotificationBatchDepth - 1);
    if (offlineNotificationBatchDepth === 0 && offlineNotificationPendingInBatch) {
      offlineNotificationPendingInBatch = false;
      notifyOfflineStorageChanged();
    }
  }
}

export interface OfflineBookMetadata {
  bookId: number;
  title: string;
  downloadedAt: string;
  byteSize: number;
  authors?: Author[];
  translators?: Author[];
  subjects?: string[];
  bookshelves?: string[];
  languages?: string[];
  coverBlob?: Blob;
  contentFormat?: 'txt' | 'epub' | 'html_zip';
}

export interface StorageQuotaInfo {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  isNearQuota: boolean;
  isPersisted: boolean | null;
}

export interface OfflineBookMetasWithUsage {
  books: CatalogBook[];
  usageBytes: number;
}

export interface OfflineBookRecord extends OfflineBookMetadata {
  text: string;
  archiveBlob?: Blob;
}

export class OfflineStorageLimitError extends Error {
  public readonly currentBytes: number;
  public readonly incomingBytes: number;
  public readonly limitBytes: number;

  constructor(details: { currentBytes: number; incomingBytes: number; limitBytes: number }) {
    const limitMb = Math.round(details.limitBytes / (1024 * 1024));
    const formattedLimit =
      limitMb >= 1024
        ? `${limitMb % 1024 === 0 ? limitMb / 1024 : (limitMb / 1024).toFixed(1)} GB`
        : `${limitMb} MB`;
    super(
      `Saving this volume would exceed your ${formattedLimit} device offline storage limit. Remove an offline book or raise your limit in Account Preferences.`
    );
    this.name = 'OfflineStorageLimitError';
    this.currentBytes = details.currentBytes;
    this.incomingBytes = details.incomingBytes;
    this.limitBytes = details.limitBytes;
  }
}

/**
 * Discovers current disk storage usage, limits, and persistence state using navigator.storage.
 */
export async function getStorageQuota(): Promise<StorageQuotaInfo | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const [{ usage = 0, quota = 0 }, isPersisted] = await Promise.all([
      navigator.storage.estimate(),
      typeof navigator.storage.persisted === 'function'
        ? navigator.storage.persisted().catch(() => null)
        : Promise.resolve(null),
    ]);
    const percentUsed = quota > 0 ? (usage / quota) * 100 : 0;
    return {
      usageBytes: usage,
      quotaBytes: quota,
      percentUsed: Math.round(percentUsed * 10) / 10,
      isNearQuota: percentUsed > 85,
      isPersisted,
    };
  } catch {
    return null;
  }
}

let inFlightPersistPromise: Promise<boolean | null> | null = null;

/**
 * Requests persistent origin storage (`navigator.storage.persist()`) so browsers do not
 * silently evict saved offline volumes under disk pressure, deduplicating concurrent requests.
 */
export async function requestPersistentOfflineStorage(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return null;
  }
  if (inFlightPersistPromise) {
    return inFlightPersistPromise;
  }

  inFlightPersistPromise = (async () => {
    try {
      if (typeof navigator.storage.persisted === 'function') {
        const alreadyPersisted = await navigator.storage.persisted();
        if (alreadyPersisted) {
          return true;
        }
      }
      if (typeof navigator.storage.persist !== 'function') {
        return null;
      }
      return await navigator.storage.persist();
    } catch {
      return null;
    } finally {
      inFlightPersistPromise = null;
    }
  })();

  return inFlightPersistPromise;
}

/**
 * Evicts least-recently downloaded books until targetBytesNeeded are freed.
 */
export async function evictOldestBooksToFreeSpace(targetBytesNeeded: number): Promise<number> {
  try {
    const books = await getAllOfflineBooks();
    if (books.length === 0) return 0;

    // Sort by downloadedAt ascending (oldest first)
    books.sort((a, b) => new Date(a.downloadedAt).getTime() - new Date(b.downloadedAt).getTime());

    let freedBytes = 0;
    for (const book of books) {
      if (freedBytes >= targetBytesNeeded) break;
      await removeOfflineBook(book.bookId);
      freedBytes += book.byteSize;
    }
    return freedBytes;
  } catch {
    return 0;
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return reject(new Error('IndexedDB is not available in this environment.'));
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(COVER_CACHE_STORE)) {
        db.createObjectStore(COVER_CACHE_STORE, { keyPath: 'bookId' });
      }
    };

    request.onblocked = () => reject(new Error('IndexedDB upgrade blocked by another open tab.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        try {
          db.close?.();
        } catch {
          // Ignore close errors during multi-tab version upgrades
        }
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
  });
}

/**
 * Saves a book's full text to IndexedDB for offline reading.
 * Includes pre-emptive quota checks, LRU auto-eviction, and QuotaExceededError recovery.
 */
export async function saveOfflineBook(
  bookId: number,
  title: string,
  text: string,
  authors?: Author[],
  coverBlob?: Blob,
  options?: {
    maxStorageBytes?: number | null;
    contentFormat?: 'txt' | 'epub' | 'html_zip';
    archiveBlob?: Blob;
    translators?: Author[];
    subjects?: string[];
    bookshelves?: string[];
    languages?: string[];
  }
): Promise<void> {
  const validatedCoverBlob =
    coverBlob && (await isValidRasterImageBlob(coverBlob)) ? coverBlob : undefined;
  const db = await openDB();
  const byteSize =
    new Blob([text]).size +
    (validatedCoverBlob ? validatedCoverBlob.size : 0) +
    (options?.archiveBlob ? options.archiveBlob.size : 0);

  if (options?.maxStorageBytes != null && options.maxStorageBytes > 0) {
    const existingBooks = await getAllOfflineBooks();
    const otherBytes = existingBooks
      .filter((b) => b.bookId !== bookId)
      .reduce((sum, b) => sum + (b.byteSize || 0), 0);
    if (otherBytes + byteSize > options.maxStorageBytes) {
      throw new OfflineStorageLimitError({
        currentBytes: otherBytes,
        incomingBytes: byteSize,
        limitBytes: options.maxStorageBytes,
      });
    }
  }

  // Pre-emptive check: if storage estimate reports less than 10MB free buffer, evict oldest
  const quota = await getStorageQuota();
  if (
    quota &&
    quota.quotaBytes > 0 &&
    quota.quotaBytes - quota.usageBytes < byteSize + 10 * 1024 * 1024
  ) {
    if (byteSize + 5 * 1024 * 1024 <= quota.quotaBytes) {
      await evictOldestBooksToFreeSpace(Math.max(20 * 1024 * 1024, byteSize + 5 * 1024 * 1024));
    }
  }

  const putRecord = (database: IDBDatabase): Promise<void> => {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);

      const record: OfflineBookRecord = {
        bookId,
        title,
        text,
        downloadedAt: new Date().toISOString(),
        byteSize,
        authors,
        ...(options?.translators && options.translators.length > 0
          ? { translators: options.translators }
          : {}),
        ...(options?.subjects && options.subjects.length > 0
          ? { subjects: options.subjects }
          : {}),
        ...(options?.bookshelves && options.bookshelves.length > 0
          ? { bookshelves: options.bookshelves }
          : {}),
        ...(options?.languages && options.languages.length > 0
          ? { languages: options.languages }
          : {}),
        ...(validatedCoverBlob ? { coverBlob: validatedCoverBlob } : {}),
        ...(options?.contentFormat ? { contentFormat: options.contentFormat } : {}),
        ...(options?.archiveBlob ? { archiveBlob: options.archiveBlob } : {}),
      };

      const request = store.put(record);
      request.onsuccess = () => resolve();
      request.onerror = (e) => {
        const targetError = e?.target && 'error' in e.target ? (e.target as { error?: DOMException }).error : null;
        reject(request.error || targetError || new Error(`Failed to save book ${bookId} offline.`));
      };
      transaction.onerror = (e) => {
        const txnTargetError = e?.target && 'error' in e.target ? (e.target as { error?: DOMException }).error : null;
        reject(transaction.error || txnTargetError || new Error(`Transaction error saving book ${bookId}.`));
      };
    });
  };

  try {
    await putRecord(db);
    if (validatedCoverBlob) {
      getOrCreateMemoryCoverUrl(bookId, validatedCoverBlob, { pin: true });
    }
    notifyOfflineStorageChanged();
  } catch (error: unknown) {
    // If QuotaExceededError, try emergency eviction of 20MB and retry once
    const errorObj = error as { name?: string; code?: number; message?: string } | null;
    const isQuotaError =
      errorObj?.name === 'QuotaExceededError' ||
      errorObj?.code === 22 ||
      errorObj?.message?.includes('quota');

    if (isQuotaError) {
      const freed = await evictOldestBooksToFreeSpace(
        Math.max(20 * 1024 * 1024, byteSize + 5 * 1024 * 1024)
      );
      if (freed > 0) {
        await putRecord(db);
        notifyOfflineStorageChanged();
        return;
      }
      throw new Error('Storage quota exceeded. Please clear some offline books.');
    }
    throw error;
  }
}

/**
 * Retrieves the complete offline book record (including authors metadata and text) if cached locally.
 */
export async function getOfflineBookRecord(bookId: number): Promise<OfflineBookRecord | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(bookId);

      request.onsuccess = () => {
        const record = (request.result as OfflineBookRecord | undefined) || null;
        resolve(record);
      };
      request.onerror = () => reject(request.error || new Error(`Failed to read book ${bookId} from offline storage.`));
    });
  } catch {
    return null;
  }
}

/**
 * Retrieves the full text of an offline book if cached locally.
 */
export async function getOfflineBook(bookId: number): Promise<string | null> {
  const record = await getOfflineBookRecord(bookId);
  return record ? record.text : null;
}

function validateCachedCoverRecord(
  db: IDBDatabase,
  bookId: number,
  record: CoverCacheRecord | null
): Blob | null {
  if (!record || !record.blob) return null;

  if (Date.now() - record.cachedAt > COVER_CACHE_TTL_MS) {
    try {
      const cleanupTxn = db.transaction(COVER_CACHE_STORE, 'readwrite');
      cleanupTxn.objectStore(COVER_CACHE_STORE).delete(bookId);
    } catch {
      // Non-blocking TTL cleanup
    }
    return null;
  }

  return record.blob;
}

/**
 * Persists a cover image Blob in the bounded `cover_cache` LRU IndexedDB store.
 */
export async function saveCachedCoverBlob(bookId: number, blob: Blob): Promise<void> {
  if (!Number.isInteger(bookId) || bookId <= 0 || !blob || blob.size <= 0 || blob.size > MAX_COVER_CACHE_BYTES) {
    return;
  }
  if (!(await isValidRasterImageBlob(blob))) {
    return;
  }

  getOrCreateMemoryCoverUrl(bookId, blob);

  try {
    const db = await openDB();
    if (!db.objectStoreNames.contains(COVER_CACHE_STORE)) {
      return;
    }

    await new Promise<void>((resolve) => {
      try {
        const transaction = db.transaction(COVER_CACHE_STORE, 'readwrite');
        const store = transaction.objectStore(COVER_CACHE_STORE);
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

    // Enforce bounded LRU eviction above MAX_CACHED_COVERS entries
    const allCached = await new Promise<CoverCacheRecord[]>((resolve) => {
      try {
        const transaction = db.transaction(COVER_CACHE_STORE, 'readonly');
        const store = transaction.objectStore(COVER_CACHE_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve((req.result as CoverCacheRecord[]) || []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    if (allCached.length > MAX_CACHED_COVERS) {
      allCached.sort((a, b) => a.cachedAt - b.cachedAt);
      const overflow = allCached.slice(0, allCached.length - MAX_CACHED_COVERS);
      const offlineBookIds = new Set(await getOfflineBookIds());

      await new Promise<void>((resolve) => {
        try {
          const transaction = db.transaction(COVER_CACHE_STORE, 'readwrite');
          const store = transaction.objectStore(COVER_CACHE_STORE);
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

        const safeId = encodeURIComponent(String(Math.trunc(nextId)));
        const res = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${safeId}&type=cover`, {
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

/**
 * Queues a deduplicated, concurrency-bounded background fetch to persist a cover Blob locally
 * into `cover_cache` so future refreshes load from IndexedDB without re-fetching `/api/books/content?type=cover`.
 */
export function warmCoverCache(bookId: number): void {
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

/**
 * Resets internal background cover-warming queues (primarily for clean test isolation and account wipes).
 */
export function resetCoverWarmState(): void {
  warmedCoverIds.clear();
  inFlightCoverWarms.clear();
  coverWarmQueue.length = 0;
  activeCoverWarmCount = 0;
  coverWarmCooldownUntil = 0;
}

/**
 * Retrieves the stored cover image Blob for a book from `offline_books` first,
 * falling back to the bounded LRU `cover_cache` store using a single `openDB()` call
 * and dual-store readonly transaction whenever both stores exist.
 */
export async function getOfflineBookCover(bookId: number): Promise<Blob | null> {
  try {
    const db = await openDB();
    const hasBookStore = db.objectStoreNames.contains(STORE_NAME);
    const hasCoverStore = db.objectStoreNames.contains(COVER_CACHE_STORE);
    if (!hasBookStore && !hasCoverStore) {
      return null;
    }

    const storeNames =
      hasBookStore && hasCoverStore
        ? [STORE_NAME, COVER_CACHE_STORE]
        : hasBookStore
          ? STORE_NAME
          : COVER_CACHE_STORE;

    const { bookRecord, coverRecord } = await new Promise<{
      bookRecord: OfflineBookRecord | null;
      coverRecord: CoverCacheRecord | null;
    }>((resolve) => {
      try {
        const transaction = db.transaction(storeNames, 'readonly');
        let resolvedBook: OfflineBookRecord | null = null;
        let resolvedCover: CoverCacheRecord | null = null;
        let pending = (hasBookStore ? 1 : 0) + (hasCoverStore ? 1 : 0);

        const settleOne = () => {
          pending -= 1;
          if (pending <= 0) {
            resolve({ bookRecord: resolvedBook, coverRecord: resolvedCover });
          }
        };

        if (hasBookStore) {
          const bookReq = transaction.objectStore(STORE_NAME).get(bookId);
          bookReq.onsuccess = () => {
            resolvedBook = (bookReq.result as OfflineBookRecord | undefined) || null;
            settleOne();
          };
          bookReq.onerror = () => settleOne();
        }

        if (hasCoverStore) {
          const coverReq = transaction.objectStore(COVER_CACHE_STORE).get(bookId);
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

/**
 * Patches an existing offline book record with a downloaded cover Blob.
 */
export async function patchOfflineBookCover(bookId: number, coverBlob: Blob): Promise<void> {
  try {
    if (!(await isValidRasterImageBlob(coverBlob))) {
      return;
    }
    const db = await openDB();
    const existing = await getOfflineBookRecord(bookId);
    if (!existing) return;

    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const prevCoverBytes = existing.coverBlob?.size || 0;
      const nextCoverBytes = coverBlob?.size || 0;
      const updated: OfflineBookRecord = {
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
        const targetError = e?.target && 'error' in e.target ? (e.target as { error?: DOMException }).error : null;
        reject(request.error || targetError || new Error(`Failed to patch cover for book ${bookId}.`));
      };
    });
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Non-blocking background fetch & patch for an offline book's cover image when online.
 */
export async function fetchAndPatchOfflineCover(bookId: number): Promise<void> {
  if (typeof window === 'undefined' || !navigator.onLine) return;
  try {
    const coverUrl = `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${bookId}&type=cover`;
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

/**
 * Checks if a book is downloaded locally for offline reading.
 */
export async function isBookOffline(bookId: number): Promise<boolean> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.count(IDBKeyRange.only(bookId));

      request.onsuccess = () => resolve(request.result > 0);
      request.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

/**
 * Removes an offline book record from IndexedDB.
 */
export async function removeOfflineBook(bookId: number): Promise<void> {
  pinnedOfflineCoverIds.delete(bookId);
  revokeCachedCoverObjectUrl(bookId);
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.delete(bookId);

      request.onsuccess = () => {
        notifyOfflineStorageChanged();
        resolve();
      };
      request.onerror = () => reject(request.error || new Error(`Failed to remove book ${bookId}.`));
    });
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Returns all book IDs currently stored in offline storage.
 */
export async function getOfflineBookIds(): Promise<number[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.getAllKeys();

      request.onsuccess = () => {
        const keys = request.result as (number | string)[];
        resolve(keys.map(Number).filter((k) => !isNaN(k)));
      };
      request.onerror = () => reject(request.error || new Error('Failed to fetch offline book keys.'));
    });
  } catch {
    return [];
  }
}

function mapOfflineRecordToMetadata(record: OfflineBookRecord): OfflineBookMetadata {
  const {
    bookId,
    title,
    downloadedAt,
    byteSize,
    authors,
    translators,
    subjects,
    bookshelves,
    languages,
    coverBlob,
    contentFormat,
  } = record;
  return {
    bookId,
    title,
    downloadedAt,
    byteSize,
    authors,
    ...(translators && translators.length > 0 ? { translators } : {}),
    ...(subjects && subjects.length > 0 ? { subjects } : {}),
    ...(bookshelves && bookshelves.length > 0 ? { bookshelves } : {}),
    ...(languages && languages.length > 0 ? { languages } : {}),
    coverBlob,
    ...(contentFormat ? { contentFormat } : {}),
  };
}

/**
 * Returns metadata (without retaining large text/archive payloads in memory) for all offline books.
 */
export async function getAllOfflineBooks(): Promise<OfflineBookMetadata[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const store = transaction.objectStore(STORE_NAME);
      const rejectListError = (err?: DOMException | null) =>
        reject(err || new Error('Failed to list offline books.'));

      if (typeof store.openCursor === 'function') {
        const metadataList: OfflineBookMetadata[] = [];
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = (event) => {
          const cursor =
            (cursorReq.result as IDBCursorWithValue | null | undefined) ??
            ((event?.target as { result?: IDBCursorWithValue | null } | null)?.result ?? null);
          if (!cursor) {
            resolve(metadataList);
            return;
          }
          const record = cursor.value as OfflineBookRecord | undefined;
          if (record) {
            metadataList.push(mapOfflineRecordToMetadata(record));
          }
          cursor.continue();
        };
        cursorReq.onerror = () => rejectListError(cursorReq.error);
        transaction.onerror = () => rejectListError(transaction.error);
        return;
      }

      const request = store.getAll();
      request.onsuccess = () => {
        const records = (request.result || []) as OfflineBookRecord[];
        resolve(records.map(mapOfflineRecordToMetadata));
      };
      request.onerror = () => rejectListError(request.error);
    });
  } catch {
    return [];
  }
}

async function resolveLocalAuthorsForBook(bookId: number): Promise<Author[] | null> {
  if (typeof window === 'undefined') return null;

  let bookPools: ReadonlyArray<CatalogBook>[] = [];
  try {
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    const shelfState = useBookshelfStore.getState();
    bookPools = [
      shelfState.savedBooks || [],
      shelfState.favoriteBooks || [],
      shelfState.recentBooks || [],
    ];
  } catch {}

  let positionAuthors: string[] | undefined;
  try {
    const { useReaderStore } = await import('@/stores/useReaderStore');
    positionAuthors = useReaderStore.getState().readingPositions?.[bookId]?.bookAuthors;
  } catch {}

  const resolved = resolveBestAuthorListFromPools({
    bookId,
    bookPools,
    positionAuthors,
    includeFeaturedFallback: true,
    requireLifespans: false,
  });

  return resolved ? resolved.map(normalizeAuthorWithLifespans) : null;
}

export async function patchOfflineBookAuthors(bookId: number, authors: Author[]): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const getReq = store.get(bookId);
      getReq.onsuccess = () => {
        const record = getReq.result as OfflineBookRecord | undefined;
        if (
          record &&
          (!record.authors ||
            record.authors.length === 0 ||
            record.authors.every((a) => isPlaceholderAuthor(a.name)))
        ) {
          record.authors = authors;
          const putReq = store.put(record);
          putReq.onsuccess = () => resolve();
          putReq.onerror = () => resolve();
        } else {
          resolve();
        }
      };
      getReq.onerror = () => resolve();
      transaction.onerror = () => resolve();
    });
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Reconstructs CatalogBook objects and computes exact `offline_books` byte usage in a single pass.
 */
export async function getAllOfflineBookMetasAndUsage(): Promise<OfflineBookMetasWithUsage> {
  const records = await getAllOfflineBooks();
  const books: CatalogBook[] = [];
  let usageBytes = 0;

  for (const rec of records) {
    usageBytes += Number.isFinite(rec.byteSize) && rec.byteSize > 0 ? rec.byteSize : 0;
    let authors = rec.authors;
    const hasValidAuthors =
      authors && authors.length > 0 && !authors.every((a) => isPlaceholderAuthor(a.name));

    if (!hasValidAuthors) {
      const recovered = await resolveLocalAuthorsForBook(rec.bookId);
      if (recovered && recovered.length > 0) {
        authors = recovered;
        void patchOfflineBookAuthors(rec.bookId, recovered);
      }
    }

    const effectiveFormat = rec.contentFormat ?? 'txt';
    const r2Formats = buildR2BookFormats(rec.bookId, effectiveFormat);
    let coverUrl = buildR2CoverUrl(rec.bookId) || '';
    if (rec.coverBlob) {
      const memoryCoverUrl = getOrCreateMemoryCoverUrl(rec.bookId, rec.coverBlob, { pin: true });
      if (memoryCoverUrl) {
        coverUrl = memoryCoverUrl;
      }
    }

    books.push({
      id: rec.bookId,
      title: rec.title,
      authors:
        authors && authors.length > 0
          ? authors
          : [{ name: 'Anonymous', birth_year: null, death_year: null }],
      translators: rec.translators && rec.translators.length > 0 ? rec.translators : [],
      subjects: rec.subjects && rec.subjects.length > 0 ? rec.subjects : [],
      bookshelves: rec.bookshelves && rec.bookshelves.length > 0 ? rec.bookshelves : [],
      languages: rec.languages && rec.languages.length > 0 ? rec.languages : ['en'],
      copyright: false,
      media_type: 'Text',
      content_format: effectiveFormat,
      formats: {
        ...r2Formats,
        ...(coverUrl ? { 'image/jpeg': coverUrl } : {}),
      },
      download_count: 0,
    });
  }

  return { books, usageBytes };
}

/**
 * Reconstructs CatalogBook objects from IndexedDB offline metadata records.
 */
export async function getAllOfflineBookMetas(): Promise<CatalogBook[]> {
  const { books } = await getAllOfflineBookMetasAndUsage();
  return books;
}

/**
 * Purges all offline downloaded books.
 */
export async function clearAllOfflineBooks(): Promise<void> {
  resetCoverWarmState();
  revokeAllCachedCoverObjectUrls();
  offlineCacheResetListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Non-blocking listener isolation
    }
  });
  let dbOpened = false;
  try {
    const db = await openDB();
    dbOpened = true;
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.clear();

      request.onsuccess = () => {
        resolve();
      };
      request.onerror = () => {
        const rawErr = request.error;
        const message =
          rawErr && typeof rawErr.message === 'string' && rawErr.message.trim().length > 0
            ? `Failed to clear offline books: ${rawErr.message}`
            : 'Failed to clear offline books.';
        reject(new Error(message, { cause: rawErr }));
      };
      transaction.onerror = () => {
        const rawErr = transaction.error;
        const message =
          rawErr && typeof rawErr.message === 'string' && rawErr.message.trim().length > 0
            ? `Failed to clear offline books: ${rawErr.message}`
            : 'Failed to clear offline books.';
        reject(new Error(message, { cause: rawErr }));
      };
    });

    if (db.objectStoreNames.contains(COVER_CACHE_STORE)) {
      await new Promise<void>((resolve) => {
        try {
          const coverTxn = db.transaction(COVER_CACHE_STORE, 'readwrite');
          const coverStore = coverTxn.objectStore(COVER_CACHE_STORE);
          const clearReq = coverStore.clear();
          clearReq.onsuccess = () => resolve();
          clearReq.onerror = () => resolve();
          coverTxn.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }

    notifyOfflineStorageChanged();
  } catch (error) {
    if (
      dbOpened ||
      (error instanceof Error && error.message.includes('Failed to clear offline books'))
    ) {
      throw error instanceof Error
        ? error
        : new Error('Failed to clear offline books.', { cause: error });
    }
    // Non-blocking fallback when IndexedDB is unavailable in environment
  }
}

