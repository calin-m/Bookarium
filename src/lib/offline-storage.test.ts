import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  saveOfflineBook,
  getOfflineBook,
  isBookOffline,
  removeOfflineBook,
  getOfflineBookIds,
  getAllOfflineBooks,
  getAllOfflineBookMetas,
  clearAllOfflineBooks,
  getOfflineBookCover,
  patchOfflineBookCover,
  fetchAndPatchOfflineCover,
  saveCachedCoverBlob,
  warmCoverCache,
  resetCoverWarmState,
  getMemoryCachedCoverUrl,
  getOrCreateMemoryCoverUrl,
  MAX_CACHED_COVERS,
  COVER_CACHE_TTL_MS,
  type OfflineBookRecord,
} from './offline-storage';

interface MockCoverCacheRecord {
  bookId: number;
  blob: Blob;
  cachedAt: number;
  byteSize: number;
}

function makeTestJpegBlob(sizeOrLabel: string | number): Blob {
  const bytes =
    typeof sizeOrLabel === 'number'
      ? new Uint8Array(Math.max(4, sizeOrLabel))
      : new Uint8Array(Math.max(8, sizeOrLabel.length + 4));
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  return new Blob([bytes], { type: 'image/jpeg' });
}

describe('offline-storage (IndexedDB engine)', () => {
  const store = new Map<number, OfflineBookRecord>();
  const coverCacheStore = new Map<number, MockCoverCacheRecord>();

  function createMockObjectStore<T extends { bookId: number }>(
    map: Map<number, T>,
    getActiveTxn?: () => {
      oncomplete: (() => void) | null;
      _trackStart: () => void;
      _trackDone: () => void;
    } | null
  ) {
    return {
      put: vi.fn((record: T) => {
        const req: any = { onsuccess: null, onerror: null };
        const txn = getActiveTxn?.() ?? null;
        txn?._trackStart();
        setTimeout(() => {
          map.set(record.bookId, record);
          req.onsuccess?.();
          txn?._trackDone();
        }, 0);
        return req;
      }),
      get: vi.fn((key: number) => {
        const req: any = { result: undefined, onsuccess: null, onerror: null };
        setTimeout(() => {
          req.result = map.get(key);
          req.onsuccess?.();
        }, 0);
        return req;
      }),
      count: vi.fn((range?: any) => {
        const req: any = { result: 0, onsuccess: null, onerror: null };
        setTimeout(() => {
          req.result =
            range === undefined ? map.size : map.has(range?._key ?? range) ? 1 : 0;
          req.onsuccess?.();
        }, 0);
        return req;
      }),
      delete: vi.fn((key: number) => {
        const req: any = { onsuccess: null, onerror: null };
        const txn = getActiveTxn?.() ?? null;
        txn?._trackStart();
        setTimeout(() => {
          map.delete(key);
          req.onsuccess?.();
          txn?._trackDone();
        }, 0);
        return req;
      }),
      getAllKeys: vi.fn(() => {
        const req: any = { result: undefined, onsuccess: null, onerror: null };
        setTimeout(() => {
          req.result = Array.from(map.keys());
          req.onsuccess?.();
        }, 0);
        return req;
      }),
      getAll: vi.fn(() => {
        const req: any = { result: undefined, onsuccess: null, onerror: null };
        setTimeout(() => {
          req.result = Array.from(map.values());
          req.onsuccess?.();
        }, 0);
        return req;
      }),
      openCursor: vi.fn(() => {
        const items = Array.from(map.values());
        let index = 0;
        const req: any = { result: null, onsuccess: null, onerror: null };
        const advance = () => {
          setTimeout(() => {
            if (index >= items.length) {
              req.result = null;
            } else {
              const current = items[index++];
              req.result = {
                value: current,
                continue: advance,
              };
            }
            req.onsuccess?.({ target: req });
          }, 0);
        };
        advance();
        return req;
      }),
      clear: vi.fn(() => {
        const req: any = { onsuccess: null, onerror: null };
        const txn = getActiveTxn?.() ?? null;
        txn?._trackStart();
        setTimeout(() => {
          map.clear();
          req.onsuccess?.();
          txn?._trackDone();
        }, 0);
        return req;
      }),
    };
  }

  beforeEach(() => {
    store.clear();
    coverCacheStore.clear();
    resetCoverWarmState();

    let activeTxn: {
      oncomplete: (() => void) | null;
      onerror: (() => void) | null;
      _trackStart: () => void;
      _trackDone: () => void;
    } | null = null;
    const bookObjectStore = createMockObjectStore(store, () => activeTxn);
    const coverCacheObjectStore = createMockObjectStore(coverCacheStore, () => activeTxn);

    const mockDB = {
      transaction: vi.fn(() => {
        let pending = 0;
        const txn = {
          objectStore: vi.fn((name: string) =>
            name === 'cover_cache' ? coverCacheObjectStore : bookObjectStore
          ),
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          _trackStart: () => {
            pending += 1;
          },
          _trackDone: () => {
            pending -= 1;
            if (pending <= 0) {
              txn.oncomplete?.();
            }
          },
        };
        activeTxn = txn;
        return txn;
      }),
      objectStoreNames: { contains: vi.fn(() => true) },
      createObjectStore: vi.fn(),
      close: vi.fn(),
      onversionchange: null as (() => void) | null,
    };

    vi.stubGlobal('indexedDB', {
      open: vi.fn(() => {
        const openRequest: any = {
          result: mockDB,
          onsuccess: null,
          onerror: null,
          onupgradeneeded: null,
          onblocked: null,
        };
        setTimeout(() => {
          if (openRequest.onupgradeneeded) {
            openRequest.onupgradeneeded({ target: openRequest });
          }
          openRequest.onsuccess?.();
        }, 0);
        return openRequest;
      }),
    });

    vi.stubGlobal('IDBKeyRange', {
      only: vi.fn((val: any) => ({ _key: val })),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves book text to offline storage', async () => {
    await saveOfflineBook(11, 'Alice in Wonderland', 'Down the rabbit hole...');
    expect(store.has(11)).toBe(true);
    expect(store.get(11)?.title).toBe('Alice in Wonderland');
    expect(store.get(11)?.text).toBe('Down the rabbit hole...');
  });

  it('retrieves offline book text correctly', async () => {
    await saveOfflineBook(84, 'Frankenstein', 'It was on a dreary night of November...');
    const content = await getOfflineBook(84);
    expect(content).toBe('It was on a dreary night of November...');
  });

  it('returns null when book is not offline', async () => {
    const content = await getOfflineBook(99999);
    expect(content).toBeNull();
  });

  it('checks if a book is offline', async () => {
    expect(await isBookOffline(1342)).toBe(false);
    await saveOfflineBook(1342, 'Pride and Prejudice', 'It is a truth universally acknowledged...');
    expect(await isBookOffline(1342)).toBe(true);
  });

  it('removes offline book', async () => {
    await saveOfflineBook(11, 'Alice in Wonderland', 'Down the rabbit hole...');
    expect(await isBookOffline(11)).toBe(true);
    await removeOfflineBook(11);
    expect(await isBookOffline(11)).toBe(false);
  });

  it('fetches all offline book IDs', async () => {
    await saveOfflineBook(11, 'Alice', 'Text 1');
    await saveOfflineBook(84, 'Frankenstein', 'Text 2');
    const ids = await getOfflineBookIds();
    expect(ids).toContain(11);
    expect(ids).toContain(84);
    expect(ids).toHaveLength(2);
  });

  it('retrieves all offline books metadata without returning full text payloads and self-heals authors', async () => {
    await saveOfflineBook(11, 'Alice in Wonderland', 'Some text');
    const list = await getAllOfflineBooks();
    expect(list).toHaveLength(1);
    expect(list[0].bookId).toBe(11);
    expect(list[0].title).toBe('Alice in Wonderland');
    expect(list[0]).not.toHaveProperty('text');

    const metas = await getAllOfflineBookMetas();
    expect(metas).toHaveLength(1);
    expect(metas[0].id).toBe(11);
    expect(metas[0].title).toBe('Alice in Wonderland');
    // Recovers authentic author from fixture rather than hardcoded Anonymous
    expect(metas[0].authors[0].name).toBe('Lewis Carroll');

    // Unknown volume without store records or fixture falls back to Anonymous
    await saveOfflineBook(999999, 'Unknown Book', 'Some text');
    const metasWithUnknown = await getAllOfflineBookMetas();
    const unknown = metasWithUnknown.find((m) => m.id === 999999);
    expect(unknown?.authors[0].name).toBe('Anonymous');

    await saveOfflineBook(12, 'Through the Looking-Glass', 'More text', [
      { name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 },
    ]);
    const metasWithAuthors = await getAllOfflineBookMetas();
    const book12 = metasWithAuthors.find((m) => m.id === 12);
    expect(book12?.authors[0].name).toBe('Carroll, Lewis');

    // Test recovering authors from useBookshelfStore (savedBooks, favoriteBooks, recentBooks)
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    useBookshelfStore.setState({
      savedBooks: [
        {
          id: 101,
          title: 'Saved Title',
          authors: [{ name: 'Saved Author', birth_year: 1840, death_year: 1910 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 5,
        },
      ],
      favoriteBooks: [
        {
          id: 102,
          title: 'Favorite Title',
          authors: [{ name: 'Favorite Author', birth_year: 1850, death_year: 1920 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 5,
        },
      ],
      recentBooks: [
        {
          id: 103,
          title: 'Recent Title',
          authors: [{ name: 'Recent Author', birth_year: 1860, death_year: 1930 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 5,
        },
      ],
    });

    await saveOfflineBook(101, 'Saved Title', 'Text 101', [{ name: 'Anonymous', birth_year: null, death_year: null }]);
    await saveOfflineBook(102, 'Favorite Title', 'Text 102', []);
    await saveOfflineBook(103, 'Recent Title', 'Text 103', [{ name: 'Anonymous', birth_year: null, death_year: null }]);

    // Test recovering authors from useReaderStore readingPositions
    const { useReaderStore } = await import('@/stores/useReaderStore');
    useReaderStore.setState({
      readingPositions: {
        104: {
          bookTitle: 'Position Title',
          bookAuthors: ['Position Author, 1870-1940'],
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 1,
          lastReadAt: '2026-01-01',
        },
      },
    });
    await saveOfflineBook(104, 'Position Title', 'Text 104', [{ name: 'Anonymous', birth_year: null, death_year: null }]);

    const healedMetas = await getAllOfflineBookMetas();
    expect(healedMetas.find((m) => m.id === 101)?.authors[0].name).toBe('Saved Author');
    expect(healedMetas.find((m) => m.id === 102)?.authors[0].name).toBe('Favorite Author');
    expect(healedMetas.find((m) => m.id === 103)?.authors[0].name).toBe('Recent Author');
    const meta104 = healedMetas.find((m) => m.id === 104);
    expect(meta104?.authors[0].name).toBe('Position Author, 1870-1940');
    expect(meta104?.authors[0].birth_year).toBe(1870);
    expect(meta104?.authors[0].death_year).toBe(1940);
  });

  it('clears all offline books', async () => {
    await saveOfflineBook(11, 'Alice', 'Text 1');
    await saveOfflineBook(84, 'Frankenstein', 'Text 2');
    expect(store.size).toBe(2);
    await clearAllOfflineBooks();
    expect(store.size).toBe(0);
  });

  describe('Storage Quotas & LRU Eviction', () => {
    it('returns storage quota metrics from navigator.storage.estimate', async () => {
      const originalStorage = navigator.storage;
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockResolvedValue({
            usage: 25 * 1024 * 1024,
            quota: 100 * 1024 * 1024,
          }),
          persisted: vi.fn().mockResolvedValue(true),
        },
        configurable: true,
      });

      const { getStorageQuota } = await import('./offline-storage');
      const quota = await getStorageQuota();
      expect(quota).not.toBeNull();
      expect(quota?.usageBytes).toBe(25 * 1024 * 1024);
      expect(quota?.quotaBytes).toBe(100 * 1024 * 1024);
      expect(quota?.percentUsed).toBe(25);
      expect(quota?.isNearQuota).toBe(false);
      expect(quota?.isPersisted).toBe(true);

      Object.defineProperty(navigator, 'storage', {
        value: originalStorage,
        configurable: true,
      });
    });

    it('evicts oldest downloaded books first to free requested space', async () => {
      const { evictOldestBooksToFreeSpace } = await import('./offline-storage');

      store.set(1, {
        bookId: 1,
        title: 'Old Book',
        text: 'Old Text',
        downloadedAt: '2025-01-01T00:00:00.000Z',
        byteSize: 5000,
      });

      store.set(2, {
        bookId: 2,
        title: 'New Book',
        text: 'New Text',
        downloadedAt: '2026-01-01T00:00:00.000Z',
        byteSize: 5000,
      });

      const freed = await evictOldestBooksToFreeSpace(4000);
      expect(freed).toBeGreaterThanOrEqual(4000);
      expect(store.has(1)).toBe(false); // Old Book was evicted
      expect(store.has(2)).toBe(true);  // New Book remains
    });

    it('clears transient cover_cache before evicting user-downloaded offline_books and reuses singleton openDB()', async () => {
      const { evictOldestBooksToFreeSpace, resetOfflineDbConnectionForTests, getOfflineBookIds } =
        await import('./offline-storage');
      const localBooks = new Map<number, { bookId: number; downloadedAt: string; byteSize: number }>([
        [1, { bookId: 1, downloadedAt: '2025-01-01T00:00:00.000Z', byteSize: 5000 }],
      ]);
      const localCovers = new Map<number, { bookId: number; cachedAt: number; byteSize: number; blob: Blob }>([
        [10, { bookId: 10, cachedAt: Date.now(), byteSize: 6000, blob: new Blob(['a'.repeat(6000)]) }],
      ]);
      const openSpy = vi.fn(() => {
        const req = {
          result: {
            objectStoreNames: { contains: (n: string) => n === 'offline_books' || n === 'cover_cache' },
            close: vi.fn(),
            onversionchange: null as (() => void) | null,
            onclose: null as (() => void) | null,
            transaction: (names: string | string[]) => {
              const allowed = Array.isArray(names) ? names : [names];
              const txn = {
                oncomplete: null as (() => void) | null,
                onerror: null as (() => void) | null,
                onabort: null as (() => void) | null,
                objectStore: (name: string) => {
                  const target: Map<number, unknown> =
                    name === 'cover_cache' ? localCovers : localBooks;
                  if (!allowed.includes(name)) throw new Error(`Missing ${name}`);
                  return {
                    getAllKeys: () => {
                      const r = { result: Array.from(target.keys()), onsuccess: null as (() => void) | null, onerror: null };
                      queueMicrotask(() => r.onsuccess?.());
                      return r;
                    },
                    getAll: () => {
                      const r = { result: Array.from(target.values()), onsuccess: null as (() => void) | null, onerror: null };
                      queueMicrotask(() => r.onsuccess?.());
                      return r;
                    },
                    clear: () => {
                      target.clear();
                      const r = { onsuccess: null as (() => void) | null, onerror: null };
                      queueMicrotask(() => {
                        r.onsuccess?.();
                        txn.oncomplete?.();
                      });
                      return r;
                    },
                  };
                },
              };
              return txn;
            },
          },
          onsuccess: null as (() => void) | null,
          onerror: null,
          onupgradeneeded: null,
          onblocked: null,
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      });
      const prevIdb = window.indexedDB;
      Object.defineProperty(window, 'indexedDB', {
        configurable: true,
        value: { open: openSpy },
      });
      resetOfflineDbConnectionForTests();

      try {
        expect(await getOfflineBookIds()).toEqual([1]);
        const freed = await evictOldestBooksToFreeSpace(4000);
        expect(freed).toBe(6000);
        expect(localCovers.size).toBe(0);
        expect(localBooks.has(1)).toBe(true); // User download preserved!
        expect(openSpy).toHaveBeenCalledTimes(1); // Singleton connection reused
      } finally {
        resetOfflineDbConnectionForTests();
        Object.defineProperty(window, 'indexedDB', { configurable: true, value: prevIdb });
      }
    });

    it('returns null from getStorageQuota when storage API is unavailable or throws', async () => {
      const { getStorageQuota } = await import('./offline-storage');
      const originalStorage = navigator.storage;

      // 1. undefined storage
      Object.defineProperty(navigator, 'storage', {
        value: undefined,
        configurable: true,
      });
      expect(await getStorageQuota()).toBeNull();

      // 2. throwing estimate()
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockRejectedValue(new Error('Storage failure')),
        },
        configurable: true,
      });
      expect(await getStorageQuota()).toBeNull();

      // 3. quota === 0
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockResolvedValue({ usage: 0, quota: 0 }),
        },
        configurable: true,
      });
      const zeroQuota = await getStorageQuota();
      expect(zeroQuota?.percentUsed).toBe(0);
      expect(zeroQuota?.isNearQuota).toBe(false);

      // 4. near quota (>85%)
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockResolvedValue({ usage: 90 * 1024 * 1024, quota: 100 * 1024 * 1024 }),
        },
        configurable: true,
      });
      const nearQuota = await getStorageQuota();
      expect(nearQuota?.percentUsed).toBe(90);
      expect(nearQuota?.isNearQuota).toBe(true);

      Object.defineProperty(navigator, 'storage', {
        value: originalStorage,
        configurable: true,
      });
    });

    it('returns 0 freed bytes when offline store is empty or eviction fails', async () => {
      const { evictOldestBooksToFreeSpace } = await import('./offline-storage');
      store.clear();
      expect(await evictOldestBooksToFreeSpace(5000)).toBe(0);
    });

    it('triggers pre-emptive eviction during saveOfflineBook when storage buffer is low', async () => {
      const originalStorage = navigator.storage;
      Object.defineProperty(navigator, 'storage', {
        value: {
          estimate: vi.fn().mockResolvedValue({
            usage: 95 * 1024 * 1024,
            quota: 100 * 1024 * 1024, // only 5MB free, needs > 10MB buffer
          }),
        },
        configurable: true,
      });

      store.set(10, {
        bookId: 10,
        title: 'Old Book To Evict',
        text: 'Old Text',
        downloadedAt: '2024-01-01T00:00:00.000Z',
        byteSize: 100000,
      });

      await saveOfflineBook(11, 'New Low Space Book', 'New text content');
      expect(store.has(11)).toBe(true);
      expect(store.has(10)).toBe(false);

      Object.defineProperty(navigator, 'storage', {
        value: originalStorage,
        configurable: true,
      });
    });

    it('recovers from QuotaExceededError by evicting emergency space and retrying', async () => {
      store.set(1, {
        bookId: 1,
        title: 'Emergency Eviction Book',
        text: 'Old Text',
        downloadedAt: '2024-01-01T00:00:00.000Z',
        byteSize: 25 * 1024 * 1024,
      });

      let putCount = 0;
      const originalIndexedDB = (globalThis as any).indexedDB;

      const mockObjectStore = {
        put: vi.fn((record: OfflineBookRecord) => {
          putCount++;
          const req: any = { onsuccess: null, onerror: null, error: null };
          setTimeout(() => {
            if (putCount === 1) {
              const err = new Error('Quota exceeded');
              err.name = 'QuotaExceededError';
              (req as any).error = err;
              req.onerror?.({ target: req });
            } else {
              store.set(record.bookId, record);
              req.onsuccess?.();
            }
          }, 0);
          return req;
        }),
        getAll: vi.fn(() => {
          const req: any = { result: Array.from(store.values()), onsuccess: null, onerror: null };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
        delete: vi.fn((key: number) => {
          store.delete(key);
          const req: any = { onsuccess: null, onerror: null };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      };

      const mockTransaction = {
        objectStore: vi.fn(() => mockObjectStore),
      };

      const mockDB = {
        transaction: vi.fn(() => mockTransaction),
        objectStoreNames: { contains: vi.fn(() => true) },
      };

      const mockOpenRequest: any = {
        result: mockDB,
        onsuccess: null,
        onerror: null,
      };

      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          setTimeout(() => mockOpenRequest.onsuccess?.(), 0);
          return mockOpenRequest;
        }),
      });

      await saveOfflineBook(99, 'Retry After Quota', 'Sample book text');
      expect(store.has(99)).toBe(true);
      expect(putCount).toBe(2);

      vi.stubGlobal('indexedDB', originalIndexedDB);
    });

    it('throws error when QuotaExceededError cannot free sufficient space', async () => {
      store.clear(); // nothing to evict

      const originalIndexedDB = (globalThis as any).indexedDB;
      const mockObjectStore = {
        put: vi.fn(() => {
          const req: any = { onsuccess: null, onerror: null, error: null };
          setTimeout(() => {
            const err = new Error('Quota exceeded');
            err.name = 'QuotaExceededError';
            req.error = err;
            req.onerror?.({ target: req });
          }, 0);
          return req;
        }),
        getAll: vi.fn(() => {
          const req: any = { result: [], onsuccess: null, onerror: null };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      };

      const mockTransaction = {
        objectStore: vi.fn(() => mockObjectStore),
      };

      const mockDB = {
        transaction: vi.fn(() => mockTransaction),
        objectStoreNames: { contains: vi.fn(() => true) },
      };

      const mockOpenRequest: any = {
        result: mockDB,
        onsuccess: null,
      };

      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          setTimeout(() => mockOpenRequest.onsuccess?.(), 0);
          return mockOpenRequest;
        }),
      });

      await expect(saveOfflineBook(100, 'Unrecoverable Quota', 'text')).rejects.toThrow(
        /Storage quota exceeded\. Please clear some offline books\./
      );

      vi.stubGlobal('indexedDB', originalIndexedDB);
    });

    it('returns empty array from getOfflineBookIds when store error occurs', async () => {
      const { getOfflineBookIds } = await import('./offline-storage');
      const originalIndexedDB = (globalThis as any).indexedDB;

      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: any = { onsuccess: null, onerror: null };
          setTimeout(() => {
            req.onerror?.();
          }, 0);
          return req;
        }),
      });

      const ids = await getOfflineBookIds();
      expect(ids).toEqual([]);

      vi.stubGlobal('indexedDB', originalIndexedDB);
    });

    it('covers database upgrade, transaction/request error handlers, and missing IndexedDB fallbacks', async () => {
      const {
        getStorageQuota,
        evictOldestBooksToFreeSpace,
        getOfflineBookRecord,
      } = await import('./offline-storage');

      // 1. getStorageQuota when estimate returns empty object {}
      const originalStorage = navigator.storage;
      Object.defineProperty(navigator, 'storage', {
        value: { estimate: vi.fn().mockResolvedValue({}) },
        configurable: true,
      });
      const emptyEst = await getStorageQuota();
      expect(emptyEst?.usageBytes).toBe(0);
      expect(emptyEst?.quotaBytes).toBe(0);
      Object.defineProperty(navigator, 'storage', { value: originalStorage, configurable: true });

      // 2. onupgradeneeded when objectStoreNames.contains returns false
      const originalIndexedDB = (globalThis as any).indexedDB;
      const createObjectStoreSpy = vi.fn();
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: any = {
            result: {
              objectStoreNames: { contains: vi.fn(() => false) },
              createObjectStore: createObjectStoreSpy,
              transaction: vi.fn(() => ({
                objectStore: vi.fn(() => ({
                  count: vi.fn(() => {
                    const r: any = { result: 0, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                  get: vi.fn(() => {
                    const r: any = { error: null, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                  delete: vi.fn(() => {
                    const r: any = { error: null, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                  getAllKeys: vi.fn(() => {
                    const r: any = { error: null, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                  getAll: vi.fn(() => {
                    const r: any = { error: null, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                  clear: vi.fn(() => {
                    const r: any = { error: null, onsuccess: null, onerror: null };
                    setTimeout(() => r.onerror?.(), 0);
                    return r;
                  }),
                })),
              })),
            },
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null,
          };
          setTimeout(() => {
            req.onupgradeneeded?.({ target: req });
            req.onsuccess?.();
          }, 0);
          return req;
        }),
      });

      expect(await isBookOffline(1)).toBe(false);
      expect(createObjectStoreSpy).toHaveBeenCalledWith('offline_books', { keyPath: 'bookId' });
      await expect(getOfflineBookRecord(1)).rejects.toThrow(/Failed to read book 1/);
      await expect(removeOfflineBook(1)).rejects.toThrow(/Failed to remove book 1/);
      await expect(getOfflineBookIds()).rejects.toThrow(/Failed to fetch offline book keys/);
      await expect(getAllOfflineBooks()).rejects.toThrow(/Failed to list offline books/);
      await expect(clearAllOfflineBooks()).rejects.toThrow(/Failed to clear offline books/);

      // 3. saveOfflineBook non-quota error and transaction error
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: any = {
            result: {
              objectStoreNames: { contains: () => true },
              transaction: vi.fn(() => {
                const txn: any = {
                  error: null,
                  onerror: null,
                  objectStore: vi.fn(() => ({
                    put: vi.fn(() => {
                      const r: any = { error: null, onsuccess: null, onerror: null };
                      setTimeout(() => txn.onerror?.({ target: { error: new Error('Txn abort') } }), 0);
                      return r;
                    }),
                  })),
                };
                return txn;
              }),
            },
            onsuccess: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(saveOfflineBook(55, 'Txn Fail', 'Content')).rejects.toThrow('Txn abort');

      // 4. Real DOMException and plain post-open Error inside clearAllOfflineBooks propagate instead of being swallowed
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: any = {
            result: {
              objectStoreNames: { contains: () => true },
              transaction: vi.fn(() => {
                throw new DOMException('Abort', 'AbortError');
              }),
            },
            onsuccess: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(clearAllOfflineBooks()).rejects.toMatchObject({
        message: 'Failed to clear offline books.',
        cause: expect.objectContaining({ name: 'AbortError' }),
      });

      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: any = {
            result: {
              objectStoreNames: { contains: () => true },
              transaction: vi.fn(() => {
                throw new Error('Unexpected IDB crash');
              }),
            },
            onsuccess: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(clearAllOfflineBooks()).rejects.toThrow(/Unexpected IDB crash/);

      // 5. Missing indexedDB in window
      delete (window as any).indexedDB;
      expect(await isBookOffline(1)).toBe(false);
      expect(await evictOldestBooksToFreeSpace(100)).toBe(0);

      vi.stubGlobal('indexedDB', originalIndexedDB);
    });

    it('updates offline book authors when stored record has missing or placeholder authors', async () => {
      const { patchOfflineBookAuthors, evictOldestBooksToFreeSpace } = await import(
        './offline-storage'
      );

      // 1. Book with placeholder authors gets updated
      await saveOfflineBook(301, 'Anon Book', 'Text', [{ name: 'Anonymous', birth_year: null, death_year: null }]);
      await patchOfflineBookAuthors(301, [{ name: 'Real Author', birth_year: 1800, death_year: 1870 }]);
      expect(store.get(301)?.authors?.[0].name).toBe('Real Author');

      // 2. Book with authentic authors does NOT get overwritten
      await patchOfflineBookAuthors(301, [{ name: 'Another Author', birth_year: 1820, death_year: 1890 }]);
      expect(store.get(301)?.authors?.[0].name).toBe('Real Author');

      // 3. Book with empty authors array gets updated
      store.set(302, {
        bookId: 302,
        title: 'Empty Author Book',
        text: 'Text',
        authors: [],
        downloadedAt: new Date().toISOString(),
        byteSize: 100,
      });
      await patchOfflineBookAuthors(302, [{ name: 'Added Author', birth_year: null, death_year: null }]);
      expect(store.get(302)?.authors?.[0].name).toBe('Added Author');

      // 4. Book with undefined authors gets updated
      store.set(303, {
        bookId: 303,
        title: 'Undefined Author Book',
        text: 'Text',
        authors: undefined as any,
        downloadedAt: new Date().toISOString(),
        byteSize: 100,
      });
      await patchOfflineBookAuthors(303, [{ name: 'Defined Author', birth_year: null, death_year: null }]);
      expect(store.get(303)?.authors?.[0].name).toBe('Defined Author');

      // 5. Non-existent record does not crash
      await patchOfflineBookAuthors(99999, [{ name: 'Ghost', birth_year: null, death_year: null }]);

      // 6. evictOldestBooksToFreeSpace catch fallback
      const originalDB = (globalThis as any).indexedDB;
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          throw new Error('DB Crash');
        }),
      });
      const freed = await evictOldestBooksToFreeSpace(500);
      expect(freed).toBe(0);
      vi.stubGlobal('indexedDB', originalDB);
    });

    it('persists and retrieves coverBlobs with patch and self-healing support', async () => {
      const mockBlob = makeTestJpegBlob('fake-image-bytes');

      // 1. Save with coverBlob
      await saveOfflineBook(401, 'Cover Book', 'Some text', undefined, mockBlob);
      const saved = store.get(401);
      expect(saved?.coverBlob).toBe(mockBlob);

      // 2. Retrieve cover blob via getOfflineBookCover
      const retrieved = await getOfflineBookCover(401);
      expect(retrieved).toBe(mockBlob);

      // 3. getOfflineBookCover returns null for non-existent book or missing cover
      expect(await getOfflineBookCover(99999)).toBeNull();
      store.set(402, {
        bookId: 402,
        title: 'No Cover Book',
        text: 'Text',
        downloadedAt: new Date().toISOString(),
        byteSize: 10,
      });
      expect(await getOfflineBookCover(402)).toBeNull();

      // 4. Patch cover on existing book
      const patchedBlob = makeTestJpegBlob('patched-bytes');
      await patchOfflineBookCover(402, patchedBlob);
      expect(store.get(402)?.coverBlob).toBe(patchedBlob);

      // 5. getAllOfflineBooks includes coverBlob in metadata list
      const allBooks = await getAllOfflineBooks();
      const b401 = allBooks.find((b) => b.bookId === 401);
      expect(b401?.coverBlob).toBe(mockBlob);

      // 6. patchOfflineBookCover handles non-existent record gracefully
      await patchOfflineBookCover(88888, patchedBlob);

      // 7. fetchAndPatchOfflineCover fetches and patches existing book via internal proxy
      const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
        new Response(makeTestJpegBlob('network-patched-cover'), {
          status: 200,
          headers: { 'Content-Type': 'image/jpeg' },
        })
      );
      await fetchAndPatchOfflineCover(402);
      expect(fetchSpy).toHaveBeenCalledWith('/covers/402.jpg', {
        cache: 'force-cache',
        signal: expect.any(AbortSignal),
      });
      expect(store.get(402)?.coverBlob).toBeDefined();
      fetchSpy.mockRestore();
    });

    it('persists mirror-agnostic cover_cache LRU entries, expires stale TTL entries, warms cleanly with 429 cooldown, and clears on wipe', async () => {
      const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
        return `blob:cover-${(blob as Blob).size}-${Math.random()}`;
      });
      const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      try {
        const cachedBlob = makeTestJpegBlob('browsed-cover');
        await saveCachedCoverBlob(777, cachedBlob);
        expect(coverCacheStore.get(777)?.blob).toBe(cachedBlob);
        expect(getMemoryCachedCoverUrl(777)).toMatch(/^blob:cover-/);
        expect(await getOfflineBookCover(777)).toBe(cachedBlob);

        // Expired cover_cache entries (> 30d TTL) are evicted and return null
        coverCacheStore.set(778, {
          bookId: 778,
          blob: new Blob(['stale-cover'], { type: 'image/jpeg' }),
          cachedAt: Date.now() - COVER_CACHE_TTL_MS - 10_000,
          byteSize: 11,
        });
        expect(await getOfflineBookCover(778)).toBeNull();
        await vi.waitFor(() => {
          expect(coverCacheStore.has(778)).toBe(false);
        });

        // Enforce bounded LRU eviction above MAX_CACHED_COVERS (300)
        const now = Date.now();
        for (let i = 1; i <= MAX_CACHED_COVERS; i++) {
          coverCacheStore.set(1000 + i, {
            bookId: 1000 + i,
            blob: new Blob([`cover-${i}`], { type: 'image/jpeg' }),
            cachedAt: now - (MAX_CACHED_COVERS + 50 - i) * 1000,
            byteSize: 8,
          });
        }
        await saveCachedCoverBlob(9999, makeTestJpegBlob('newest-cover'));
        expect(coverCacheStore.size).toBeLessThanOrEqual(MAX_CACHED_COVERS);
        expect(coverCacheStore.has(9999)).toBe(true);
        expect(coverCacheStore.has(1001)).toBe(false);

        // Background warmer hits internal cover proxy once per ID and backs off cleanly on HTTP 429
        const rateLimitResponse = new Response('Rate limited', {
          status: 429,
          headers: { 'Retry-After': '30' },
        });
        const rateLimitHeaderSpy = vi.spyOn(rateLimitResponse.headers, 'get');
        const fetchSpy = vi
          .spyOn(global, 'fetch')
          .mockResolvedValueOnce(
            new Response(makeTestJpegBlob('warmed-jpeg'), {
              status: 200,
              headers: { 'Content-Type': 'image/jpeg' },
            })
          )
          .mockResolvedValueOnce(rateLimitResponse);

        try {
          warmCoverCache(555);
          warmCoverCache(555); // Duplicate queued ID is ignored
          await vi.waitFor(
            () => {
              expect(coverCacheStore.has(555)).toBe(true);
              expect(coverCacheStore.has(1002)).toBe(false);
              expect(coverCacheStore.size).toBeLessThanOrEqual(MAX_CACHED_COVERS);
            },
            { timeout: 5000 }
          );
          expect(fetchSpy).toHaveBeenCalledTimes(1);
          expect(fetchSpy).toHaveBeenCalledWith('/covers/555.jpg', {
            cache: 'force-cache',
            signal: expect.any(AbortSignal),
          });

          warmCoverCache(556);
          await vi.waitFor(
            () => {
              expect(fetchSpy).toHaveBeenCalledTimes(2);
              expect(rateLimitHeaderSpy).toHaveBeenCalledWith('Retry-After');
            },
            { timeout: 5000 }
          );
          warmCoverCache(557); // Suppressed during 429 cooldown
          expect(fetchSpy).toHaveBeenCalledTimes(2);

          // clearAllOfflineBooks clears both offline_books and cover_cache
          await clearAllOfflineBooks();
          expect(coverCacheStore.size).toBe(0);
          expect(getMemoryCachedCoverUrl(777)).toBeNull();
        } finally {
          rateLimitHeaderSpy.mockRestore();
          fetchSpy.mockRestore();
        }
      } finally {
        createUrlSpy.mockRestore();
        revokeUrlSpy.mockRestore();
        resetCoverWarmState();
      }
    });

    it('reads offline_books and cover_cache in one transaction inside getOfflineBookCover and handles legacy schemas', async () => {
      const openSpy = vi.spyOn(globalThis.indexedDB, 'open');
      const fallbackBlob = new Blob(['dual-tx-cover'], { type: 'image/jpeg' });
      coverCacheStore.set(601, {
        bookId: 601,
        blob: fallbackBlob,
        cachedAt: Date.now(),
        byteSize: fallbackBlob.size,
      });

      const resolved = await getOfflineBookCover(601);
      expect(resolved).toBe(fallbackBlob);
      expect(openSpy).toHaveBeenCalledTimes(1);
      openSpy.mockRestore();

      const origIndexedDb = (globalThis as { indexedDB?: unknown }).indexedDB;
      const legacyBlob = new Blob(['legacy-book-cover'], { type: 'image/jpeg' });
      const legacyStore = {
        get: vi.fn(() => {
          const req: any = { onsuccess: null, onerror: null, result: undefined };
          setTimeout(() => {
            req.result = { bookId: 602, coverBlob: legacyBlob };
            req.onsuccess?.();
          }, 0);
          return req;
        }),
      };
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const openReq: any = { onsuccess: null, onerror: null, result: null };
          setTimeout(() => {
            openReq.result = {
              objectStoreNames: {
                contains: vi.fn((name: string) => name === 'offline_books'),
              },
              transaction: vi.fn(() => ({
                objectStore: vi.fn(() => legacyStore),
                onerror: null,
              })),
            };
            openReq.onsuccess?.();
          }, 0);
          return openReq;
        }),
      });

      expect(await getOfflineBookCover(602)).toBe(legacyBlob);
      vi.stubGlobal('indexedDB', origIndexedDb);
    });

    it('evicts oldest cover_cache entries beyond MAX_CACHED_COVERS, refreshes changed coverBlob URLs, and skips offline warm queue', async () => {
      let urlCounter = 0;
      const createUrlSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockImplementation(() => `blob:test-lru-${++urlCounter}`);
      const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      try {
        // Pre-populate MAX_CACHED_COVERS + 1 stale entries so saving one more triggers bounded LRU eviction
        const baseNow = Date.now() - 10_000;
        for (let i = 1; i <= MAX_CACHED_COVERS + 1; i++) {
          coverCacheStore.set(10_000 + i, {
            bookId: 10_000 + i,
            blob: new Blob([`c-${i}`], { type: 'image/jpeg' }),
            cachedAt: baseNow + i,
            byteSize: 4,
          });
        }

        // Invalid inputs return early without touching IndexedDB
        await saveCachedCoverBlob(0, new Blob(['x']));
        await saveCachedCoverBlob(999, new Blob([]));

        // Saving a valid cover triggers FIFO/LRU eviction down to MAX_CACHED_COVERS
        await saveCachedCoverBlob(99_999, makeTestJpegBlob('latest-cover-payload'));
        expect(coverCacheStore.has(10_001)).toBe(false);
        expect(coverCacheStore.has(10_002)).toBe(false);
        expect(coverCacheStore.has(99_999)).toBe(true);

        // Changing coverBlob byte size on an offline book revokes old memory blob URL cleanly in getAllOfflineBookMetas
        await saveOfflineBook(
          88_888,
          'Changed Cover Volume',
          'Chapter I text body.',
          [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          makeTestJpegBlob(10)
        );
        const firstMetas = await getAllOfflineBookMetas();
        const firstUrl = firstMetas.find((b) => b.id === 88_888)?.formats['image/jpeg'];
        expect(firstUrl).toMatch(/^blob:test-lru-/);

        // Calling again with identical blob size reuses cached object URL without re-creating
        const sameMetas = await getAllOfflineBookMetas();
        expect(sameMetas.find((b) => b.id === 88_888)?.formats['image/jpeg']).toBe(firstUrl);

        // Mutating stored coverBlob size forces revoke + recreate
        const rec = store.get(88_888)!;
        store.set(88_888, { ...rec, coverBlob: makeTestJpegBlob(32) });
        const updatedMetas = await getAllOfflineBookMetas();
        expect(revokeUrlSpy).toHaveBeenCalledWith(firstUrl);
        expect(updatedMetas.find((b) => b.id === 88_888)?.formats['image/jpeg']).not.toBe(firstUrl);

        // drainCoverWarmQueue hits existing cached entry cleanly without fetch, and clears queue when offline
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        resetCoverWarmState();
        coverCacheStore.set(77_777, {
          bookId: 77_777,
          blob: new Blob(['prewarmed'], { type: 'image/jpeg' }),
          cachedAt: Date.now(),
          byteSize: 9,
        });
        warmCoverCache(77_777);
        await vi.waitFor(() => {
          expect(getMemoryCachedCoverUrl(77_777)).not.toBeNull();
        });
        expect(fetchSpy).not.toHaveBeenCalled();

        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        warmCoverCache(77_778);
        expect(fetchSpy).not.toHaveBeenCalled();
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        fetchSpy.mockRestore();

        // getOfflineBookCover handles missing stores and transaction errors cleanly
        const origIndexedDb = (globalThis as { indexedDB?: unknown }).indexedDB;
        vi.stubGlobal('indexedDB', {
          open: vi.fn(() => {
            const openReq: any = { onsuccess: null, onerror: null, result: null };
            setTimeout(() => {
              openReq.result = {
                objectStoreNames: { contains: vi.fn(() => false) },
                transaction: vi.fn(),
              };
              openReq.onsuccess?.();
            }, 0);
            return openReq;
          }),
        });
        expect(await getOfflineBookCover(77_777)).toBeNull();

        // Exercise onversionchange closing and request/transaction error branches in getOfflineBookCover
        let capturedDb: {
          close?: () => void;
          onversionchange?: () => void;
          objectStoreNames: { contains: () => boolean };
          transaction: () => unknown;
        } | null = null;
        vi.stubGlobal('indexedDB', {
          open: vi.fn(() => {
            const openReq: any = { onsuccess: null, onerror: null, onblocked: null, result: null };
            setTimeout(() => {
              const dbObj: NonNullable<typeof capturedDb> = {
                close: vi.fn(() => {
                  throw new Error('close err');
                }),
                objectStoreNames: { contains: vi.fn(() => true) },
                transaction: vi.fn(() => {
                  const tx: any = {
                    onerror: null,
                    objectStore: vi.fn(() => ({
                      get: vi.fn(() => {
                        const req: any = { onsuccess: null, onerror: null };
                        setTimeout(() => {
                          req.onerror?.();
                          tx.onerror?.();
                        }, 0);
                        return req;
                      }),
                    })),
                  };
                  return tx;
                }),
              };
              capturedDb = dbObj;
              openReq.result = dbObj;
              openReq.onsuccess?.();
              dbObj.onversionchange?.();
            }, 0);
            return openReq;
          }),
        });
        expect(await getOfflineBookCover(77_779)).toBeNull();
        expect(capturedDb).not.toBeNull();

        vi.stubGlobal('indexedDB', origIndexedDb);
      } finally {
        createUrlSpy.mockRestore();
        revokeUrlSpy.mockRestore();
        resetCoverWarmState();
      }
    });

    it('invokes registered cache reset listeners on clearAllOfflineBooks, coalesces batched notifications, and avoids byteSize double-counting on cover re-patch', async () => {
      const {
        registerOfflineCacheResetListener,
        withBatchedOfflineStorageNotifications,
        patchOfflineBookCover,
        OFFLINE_BOOKS_UPDATED_EVENT,
      } = await import('./offline-storage');

      const resetSpy = vi.fn();
      const unregister = registerOfflineCacheResetListener(resetSpy);
      const eventSpy = vi.fn();
      window.addEventListener(OFFLINE_BOOKS_UPDATED_EVENT, eventSpy);

      try {
        await saveOfflineBook(8101, 'Batch Book A', 'Hello world');
        await saveOfflineBook(8102, 'Batch Book B', 'Goodbye world');

        // Re-patching a cover replaces previous cover size cleanly without double-counting
        const cover1 = makeTestJpegBlob(50);
        const cover2 = makeTestJpegBlob(80);
        await patchOfflineBookCover(8101, cover1);
        const sizeAfterFirst = store.get(8101)?.byteSize ?? 0;
        await patchOfflineBookCover(8101, cover2);
        const sizeAfterSecond = store.get(8101)?.byteSize ?? 0;
        expect(sizeAfterSecond - sizeAfterFirst).toBe(30);

        // Batch removal coalesces N notifications into 1 trailing event
        eventSpy.mockClear();
        await withBatchedOfflineStorageNotifications(async () => {
          await removeOfflineBook(8101);
          await removeOfflineBook(8102);
        });
        expect(eventSpy).toHaveBeenCalledTimes(1);

        // clearAllOfflineBooks triggers registered reset listeners
        await clearAllOfflineBooks();
        expect(resetSpy).toHaveBeenCalledTimes(1);
      } finally {
        unregister();
        window.removeEventListener(OFFLINE_BOOKS_UPDATED_EVENT, eventSpy);
      }
    });

    it('evicts oldest coverObjectUrlCache entries via FIFO-LRU with URL.revokeObjectURL and ignores HTML or >2MiB cover responses', async () => {
      const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation((_blob, idx = Math.random()) => {
        return `blob:lru-cover-${idx}`;
      });
      const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      try {
        await clearAllOfflineBooks();
        const sampleBlob = new Blob(['img'], { type: 'image/jpeg' });
        for (let id = 1; id <= MAX_CACHED_COVERS; id++) {
          getOrCreateMemoryCoverUrl(id, sampleBlob);
        }
        // Promote ID 1 to MRU, then insert ID 301 -> should evict ID 2, keeping ID 1
        getOrCreateMemoryCoverUrl(1, sampleBlob);
        getOrCreateMemoryCoverUrl(MAX_CACHED_COVERS + 1, sampleBlob);

        expect(getMemoryCachedCoverUrl(1)).toBeTruthy();
        expect(getMemoryCachedCoverUrl(2)).toBeNull();
        expect(revokeUrlSpy).toHaveBeenCalled();

        // fetchAndPatchOfflineCover rejects text/html and > 2 MiB blobs without corrupting existing book record
        await saveOfflineBook(409, 'Cover Guard Test', 'Body text');
        const fetchSpy = vi
          .spyOn(globalThis, 'fetch')
          .mockResolvedValueOnce(
            new Response('<html>502</html>', {
              status: 200,
              headers: { 'Content-Type': 'text/html' },
            })
          )
          .mockResolvedValueOnce(
            new Response(new Blob([new Uint8Array(2 * 1024 * 1024 + 1)]), {
              status: 200,
              headers: { 'Content-Type': 'image/jpeg' },
            })
          );

        await fetchAndPatchOfflineCover(409);
        expect(store.get(409)?.coverBlob).toBeUndefined();

        await fetchAndPatchOfflineCover(409);
        expect(store.get(409)?.coverBlob).toBeUndefined();
        fetchSpy.mockRestore();
      } finally {
        await clearAllOfflineBooks();
        createUrlSpy.mockRestore();
        revokeUrlSpy.mockRestore();
      }
    });

    it('pins offline book covers against transient LRU eviction and promotes reads on getMemoryCachedCoverUrl', async () => {
      let seq = 0;
      const createUrlSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockImplementation(() => `blob:pin-test-${++seq}`);
      const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      try {
        const pinnedBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
        await saveOfflineBook(
          5001,
          'Pinned Classic',
          'Full text.',
          [{ name: 'Author, Classic', birth_year: 1800, death_year: 1870 }],
          pinnedBlob
        );
        const pinnedUrl = getMemoryCachedCoverUrl(5001);
        expect(pinnedUrl).toBeTruthy();

        // Populate transient catalog covers exceeding MAX_CACHED_COVERS while warming cover 6001
        const transientBlob = new Blob(['x'], { type: 'image/jpeg' });
        getOrCreateMemoryCoverUrl(6000, transientBlob);
        getOrCreateMemoryCoverUrl(6001, transientBlob);
        expect(getMemoryCachedCoverUrl(6000)).toBeTruthy(); // promote 6000 ahead of 6001
        for (let i = 2; i < MAX_CACHED_COVERS + 3; i++) {
          getOrCreateMemoryCoverUrl(6000 + i, transientBlob);
        }

        // Pinned offline cover 5001 must survive transient eviction and never be revoked
        expect(getMemoryCachedCoverUrl(5001)).toBe(pinnedUrl);
        expect(revokeUrlSpy).not.toHaveBeenCalledWith(pinnedUrl);
        // Transient MRU promotion kept 6000 while evicting older unaccessed 6001
        expect(getMemoryCachedCoverUrl(6001)).toBeNull();

        // Removing the offline book unpins and revokes 5001 cleanly
        await removeOfflineBook(5001);
        expect(getMemoryCachedCoverUrl(5001)).toBeNull();
        expect(revokeUrlSpy).toHaveBeenCalledWith(pinnedUrl);

        // Rejects SVG/HTML payloads disguised as image/jpeg across cover cache & book persistence while preserving optional translators
        const spoofedSvgBlob = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], {
          type: 'image/jpeg',
        });
        await saveCachedCoverBlob(6101, spoofedSvgBlob);
        expect(coverCacheStore.has(6101)).toBe(false);

        await saveOfflineBook(
          6999,
          'Translator Preserved Edition',
          'Full offline prose.',
          [{ name: 'Classic Author', birth_year: 1800, death_year: 1860 }],
          spoofedSvgBlob,
          { translators: [{ name: 'Modern Translator', birth_year: 1930, death_year: 1995 }] }
        );
        expect(store.get(6999)?.coverBlob).toBeUndefined();
        expect(store.get(6999)?.translators).toEqual([
          { name: 'Modern Translator', birth_year: 1930, death_year: 1995 },
        ]);
        const offlineMetas = await getAllOfflineBookMetas();
        expect(offlineMetas.find((b) => b.id === 6999)?.translators).toEqual([
          { name: 'Modern Translator', birth_year: 1930, death_year: 1995 },
        ]);
        // Non-raster coverBlob must NOT be pinned into memory object URLs
        expect(getMemoryCachedCoverUrl(6999)).toBeNull();

        const { books: usageBooks, usageBytes } = await (
          await import('./offline-storage')
        ).getAllOfflineBookMetasAndUsage();
        expect(usageBooks).toHaveLength(1);
        expect(usageBytes).toBe(store.get(6999)?.byteSize);
      } finally {
        await clearAllOfflineBooks();
        createUrlSpy.mockRestore();
        revokeUrlSpy.mockRestore();
      }
    });

    it('supports cursor enumeration, GB limit formatting, persisted() fallback, and requestPersistentOfflineStorage()', async () => {
      const {
        getAllOfflineBooks,
        saveOfflineBook,
        OfflineStorageLimitError,
        getStorageQuota,
        requestPersistentOfflineStorage,
      } = await import('./offline-storage');

      await saveOfflineBook(7001, 'Cursor One', 'First body', [{ name: 'Author One' }]);
      await saveOfflineBook(7002, 'Cursor Two', 'Second body', [{ name: 'Author Two' }]);
      const listed = await getAllOfflineBooks();
      expect(listed.map((b) => b.bookId)).toEqual([7001, 7002]);

      const err1Gb = new OfflineStorageLimitError({
        currentBytes: 900 * 1024 * 1024,
        incomingBytes: 200 * 1024 * 1024,
        limitBytes: 1024 * 1024 * 1024,
      });
      expect(err1Gb.message).toContain('1 GB device offline storage limit');

      const originalStorage = navigator.storage;
      try {
        Object.defineProperty(navigator, 'storage', {
          value: undefined,
          configurable: true,
        });
        expect(await requestPersistentOfflineStorage()).toBeNull();

        // Already persisted short-circuits without calling persist()
        const persistSpy = vi.fn().mockResolvedValue(true);
        Object.defineProperty(navigator, 'storage', {
          value: {
            estimate: vi.fn().mockResolvedValue({ usage: 10, quota: 100 }),
            persisted: vi.fn().mockResolvedValue(true),
            persist: persistSpy,
          },
          configurable: true,
        });
        expect(await requestPersistentOfflineStorage()).toBe(true);
        expect(persistSpy).not.toHaveBeenCalled();

        // Not persisted yet -> calls persist() and deduplicates concurrent requests
        let resolvePersist!: (val: boolean) => void;
        const slowPersist = vi.fn(
          () =>
            new Promise<boolean>((resolve) => {
              resolvePersist = resolve;
            })
        );
        Object.defineProperty(navigator, 'storage', {
          value: {
            estimate: vi.fn().mockResolvedValue({ usage: 10, quota: 100 }),
            persisted: vi.fn().mockRejectedValueOnce(new Error('unsupported')).mockResolvedValue(false),
            persist: slowPersist,
          },
          configurable: true,
        });
        const quotaWithBrokenPersisted = await getStorageQuota();
        expect(quotaWithBrokenPersisted?.isPersisted).toBeNull();

        const p1 = requestPersistentOfflineStorage();
        const p2 = requestPersistentOfflineStorage();
        await Promise.resolve();
        resolvePersist(false);
        expect(await p1).toBe(false);
        expect(await p2).toBe(false);
        expect(slowPersist).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(navigator, 'storage', {
          value: originalStorage,
          configurable: true,
        });
      }
    });

    it('persists and round-trips subjects, bookshelves, and languages metadata across getAllOfflineBooks() and getAllOfflineBookMetas()', async () => {
      await saveOfflineBook(7099, 'Frankenstein', 'Victor Frankenstein...', [
        { name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 },
      ], undefined, {
        subjects: ['Science fiction', 'Gothic fiction'],
        bookshelves: ['Gothic Fiction', 'Science Fiction by Women'],
        languages: ['en'],
      });

      const stored = await getAllOfflineBooks();
      const rec = stored.find((b) => b.bookId === 7099);
      expect(rec?.subjects).toEqual(['Science fiction', 'Gothic fiction']);
      expect(rec?.bookshelves).toEqual(['Gothic Fiction', 'Science Fiction by Women']);
      expect(rec?.languages).toEqual(['en']);

      const metas = await getAllOfflineBookMetas();
      const meta = metas.find((b) => b.id === 7099);
      expect(meta?.subjects).toEqual(['Science fiction', 'Gothic fiction']);
      expect(meta?.bookshelves).toEqual(['Gothic Fiction', 'Science Fiction by Women']);
      expect(meta?.languages).toEqual(['en']);
    });

    it('throws OfflineStorageLimitError when saveOfflineBook exceeds maxStorageBytes, handles onblocked, cursor errors, and clearAllOfflineBooks failures', async () => {
      const { OfflineStorageLimitError } = await import('./offline-storage');

      await saveOfflineBook(8001, 'Book One', 'A'.repeat(200));
      await expect(
        saveOfflineBook(8002, 'Book Two', 'B'.repeat(200), undefined, undefined, {
          maxStorageBytes: 250,
        })
      ).rejects.toBeInstanceOf(OfflineStorageLimitError);

      // Simulate IDB upgrade blocked by another tab
      const origIdb = globalThis.indexedDB;
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: {
            onsuccess: (() => void) | null;
            onerror: (() => void) | null;
            onupgradeneeded: (() => void) | null;
            onblocked: (() => void) | null;
          } = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
          setTimeout(() => req.onblocked?.(), 0);
          return req;
        }),
      });
      await expect(saveOfflineBook(8003, 'Blocked', 'text')).rejects.toThrow(/blocked/i);

      // Simulate cursor onerror in getAllOfflineBooks -> rejects with cursor error
      const cursorErrorDb = {
        objectStoreNames: { contains: () => true },
        transaction: () => ({
          onerror: null,
          objectStore: () => ({
            openCursor: () => {
              const req: { onsuccess: (() => void) | null; onerror: (() => void) | null; error: Error } = {
                onsuccess: null,
                onerror: null,
                error: new Error('Cursor failure'),
              };
              setTimeout(() => req.onerror?.(), 0);
              return req;
            },
          }),
        }),
      };
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
            result: cursorErrorDb,
            onsuccess: null,
            onerror: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(getAllOfflineBooks()).rejects.toThrow('Cursor failure');

      // Simulate clearAllOfflineBooks request.onerror -> rejects with descriptive error
      const clearErrorDb = {
        objectStoreNames: { contains: () => true },
        transaction: () => ({
          oncomplete: null,
          onerror: null,
          onabort: null,
          objectStore: () => ({
            clear: () => {
              const req: { onsuccess: (() => void) | null; onerror: (() => void) | null; error: Error } = {
                onsuccess: null,
                onerror: null,
                error: new Error('Disk locked'),
              };
              setTimeout(() => req.onerror?.(), 0);
              return req;
            },
          }),
        }),
      };
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
            result: clearErrorDb,
            onsuccess: null,
            onerror: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(clearAllOfflineBooks()).rejects.toThrow(/Failed to clear offline books: Disk locked/);

      // Batch C (SEC-M7): transaction.onabort rejects cleanly
      const abortDb = {
        objectStoreNames: { contains: () => true },
        transaction: () => {
          const txn: {
            oncomplete: (() => void) | null;
            onerror: (() => void) | null;
            onabort: (() => void) | null;
            error: Error;
            objectStore: () => { clear: () => Record<string, unknown> };
          } = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            error: new Error('Quota aborted'),
            objectStore: () => ({
              clear: () => {
                setTimeout(() => txn.onabort?.(), 0);
                return {};
              },
            }),
          };
          return txn;
        },
      };
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
            result: abortDb,
            onsuccess: null,
            onerror: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(clearAllOfflineBooks()).rejects.toThrow(/Failed to clear offline books: Quota aborted/);

      // Batch C (SEC-M7): cover_cache clear error propagates so PENDING_STORE_CLEANUP stays armed
      const coverClearFailDb = {
        objectStoreNames: { contains: (name: string) => name === 'cover_cache' || name === 'offline_books' },
        transaction: (name: string) => {
          const txn: {
            oncomplete: (() => void) | null;
            onerror: (() => void) | null;
            onabort: (() => void) | null;
            objectStore: () => { clear: () => Record<string, unknown> };
          } = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore: () => ({
              clear: () => {
                const req: { onsuccess: (() => void) | null; onerror: (() => void) | null; error: Error } = {
                  onsuccess: null,
                  onerror: null,
                  error: new Error('Cover clear failed'),
                };
                setTimeout(() => {
                  if (name === 'cover_cache') {
                    req.onerror?.();
                  } else {
                    req.onsuccess?.();
                    txn.oncomplete?.();
                  }
                }, 0);
                return req;
              },
            }),
          };
          return txn;
        },
      };
      vi.stubGlobal('indexedDB', {
        open: vi.fn(() => {
          const req: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
            result: coverClearFailDb,
            onsuccess: null,
            onerror: null,
          };
          setTimeout(() => req.onsuccess?.(), 0);
          return req;
        }),
      });
      await expect(clearAllOfflineBooks()).rejects.toThrow(
        /Failed to clear offline cover cache: Cover clear failed/
      );

      vi.stubGlobal('indexedDB', origIdb);
    });

    it('patches placeholder authors via patchOfflineBookAuthors while preserving authentic authors', async () => {
      const { patchOfflineBookAuthors, getAllOfflineBookMetasAndUsage } = await import(
        './offline-storage'
      );
      const origIdb = (globalThis as { indexedDB?: unknown }).indexedDB;
      const storeMap = new Map<number, Record<string, unknown>>([
        [1, { bookId: 1, title: 'Book 1', text: 'abc', authors: [{ name: 'Anonymous' }] }],
        [2, { bookId: 2, title: 'Book 2', text: 'def', authors: [{ name: 'Austen, Jane' }] }],
      ]);
      const putSpy = vi.fn((rec: Record<string, unknown>) => {
        storeMap.set(Number(rec.bookId), rec);
        const r: { onsuccess: (() => void) | null; onerror: (() => void) | null } = {
          onsuccess: null,
          onerror: null,
        };
        setTimeout(() => r.onsuccess?.(), 0);
        return r;
      });
      const fakeDb = {
        objectStoreNames: { contains: () => true },
        transaction: () => ({
          onerror: null,
          objectStore: () => ({
            get: (id: number) => {
              const r: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                result: storeMap.get(id),
                onsuccess: null,
                onerror: null,
              };
              setTimeout(() => r.onsuccess?.(), 0);
              return r;
            },
            put: putSpy,
            getAll: () => {
              const r: { result: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                result: Array.from(storeMap.values()),
                onsuccess: null,
                onerror: null,
              };
              setTimeout(() => r.onsuccess?.(), 0);
              return r;
            },
          }),
        }),
      };
      vi.stubGlobal('indexedDB', {
        open: () => {
          const r: { result: unknown; onsuccess: (() => void) | null } = { result: fakeDb, onsuccess: null };
          setTimeout(() => r.onsuccess?.(), 0);
          return r;
        },
      });

      await patchOfflineBookAuthors(1, [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }]);
      await patchOfflineBookAuthors(2, [{ name: 'Overwrite Attempt', birth_year: 1900, death_year: 1950 }]);
      await patchOfflineBookAuthors(999, [{ name: 'Missing', birth_year: 1900, death_year: 1950 }]);
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect((storeMap.get(1)?.authors as Array<{ name: string }>)[0].name).toBe('Dickens, Charles');
      expect((storeMap.get(2)?.authors as Array<{ name: string }>)[0].name).toBe('Austen, Jane');

      const metasAndUsage = await getAllOfflineBookMetasAndUsage();
      expect(metasAndUsage.books).toHaveLength(2);
      vi.stubGlobal('indexedDB', origIdb);
    });
  });
});

