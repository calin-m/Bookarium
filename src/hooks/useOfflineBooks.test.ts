import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useOfflineBooks, resetOfflineBooksCache, resetReaderShellWarmup } from './useOfflineBooks';
import { mockBooks } from '@/mocks/handlers';
import { useBookshelfStore } from '@/stores/useBookshelfStore';

vi.mock('@/lib/offline-storage', () => {
  let batchDepth = 0;
  let pendingNotify = false;
  const mockGetAllOfflineBookMetas = vi.fn().mockResolvedValue([
    {
      id: 11,
      title: "Alice's Adventures in Wonderland",
      authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 0,
    },
  ]);
  const emit = () => {
    if (batchDepth > 0) {
      pendingNotify = true;
      return;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
    }
  };
  return {
    OFFLINE_BOOKS_UPDATED_EVENT: 'bookarium:offline-updated',
    registerOfflineCacheResetListener: vi.fn(() => () => {}),
    withBatchedOfflineStorageNotifications: vi.fn(async <T,>(work: () => Promise<T>) => {
      batchDepth++;
      try {
        return await work();
      } finally {
        batchDepth = Math.max(0, batchDepth - 1);
        if (batchDepth === 0 && pendingNotify) {
          pendingNotify = false;
          emit();
        }
      }
    }),
    getOfflineBookIds: vi.fn().mockResolvedValue([11]),
    getOfflineBookCover: vi.fn().mockResolvedValue(null),
    getAllOfflineBooks: vi.fn().mockResolvedValue([]),
    fetchAndPatchOfflineCover: vi.fn().mockResolvedValue(undefined),
    getAllOfflineBookMetas: mockGetAllOfflineBookMetas,
    getAllOfflineBookMetasAndUsage: vi.fn(async () => ({
      books: await mockGetAllOfflineBookMetas(),
      usageBytes: 4096,
    })),
    saveOfflineBook: vi.fn(async () => {
      emit();
    }),
    removeOfflineBook: vi.fn(async () => {
      emit();
    }),
    getStorageQuota: vi.fn().mockResolvedValue({
      usageBytes: 1024,
      quotaBytes: 10240,
      percentUsed: 10,
      isNearQuota: false,
      isPersisted: false,
    }),
    requestPersistentOfflineStorage: vi.fn().mockResolvedValue(true),
  };
});

