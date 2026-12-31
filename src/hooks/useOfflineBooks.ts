'use client';

/**
 * @module src/hooks/useOfflineBooks
 * @scope Client hook orchestrating IndexedDB offline book downloads (`.txt` prose and binary `.epub`/`.html.zip` `archiveBlob` bundles), device-local `offlineStorageLimitMb` quota checks (`offlineError` / `clearOfflineError`),
 *        background idle cover backfill, Rule-9 cache teardown (`registerOfflineCacheResetListener`), shared module-level external store synchronization, and lazy drawer pre-warming (`preloadReaderDrawers`).
 * @invariant Resolve and normalize offline authors across Bookshelf state and `FEATURED_HERO_BOOKS` via `resolveBestAuthorListFromPools` and `normalizeAuthorWithLifespans` (`book-metadata.ts`) before `saveOfflineBook` so offline records never regress to `"Anonymous"` or trigger false `HTTP 451` blocks; reject `contentFormat === 'none'` cleanly, read/write plain-text React Query entries via canonical 4-tuple `buildBookContentQueryKey` while rejecting corrupted binary text via `isCorruptedBinaryBookText`, fetch `.epub`/`.html.zip` binary blobs via same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` (`?type=epub|html_zip`), enforce `offlineStorageLimitMb` (`OfflineStorageLimitError` surfaced via `offlineError`/`useCallback`-stable `clearOfflineError`), and register `resetOfflineBooksCache` at module load via `registerOfflineCacheResetListener` so Rule-9 `clearAllOfflineBooks()` resets module-level snapshots cleanly while detaching `window` listeners only when `storeSubscribers.size === 0`.
 * @invariant Back all mounted `useOfflineBooks` consumers with one single module-level `useSyncExternalStore` snapshot (`offlineStoreSnapshot`, including exact `offlineBooksBytes` computed via single-pass `getAllOfflineBookMetasAndUsage()`), `O(1)` `Set<number>` lookup (`idSet.has`), coalesced initial `syncFromStorage` reads (skipping redundant mount rescans when `offlineStoreSnapshot.isLoaded` is already true for existing subscribers), cached-cover-first `getOfflineBookCover()` + `{ cache: 'force-cache' }` lookup in `prefetchValidatedCoverBlob`, reference-counted `0 -> 1` / `1 -> 0` `window` listeners (`OFFLINE_BOOKS_UPDATED_EVENT`, `OFFLINE_DOWNLOADING_EVENT`, re-attached defensively on subscription whenever unattached), and a once-per-session idle `getAllOfflineBooks()` cover backfill plus once-per-session conditional `/read/<id>` Service Worker shell warming (`warmReaderShellInServiceWorker`) when online with existing offline books; expose `requestPersistentStorage` and opportunistically invoke it after `saveOfflineBook` succeeds in `downloadBook`, pre-warm `BookReaderClient` + `preloadReaderDrawers()` and modal/archive JS chunks dynamically after `downloadBook`, coalesce bulk IndexedDB notifications via `withBatchedOfflineStorageNotifications`, and ignore stale epoch snapshots atomically.
 * @rationale Consolidating subscriptions into one reference-counted module store eliminates N× IndexedDB full-blob scans, duplicate `window` listeners, and Frame-1 pill/shelf flicker across view switches while preserving stale-epoch rejection and Rule-9 device-storage teardown.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080, ADR-086, ADR-089
 */

import { useState, useCallback, useContext, useSyncExternalStore } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { CatalogBook, Book, Author } from '@/types/book.types';
import {
  getOfflineBookIds,
  getOfflineBookCover,
  getAllOfflineBooks,
  getAllOfflineBookMetas,
  getAllOfflineBookMetasAndUsage,
  saveOfflineBook,
  fetchAndPatchOfflineCover,
  removeOfflineBook,
  getStorageQuota,
  requestPersistentOfflineStorage,
  registerOfflineCacheResetListener,
  withBatchedOfflineStorageNotifications,
  OFFLINE_BOOKS_UPDATED_EVENT as STORAGE_OFFLINE_BOOKS_UPDATED_EVENT,
  type OfflineBookMetasWithUsage,
  type StorageQuotaInfo,
} from '@/lib/offline-storage';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { toCatalogBook } from '@/lib/adapters/book.adapter';
import {
  normalizeAuthorWithLifespans,
  resolveBestAuthorListFromPools,
} from '@/lib/book-metadata';
import { buildR2CoverUrl, isValidRasterImageBlob } from '@/lib/utils';
import {
  buildBookContentQueryKey,
  isCorruptedBinaryBookText,
} from '@/hooks/queries/useBookContent';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';

