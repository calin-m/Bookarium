import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { strToU8, zipSync } from 'fflate';
import { useRichBookArchive } from './useRichBookArchive';
import * as offlineStorage from '@/lib/offline-storage';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { buildEpubFromHtmlZipArchive } from '@/lib/epub/export-rich-formats';

vi.mock('@/lib/offline-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline-storage')>();
  return {
    ...actual,
    getOfflineBookRecord: vi.fn().mockResolvedValue(null),
  };
});

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
}

function createWrapper(queryClient: QueryClient = createTestQueryClient()) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

describe('useRichBookArchive', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValue(null);
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('loads and parses archiveBlob directly from IndexedDB via Blob.arrayBuffer(), reuses cache across remounts, and revokes URLs on cache removal/replacement', async () => {
    const htmlZip = zipSync({
      'book-h.html': strToU8('<html><body><h1>Offline Chapter</h1><p>Stored locally.</p></body></html>'),
    });
    const archiveBlob = new Blob([new Uint8Array(htmlZip)], { type: 'application/zip' });
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValueOnce({
      bookId: 4001,
      title: 'Offline Archive',
      downloadedAt: new Date().toISOString(),
      byteSize: archiveBlob.size,
      text: '',
      contentFormat: 'html_zip',
      archiveBlob,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const queryClient = createTestQueryClient();
    const wrapper = createWrapper(queryClient);

    const first = renderHook(() => useRichBookArchive(4001, 'html_zip'), { wrapper });

    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data?.chapters[0].title).toBe('Offline Chapter');
    expect(fetchSpy).not.toHaveBeenCalled();

    const firstArchive = first.result.current.data!;
    const revokeSpy = vi.spyOn(firstArchive, 'revokeAssetUrls');

    // Unmounting must NOT revoke blob URLs while the entry remains cached in React Query
    first.unmount();
    expect(revokeSpy).not.toHaveBeenCalled();

    // Remounting within staleTime reuses the exact cached archive without re-reading IDB or fetching
    const second = renderHook(() => useRichBookArchive(4001, 'html_zip'), { wrapper });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));
    expect(second.result.current.data).toBe(firstArchive);
    expect(vi.mocked(offlineStorage.getOfflineBookRecord)).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    second.unmount();

    // Replacing cached data revokes the superseded archive exactly once
    const replacementArchive = { ...firstArchive, revokeAssetUrls: vi.fn() };
    queryClient.setQueryData(['rich-book-archive', 4001, 'html_zip', 'US'], replacementArchive);
    expect(revokeSpy).toHaveBeenCalledTimes(1);
    expect(replacementArchive.revokeAssetUrls).not.toHaveBeenCalled();

    // Removing the cache entry revokes the active replacement archive exactly once
    queryClient.removeQueries({ queryKey: ['rich-book-archive', 4001, 'html_zip', 'US'] });
    expect(replacementArchive.revokeAssetUrls).toHaveBeenCalledTimes(1);
    expect(revokeSpy).toHaveBeenCalledTimes(1);
  });

  it('surfaces LegalRestrictionError on HTTP 451 without retrying', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ country: 'DE', rule: 'LIFE_70', reason: 'Restricted in DE' }), {
        status: 451,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const { result } = renderHook(() => useRichBookArchive(4002, 'epub'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as { status?: number })?.status).toBe(451);
  });

  it('fetches and parses HTTP 200 archive payloads from /api/books/content and supports offline epub archiveBlob', async () => {
    const htmlZip = zipSync({
      'book-h.html': strToU8('<html><body><h1>Network Chapter</h1><p>Streamed cleanly.</p></body></html>'),
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(htmlZip), {
        status: 200,
        headers: { 'Content-Type': 'application/zip' },
      })
    );

    const { result, unmount } = renderHook(() => useRichBookArchive(4003, 'html_zip'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.chapters[0].title).toBe('Network Chapter');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/books/content?id=4003&type=html_zip',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    unmount();

    // Offline EPUB archiveBlob bypasses fetch
    const epubOut = await buildEpubFromHtmlZipArchive(new Uint8Array(htmlZip), {
      id: 4004,
      title: 'Offline EPUB',
      authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
      languages: ['en'],
    });
    const epubBlob = new Blob([new Uint8Array(epubOut.bytes)], { type: 'application/epub+zip' });
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValueOnce({
      bookId: 4004,
      title: 'Offline EPUB',
      downloadedAt: new Date().toISOString(),
      byteSize: epubBlob.size,
      text: '',
      contentFormat: 'epub',
      archiveBlob: epubBlob,
    });

    const epubRes = renderHook(() => useRichBookArchive(4004, 'epub'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(epubRes.result.current.isSuccess).toBe(true));
    expect(epubRes.result.current.data?.chapters[0].title).toBe('Network Chapter');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    epubRes.unmount();
  });

  it('retries once on transient HTTP 5xx, skips fetch offline, handles malformed 451 JSON, and stays idle when disabled or invalid', async () => {
    // 1. Offline uncached volume throws immediately without retry or fetch
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const offlineHook = renderHook(() => useRichBookArchive(4005, 'epub'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(offlineHook.result.current.isError).toBe(true));
    expect(offlineHook.result.current.error?.message).toContain('Connect to the internet');
    expect(fetchSpy).not.toHaveBeenCalled();
    offlineHook.unmount();

    // 2. Non-451 500 + 503 retry once via failureCount < 1
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    fetchSpy
      .mockResolvedValueOnce(new Response('Err', { status: 500, statusText: 'Internal Server Error' }))
      .mockResolvedValueOnce(new Response('Down', { status: 503, statusText: '' }));
    const failHook = renderHook(() => useRichBookArchive(4006, 'html_zip'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(failHook.result.current.isError).toBe(true));
    expect(failHook.result.current.error?.message).toContain('Failed to fetch archive edition (503).');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    failHook.unmount();

    // 3. Empty country falls back to 'US' and non-JSON 451 body uses default LegalRestrictionDetails
    useJurisdictionStore.setState({ country: '', overrideCountry: null });
    fetchSpy.mockResolvedValueOnce(new Response('<html>Blocked</html>', { status: 451 }));
    const blockedHook = renderHook(() => useRichBookArchive(4007, 'epub'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(blockedHook.result.current.isError).toBe(true));
    expect(blockedHook.result.current.error).toMatchObject({
      status: 451,
      details: { country: 'US', rule: 'LIFE_70' },
    });
    blockedHook.unmount();

    // 4. Null format, non-positive bookId, or enabled=false stays idle
    const nullFmt = renderHook(() => useRichBookArchive(4008, null), { wrapper: createWrapper() });
    const badId = renderHook(() => useRichBookArchive(0, 'epub'), { wrapper: createWrapper() });
    const disabled = renderHook(() => useRichBookArchive(4009, 'epub', { enabled: false }), {
      wrapper: createWrapper(),
    });
    expect(nullFmt.result.current.fetchStatus).toBe('idle');
    expect(badId.result.current.fetchStatus).toBe('idle');
    expect(disabled.result.current.fetchStatus).toBe('idle');
    nullFmt.unmount();
    badId.unmount();
    disabled.unmount();
  });

  it('blocks locally cached offline archiveBlob with HTTP 451 when author or translator is protected in jurisdiction', async () => {
    const restrictedZip = zipSync({
      'book.html': strToU8('<html><body><h1>Chapter 1</h1><p>Protected prose.</p></body></html>'),
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValueOnce({
      bookId: 4010,
      title: 'Protected Archive Translation',
      text: '',
      downloadedAt: new Date().toISOString(),
      byteSize: restrictedZip.byteLength,
      contentFormat: 'html_zip',
      archiveBlob: { arrayBuffer: async () => restrictedZip.buffer.slice(0), size: restrictedZip.byteLength } as Blob,
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [{ name: 'Modern Translator', birth_year: 1930, death_year: 1995 }],
    });

    useJurisdictionStore.setState({ country: 'DE', overrideCountry: null });
    const blockedHook = renderHook(() => useRichBookArchive(4010, 'html_zip'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(blockedHook.result.current.isError).toBe(true));
    expect(blockedHook.result.current.error).toMatchObject({ status: 451, isLegalRestriction: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    blockedHook.unmount();

    useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
  });

  it('aborts archive fetch on query unmount without falling back to IndexedDB', async () => {
    vi.mocked(offlineStorage.getOfflineBookRecord).mockClear();
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValueOnce(null);

    let capturedSignal: AbortSignal | undefined;
    let rejectFetch: ((err: unknown) => void) | undefined;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedSignal = init?.signal ?? undefined;
      return await new Promise<Response>((_resolve, reject) => {
        rejectFetch = reject;
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Cancelled archive fetch', 'AbortError'));
        });
      });
    });

    const { unmount } = renderHook(() => useRichBookArchive(4020, 'epub'), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    expect(capturedSignal).toBeInstanceOf(AbortSignal);

    unmount();
    await waitFor(() => expect(capturedSignal?.aborted).toBe(true));
    // Ensure reject handler ran cleanly and error-path IDB fallback was never invoked
    rejectFetch?.(new DOMException('Cancelled archive fetch', 'AbortError'));
    await Promise.resolve();
    expect(vi.mocked(offlineStorage.getOfflineBookRecord)).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });
});
