/**
 * Native, zero-dependency IndexedDB storage engine for offline book content.
 * Allows storing full text of classic literature beyond localStorage's 5MB quota.
 *
 * @module src/lib/offline-storage
 * @scope Browser IndexedDB persistence (`BookariumOfflineDB` / `offline_books` for both `.txt` prose and binary `epub`/`html_zip` `archiveBlob` payloads + bounded `cover_cache` LRU delegated via `createOfflineCoverCache` in `src/lib/offline-cover-cache.ts`), `OfflineStorageLimitError` device quota enforcement, batched change notifications (`withBatchedOfflineStorageNotifications`), Rule-9 cache reset listeners (`registerOfflineCacheResetListener`), and non-regressive author metadata healing.
 * @invariant Never overwrite authentic author metadata with placeholder names (`isPlaceholderAuthor`, e.g., `"Anonymous"`); heal missing contributor lifespans via `patchOfflineBookAuthors` and persist optional contributor `translators?: Author[]` alongside `authors`.
 * @invariant Store optional binary `archiveBlob?: Blob` alongside `contentFormat?: 'txt' | 'epub' | 'html_zip'` and optional catalog taxonomy metadata (`subjects?: string[]`, `bookshelves?: string[]`, `languages?: string[]`) cleanly in `offline_books`, enumerate metadata via `openCursor()` (`O(1)` peak text/archive RAM, falling back cleanly when `openCursor` is unavailable in mocks), propagate `contentFormat`, `translators`, `subjects`, `bookshelves`, `languages`, plus exact `usageBytes` across `getAllOfflineBooks()`, `getAllOfflineBookMetasAndUsage()`, and `getAllOfflineBookMetas()`, surface `isPersisted` and deduplicated `requestPersistentOfflineStorage()` (`navigator.storage.persist()`), and enforce explicit `maxStorageBytes` device limits (`OfflineStorageLimitError`) plus origin storage quota checks in `saveOfflineBook()` ahead of committing writes.
 * @invariant Delegate raster cover validation, `coverObjectUrlCache` MRU pinning, `cover_cache` LRU persistence capped at `MAX_CACHED_COVERS` and `COVER_CACHE_TTL_MS`, `clearCoverCache()`, single-transaction dual-store reads, and background cover warming to `src/lib/offline-cover-cache.ts` via explicit named facade exports; reuse a test-safe singleton `openDB()` connection (invalidated on `onversionchange`/`onclose`/swapped `window.indexedDB`); clear transient `cover_cache` before evicting user-downloaded `offline_books` inside `evictOldestBooksToFreeSpace()`; coalesce multi-book updates via `withBatchedOfflineStorageNotifications`, clear both stores (settling strictly on `transaction.oncomplete` and rejecting on `request.onerror`/`transaction.onerror`/`transaction.onabort`, propagating `cover_cache` errors so `PENDING_STORE_CLEANUP` stays armed) plus all registered module-level reset listeners (`registerOfflineCacheResetListener`) and revoke all cover `blob:` URLs inside `clearAllOfflineBooks()`, and broadcast changes through `OFFLINE_BOOKS_UPDATED_EVENT` (`bookarium:offline-updated`).
 * @rationale Keeping `offline_books` schema/quota lifecycle separate from dependency-injected cover LRU caching (`offline-cover-cache.ts`) preserves single-transaction IndexedDB reads, prevents circular imports, and guarantees unmounted hook caches wipe cleanly on Rule-9 account deletion or guest teardown.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080, ADR-082, ADR-086, ADR-089
 */

import type { Author, CatalogBook } from '@/types/book.types';
import {
  isPlaceholderAuthor,
  normalizeAuthorWithLifespans,
  resolveBestAuthorListFromPools,
} from '@/lib/book-metadata';
import { buildR2BookFormats, buildR2CoverUrl, isValidRasterImageBlob } from '@/lib/utils';
import { createOfflineCoverCache } from '@/lib/offline-cover-cache';