export const OFFLINE_BOOKS_UPDATED_EVENT =
  STORAGE_OFFLINE_BOOKS_UPDATED_EVENT || 'bookarium:offline-updated';
export const OFFLINE_DOWNLOADING_EVENT = 'bookarium:offline-downloading';

async function prefetchValidatedCoverBlob(bookId: number): Promise<Blob | undefined> {
  try {
    if (typeof getOfflineBookCover === 'function') {
      const cachedCover = await getOfflineBookCover(bookId);
      if (cachedCover && (await isValidRasterImageBlob(cachedCover))) {
        return cachedCover;
      }
    }
    const coverUrl = buildR2CoverUrl(bookId);
    if (!coverUrl) return undefined;
    const imgRes = await fetch(coverUrl, { cache: 'force-cache' });
    if (!imgRes.ok) return undefined;
    const candidateBlob = await imgRes.blob();
    return (await isValidRasterImageBlob(candidateBlob)) ? candidateBlob : undefined;
  } catch {
    return undefined;
  }
}

interface OfflineStoreSnapshot {
  ids: number[];
  idSet: ReadonlySet<number>;
  books: CatalogBook[];
  offlineBooksBytes: number;
  quota: StorageQuotaInfo | null;
  isLoaded: boolean;
  downloadingBookId: number | null;
}

function createInitialSnapshot(): OfflineStoreSnapshot {
  return {
    ids: [],
    idSet: new Set<number>(),
    books: [],
    offlineBooksBytes: 0,
    quota: null,
    isLoaded: false,
    downloadingBookId: null,
  };
}

const SERVER_OFFLINE_SNAPSHOT: OfflineStoreSnapshot = Object.freeze(createInitialSnapshot());

let offlineStoreSnapshot: OfflineStoreSnapshot = createInitialSnapshot();
const storeSubscribers = new Set<() => void>();
let syncEpoch = 0;
let inFlightSyncPromise: Promise<void> | null = null;
let inFlightSyncEpoch = -1;
let storeResetVersion = 0;
let hasScheduledCoverBackfill = false;
let coverBackfillIdleId: number | null = null;
let coverBackfillUsesIdleCallback = false;
let coverBackfillCompleted = false;
let hasWarmedReaderShellForSession = false;
let areWindowListenersAttached = false;

function warmReaderShellInServiceWorker(bookId: number): boolean {
  if (
    !Number.isInteger(bookId) ||
    bookId <= 0 ||
    typeof navigator === 'undefined' ||
    !navigator.onLine ||
    !navigator.serviceWorker?.controller
  ) {
    return false;
  }
  try {
    navigator.serviceWorker.controller.postMessage({
      type: 'CACHE_URLS',
      urls: [`/read/${bookId}`],
    });
    return true;
  } catch {
    return false;
  }
}

function emitStoreChange(): void {
  for (const listener of Array.from(storeSubscribers)) {
    listener();
  }
}

function commitStorePatch(patch: Partial<OfflineStoreSnapshot>): void {
  offlineStoreSnapshot = {
    ...offlineStoreSnapshot,
    ...patch,
  };
  emitStoreChange();
}

function handleOfflineUpdatedEvent(): void {
  if (storeSubscribers.size > 0) {
    void syncFromStorage(false, { force: true });
  }
}

function handleDownloadingEvent(event: Event): void {
  if (storeSubscribers.size === 0) return;
  const customEvent = event as CustomEvent<{ bookId: number | null }>;
  if (customEvent.detail && 'bookId' in customEvent.detail) {
    const nextId = customEvent.detail.bookId ?? null;
    if (offlineStoreSnapshot.downloadingBookId !== nextId) {
      commitStorePatch({ downloadingBookId: nextId });
    }
  }
}

function attachWindowListenersIfNeeded(): void {
  if (areWindowListenersAttached || typeof window === 'undefined') return;
  window.addEventListener(OFFLINE_BOOKS_UPDATED_EVENT, handleOfflineUpdatedEvent);
  window.addEventListener(OFFLINE_DOWNLOADING_EVENT, handleDownloadingEvent);
  areWindowListenersAttached = true;
}

