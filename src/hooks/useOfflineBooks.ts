'use client';

/**
 * @module src/hooks/useOfflineBooks
 * @scope Client hook orchestrating IndexedDB offline book downloads, storage quota reporting,
 *        background idle cover backfill, and cross-component custom event synchronization.
 * @invariant Normalize offline authors via `isPlaceholderAuthor`, Zustand Bookshelf state, and `FEATURED_HERO_BOOKS` before `saveOfflineBook` so offline records never regress to `"Anonymous"` or trigger false `HTTP 451` blocks.
 * @invariant Maintain a shared module-level warm snapshot cache (`offlineSnapshotCache`, with `resetOfflineBooksCache()` for deterministic isolation and stale `metasResult` pruning against `idsResult` on mount) across `useOfflineBooks` instances so view switches and drawer opens paint offline status synchronously on Frame 1 while still re-validating against IndexedDB asynchronously; pre-warm dynamic Reader/Preview/Download JS bundles after persisting an offline download and broadcast `OFFLINE_BOOKS_UPDATED_EVENT` / `OFFLINE_DOWNLOADING_EVENT` so sibling hooks stay synchronized.
 * @rationale Static pre-warming avoids `ChunkLoadError` when opening a downloaded volume offline, a module-level warm cache prevents Frame-1 pill/shelf flicker across client view transitions, and `syncEpochRef` + signature diffs prevent stale IndexedDB snapshots from overwriting newer updates.
 * @adr ADR-020, ADR-069, ADR-070, ADR-080
 */

import { useState, useEffect, useCallback, useRef, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { CatalogBook, Book, Author } from '@/types/book.types';
import {
  getOfflineBookIds,
  getAllOfflineBooks,
  getAllOfflineBookMetas,
  saveOfflineBook,
  fetchAndPatchOfflineCover,
  removeOfflineBook,
  getStorageQuota,
  type StorageQuotaInfo,
} from '@/lib/offline-storage';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { parseLifespansFromName } from '@/lib/copyright-engine';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { useBookshelfStore } from '@/stores/useBookshelfStore';

export const OFFLINE_BOOKS_UPDATED_EVENT = 'bookarium:offline-updated';
export const OFFLINE_DOWNLOADING_EVENT = 'bookarium:offline-downloading';

interface OfflineSnapshotCache {
  ids: number[];
  books: CatalogBook[];
  quota: StorageQuotaInfo | null;
  isLoaded: boolean;
}

const offlineSnapshotCache: OfflineSnapshotCache = {
  ids: [],
  books: [],
  quota: null,
  isLoaded: false,
};

export function resetOfflineBooksCache(): void {
  offlineSnapshotCache.ids = [];
  offlineSnapshotCache.books = [];
  offlineSnapshotCache.quota = null;
  offlineSnapshotCache.isLoaded = false;
}

function broadcastOfflineUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_BOOKS_UPDATED_EVENT));
  }
}

function broadcastDownloadingBookId(bookId: number | null): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_DOWNLOADING_EVENT, { detail: { bookId } }));
  }
}

function normalizeOfflineAuthors(book: CatalogBook | Book): Author[] {
  let rawList: (Author | string)[] =
    'authorDetails' in book && Array.isArray(book.authorDetails) && book.authorDetails.length > 0
      ? book.authorDetails
      : book.authors || [];

  const hasAuthentic = rawList.some((a) => {
    const name = typeof a === 'string' ? a : a?.name;
    return Boolean(name && !isPlaceholderAuthor(name));
  });

  if (!hasAuthentic && typeof window !== 'undefined') {
    try {
      const shelfState = useBookshelfStore.getState();
      const match =
        shelfState.savedBooks?.find((b) => b.id === book.id) ||
        shelfState.favoriteBooks?.find((b) => b.id === book.id) ||
        shelfState.recentBooks?.find((b) => b.id === book.id);
      if (match?.authors && match.authors.length > 0) {
        const matchAuthentic = match.authors.some((a) => a.name && !isPlaceholderAuthor(a.name));
        if (matchAuthentic) rawList = match.authors;
      }
    } catch {}
  }

  if (!hasAuthentic && (!rawList.length || rawList.every((a) => isPlaceholderAuthor(typeof a === 'string' ? a : a?.name)))) {
    const hero = FEATURED_HERO_BOOKS.find((h) => h.id === book.id);
    if (hero && hero.author && !isPlaceholderAuthor(hero.author)) {
      rawList = [
        {
          name: hero.author,
          birth_year: hero.authorBirthYear ?? null,
          death_year: hero.authorDeathYear ?? null,
        },
      ];
    }
  }

  return rawList.map((a) => {
    if (typeof a === 'string') {
      const parsed = parseLifespansFromName(a);
      return {
        name: a,
        birth_year: parsed.birthYear,
        death_year: parsed.deathYear,
      };
    }
    if (a.birth_year == null && a.death_year == null && a.name) {
      const parsed = parseLifespansFromName(a.name);
      return {
        ...a,
        birth_year: parsed.birthYear,
        death_year: parsed.deathYear,
      };
    }
    return a;
  });
}

function areIdArraysEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function readOfflineIdsAndMetas(): Promise<{
  idsResult: PromiseSettledResult<number[]>;
  metasResult: PromiseSettledResult<CatalogBook[] | null>;
}> {
  const [idsResult, metasResult] = await Promise.allSettled([
    getOfflineBookIds(),
    typeof getAllOfflineBookMetas === 'function'
      ? getAllOfflineBookMetas()
      : Promise.resolve(null),
  ]);
  return { idsResult, metasResult };
}

export function useOfflineBooks() {
  const queryClient = useContext(QueryClientContext);
  const [offlineBookIds, setOfflineBookIds] = useState<number[]>(() => offlineSnapshotCache.ids);
  const [offlineBooks, setOfflineBooks] = useState<CatalogBook[]>(() => offlineSnapshotCache.books);
  const [isLoaded, setIsLoaded] = useState(() => offlineSnapshotCache.isLoaded);
  const [storageQuota, setStorageQuota] = useState<StorageQuotaInfo | null>(
    () => offlineSnapshotCache.quota
  );
  const [downloadingBookId, setDownloadingBookId] = useState<number | null>(null);

  const offlineIdsRef = useRef<number[]>(offlineSnapshotCache.ids);
  const offlineBooksRef = useRef<CatalogBook[]>(offlineSnapshotCache.books);
  const storageQuotaRef = useRef<StorageQuotaInfo | null>(offlineSnapshotCache.quota);
  const isMountedRef = useRef(true);
  const syncEpochRef = useRef(0);

  const updateOfflineIdsState = useCallback((ids: number[]) => {
    offlineSnapshotCache.ids = ids;
    if (!areIdArraysEqual(offlineIdsRef.current, ids)) {
      offlineIdsRef.current = ids;
      setOfflineBookIds(ids);
    }
  }, []);

  const updateOfflineBooksState = useCallback((metas: CatalogBook[]) => {
    const formatMetaSig = (list: CatalogBook[]) =>
      list.map((b) => `${b.id}:${b.authors.map((a) => a.name).join('|')}`).join(',');
    offlineSnapshotCache.books = metas;
    if (formatMetaSig(offlineBooksRef.current) !== formatMetaSig(metas)) {
      offlineBooksRef.current = metas;
      setOfflineBooks(metas);
    }
  }, []);

  const updateStorageQuotaState = useCallback((quota: StorageQuotaInfo | null) => {
    const prev = storageQuotaRef.current;
    const changed =
      prev !== quota &&
      (prev === null ||
        quota === null ||
        prev.usageBytes !== quota.usageBytes ||
        prev.quotaBytes !== quota.quotaBytes);
    offlineSnapshotCache.quota = quota;
    if (changed) {
      storageQuotaRef.current = quota;
      setStorageQuota(quota);
    }
  }, []);

  const refreshStorageQuota = useCallback(async () => {
    try {
      const quota = await getStorageQuota();
      updateStorageQuotaState(quota);
    } catch {
      // Non-blocking fallback
    }
  }, [updateStorageQuotaState]);

  const applyOfflineSnapshot = useCallback(
    (
      idsResult: PromiseSettledResult<number[]>,
      metasResult: PromiseSettledResult<CatalogBook[] | null>,
      options: { markLoaded: boolean; forceLoaded?: boolean }
    ) => {
      if (idsResult.status === 'fulfilled') {
        updateOfflineIdsState(idsResult.value);
        if (
          options.forceLoaded ||
          (options.markLoaded &&
            (idsResult.value.length > 0 ||
              useBookshelfStore.getState().activeBookshelfId === '__downloaded__'))
        ) {
          offlineSnapshotCache.isLoaded = true;
          setIsLoaded(true);
        }
      }

      if (metasResult.status === 'fulfilled' && Array.isArray(metasResult.value)) {
        if (!options.markLoaded || metasResult.value.length > 0) {
          updateOfflineBooksState(metasResult.value);
        } else if (idsResult.status === 'fulfilled') {
          const validIds = new Set(idsResult.value);
          const pruned = offlineBooksRef.current.filter((b) => validIds.has(b.id));
          if (pruned.length !== offlineBooksRef.current.length) {
            updateOfflineBooksState(pruned);
          }
        }
      }
    },
    [updateOfflineBooksState, updateOfflineIdsState]
  );

  const refreshOfflineIds = useCallback(async () => {
    try {
      const epoch = ++syncEpochRef.current;
      const { idsResult, metasResult } = await readOfflineIdsAndMetas();
      if (!isMountedRef.current || epoch !== syncEpochRef.current) {
        return;
      }
      applyOfflineSnapshot(idsResult, metasResult, { markLoaded: false, forceLoaded: true });
      await refreshStorageQuota();
    } catch {
      // Non-blocking fallback
    }
  }, [applyOfflineSnapshot, refreshStorageQuota]);

  useEffect(() => {
    isMountedRef.current = true;

    const syncFromStorage = (markLoaded: boolean) => {
      const epoch = ++syncEpochRef.current;
      getStorageQuota()
        .then((quota) => {
          if (
            isMountedRef.current &&
            epoch === syncEpochRef.current &&
            (!markLoaded || quota !== null)
          ) {
            updateStorageQuotaState(quota);
          }
        })
        .catch(() => {});

      void readOfflineIdsAndMetas().then(({ idsResult, metasResult }) => {
        if (!isMountedRef.current || epoch !== syncEpochRef.current) {
          return;
        }
        applyOfflineSnapshot(idsResult, metasResult, { markLoaded });
      });
    };

    syncFromStorage(true);

    const handleOfflineUpdated = () => {
      if (isMountedRef.current) {
        syncFromStorage(false);
      }
    };

    const handleDownloadingEvent = (event: Event) => {
      if (!isMountedRef.current) return;
      const customEvent = event as CustomEvent<{ bookId: number | null }>;
      if (customEvent.detail && 'bookId' in customEvent.detail) {
        setDownloadingBookId(customEvent.detail.bookId);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(OFFLINE_BOOKS_UPDATED_EVENT, handleOfflineUpdated);
      window.addEventListener(OFFLINE_DOWNLOADING_EVENT, handleDownloadingEvent);
    }

    return () => {
      isMountedRef.current = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(OFFLINE_BOOKS_UPDATED_EVENT, handleOfflineUpdated);
        window.removeEventListener(OFFLINE_DOWNLOADING_EVENT, handleDownloadingEvent);
      }
    };
  }, [applyOfflineSnapshot, updateStorageQuotaState]);

  // Proactive background idle self-healing cover backfill for downloaded offline volumes
  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.onLine) return;

    const isIdleSupported = typeof window.requestIdleCallback === 'function';
    const idleId: number = isIdleSupported
      ? window.requestIdleCallback(async () => {
          await backfillMissingOfflineCovers();
        })
      : (window.setTimeout(async () => {
          await backfillMissingOfflineCovers();
        }, 1500) as unknown as number);

    async function backfillMissingOfflineCovers(): Promise<void> {
      try {
        const offlineBooks = await getAllOfflineBooks();
        const missingCoverBooks = offlineBooks.filter((b) => !b.coverBlob);
        for (const book of missingCoverBooks) {
          await fetchAndPatchOfflineCover(book.bookId);
        }
      } catch {
        // Non-blocking idle background backfill
      }
    }

    return () => {
      if (isIdleSupported && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      } else {
        window.clearTimeout(idleId);
      }
    };
  }, []);

  const downloadBook = useCallback(
    async (book: CatalogBook | Book): Promise<boolean> => {
      setDownloadingBookId(book.id);
      broadcastDownloadingBookId(book.id);
      try {
        const cachedText = queryClient?.getQueryData<string>(['book-content', undefined, book.id]);
        let text = cachedText && cachedText.trim().length > 0 ? cachedText : '';
        if (!text) {
          const res = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${book.id}`);
          if (!res.ok) throw new Error('Failed to fetch book content');
          text = await res.text();
          if (!text || text.trim().length === 0) throw new Error('Empty text received');
          queryClient?.setQueryData(['book-content', undefined, book.id], text);
        }
        const normalizedAuthors = normalizeOfflineAuthors(book);

        let coverBlob: Blob | undefined;
        try {
          const imgRes = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${book.id}&type=cover`);
          if (imgRes.ok) {
            coverBlob = await imgRes.blob();
          }
        } catch {
          // Non-blocking cover image pre-fetch failure
        }

        if (coverBlob) {
          await saveOfflineBook(book.id, book.title, text, normalizedAuthors, coverBlob);
        } else {
          await saveOfflineBook(book.id, book.title, text, normalizedAuthors);
        }
        await refreshOfflineIds();
        broadcastOfflineUpdated();

        try {
          const store = useBookshelfStore.getState();
          if (!store.isBookSaved(book.id)) {
            const catalogBookPayload: CatalogBook =
              'formats' in book
                ? book
                : {
                    id: book.id,
                    title: book.title,
                    authors: normalizedAuthors,
                    translators: book.translators || [],
                    subjects: book.subjects || [],
                    bookshelves: [],
                    languages: book.languages || ['en'],
                    copyright: book.copyright ?? false,
                    media_type: 'Text',
                    formats: {
                      ...(book.coverUrl ? { 'image/jpeg': book.coverUrl } : {}),
                      ...(book.epubUrl ? { 'application/epub+zip': book.epubUrl } : {}),
                      ...(book.htmlUrl ? { 'text/html': book.htmlUrl } : {}),
                      ...(book.txtUrl ? { 'text/plain': book.txtUrl } : {}),
                    },
                    download_count: book.downloadCount ?? 0,
                  };
            await store.toggleSaveBook(catalogBookPayload);
          }
        } catch {
          // Non-blocking fallback
        }

        // Pre-warm lazy-loaded Reader & Modal JS bundles so offline opening never hits ChunkLoadError
        if (typeof window !== 'undefined') {
          void import('@/components/reader/BookReaderClient').catch(() => {});
          void import('@/components/presentation/BookPreviewModal').catch(() => {});
          void import('@/components/presentation/DownloadDrawer').catch(() => {});
        }

        return true;
      } catch {
        return false;
      } finally {
        setDownloadingBookId(null);
        broadcastDownloadingBookId(null);
      }
    },
    [queryClient, refreshOfflineIds]
  );

  const removeBook = useCallback(
    async (bookId: number): Promise<void> => {
      await removeOfflineBook(bookId);
      await refreshOfflineIds();
      broadcastOfflineUpdated();
    },
    [refreshOfflineIds]
  );

  const removeAll = useCallback(
    async (books: CatalogBook[]): Promise<void> => {
      if (books.length === 0) return;
      for (const book of books) {
        await removeOfflineBook(book.id);
      }
      await refreshOfflineIds();
      broadcastOfflineUpdated();
    },
    [refreshOfflineIds]
  );

  const isBookOffline = useCallback(
    (bookId: number) => offlineBookIds.includes(bookId),
    [offlineBookIds]
  );

  return {
    offlineBookIds,
    offlineBooks,
    isLoaded,
    isBookOffline,
    downloadBook,
    removeBook,
    removeAll,
    downloadingBookId,
    storageQuota,
    refreshStorageQuota,
    refreshOfflineIds,
  };
}