const DB_NAME = 'BookariumOfflineDB';
const DB_VERSION = 2;
const STORE_NAME = 'offline_books';
const COVER_CACHE_STORE = 'cover_cache';
export const MAX_CACHED_COVERS = 300;
export const COVER_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const coverCache = createOfflineCoverCache({
  openDB: () => openDB(),
  storeName: STORE_NAME,
  coverCacheStoreName: COVER_CACHE_STORE,
  maxCachedCovers: MAX_CACHED_COVERS,
  coverCacheTtlMs: COVER_CACHE_TTL_MS,
  getOfflineBookIds: () => getOfflineBookIds(),
  getOfflineBookRecord: (bookId) => getOfflineBookRecord(bookId),
  notifyOfflineStorageChanged: () => notifyOfflineStorageChanged(),
});

/**
 * Synchronously resolves an already-hydrated in-memory cover object URL for a book ID,
 * promoting active hits to MRU tail so rendered artwork stays warm during LRU eviction.
 */
export const getMemoryCachedCoverUrl = coverCache.getMemoryCachedCoverUrl;

/**
 * Registers (or reuses) a cached object URL for a cover blob in the shared in-memory lookup map.
 */
export const getOrCreateMemoryCoverUrl = coverCache.getOrCreateMemoryCoverUrl;

/**
 * Persists a cover image Blob in the bounded `cover_cache` LRU IndexedDB store.
 */
export const saveCachedCoverBlob = coverCache.saveCachedCoverBlob;

/**
 * Clears transient `cover_cache` entries (preserving pinned offline shelf covers) and returns freed bytes.
 */
export const clearCoverCache = coverCache.clearCoverCache;

/**
 * Queues a deduplicated, concurrency-bounded background fetch to persist a cover Blob locally
 * into `cover_cache` so future refreshes load from IndexedDB without re-fetching `/covers/<id>.jpg`.
 */
export const warmCoverCache = coverCache.warmCoverCache;

/**
 * Resets internal background cover-warming queues (primarily for clean test isolation and account wipes).
 */
export const resetCoverWarmState = coverCache.resetCoverWarmState;

/**
 * Retrieves the stored cover image Blob for a book from `offline_books` first,
 * falling back to the bounded LRU `cover_cache` store using a single `openDB()` call
 * and dual-store readonly transaction whenever both stores exist.
 */
export const getOfflineBookCover = coverCache.getOfflineBookCover;

/**
 * Patches an existing offline book record with a downloaded cover Blob.
 */
export const patchOfflineBookCover = coverCache.patchOfflineBookCover;

/**
 * Non-blocking background fetch & patch for an offline book's cover image when online.
 */
export const fetchAndPatchOfflineCover = coverCache.fetchAndPatchOfflineCover;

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
 * Clears transient `cover_cache` blobs first, then evicts least-recently downloaded `offline_books`
 * only if additional space is still needed to satisfy `targetBytesNeeded`.
 */