function detachWindowListeners(): void {
  if (!areWindowListenersAttached || typeof window === 'undefined') return;
  window.removeEventListener(OFFLINE_BOOKS_UPDATED_EVENT, handleOfflineUpdatedEvent);
  window.removeEventListener(OFFLINE_DOWNLOADING_EVENT, handleDownloadingEvent);
  areWindowListenersAttached = false;
}

function cancelScheduledCoverBackfill(): void {
  if (coverBackfillIdleId === null || typeof window === 'undefined') return;
  if (coverBackfillUsesIdleCallback && typeof window.cancelIdleCallback === 'function') {
    window.cancelIdleCallback(coverBackfillIdleId);
  } else {
    window.clearTimeout(coverBackfillIdleId);
  }
  coverBackfillIdleId = null;
  if (!coverBackfillCompleted) {
    hasScheduledCoverBackfill = false;
  }
}

export function resetReaderShellWarmup(): void {
  hasWarmedReaderShellForSession = false;
}

export function resetOfflineBooksCache(): void {
  storeResetVersion += 1;
  syncEpoch += 1;
  inFlightSyncPromise = null;
  inFlightSyncEpoch = -1;
  coverBackfillCompleted = false;
  hasScheduledCoverBackfill = false;
  hasWarmedReaderShellForSession = false;
  cancelScheduledCoverBackfill();
  if (storeSubscribers.size === 0) {
    detachWindowListeners();
  }
  offlineStoreSnapshot = createInitialSnapshot();
  emitStoreChange();
}

if (typeof registerOfflineCacheResetListener === 'function') {
  registerOfflineCacheResetListener(resetOfflineBooksCache);
}

function broadcastDownloadingBookId(bookId: number | null): void {
  if (offlineStoreSnapshot.downloadingBookId !== bookId) {
    commitStorePatch({ downloadingBookId: bookId });
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_DOWNLOADING_EVENT, { detail: { bookId } }));
  }
}

function normalizeOfflineAuthors(book: CatalogBook | Book): Author[] {
  const rawList: (Author | string)[] =
    'authorDetails' in book && Array.isArray(book.authorDetails) && book.authorDetails.length > 0
      ? book.authorDetails
      : book.authors || [];

  let bookPools: ReadonlyArray<ReadonlyArray<CatalogBook>> = [];
  if (typeof window !== 'undefined') {
    try {
      const shelfState = useBookshelfStore.getState();
      bookPools = [
        shelfState.savedBooks || [],
        shelfState.favoriteBooks || [],
        shelfState.recentBooks || [],
      ];
    } catch {}
  }

  const resolved =
    resolveBestAuthorListFromPools({
      bookId: book.id,
      primaryCandidates: [rawList],
      bookPools,
      includeFeaturedFallback: true,
      requireLifespans: false,
    }) ?? rawList;

  return resolved.map(normalizeAuthorWithLifespans);
}

function normalizeOfflineTranslators(book: CatalogBook | Book): Author[] {
  const candidates: Array<ReadonlyArray<Author> | undefined> = [book.translators];
  if (typeof window !== 'undefined') {
    try {
      const shelfState = useBookshelfStore.getState();
      for (const pool of [shelfState.savedBooks, shelfState.favoriteBooks, shelfState.recentBooks]) {
        const match = Array.isArray(pool) ? pool.find((item) => item?.id === book.id) : undefined;
        if (match?.translators?.length) {
          candidates.push(match.translators);
        }
      }
    } catch {}
  }

  for (const list of candidates) {
    if (Array.isArray(list) && list.length > 0) {
      return list.map(normalizeAuthorWithLifespans);
    }
  }
  return [];
}

function normalizeStringArray(values?: readonly string[] | null): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

function resolveOfflineBookTaxonomies(book: CatalogBook | Book): {
  subjects: string[];
  bookshelves: string[];
  languages: string[];
} {
  let subjects = normalizeStringArray(book.subjects);
  let bookshelves = normalizeStringArray('bookshelves' in book ? book.bookshelves : undefined);
  let languages = normalizeStringArray(book.languages).map((l) => l.toLowerCase());

  if (typeof window !== 'undefined' && (subjects.length === 0 || bookshelves.length === 0 || languages.length === 0)) {
    try {
      const shelfState = useBookshelfStore.getState();
      for (const pool of [shelfState.savedBooks, shelfState.favoriteBooks, shelfState.recentBooks]) {
        const match = Array.isArray(pool) ? pool.find((item) => item?.id === book.id) : undefined;
        if (!match) continue;
        if (subjects.length === 0) subjects = normalizeStringArray(match.subjects);
        if (bookshelves.length === 0) bookshelves = normalizeStringArray(match.bookshelves);
        if (languages.length === 0) {
          languages = normalizeStringArray(match.languages).map((l) => l.toLowerCase());
        }
      }
    } catch {}
  }

  return {
    subjects,
    bookshelves,
    languages: languages.length > 0 ? languages : ['en'],
  };
}

function areIdArraysEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function formatMetaSig(list: CatalogBook[]): string {
  return list
    .map(
      (b) =>
        `${b.id}:${b.authors.map((a) => a.name).join('|')}:${b.subjects.length}:${b.bookshelves.length}:${b.languages.join('+')}`
    )
    .join(',');
}

function commitQuotaUpdate(quota: StorageQuotaInfo | null): void {
  const prev = offlineStoreSnapshot.quota;
  const changed =
    prev !== quota &&
    (prev === null ||
      quota === null ||
      prev.usageBytes !== quota.usageBytes ||
      prev.quotaBytes !== quota.quotaBytes ||
      prev.isPersisted !== quota.isPersisted);
  if (changed) {
    commitStorePatch({ quota });
  }
}

type OfflineMetasPayload = OfflineBookMetasWithUsage | CatalogBook[] | null;

function applyOfflineSnapshot(
  idsResult: PromiseSettledResult<number[]>,
  metasResult: PromiseSettledResult<OfflineMetasPayload>,
  options: { markLoaded: boolean; forceLoaded?: boolean }
): void {
  const patch: Partial<OfflineStoreSnapshot> = {};
  let hasChange = false;

  if (idsResult.status === 'fulfilled') {
    if (!areIdArraysEqual(offlineStoreSnapshot.ids, idsResult.value)) {
      patch.ids = idsResult.value;
      patch.idSet = new Set(idsResult.value);
      hasChange = true;
    }
    if (
      !hasWarmedReaderShellForSession &&
      idsResult.value.length > 0 &&
      warmReaderShellInServiceWorker(idsResult.value[0])
    ) {
      hasWarmedReaderShellForSession = true;
    }
    if (
      !offlineStoreSnapshot.isLoaded &&
      (options.forceLoaded ||
        (options.markLoaded &&
          (idsResult.value.length > 0 ||
            useBookshelfStore.getState().activeBookshelfId === '__downloaded__')))
    ) {
      patch.isLoaded = true;
      hasChange = true;
    }
  }

  const rawMetasValue = metasResult.status === 'fulfilled' ? metasResult.value : null;
  const resolvedBooks = Array.isArray(rawMetasValue)
    ? rawMetasValue
    : rawMetasValue && Array.isArray(rawMetasValue.books)
      ? rawMetasValue.books
      : null;
  const resolvedUsageBytes =
    rawMetasValue && !Array.isArray(rawMetasValue) && typeof rawMetasValue.usageBytes === 'number'
      ? rawMetasValue.usageBytes
      : null;

  if (resolvedBooks) {
    if (!options.markLoaded || resolvedBooks.length > 0) {
      if (formatMetaSig(offlineStoreSnapshot.books) !== formatMetaSig(resolvedBooks)) {
        patch.books = resolvedBooks;
        hasChange = true;
      }
      if (
        resolvedUsageBytes !== null &&
        offlineStoreSnapshot.offlineBooksBytes !== resolvedUsageBytes
      ) {
        patch.offlineBooksBytes = resolvedUsageBytes;
        hasChange = true;
      }
    } else if (idsResult.status === 'fulfilled') {
      const validIds = new Set(idsResult.value);
      const pruned = offlineStoreSnapshot.books.filter((b) => validIds.has(b.id));
      if (pruned.length !== offlineStoreSnapshot.books.length) {
        patch.books = pruned;
        hasChange = true;
      }
      if (validIds.size === 0 && offlineStoreSnapshot.offlineBooksBytes !== 0) {
        patch.offlineBooksBytes = 0;
        hasChange = true;
      }
    }
  }

  if (hasChange) {
    commitStorePatch(patch);
  }
}