vi.mock('@/components/reader/BookReaderClient', () => ({
  BookReaderClient: () => null,
  preloadReaderDrawers: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/components/presentation/BookPreviewModal', () => ({ BookPreviewModal: () => null }));
vi.mock('@/components/presentation/DownloadDrawer', () => ({ DownloadDrawer: () => null }));

describe('useOfflineBooks hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetOfflineBooksCache();
  });

  it('initializes and fetches offline book IDs and metadata on mount', async () => {
    const { result } = renderHook(() => useOfflineBooks());

    await waitFor(() => {
      expect(result.current.offlineBookIds).toContain(11);
    });
    expect(result.current.isBookOffline(11)).toBe(true);
    expect(result.current.isBookOffline(999)).toBe(false);
    expect(result.current.offlineBooks).toHaveLength(1);
    expect(result.current.offlineBooks[0].id).toBe(11);
  });

  it('downloads a single book and updates offline status', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([mockBooks[0].id]);

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Full text content of the book...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());

    let success = false;
    await act(async () => {
      success = await result.current.downloadBook(mockBooks[0]);
    });

    expect(success).toBe(true);
    expect(saveOfflineBook).toHaveBeenCalledWith(
      mockBooks[0].id,
      mockBooks[0].title,
      'Full text content of the book...',
      mockBooks[0].authors,
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    expect(useBookshelfStore.getState().isBookSaved(mockBooks[0].id)).toBe(true);

    fetchSpy.mockRestore();
  });

  it('downloads a single book successfully even when cover fetch fails', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([mockBooks[0].id]);

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(new Response('Not found', { status: 404 }));
      }
      return Promise.resolve(new Response('Full text content of the book...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());

    let success = false;
    await act(async () => {
      success = await result.current.downloadBook(mockBooks[0]);
    });

    expect(success).toBe(true);
    expect(saveOfflineBook).toHaveBeenCalledWith(
      mockBooks[0].id,
      mockBooks[0].title,
      'Full text content of the book...',
      mockBooks[0].authors,
      undefined,
      expect.objectContaining({ contentFormat: 'txt' })
    );

    fetchSpy.mockRestore();
  });

  it('handles download failure gracefully', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response('Not Found', { status: 404 })
    );

    const { result } = renderHook(() => useOfflineBooks());

    let success = true;
    await act(async () => {
      success = await result.current.downloadBook(mockBooks[0]);
    });

    expect(success).toBe(false);
    fetchSpy.mockRestore();
  });

  it('removes an offline book and refreshes ids', async () => {
    const { removeOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds)
      .mockResolvedValueOnce([11])
      .mockResolvedValueOnce([]);

    const { result } = renderHook(() => useOfflineBooks());

    await act(async () => {
      await result.current.removeBook(11);
    });

    expect(removeOfflineBook).toHaveBeenCalledWith(11);
  });

  it('removes all books in batch', async () => {
    const { removeOfflineBook } = await import('@/lib/offline-storage');
    const { result } = renderHook(() => useOfflineBooks());

    await act(async () => {
      await result.current.removeAll([mockBooks[0], mockBooks[1]]);
    });

    expect(removeOfflineBook).toHaveBeenCalledWith(mockBooks[0].id);
    expect(removeOfflineBook).toHaveBeenCalledWith(mockBooks[1].id);
  });

  it('normalizes authorDetails and embedded lifespan strings when saving a book offline', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Alice offline text...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());

    await act(async () => {
      await result.current.downloadBook({
        id: 11,
        title: "Alice's Adventures in Wonderland",
        authors: ['Carroll, Lewis, 1832-1898'],
        authorDetails: [{ name: 'Carroll, Lewis, 1832-1898', birth_year: null, death_year: null }],
      } as any);
    });

    expect(saveOfflineBook).toHaveBeenCalledWith(
      11,
      "Alice's Adventures in Wonderland",
      'Alice offline text...',
      [{ name: 'Carroll, Lewis, 1832-1898', birth_year: 1832, death_year: 1898 }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    fetchSpy.mockRestore();
  });

  it('normalizes author from favoriteBooks and recentBooks when authors is Anonymous or missing', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    useBookshelfStore.setState({
      favoriteBooks: [
        {
          id: 555,
          title: 'Favorite Title',
          authors: [{ name: 'Favorite Author', birth_year: 1850, death_year: 1920 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 10,
        },
      ],
      recentBooks: [
        {
          id: 777,
          title: 'Recent Title',
          authors: [{ name: 'Recent Author', birth_year: 1860, death_year: 1930 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 10,
        },
      ],
    });

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Book text...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());

    // 1. Recover from favoriteBooks
    await act(async () => {
      await result.current.downloadBook({
        id: 555,
        title: 'Favorite Title',
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
        formats: {},
      } as any);
    });
    expect(saveOfflineBook).toHaveBeenCalledWith(
      555,
      'Favorite Title',
      'Book text...',
      [{ name: 'Favorite Author', birth_year: 1850, death_year: 1920 }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    // 2. Recover from recentBooks
    await act(async () => {
      await result.current.downloadBook({
        id: 777,
        title: 'Recent Title',
        authors: [],
        formats: {},
      } as any);
    });
    expect(saveOfflineBook).toHaveBeenCalledWith(
      777,
      'Recent Title',
      'Book text...',
      [{ name: 'Recent Author', birth_year: 1860, death_year: 1930 }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    // 3. Fallback to FEATURED_HERO_BOOKS when no shelf match
    await act(async () => {
      await result.current.downloadBook({
        id: 11,
        title: "Alice's Adventures in Wonderland",
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
        formats: {},
      } as any);
    });
    expect(saveOfflineBook).toHaveBeenCalledWith(
      11,
      "Alice's Adventures in Wonderland",
      'Book text...',
      [{ name: 'Carroll, Lewis, 1832-1898', birth_year: 1832, death_year: 1898 }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    // 4. Fallback to Anonymous when not in FEATURED_HERO_BOOKS
    await act(async () => {
      await result.current.downloadBook({
        id: 999999,
        title: 'Non Hero Book',
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
        formats: {},
      } as any);
    });
    expect(saveOfflineBook).toHaveBeenCalledWith(
      999999,
      'Non Hero Book',
      'Book text...',
      [{ name: 'Anonymous', birth_year: null, death_year: null }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    fetchSpy.mockRestore();
  });

  it('handles canonical Book object conversion and empty text failure', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    const fetchSpy = vi.spyOn(global, 'fetch');
    // First call: empty text
    fetchSpy.mockResolvedValueOnce(new Response('   ', { status: 200 }));

    const { result } = renderHook(() => useOfflineBooks());

    let emptySuccess = true;
    await act(async () => {
      emptySuccess = await result.current.downloadBook({
        id: 888,
        title: 'Empty Book',
        authors: ['Empty Author'],
      } as any);
    });
    expect(emptySuccess).toBe(false);

    // Second call: canonical Book model with urls
    fetchSpy.mockResolvedValueOnce(new Response('Canonical text...', { status: 200 }));
    let canonicalSuccess = false;
    await act(async () => {
      canonicalSuccess = await result.current.downloadBook({
        id: 999,
        title: 'Canonical Book',
        authors: ['Canonical Author, 1800-1850'],
        coverUrl: 'https://example.com/cover.jpg',
        epubUrl: 'https://example.com/book.epub',
        htmlUrl: 'https://example.com/book.html',
        txtUrl: 'https://example.com/book.txt',
        downloadCount: 42,
        copyright: true,
        languages: ['fr'],
        translators: [{ name: 'Translator Person', birth_year: 1840, death_year: 1900 }],
        subjects: ['Classics'],
      } as any);
    });
    expect(canonicalSuccess).toBe(true);
    expect(saveOfflineBook).toHaveBeenCalled();
    expect(useBookshelfStore.getState().isBookSaved(999)).toBe(true);

    fetchSpy.mockRestore();
  });

  it('handles removeAll with empty array and handles custom events', async () => {
    const { removeOfflineBook, getStorageQuota } = await import('@/lib/offline-storage');
    const { result } = renderHook(() => useOfflineBooks());

    // removeAll([]) should early return
    await act(async () => {
      await result.current.removeAll([]);
    });
    expect(removeOfflineBook).not.toHaveBeenCalled();

    // handleDownloadingEvent
    act(() => {
      window.dispatchEvent(
        new CustomEvent('bookarium:offline-downloading', { detail: { bookId: 123 } })
      );
    });
    expect(result.current.downloadingBookId).toBe(123);

    // refreshStorageQuota and refreshOfflineIds
    await act(async () => {
      await result.current.refreshStorageQuota();
      await result.current.refreshOfflineIds();
    });
    expect(getStorageQuota).toHaveBeenCalled();
  });

  it('synchronizes offlineBookIds across multiple mounted hook instances via window event broadcast', async () => {
    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([11]);

    const instanceA = renderHook(() => useOfflineBooks());
    const instanceB = renderHook(() => useOfflineBooks());

    await waitFor(() => {
      expect(instanceA.result.current.isBookOffline(11)).toBe(true);
      expect(instanceB.result.current.isBookOffline(11)).toBe(true);
    });

    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    await act(async () => {
      await instanceA.result.current.removeBook(11);
    });

    await waitFor(() => {
      expect(instanceA.result.current.isBookOffline(11)).toBe(false);
      expect(instanceB.result.current.isBookOffline(11)).toBe(false);
    });
  });

  it('handles getOfflineBookIds rejection on mount', async () => {
    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockRejectedValueOnce(new Error('IndexedDB blocked'));
    const { result } = renderHook(() => useOfflineBooks());
    await waitFor(() => {
      expect(getOfflineBookIds).toHaveBeenCalled();
    });
    expect(result.current.offlineBookIds).toEqual([]);
  });

  it('handles getAllOfflineBookMetas and getStorageQuota rejection on mount and offline-updated event', async () => {
    const { getAllOfflineBookMetas, getStorageQuota, getOfflineBookIds } = await import(
      '@/lib/offline-storage'
    );
    vi.mocked(getAllOfflineBookMetas).mockRejectedValueOnce(new Error('Meta read error'));
    vi.mocked(getStorageQuota).mockRejectedValueOnce(new Error('Quota read error'));

    const { result } = renderHook(() => useOfflineBooks());

    await waitFor(() => {
      expect(getAllOfflineBookMetas).toHaveBeenCalled();
      expect(getStorageQuota).toHaveBeenCalled();
    });

    // Fire offline-updated with rejected promises to cover event catch handlers
    vi.mocked(getOfflineBookIds).mockRejectedValueOnce(new Error('Update IDs error'));
    vi.mocked(getAllOfflineBookMetas).mockRejectedValueOnce(new Error('Update metas error'));
    vi.mocked(getStorageQuota).mockRejectedValueOnce(new Error('Update quota error'));

    act(() => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
    });

    // Also test refresh methods with rejections to cover catch blocks
    vi.mocked(getStorageQuota).mockRejectedValueOnce(new Error('Refresh quota error'));
    await act(async () => {
      await result.current.refreshStorageQuota();
    });

    vi.mocked(getAllOfflineBookMetas).mockRejectedValueOnce(new Error('Refresh metas error'));
    await act(async () => {
      await result.current.refreshOfflineIds();
    });
  });

  it('updates storage quota state across quota change transitions', async () => {
    const { getStorageQuota } = await import('@/lib/offline-storage');
    const { result } = renderHook(() => useOfflineBooks());

    // Transition 1: usageBytes changed
    vi.mocked(getStorageQuota).mockResolvedValueOnce({
      usageBytes: 2048,
      quotaBytes: 10240,
      percentUsed: 20,
      isNearQuota: false,
      isPersisted: false,
    });
    await act(async () => {
      await result.current.refreshStorageQuota();
    });
    expect(result.current.storageQuota?.usageBytes).toBe(2048);

    // Transition 2: quotaBytes changed
    vi.mocked(getStorageQuota).mockResolvedValueOnce({
      usageBytes: 2048,
      quotaBytes: 20480,
      percentUsed: 10,
      isNearQuota: false,
      isPersisted: true,
    });
    await act(async () => {
      await result.current.refreshStorageQuota();
    });
    expect(result.current.storageQuota?.quotaBytes).toBe(20480);

    // Transition 3: quota is null
    vi.mocked(getStorageQuota).mockResolvedValueOnce(null as any);
    await act(async () => {
      await result.current.refreshStorageQuota();
    });
    expect(result.current.storageQuota).toBeNull();

    // Transition 4: quota unchanged (same null)
    vi.mocked(getStorageQuota).mockResolvedValueOnce(null as any);
    await act(async () => {
      await result.current.refreshStorageQuota();
    });
    expect(result.current.storageQuota).toBeNull();
  });

  it('handles edge cases in normalizeOfflineAuthors and downloading events', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    useBookshelfStore.setState({
      savedBooks: [
        {
          id: 601,
          title: 'Placeholder Shelf Book',
          authors: [{ name: 'Unknown', birth_year: null, death_year: null }],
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
      favoriteBooks: [],
      recentBooks: [],
    });

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('.cover.') || url.includes('.jpg') || url.includes('.jpeg')) {
        return Promise.resolve(
          new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Book text...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());

    // 1. authorDetails is empty array -> falls back to authors
    await act(async () => {
      await result.current.downloadBook({
        id: 601,
        title: 'Placeholder Shelf Book',
        authorDetails: [],
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
        formats: {},
      } as any);
    });
    expect(saveOfflineBook).toHaveBeenCalledWith(
      601,
      'Placeholder Shelf Book',
      'Book text...',
      [{ name: 'Anonymous', birth_year: null, death_year: null }],
      expect.any(Blob),
      expect.objectContaining({ contentFormat: 'txt' })
    );

    // 2. CustomEvent without detail.bookId
    act(() => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-downloading', { detail: {} }));
    });
    expect(result.current.downloadingBookId).toBeNull();

    // 3. CustomEvent without detail
    act(() => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-downloading'));
    });
    expect(result.current.downloadingBookId).toBeNull();

    // 4. Author-change reactivity in updateOfflineBooksState for same book ID
    const { getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    vi.mocked(getAllOfflineBookMetas).mockResolvedValueOnce([
      {
        id: 11,
        title: "Alice's Adventures in Wonderland",
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 0,
      },
    ]);
    await act(async () => {
      await result.current.refreshOfflineIds();
    });
    expect(result.current.offlineBooks[0].authors[0].name).toBe('Anonymous');

    vi.mocked(getAllOfflineBookMetas).mockResolvedValueOnce([
      {
        id: 11,
        title: "Alice's Adventures in Wonderland",
        authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 0,
      },
    ]);
    await act(async () => {
      await result.current.refreshOfflineIds();
    });
    expect(result.current.offlineBooks[0].authors[0].name).toBe('Carroll, Lewis');

    fetchSpy.mockRestore();
  });

  it('commits offlineBookIds, offlineBooks, and isLoaded atomically when getAllOfflineBookMetas resolves slower than getOfflineBookIds', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    let resolveMetas!: (books: typeof mockBooks) => void;
    const deferredMetas = new Promise<typeof mockBooks>((resolve) => {
      resolveMetas = resolve;
    });

    vi.mocked(getOfflineBookIds).mockResolvedValueOnce([11, 84]);
    vi.mocked(getAllOfflineBookMetas).mockReturnValueOnce(deferredMetas);

    const observedStates: Array<{ idsLen: number; booksLen: number; isLoaded: boolean }> = [];
    const { result } = renderHook(() => {
      const hook = useOfflineBooks();
      observedStates.push({
        idsLen: hook.offlineBookIds.length,
        booksLen: hook.offlineBooks.length,
        isLoaded: hook.isLoaded,
      });
      return hook;
    });

    // Allow fast getOfflineBookIds() microtask to settle while metas are still pending
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Must not expose ids=[11,84] with books=[] before metadata arrives
    expect(result.current.offlineBookIds).toEqual([]);
    expect(result.current.offlineBooks).toEqual([]);
    expect(result.current.isLoaded).toBe(false);

    await act(async () => {
      resolveMetas([mockBooks[0], { ...mockBooks[0], id: 84, title: 'Frankenstein' }]);
      await deferredMetas;
    });

    expect(result.current.offlineBookIds).toEqual([11, 84]);
    expect(result.current.offlineBooks).toHaveLength(2);
    expect(result.current.isLoaded).toBe(true);
    expect(observedStates.some((s) => s.idsLen === 2 && s.booksLen === 0)).toBe(false);
  });

  it('discards stale slower storage reads when a newer offline-updated event completes first', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    let resolveMountMetas!: (books: typeof mockBooks) => void;
    const staleMountMetas = new Promise<typeof mockBooks>((resolve) => {
      resolveMountMetas = resolve;
    });

    vi.mocked(getOfflineBookIds).mockResolvedValueOnce([11]);
    vi.mocked(getAllOfflineBookMetas).mockReturnValueOnce(staleMountMetas);

    const { result, unmount: unmountStale } = renderHook(() => useOfflineBooks());

    await act(async () => {
      await Promise.resolve();
    });

    // Trigger a newer refresh that settles immediately with [11, 84]
    vi.mocked(getOfflineBookIds).mockResolvedValueOnce([11, 84]);
    vi.mocked(getAllOfflineBookMetas).mockResolvedValueOnce([
      mockBooks[0],
      { ...mockBooks[0], id: 84, title: 'Frankenstein' },
    ]);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.offlineBookIds).toEqual([11, 84]);
      expect(result.current.offlineBooks).toHaveLength(2);
    });

    // Now settle the older initial read with stale [11]; it must be ignored
    await act(async () => {
      resolveMountMetas([mockBooks[0]]);
      await staleMountMetas;
    });

    expect(result.current.offlineBookIds).toEqual([11, 84]);
    expect(result.current.offlineBooks).toHaveLength(2);

    // Subsequent offline-updated with [] clears offlineBooks cleanly
    vi.mocked(getOfflineBookIds).mockResolvedValueOnce([]);
    vi.mocked(getAllOfflineBookMetas).mockResolvedValueOnce([]);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
    });

    await waitFor(() => {
      expect(result.current.offlineBookIds).toEqual([]);
      expect(result.current.offlineBooks).toEqual([]);
    });

    // activeBookshelfId === '__downloaded__' marks isLoaded=true even when offlineBookIds is []
    unmountStale();
    resetOfflineBooksCache();
    useBookshelfStore.setState({ activeBookshelfId: '__downloaded__' });
    vi.mocked(getOfflineBookIds).mockResolvedValueOnce([]);
    vi.mocked(getAllOfflineBookMetas).mockResolvedValueOnce([]);
    const downloadedHook = renderHook(() => useOfflineBooks());
    await waitFor(() => {
      expect(downloadedHook.result.current.isLoaded).toBe(true);
    });
    downloadedHook.unmount();
    useBookshelfStore.setState({ activeBookshelfId: null });

    // refreshOfflineIds after unmount ignores late resolution cleanly
    resetOfflineBooksCache();
    vi.mocked(getOfflineBookIds).mockClear();
    const { result: lateResult, unmount: unmountLate } = renderHook(() => useOfflineBooks());
    await waitFor(() => {
      expect(getOfflineBookIds).toHaveBeenCalled();
    });
    let resolveLateRefresh!: (ids: number[]) => void;
    vi.mocked(getOfflineBookIds).mockReturnValueOnce(
      new Promise<number[]>((resolve) => {
        resolveLateRefresh = resolve;
      })
    );
    const refreshPromise = lateResult.current.refreshOfflineIds();
    unmountLate();
    resolveLateRefresh([99]);
    await refreshPromise;
  });

  it('hydrates newly mounted useOfflineBooks instances synchronously from the warm snapshot cache on Frame 1', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([11]);
    vi.mocked(getAllOfflineBookMetas).mockResolvedValue([mockBooks[0]]);
    const { result: firstHook } = renderHook(() => useOfflineBooks());
    await waitFor(() => {
      expect(firstHook.current.offlineBookIds).toEqual([11]);
      expect(firstHook.current.isLoaded).toBe(true);
    });

    // Second instance mounted across a view switch sees warm state immediately before async IndexedDB resolves
    const { result: secondHook } = renderHook(() => useOfflineBooks());
    expect(secondHook.current.isLoaded).toBe(true);
    expect(secondHook.current.offlineBookIds).toEqual([11]);
    expect(secondHook.current.isBookOffline(11)).toBe(true);
    expect(secondHook.current.offlineBooks).toHaveLength(1);
  });

  it('saves epub archives offline as archiveBlob and fail-closes when content_format is none', async () => {
    const { saveOfflineBook } = await import('@/lib/offline-storage');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200 }));

    const { result } = renderHook(() => useOfflineBooks());
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    let epubOk = false;
    await act(async () => {
      epubOk = await result.current.downloadBook({
        ...mockBooks[0],
        content_format: 'epub' as const,
      });
    });
    expect(epubOk).toBe(true);
    expect(saveOfflineBook).toHaveBeenCalledWith(
      mockBooks[0].id,
      mockBooks[0].title,
      '',
      mockBooks[0].authors,
      expect.any(Blob),
      expect.objectContaining({
        contentFormat: 'epub',
        archiveBlob: expect.any(Blob),
      })
    );

    fetchSpy.mockClear();
    let noneOk = true;
    await act(async () => {
      noneOk = await result.current.downloadBook({
        ...mockBooks[0],
        content_format: 'none' as const,
      });
    });
    expect(noneOk).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('preloads reader drawers on downloadBook, uses O(1) isBookOffline Set lookup, and keeps clearOfflineError stable across rerenders', async () => {
    const readerModule = await import('@/components/reader/BookReaderClient');
    const storageModule = await import('@/lib/offline-storage');
    vi.mocked(readerModule.preloadReaderDrawers).mockClear();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('Full plain text body.', { status: 200 }));

    try {
      const { result, rerender } = renderHook(() => useOfflineBooks());
      await waitFor(() => expect(result.current.isLoaded).toBe(true));

      vi.mocked(storageModule.getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);
      vi.mocked(storageModule.getAllOfflineBookMetas).mockResolvedValue([mockBooks[0]]);

      const clearBefore = result.current.clearOfflineError;
      let ok = false;
      await act(async () => {
        ok = await result.current.downloadBook({
          ...mockBooks[0],
          content_format: 'txt' as const,
        });
      });

      expect(ok).toBe(true);
      expect(readerModule.preloadReaderDrawers).toHaveBeenCalledTimes(1);
      expect(result.current.isBookOffline(mockBooks[0].id)).toBe(true);
      expect(result.current.isBookOffline(999999)).toBe(false);

      rerender();
      expect(result.current.clearOfflineError).toBe(clearBefore);
    } finally {
      vi.mocked(storageModule.getOfflineBookIds).mockResolvedValue([]);
      vi.mocked(storageModule.getAllOfflineBookMetas).mockResolvedValue([]);
      fetchSpy.mockRestore();
    }
  });

  it('retains window listeners across partial unmounts and resetOfflineBooksCache, detaching only on 0 subscribers', async () => {
    const storageModule = await import('@/lib/offline-storage');
    const removeListenerSpy = vi.spyOn(window, 'removeEventListener');
    vi.mocked(storageModule.getOfflineBookIds).mockResolvedValue([11]);
    vi.mocked(storageModule.getAllOfflineBookMetas).mockResolvedValue([mockBooks[0]]);

    const { result: primary, unmount: unmountPrimary } = renderHook(() => useOfflineBooks());
    const { unmount: unmountSecondary } = renderHook(() => useOfflineBooks());
    await waitFor(() => expect(primary.current.isLoaded).toBe(true));

    // Unmounting secondary subscriber leaves primary active without detaching window listener
    unmountSecondary();
    const offlineRemoveCallsAfterPartial = removeListenerSpy.mock.calls.filter(
      ([ev]) => ev === 'bookarium:offline-updated'
    );
    expect(offlineRemoveCallsAfterPartial).toHaveLength(0);

    // Calling resetOfflineBooksCache while primary remains mounted preserves listener delivery
    act(() => {
      resetOfflineBooksCache();
    });

    vi.mocked(storageModule.getOfflineBookIds).mockResolvedValue([11, 2701]);
    vi.mocked(storageModule.getAllOfflineBookMetas).mockResolvedValue([
      mockBooks[0],
      { ...mockBooks[0], id: 2701, title: 'Moby-Dick' },
    ]);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
    });

    await waitFor(() => {
      expect(primary.current.offlineBookIds).toEqual([11, 2701]);
    });

    // Unmounting last subscriber cleanly detaches window listener
    unmountPrimary();
    const offlineRemoveCallsAfterFull = removeListenerSpy.mock.calls.filter(
      ([ev]) => ev === 'bookarium:offline-updated'
    );
    expect(offlineRemoveCallsAfterFull.length).toBeGreaterThanOrEqual(1);
    removeListenerSpy.mockRestore();
  });

  it('drops invalid SVG cover payloads and persists optional translators when downloading offline', async () => {
    const { saveOfflineBook, getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(saveOfflineBook).mockClear();
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url.includes('type=cover') || url.includes('/covers/')) {
        return Promise.resolve(
          new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script></svg>', {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          })
        );
      }
      return Promise.resolve(new Response('Translated offline text...', { status: 200 }));
    });

    const { result } = renderHook(() => useOfflineBooks());
    await act(async () => {
      await result.current.downloadBook({
        ...mockBooks[0],
        id: 2600,
        title: 'War and Peace',
        translators: [{ name: 'Maude, Aylmer', birth_year: 1858, death_year: 1938 }],
      });
    });

    expect(saveOfflineBook).toHaveBeenCalledWith(
      2600,
      'War and Peace',
      'Translated offline text...',
      expect.any(Array),
      undefined,
      expect.objectContaining({
        contentFormat: 'txt',
        translators: [{ name: 'Maude, Aylmer', birth_year: 1858, death_year: 1938 }],
      })
    );
    fetchSpy.mockRestore();
  });

  it('tracks exact offlineBooksBytes, refreshes isPersisted via requestPersistentStorage, and triggers persistence on download', async () => {
    const {
      getAllOfflineBookMetasAndUsage,
      requestPersistentOfflineStorage,
      getOfflineBookIds,
    } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([11]);
    vi.mocked(getAllOfflineBookMetasAndUsage).mockResolvedValue({
      books: [mockBooks[0]],
      usageBytes: 5 * 1024 * 1024,
    });

    const { result } = renderHook(() => useOfflineBooks());
    await waitFor(() => {
      expect(result.current.offlineBooksBytes).toBe(5 * 1024 * 1024);
      expect(result.current.storageQuota?.isPersisted).toBe(false);
    });

    const granted = await act(async () => await result.current.requestPersistentStorage());
    expect(granted).toBe(true);
    expect(requestPersistentOfflineStorage).toHaveBeenCalled();
    await waitFor(() => {
      expect(result.current.storageQuota?.isPersisted).toBe(true);
    });
  });

  it('conditionally warms one /read/<id> shell once per session only when online with existing offline books', async () => {
    const { getOfflineBookIds, getAllOfflineBookMetas, getAllOfflineBookMetasAndUsage } =
      await import('@/lib/offline-storage');

    const postMessageMock = vi.fn();
    const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    const originalServiceWorkerDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'serviceWorker'
    );

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: { postMessage: postMessageMock } },
    });

    try {
      // 1. Empty offline library: sends zero Service Worker warmup requests
      vi.mocked(getOfflineBookIds).mockResolvedValue([]);
      vi.mocked(getAllOfflineBookMetas).mockResolvedValue([]);
      vi.mocked(getAllOfflineBookMetasAndUsage).mockResolvedValue({ books: [], usageBytes: 0 });
      const { result: emptyResult, unmount: unmountEmpty } = renderHook(() => useOfflineBooks());
      await waitFor(() => expect(emptyResult.current.offlineBookIds).toEqual([]));
      await waitFor(() => expect(getAllOfflineBookMetasAndUsage).toHaveBeenCalled());
      expect(postMessageMock).not.toHaveBeenCalled();
      unmountEmpty();

      // 2. Existing offline books while browser is offline: sends zero warmup requests
      resetOfflineBooksCache();
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      const twoBooks = [
        mockBooks[0],
        { ...mockBooks[0], id: 84, title: 'Frankenstein' },
      ];
      vi.mocked(getOfflineBookIds).mockResolvedValue([1342, 84]);
      vi.mocked(getAllOfflineBookMetas).mockResolvedValue(twoBooks);
      vi.mocked(getAllOfflineBookMetasAndUsage).mockResolvedValue({
        books: twoBooks,
        usageBytes: 4096,
      });
      const { result: offlineResult, unmount: unmountOffline } = renderHook(() =>
        useOfflineBooks()
      );
      await waitFor(() => expect(offlineResult.current.offlineBookIds).toEqual([1342, 84]));
      expect(postMessageMock).not.toHaveBeenCalled();
      unmountOffline();

      // 3. Existing offline books while online: warms /read/1342 once and skips duplicate refresh messages
      resetOfflineBooksCache();
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      const { result } = renderHook(() => useOfflineBooks());
      await waitFor(() => expect(result.current.offlineBookIds).toEqual([1342, 84]));
      expect(postMessageMock).toHaveBeenCalledTimes(1);
      expect(postMessageMock).toHaveBeenCalledWith({
        type: 'CACHE_URLS',
        urls: ['/read/1342'],
      });

      await act(async () => {
        window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
      });
      await waitFor(() => expect(result.current.offlineBookIds).toEqual([1342, 84]));
      expect(postMessageMock).toHaveBeenCalledTimes(1);

      // Resetting reader shell warmup allows re-warming after sign-out without clearing offline books
      resetReaderShellWarmup();
      await act(async () => {
        window.dispatchEvent(new CustomEvent('bookarium:offline-updated'));
      });
      await waitFor(() => expect(postMessageMock).toHaveBeenCalledTimes(2));
    } finally {
      if (originalOnLineDescriptor) {
        Object.defineProperty(navigator, 'onLine', originalOnLineDescriptor);
      } else {
        delete (navigator as { onLine?: unknown }).onLine;
      }
      if (originalServiceWorkerDescriptor) {
        Object.defineProperty(navigator, 'serviceWorker', originalServiceWorkerDescriptor);
      } else {
        delete (navigator as { serviceWorker?: unknown }).serviceWorker;
      }
      resetOfflineBooksCache();
    }
  });

  it('reuses canonical 4-tuple book-content cache on downloadBook and rejects corrupted binary payloads', async () => {
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { saveOfflineBook } = await import('@/lib/offline-storage');
    const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
    const { buildBookContentQueryKey } = await import('@/lib/book-metadata');
    const React = await import('react');

    useJurisdictionStore.setState({ country: 'DE', overrideCountry: null });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);

    const bookKey = buildBookContentQueryKey(1342, 'DE');
    queryClient.setQueryData(bookKey, 'Cached German PD prose.');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      })
    );

    const { result, unmount } = renderHook(() => useOfflineBooks(), { wrapper });
    const cachedOk = await result.current.downloadBook({ ...mockBooks[0], id: 1342 });
    expect(cachedOk).toBe(true);
    expect(saveOfflineBook).toHaveBeenCalledWith(
      1342,
      mockBooks[0].title,
      'Cached German PD prose.',
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ contentFormat: 'txt' })
    );
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/api/books/content'))
    ).toBe(false);

    // Uncached corrupted binary upstream response must be rejected and NOT stored in React Query
    const badBookKey = buildBookContentQueryKey(84, 'DE');
    const corruptedPayload = '\x1f\uFFFD\x08\x00' + '\uFFFD'.repeat(40);
    fetchSpy.mockImplementationOnce(
      async () => new Response(corruptedPayload, { status: 200, headers: { 'Content-Type': 'text/plain' } })
    );
    let badOk = true;
    await act(async () => {
      badOk = await result.current.downloadBook({ ...mockBooks[0], id: 84, title: 'Corrupted Book' });
    });
    expect(badOk).toBe(false);
    expect(result.current.offlineError).toContain('corrupted binary book content');
    expect(queryClient.getQueryData(badBookKey)).toBeUndefined();
    expect(queryClient.getQueryData(['book-content', undefined, 84])).toBeUndefined();

    unmount();
    useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
    resetOfflineBooksCache();
  });

  it('skips redundant storage rescans when mounting additional subscribers after load and reuses cached cover blobs', async () => {
    const { getOfflineBookIds, getOfflineBookCover, saveOfflineBook } = await import('@/lib/offline-storage');
    resetOfflineBooksCache();
    vi.mocked(getOfflineBookIds).mockClear();

    const first = renderHook(() => useOfflineBooks());
    await waitFor(() => expect(first.result.current.isLoaded).toBe(true));
    const initialCalls = vi.mocked(getOfflineBookIds).mock.calls.length;

    const second = renderHook(() => useOfflineBooks());
    await waitFor(() => expect(second.result.current.isLoaded).toBe(true));
    expect(vi.mocked(getOfflineBookIds).mock.calls.length).toBe(initialCalls);

    const cachedCoverBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });
    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(cachedCoverBlob);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Classic prose text.', { status: 200, headers: { 'Content-Type': 'text/plain' } })
    );

    await act(async () => {
      await first.result.current.downloadBook({ ...mockBooks[0], id: 2701, title: 'Moby Dick' });
    });
    expect(getOfflineBookCover).toHaveBeenCalledWith(2701);
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/covers/2701'))).toBe(false);
    expect(saveOfflineBook).toHaveBeenCalledWith(
      2701,
      'Moby Dick',
      'Classic prose text.',
      expect.anything(),
      cachedCoverBlob,
      expect.anything()
    );

    second.unmount();
    first.unmount();
    resetOfflineBooksCache();
  });

  it('schedules idle cover backfill via requestIdleCallback and setTimeout fallback and cancels cleanly on unmount', async () => {
    const { getAllOfflineBooks, fetchAndPatchOfflineCover } = await import('@/lib/offline-storage');
    const originalRic = window.requestIdleCallback;
    const originalCic = window.cancelIdleCallback;
    const originalOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');

    try {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

      // 1. requestIdleCallback path executes backfill for missing covers only
      let capturedIdleCb: IdleRequestCallback | null = null;
      const cancelIdleSpy = vi.fn();
      window.requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
        capturedIdleCb = cb;
        return 77;
      }) as unknown as typeof window.requestIdleCallback;
      window.cancelIdleCallback = cancelIdleSpy as unknown as typeof window.cancelIdleCallback;

      vi.mocked(getAllOfflineBooks).mockResolvedValueOnce([
        { bookId: 11, coverBlob: undefined } as never,
        { bookId: 84, coverBlob: new Blob(['ok']) } as never,
      ]);

      resetOfflineBooksCache();
      const ricHook = renderHook(() => useOfflineBooks());
      expect(window.requestIdleCallback).toHaveBeenCalledTimes(1);
      expect(capturedIdleCb).not.toBeNull();
      await act(async () => {
        capturedIdleCb?.({ didTimeout: false, timeRemaining: () => 50 });
        await Promise.resolve();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(fetchAndPatchOfflineCover).toHaveBeenCalledWith(11);
      });
      expect(fetchAndPatchOfflineCover).not.toHaveBeenCalledWith(84);
      ricHook.unmount();

      // 2. Unmounting before idle callback fires calls cancelIdleCallback
      vi.mocked(fetchAndPatchOfflineCover).mockClear();
      capturedIdleCb = null;
      resetOfflineBooksCache();
      const cancelledHook = renderHook(() => useOfflineBooks());
      cancelledHook.unmount();
      expect(cancelIdleSpy).toHaveBeenCalledWith(77);

      // 3. setTimeout fallback path when requestIdleCallback is unavailable
      vi.useFakeTimers();
      delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
      delete (window as { cancelIdleCallback?: unknown }).cancelIdleCallback;
      vi.mocked(getAllOfflineBooks).mockResolvedValueOnce([
        { bookId: 1342, coverBlob: undefined } as never,
      ]);
      resetOfflineBooksCache();
      const timerHook = renderHook(() => useOfflineBooks());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600);
      });
      expect(fetchAndPatchOfflineCover).toHaveBeenCalledWith(1342);
      timerHook.unmount();
    } finally {
      vi.useRealTimers();
      window.requestIdleCallback = originalRic;
      window.cancelIdleCallback = originalCic;
      if (originalOnLine) {
        Object.defineProperty(navigator, 'onLine', originalOnLine);
      } else {
        delete (navigator as { onLine?: unknown }).onLine;
      }
      resetOfflineBooksCache();
    }
  });

  it('hits exact 0-hit guards for clearOfflineError, epub archive 404/empty failures, and unmounted backfill abort', async () => {
    const { getAllOfflineBooks, fetchAndPatchOfflineCover } = await import('@/lib/offline-storage');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Not found', { status: 404 }))
      .mockResolvedValueOnce(new Response(new Uint8Array(0), { status: 200 }));

    try {
      resetOfflineBooksCache();
      const { result, unmount } = renderHook(() => useOfflineBooks());

      // L665: EPUB archive 404 sets offlineError
      let ok = true;
      await act(async () => {
        ok = await result.current.downloadBook({ ...mockBooks[0], id: 5001, content_format: 'epub' as const });
      });
      expect(ok).toBe(false);
      expect(result.current.offlineError).toBeTruthy();

      // L584: clearOfflineError clears error state
      act(() => {
        result.current.clearOfflineError();
      });
      expect(result.current.offlineError).toBeNull();

      // L667: Empty EPUB archive triggers failure
      await act(async () => {
        ok = await result.current.downloadBook({ ...mockBooks[0], id: 5002, content_format: 'epub' as const });
      });
      expect(ok).toBe(false);

      // L521, L526: backfill resolving after unmount skips patching
      unmount();
      let resolveBooks!: (books: unknown[]) => void;
      vi.mocked(getAllOfflineBooks).mockReturnValueOnce(
        new Promise((r) => {
          resolveBooks = r;
        }) as never
      );
      vi.mocked(fetchAndPatchOfflineCover).mockClear();
      const origRic = window.requestIdleCallback;
      const idleSlot: { cb: IdleRequestCallback | null } = { cb: null };
      window.requestIdleCallback = vi.fn((cb: IdleRequestCallback) => {
        idleSlot.cb = cb;
        return 88;
      }) as unknown as typeof window.requestIdleCallback;
      resetOfflineBooksCache();
      const h2 = renderHook(() => useOfflineBooks());
      idleSlot.cb?.({ didTimeout: false, timeRemaining: () => 50 });
      h2.unmount();
      resolveBooks([{ bookId: 999, coverBlob: undefined }]);
      await Promise.resolve();
      await Promise.resolve();
      expect(fetchAndPatchOfflineCover).not.toHaveBeenCalled();
      window.requestIdleCallback = origRic;
    } finally {
      fetchSpy.mockRestore();
      resetOfflineBooksCache();
    }
  });
});