export async function evictOldestBooksToFreeSpace(targetBytesNeeded: number): Promise<number> {
  try {
    let freedBytes = await coverCache.clearCoverCache();
    if (freedBytes >= targetBytesNeeded) {
      return freedBytes;
    }

    const books = await getAllOfflineBooks();
    if (books.length === 0) return freedBytes;

    // Sort by downloadedAt ascending (oldest first)
    books.sort((a, b) => new Date(a.downloadedAt).getTime() - new Date(b.downloadedAt).getTime());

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

let cachedDbInstance: IDBDatabase | null = null;
let cachedDbPromise: Promise<IDBDatabase> | null = null;
let cachedIndexedDbRef: IDBFactory | null = null;

/**
 * Resets the cached singleton IndexedDB connection (for unit test isolation).
 */
export function resetOfflineDbConnectionForTests(): void {
  if (cachedDbInstance) {
    try {
      cachedDbInstance.close?.();
    } catch {
      // Ignore close errors during test teardown
    }
  }
  cachedDbInstance = null;
  cachedDbPromise = null;
  cachedIndexedDbRef = null;
}

function openDB(): Promise<IDBDatabase> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }

  const currentIndexedDb = window.indexedDB;
  if (cachedIndexedDbRef !== currentIndexedDb) {
    cachedDbInstance = null;
    cachedDbPromise = null;
    cachedIndexedDbRef = currentIndexedDb;
  }

  if (cachedDbInstance) {
    return Promise.resolve(cachedDbInstance);
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = currentIndexedDb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'bookId' });
      }
      if (!db.objectStoreNames.contains(COVER_CACHE_STORE)) {
        db.createObjectStore(COVER_CACHE_STORE, { keyPath: 'bookId' });
      }
    };

    request.onblocked = () => {
      if (cachedIndexedDbRef === currentIndexedDb) {
        cachedDbInstance = null;
        cachedDbPromise = null;
      }
      reject(new Error('IndexedDB upgrade blocked by another open tab.'));
    };
    request.onsuccess = () => {
      const db = request.result;
      if (cachedIndexedDbRef === currentIndexedDb) {
        cachedDbInstance = db;
        cachedDbPromise = null;
      }
      db.onversionchange = () => {
        if (cachedDbInstance === db) {
          cachedDbInstance = null;
          cachedDbPromise = null;
        }
        try {
          db.close?.();
        } catch {
          // Ignore close errors during multi-tab version upgrades
        }
      };
      db.onclose = () => {
        if (cachedDbInstance === db) {
          cachedDbInstance = null;
          cachedDbPromise = null;
        }
      };
      resolve(db);
    };
    request.onerror = () => {
      if (cachedIndexedDbRef === currentIndexedDb) {
        cachedDbInstance = null;
        cachedDbPromise = null;
      }
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };
  });

  return cachedDbPromise;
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
  coverCache.unpinOfflineCoverId(bookId);
  coverCache.revokeCachedCoverObjectUrl(bookId);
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
 * Clears an IndexedDB object store and settles strictly on `transaction.oncomplete` while
 * rejecting on `request.onerror`, `transaction.onerror`, or `transaction.onabort`.
 */
function clearObjectStoreTransaction(
  db: IDBDatabase,
  storeName: string,
  errorPrefix: string
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const formatError = (rawErr: unknown): Error => {
      const detail =
        rawErr &&
        typeof rawErr === 'object' &&
        'message' in rawErr &&
        typeof (rawErr as { message?: unknown }).message === 'string' &&
        (rawErr as { message: string }).message.trim().length > 0
          ? (rawErr as { message: string }).message
          : '';
      return new Error(detail ? `${errorPrefix}: ${detail}` : `${errorPrefix}.`, {
        cause: rawErr,
      });
    };
    const rejectOnce = (rawErr: unknown) => {
      if (settled) return;
      settled = true;
      reject(formatError(rawErr));
    };
    const resolveOnce = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    try {
      const transaction = db.transaction(storeName, 'readwrite');
      const store = transaction.objectStore(storeName);
      const request = store.clear();

      transaction.oncomplete = () => resolveOnce();
      request.onerror = () => rejectOnce(request.error);
      transaction.onerror = () => rejectOnce(transaction.error);
      transaction.onabort = () => rejectOnce(transaction.error ?? new Error('Transaction aborted'));
    } catch (err) {
      if (settled) return;
      settled = true;
      reject(
        err instanceof Error ? err : new Error(`${errorPrefix}.`, { cause: err })
      );
    }
  });
}

/**
 * Purges all offline downloaded books and transient cached covers atomically per store,
 * propagating `cover_cache` errors so `PENDING_STORE_CLEANUP` remains armed for retry.
 */
export async function clearAllOfflineBooks(): Promise<void> {
  resetCoverWarmState();
  coverCache.revokeAllCachedCoverObjectUrls();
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
    await clearObjectStoreTransaction(db, STORE_NAME, 'Failed to clear offline books');

    if (db.objectStoreNames.contains(COVER_CACHE_STORE)) {
      await clearObjectStoreTransaction(
        db,
        COVER_CACHE_STORE,
        'Failed to clear offline cover cache'
      );
    }

    notifyOfflineStorageChanged();
  } catch (error) {
    if (
      dbOpened ||
      (error instanceof Error &&
        (error.message.includes('Failed to clear offline books') ||
          error.message.includes('Failed to clear offline cover cache')))
    ) {
      throw error instanceof Error
        ? error
        : new Error('Failed to clear offline books.', { cause: error });
    }
    // Non-blocking fallback when IndexedDB is unavailable in environment
  }
}