async function readOfflineIdsAndMetas(): Promise<{
  idsResult: PromiseSettledResult<number[]>;
  metasResult: PromiseSettledResult<OfflineMetasPayload>;
}> {
  const readMetas = async (): Promise<OfflineMetasPayload> => {
    if (typeof getAllOfflineBookMetasAndUsage === 'function') {
      return getAllOfflineBookMetasAndUsage();
    }
    if (typeof getAllOfflineBookMetas === 'function') {
      return getAllOfflineBookMetas();
    }
    return null;
  };

  const [idsResult, metasResult] = await Promise.allSettled([
    getOfflineBookIds(),
    readMetas(),
  ]);
  return { idsResult, metasResult };
}

function syncFromStorage(
  markLoaded: boolean,
  options: { force?: boolean; forceLoaded?: boolean } = {}
): Promise<void> {
  if (!options.force && inFlightSyncPromise !== null) {
    return inFlightSyncPromise;
  }

  const epoch = ++syncEpoch;
  const capturedResetVersion = storeResetVersion;
  inFlightSyncEpoch = epoch;

  getStorageQuota()
    .then((quota) => {
      if (
        capturedResetVersion !== storeResetVersion ||
        storeSubscribers.size === 0 ||
        epoch !== syncEpoch ||
        (markLoaded && quota === null)
      ) {
        return;
      }
      commitQuotaUpdate(quota);
    })
    .catch(() => {});

  const promise = readOfflineIdsAndMetas()
    .then(({ idsResult, metasResult }) => {
      if (
        capturedResetVersion !== storeResetVersion ||
        storeSubscribers.size === 0 ||
        epoch !== syncEpoch
      ) {
        return;
      }
      applyOfflineSnapshot(idsResult, metasResult, {
        markLoaded,
        forceLoaded: options.forceLoaded,
      });
    })
    .catch(() => {})
    .finally(() => {
      if (inFlightSyncEpoch === epoch) {
        inFlightSyncPromise = null;
      }
    });

  inFlightSyncPromise = promise;
  return promise;
}

function scheduleCoverBackfillOnce(): void {
  if (
    hasScheduledCoverBackfill ||
    coverBackfillIdleId !== null ||
    typeof window === 'undefined' ||
    typeof navigator === 'undefined' ||
    !navigator.onLine
  ) {
    return;
  }

  hasScheduledCoverBackfill = true;
  const capturedResetVersion = storeResetVersion;

  const runBackfill = async () => {
    coverBackfillIdleId = null;
    coverBackfillCompleted = true;
    try {
      const books = await getAllOfflineBooks();
      if (capturedResetVersion !== storeResetVersion || storeSubscribers.size === 0) {
        return;
      }
      const missingCoverBooks = books.filter((b) => !b.coverBlob);
      for (const book of missingCoverBooks) {
        if (capturedResetVersion !== storeResetVersion || storeSubscribers.size === 0) {
          return;
        }
        await fetchAndPatchOfflineCover(book.bookId);
      }
    } catch {
      // Non-blocking idle background backfill
    }
  };

  coverBackfillUsesIdleCallback = typeof window.requestIdleCallback === 'function';
  coverBackfillIdleId = coverBackfillUsesIdleCallback
    ? window.requestIdleCallback(() => {
        void runBackfill();
      })
    : window.setTimeout(() => {
        void runBackfill();
      }, 1500);
}

function subscribeOfflineStore(listener: () => void): () => void {
  const isFirstSubscriber = storeSubscribers.size === 0;
  storeSubscribers.add(listener);
  attachWindowListenersIfNeeded();
  if (isFirstSubscriber) {
    scheduleCoverBackfillOnce();
  }
  if (isFirstSubscriber || !offlineStoreSnapshot.isLoaded) {
    void syncFromStorage(true);
  }

  return () => {
    storeSubscribers.delete(listener);
    if (storeSubscribers.size === 0) {
      cancelScheduledCoverBackfill();
      detachWindowListeners();
    }
  };
}

function getOfflineStoreSnapshot(): OfflineStoreSnapshot {
  return offlineStoreSnapshot;
}

function getServerOfflineStoreSnapshot(): OfflineStoreSnapshot {
  return SERVER_OFFLINE_SNAPSHOT;
}

