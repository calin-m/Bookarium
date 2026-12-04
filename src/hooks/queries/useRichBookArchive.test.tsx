import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { strToU8, zipSync } from 'fflate';
import { useRichBookArchive } from './useRichBookArchive';
import * as offlineStorage from '@/lib/offline-storage';

vi.mock('@/lib/offline-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline-storage')>();
  return {
    ...actual,
    getOfflineBookRecord: vi.fn().mockResolvedValue(null),
  };
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

describe('useRichBookArchive', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValue(null);
  });

  it('loads and parses archiveBlob directly from IndexedDB via Blob.arrayBuffer() and revokes URLs on unmount', async () => {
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

    const { result, unmount } = renderHook(() => useRichBookArchive(4001, 'html_zip'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.chapters[0].title).toBe('Offline Chapter');
    expect(fetchSpy).not.toHaveBeenCalled();

    const revokeSpy = vi.spyOn(result.current.data!, 'revokeAssetUrls');
    unmount();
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
});
