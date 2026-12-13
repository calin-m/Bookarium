import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useOfflineCoverImage, resolveBookCoverUrl } from './useOfflineCoverImage';
import {
  getOfflineBookCover,
  getMemoryCachedCoverUrl,
  getOrCreateMemoryCoverUrl,
  warmCoverCache,
} from '@/lib/offline-storage';

vi.mock('@/lib/offline-storage', () => ({
  getOfflineBookCover: vi.fn().mockResolvedValue(null),
  getMemoryCachedCoverUrl: vi.fn(() => null),
  getOrCreateMemoryCoverUrl: vi.fn(() => null),
  warmCoverCache: vi.fn(),
}));

describe('resolveBookCoverUrl', () => {
  it('routes empty, null, Gutenberg, and mirror cover URLs through same-origin /api/books/content without external hotlinking', () => {
    expect(resolveBookCoverUrl(1342, '')).toBe('/api/books/content?id=1342&type=cover');
    expect(resolveBookCoverUrl(1342, null)).toBe('/api/books/content?id=1342&type=cover');
    expect(resolveBookCoverUrl(1342, undefined)).toBe('/api/books/content?id=1342&type=cover');
    expect(resolveBookCoverUrl(0, null)).toBeNull();
    expect(resolveBookCoverUrl(-5, '')).toBeNull();
    expect(resolveBookCoverUrl(1342, 'blob:local-cover')).toBe('blob:local-cover');
    expect(resolveBookCoverUrl(1342, '/local/cover.jpg')).toBe('/local/cover.jpg');
    expect(resolveBookCoverUrl(1342, 'https://example.com/custom-cover.jpg')).toBe(
      'https://example.com/custom-cover.jpg'
    );

    const gutenbergHosts = [
      'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg?v=1',
      'https://gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
      'https://aleph.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
      'https://gutenberg.pglaf.org/cache/epub/1342/pg1342.cover.medium.jpg',
      'https://gutenberg.readingroo.ms/cache/epub/1342/pg1342.cover.medium.jpg',
    ];
    for (const hostUrl of gutenbergHosts) {
      expect(resolveBookCoverUrl(1342, hostUrl)).toBe('/api/books/content?id=1342&type=cover');
    }

    expect(
      resolveBookCoverUrl(0, 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg')
    ).toBeNull();
  });
});

describe('useOfflineCoverImage', () => {
  const originalIndexedDb = (globalThis as { indexedDB?: unknown }).indexedDB;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOfflineBookCover).mockResolvedValue(null);
    vi.mocked(getMemoryCachedCoverUrl).mockReturnValue(null);
    vi.mocked(getOrCreateMemoryCoverUrl).mockReturnValue(null);
  });

  afterEach(() => {
    if (originalIndexedDb === undefined) {
      delete (globalThis as { indexedDB?: unknown }).indexedDB;
    } else {
      (globalThis as { indexedDB?: unknown }).indexedDB = originalIndexedDb;
    }
  });

  it('resolves default R2 cover URL for omitted coverUrl and sets imageError on load error', async () => {
    const { result: invalidResult } = renderHook(() => useOfflineCoverImage(0, false));
    expect(invalidResult.current.activeCoverUrl).toBeNull();

    const { result } = renderHook(() => useOfflineCoverImage(1342, false));

    expect(result.current.imageError).toBe(false);
    expect(result.current.offlineCoverUrl).toBeNull();
    expect(result.current.activeCoverUrl).toBe('/api/books/content?id=1342&type=cover');

    await act(async () => {
      await result.current.handleImageError();
    });

    expect(result.current.imageError).toBe(true);
    expect(getOfflineBookCover).not.toHaveBeenCalled();
  });

  it('resolves same-origin R2 cover route, transitions cleanly to imageError on failure, and resets on prop change', async () => {
    const { result, rerender } = renderHook(
      ({ id, offline, cover }) => useOfflineCoverImage(id, offline, cover),
      {
        initialProps: {
          id: 1342,
          offline: false,
          cover: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
        },
      }
    );

    expect(result.current.activeCoverUrl).toBe('/api/books/content?id=1342&type=cover');
    expect(result.current.imageError).toBe(false);

    await act(async () => {
      await result.current.handleImageError();
    });
    expect(result.current.imageError).toBe(true);

    rerender({
      id: 84,
      offline: false,
      cover: 'https://www.gutenberg.org/cache/epub/84/pg84.cover.medium.jpg',
    });
    expect(result.current.imageError).toBe(false);
    expect(result.current.activeCoverUrl).toBe('/api/books/content?id=84&type=cover');
  });

  it('loads a blob URL from IndexedDB when offline cover blob is available and revokes it on unmount', async () => {
    const fakeBlob = new Blob(['cover-bytes'], { type: 'image/jpeg' });
    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(fakeBlob);
    const createObjectURLSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:offline-cover-1342');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    const { result, unmount } = renderHook(() => useOfflineCoverImage(1342, true));

    await act(async () => {
      await result.current.handleImageError();
    });

    expect(getOfflineBookCover).toHaveBeenCalledWith(1342);
    expect(result.current.offlineCoverUrl).toBe('blob:offline-cover-1342');
    expect(result.current.activeCoverUrl).toBe('blob:offline-cover-1342');
    expect(result.current.imageError).toBe(false);

    unmount();
    expect(revokeObjectURLSpy).toHaveBeenCalledWith('blob:offline-cover-1342');

    createObjectURLSpy.mockRestore();
    revokeObjectURLSpy.mockRestore();
  });

  it('serves in-memory cached blob URL synchronously and avoids remote warming on blob URLs', () => {
    vi.mocked(getMemoryCachedCoverUrl).mockReturnValue('blob:sync-memory-cover');

    const { result } = renderHook(() =>
      useOfflineCoverImage(
        1342,
        false,
        'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg'
      )
    );

    expect(result.current.isCheckingLocalCache).toBe(false);
    expect(result.current.activeCoverUrl).toBe('blob:sync-memory-cover');

    act(() => {
      result.current.handleImageLoad();
    });
    expect(warmCoverCache).not.toHaveBeenCalled();
  });

  it('checks IndexedDB before serving same-origin cover route and warms cache on load miss', async () => {
    (globalThis as { indexedDB?: unknown }).indexedDB = {};

    const cachedBlob = new Blob(['cached-idb-jpeg'], { type: 'image/jpeg' });
    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(cachedBlob);
    vi.mocked(getOrCreateMemoryCoverUrl).mockReturnValueOnce('blob:idb-shared-1342');
    const revokeObjectURLSpy = vi
      .spyOn(URL, 'revokeObjectURL')
      .mockImplementation(() => {});

    const { result: hitResult, unmount: unmountHit } = renderHook(() =>
      useOfflineCoverImage(
        1342,
        false,
        'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg'
      )
    );

    expect(hitResult.current.isCheckingLocalCache).toBe(true);
    expect(hitResult.current.activeCoverUrl).toBeNull();

    await waitFor(() => {
      expect(hitResult.current.isCheckingLocalCache).toBe(false);
      expect(hitResult.current.activeCoverUrl).toBe('blob:idb-shared-1342');
    });

    unmountHit();
    expect(revokeObjectURLSpy).not.toHaveBeenCalled();

    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(null);
    const { result: missResult } = renderHook(() =>
      useOfflineCoverImage(
        84,
        false,
        'https://www.gutenberg.org/cache/epub/84/pg84.cover.medium.jpg'
      )
    );

    await waitFor(() => {
      expect(missResult.current.isCheckingLocalCache).toBe(false);
      expect(missResult.current.activeCoverUrl).toBe('/api/books/content?id=84&type=cover');
    });

    act(() => {
      missResult.current.handleImageLoad();
    });
    expect(warmCoverCache).toHaveBeenCalledWith(84);

    revokeObjectURLSpy.mockRestore();
  });

  it('self-heals errored blob cover URLs from IndexedDB and falls back to same-origin R2 only while online', async () => {
    const staleBlobUrl = 'blob:stale-evicted-cover';
    const freshBlob = new Blob(['jpg'], { type: 'image/jpeg' });
    const freshBlobUrl = 'blob:fresh-rehydrated-cover';

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue(freshBlobUrl);
    const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.mocked(getMemoryCachedCoverUrl).mockReturnValue(staleBlobUrl);
    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(freshBlob);

    try {
      const { result, unmount } = renderHook(() => useOfflineCoverImage(84, false, null));
      await waitFor(() => {
        expect(result.current.activeCoverUrl).toBe(staleBlobUrl);
      });

      // First blob error rehydrates from IndexedDB cleanly via URL.createObjectURL
      await act(async () => {
        await result.current.handleImageError();
      });
      await waitFor(() => {
        expect(result.current.activeCoverUrl).toBe(freshBlobUrl);
        expect(result.current.imageError).toBe(false);
      });

      // Second error falls back to same-origin R2 URL when online; subsequent remote failure marks imageError=true
      await act(async () => {
        await result.current.handleImageError();
      });
      expect(result.current.activeCoverUrl).toBe('/api/books/content?id=84&type=cover');
      expect(result.current.imageError).toBe(false);

      await act(async () => {
        await result.current.handleImageError();
      });
      expect(result.current.imageError).toBe(true);
      unmount();
    } finally {
      vi.mocked(getMemoryCachedCoverUrl).mockReturnValue(null);
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
    }
  });

  it('hydrates SSR markup without mismatch when indexedDB exists, avoids skeleton flicker, and upgrades to cached IDB cover post-hydration', async () => {
    (globalThis as { indexedDB?: unknown }).indexedDB = {};

    const cachedBlob = new Blob(['hydrated-idb-cover'], { type: 'image/jpeg' });
    vi.mocked(getOfflineBookCover).mockResolvedValueOnce(cachedBlob);
    vi.mocked(getOrCreateMemoryCoverUrl).mockReturnValueOnce('blob:hydrated-idb-79951');
    vi.mocked(getMemoryCachedCoverUrl).mockReturnValue('blob:sync-memory-ignored-on-ssr');

    function CoverProbe({ bookId }: { bookId: number }) {
      const { activeCoverUrl, isCheckingLocalCache, imageError } = useOfflineCoverImage(
        bookId,
        false,
        null
      );
      if (activeCoverUrl && !imageError) {
        return React.createElement(
          'div',
          null,
          React.createElement('img', {
            src: activeCoverUrl,
            alt: `Cover of ${bookId}`,
          })
        );
      }
      if (isCheckingLocalCache) {
        return React.createElement('div', {
          'aria-hidden': 'true',
          'data-testid': `book-card-cover-loading-${bookId}`,
        });
      }
      return React.createElement('div', { 'data-testid': 'cover-fallback' });
    }

    const ssrHtml = renderToString(React.createElement(CoverProbe, { bookId: 79951 }));
    expect(ssrHtml).toContain('/api/books/content?id=79951&amp;type=cover');
    expect(ssrHtml).not.toContain('book-card-cover-loading-79951');
    expect(getMemoryCachedCoverUrl).not.toHaveBeenCalled();

    vi.mocked(getMemoryCachedCoverUrl).mockReturnValue(null);

    const container = document.createElement('div');
    const wrapper = document.createElement('div');
    const serverImg = document.createElement('img');
    serverImg.setAttribute('src', '/api/books/content?id=79951&type=cover');
    serverImg.setAttribute('alt', 'Cover of 79951');
    wrapper.appendChild(serverImg);
    container.appendChild(wrapper);
    document.body.appendChild(container);

    const recoverableErrors: unknown[] = [];
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root: Root | null = null;

    try {
      await act(async () => {
        root = hydrateRoot(container, React.createElement(CoverProbe, { bookId: 79951 }), {
          onRecoverableError: (err) => {
            recoverableErrors.push(err);
          },
        });
      });

      expect(recoverableErrors).toHaveLength(0);
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="book-card-cover-loading-79951"]')).toBeNull();

      await waitFor(() => {
        expect(getOfflineBookCover).toHaveBeenCalledWith(79951);
        const img = container.querySelector('img');
        expect(img?.getAttribute('src')).toBe('blob:hydrated-idb-79951');
      });
    } finally {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
      }
      container.remove();
      consoleErrorSpy.mockRestore();
      vi.mocked(getMemoryCachedCoverUrl).mockReturnValue(null);
    }
  });
});