export function useOfflineBooks() {
  const queryClient = useContext(QueryClientContext);
  const snapshot = useSyncExternalStore(
    subscribeOfflineStore,
    getOfflineStoreSnapshot,
    getServerOfflineStoreSnapshot
  );
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const offlineStorageLimitMb = usePreferencesStore((s) => s.offlineStorageLimitMb);

  const clearOfflineError = useCallback(() => {
    setOfflineError(null);
  }, []);

  const refreshStorageQuota = useCallback(async () => {
    try {
      const capturedResetVersion = storeResetVersion;
      const quota = await getStorageQuota();
      if (capturedResetVersion !== storeResetVersion || storeSubscribers.size === 0) {
        return;
      }
      commitQuotaUpdate(quota);
    } catch {
      // Non-blocking fallback
    }
  }, []);

  const requestPersistentStorage = useCallback(async (): Promise<boolean | null> => {
    if (typeof requestPersistentOfflineStorage !== 'function') {
      return null;
    }
    try {
      const capturedResetVersion = storeResetVersion;
      const persisted = await requestPersistentOfflineStorage();
      if (
        persisted !== null &&
        capturedResetVersion === storeResetVersion &&
        storeSubscribers.size > 0
      ) {
        const currentQuota = offlineStoreSnapshot.quota;
        if (currentQuota && currentQuota.isPersisted !== persisted) {
          commitQuotaUpdate({ ...currentQuota, isPersisted: persisted });
        } else if (!currentQuota) {
          await refreshStorageQuota();
        }
      }
      return persisted;
    } catch {
      return null;
    }
  }, [refreshStorageQuota]);

  const refreshOfflineIds = useCallback(async () => {
    try {
      const capturedResetVersion = storeResetVersion;
      await syncFromStorage(false, { force: true, forceLoaded: true });
      if (capturedResetVersion !== storeResetVersion || storeSubscribers.size === 0) {
        return;
      }
      await refreshStorageQuota();
    } catch {
      // Non-blocking fallback
    }
  }, [refreshStorageQuota]);

  const downloadBook = useCallback(
    async (book: CatalogBook | Book): Promise<boolean> => {
      const contentFormat =
        ('content_format' in book
          ? book.content_format
          : 'contentFormat' in book
            ? book.contentFormat
            : undefined) ?? 'txt';
      if (contentFormat === 'none') {
        return false;
      }

      setOfflineError(null);
      broadcastDownloadingBookId(book.id);
      try {
        const maxStorageBytes =
          offlineStorageLimitMb != null && offlineStorageLimitMb > 0
            ? offlineStorageLimitMb * 1024 * 1024
            : null;
        const normalizedAuthors = normalizeOfflineAuthors(book);
        const normalizedTranslators = normalizeOfflineTranslators(book);
        const taxonomies = resolveOfflineBookTaxonomies(book);

        if (contentFormat === 'epub' || contentFormat === 'html_zip') {
          const archiveRes = await fetch(
            `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${book.id}&type=${contentFormat}`
          );
          if (!archiveRes.ok) throw new Error('Failed to fetch archive content');
          const archiveBlob = await archiveRes.blob();
          if (!archiveBlob || archiveBlob.size === 0) throw new Error('Empty archive received');

          const coverBlob = await prefetchValidatedCoverBlob(book.id);

          await saveOfflineBook(book.id, book.title, '', normalizedAuthors, coverBlob, {
            maxStorageBytes,
            contentFormat,
            archiveBlob,
            ...(normalizedTranslators.length > 0 ? { translators: normalizedTranslators } : {}),
            ...(taxonomies.subjects.length > 0 ? { subjects: taxonomies.subjects } : {}),
            ...(taxonomies.bookshelves.length > 0 ? { bookshelves: taxonomies.bookshelves } : {}),
            ...(taxonomies.languages.length > 0 ? { languages: taxonomies.languages } : {}),
          });
          // Pre-warm EPUB/HTML reader chunks so saved archive books open offline cleanly
          void Promise.allSettled([
            import('fflate'),
            import('@/lib/epub/epub-reader'),
          ]);
        } else {
          const jurisdictionState = useJurisdictionStore.getState();
          const bookContentKey = buildBookContentQueryKey(
            book.id,
            jurisdictionState.overrideCountry || jurisdictionState.country || 'US'
          );
          const cachedText = queryClient?.getQueryData<string>(bookContentKey);
          let text =
            cachedText && cachedText.trim().length > 0 && !isCorruptedBinaryBookText(cachedText)
              ? cachedText
              : '';
          if (!text) {
            const res = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${book.id}`);
            if (!res.ok) throw new Error('Failed to fetch book content');
            text = await res.text();
            if (!text || text.trim().length === 0) throw new Error('Empty text received');
            if (isCorruptedBinaryBookText(text)) {
              throw new Error('Received corrupted binary book content from upstream.');
            }
            queryClient?.setQueryData(bookContentKey, text);
          }

          const coverBlob = await prefetchValidatedCoverBlob(book.id);

          await saveOfflineBook(
            book.id,
            book.title,
            text,
            normalizedAuthors,
            coverBlob,
            {
              ...(maxStorageBytes != null ? { maxStorageBytes } : {}),
              contentFormat: 'txt',
              ...(normalizedTranslators.length > 0 ? { translators: normalizedTranslators } : {}),
              ...(taxonomies.subjects.length > 0 ? { subjects: taxonomies.subjects } : {}),
              ...(taxonomies.bookshelves.length > 0 ? { bookshelves: taxonomies.bookshelves } : {}),
              ...(taxonomies.languages.length > 0 ? { languages: taxonomies.languages } : {}),
            }
          );
        }
        await refreshOfflineIds();
        void requestPersistentStorage();

        if (warmReaderShellInServiceWorker(book.id)) {
          hasWarmedReaderShellForSession = true;
        }

        try {
          const store = useBookshelfStore.getState();
          if (!store.isBookSaved(book.id)) {
            const catalogBookPayload: CatalogBook =
              'formats' in book
                ? book
                : {
                    ...toCatalogBook(book),
                    authors: normalizedAuthors,
                    translators:
                      normalizedTranslators.length > 0
                        ? normalizedTranslators
                        : book.translators || [],
                    subjects: taxonomies.subjects,
                    bookshelves: taxonomies.bookshelves,
                    languages: taxonomies.languages,
                    formats: {
                      ...(book.coverUrl ? { 'image/jpeg': book.coverUrl } : {}),
                      ...(book.epubUrl ? { 'application/epub+zip': book.epubUrl } : {}),
                      ...(book.htmlUrl ? { 'text/html': book.htmlUrl } : {}),
                      ...(book.txtUrl ? { 'text/plain': book.txtUrl } : {}),
                    },
                  };
            await store.toggleSaveBook(catalogBookPayload);
          }
        } catch {
          // Non-blocking fallback
        }

        // Pre-warm lazy-loaded Reader, secondary drawer, & Modal JS bundles so offline opening never hits ChunkLoadError
        if (typeof window !== 'undefined') {
          void import('@/components/reader/BookReaderClient')
            .then((mod) => mod.preloadReaderDrawers?.())
            .catch(() => {});
          void import('@/components/presentation/BookPreviewModal').catch(() => {});
          void import('@/components/presentation/DownloadDrawer').catch(() => {});
        }

        return true;
      } catch (err) {
        setOfflineError(
          err instanceof Error ? err.message : 'Unable to save this volume offline.'
        );
        return false;
      } finally {
        broadcastDownloadingBookId(null);
      }
    },
    [queryClient, refreshOfflineIds, offlineStorageLimitMb, requestPersistentStorage]
  );

  const removeBook = useCallback(
    async (bookId: number): Promise<void> => {
      await removeOfflineBook(bookId);
      await refreshOfflineIds();
    },
    [refreshOfflineIds]
  );

  const removeAll = useCallback(
    async (books: CatalogBook[]): Promise<void> => {
      if (books.length === 0) return;
      const runRemovals = async () => {
        for (const book of books) {
          await removeOfflineBook(book.id);
        }
      };
      if (typeof withBatchedOfflineStorageNotifications === 'function') {
        await withBatchedOfflineStorageNotifications(runRemovals);
      } else {
        await runRemovals();
      }
      await refreshOfflineIds();
    },
    [refreshOfflineIds]
  );

  const isBookOffline = useCallback(
    (bookId: number) => snapshot.idSet.has(bookId),
    [snapshot.idSet]
  );

  return {
    offlineBookIds: snapshot.ids,
    offlineBooks: snapshot.books,
    offlineBooksBytes: snapshot.offlineBooksBytes,
    isLoaded: snapshot.isLoaded,
    isBookOffline,
    downloadBook,
    removeBook,
    removeAll,
    downloadingBookId: snapshot.downloadingBookId,
    offlineError,
    clearOfflineError,
    storageQuota: snapshot.quota,
    refreshStorageQuota,
    requestPersistentStorage,
    refreshOfflineIds,
  };
}
