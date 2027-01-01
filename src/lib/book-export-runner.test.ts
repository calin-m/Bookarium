import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { zipSync, strToU8 } from 'fflate';
import {
  MAX_EXPORT_COVER_BYTES,
  EXPORT_SUCCESS_LABELS,
  buildExportMetadataFromBook,
  createLinkedAbortSignal,
  detectCoverMimeType,
  executeBookExport,
  isAbortException,
  resolveArchiveBytesForExport,
  resolveCoverAssetForExport,
  resolvePlainTextForExport,
  triggerBlobDownload,
} from './book-export-runner';
import { mockBooks } from '@/mocks/handlers';
import type { CatalogBook } from '@/types/book.types';
import * as offlineStorage from '@/lib/offline-storage';

vi.mock('@/lib/offline-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline-storage')>();
  return {
    ...actual,
    getOfflineBook: vi.fn().mockResolvedValue(null),
    getOfflineBookRecord: vi.fn().mockResolvedValue(null),
    getOfflineBookCover: vi.fn().mockResolvedValue(null),
  };
});

describe('src/lib/book-export-runner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(offlineStorage.getOfflineBook).mockResolvedValue(null);
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValue(null);
    vi.mocked(offlineStorage.getOfflineBookCover).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('detects cover MIME signatures, builds metadata, linked abort signals, and triggers Blob downloads', () => {
    expect(detectCoverMimeType(null, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png'
    );
    expect(detectCoverMimeType(null, new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectCoverMimeType('image/png; charset=utf-8', new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(detectCoverMimeType('image/jpg', new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(detectCoverMimeType('text/html', new Uint8Array([1, 2, 3, 4]))).toBeNull();

    const meta = buildExportMetadataFromBook(mockBooks[0]);
    expect(meta.id).toBe(mockBooks[0].id);
    expect(meta.title).toBe(mockBooks[0].title);
    expect(EXPORT_SUCCESS_LABELS['.txt']).toContain('.txt');
    expect(isAbortException(new DOMException('Stopped', 'AbortError'))).toBe(true);
    expect(isAbortException(new Error('Other'))).toBe(false);

    const c1 = new AbortController();
    const c2 = new AbortController();
    const linked = createLinkedAbortSignal([c1.signal, c2.signal]);
    expect(linked.signal?.aborted).toBe(false);
    c2.abort('cancelled');
    expect(linked.signal?.aborted).toBe(true);
    linked.cleanup();

    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-export');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    expect(triggerBlobDownload(['hello world'], 'text/plain', 'test.txt')).toBe(true);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    revokeSpy.mockRestore();
  });

  it('resolves plain text from IndexedDB, QueryClient, and fetch with offline & error guards', async () => {
    const qc = new QueryClient();
    vi.mocked(offlineStorage.getOfflineBook).mockResolvedValueOnce('Offline chapter prose.');
    expect(await resolvePlainTextForExport(1342, true, true, qc)).toBe('Offline chapter prose.');

    qc.setQueryData(['book-content', undefined, 1342, 'US'], 'Cached React Query prose.');
    expect(await resolvePlainTextForExport(1342, false, true, qc)).toBe(
      'Cached React Query prose.'
    );

    qc.setQueryData(['book-content', undefined, 1342, 'DE'], 'Cached DE prose.');
    expect(await resolvePlainTextForExport(1342, false, true, qc, undefined, 'de')).toBe(
      'Cached DE prose.'
    );

    await expect(resolvePlainTextForExport(84, false, true, new QueryClient())).rejects.toThrow(
      /Connect to the internet/
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Fetched R2 plain text.', { status: 200 }))
    );
    const freshQc = new QueryClient();
    expect(await resolvePlainTextForExport(84, false, false, freshQc, undefined, 'fr')).toBe(
      'Fetched R2 plain text.'
    );
    expect(freshQc.getQueryData(['book-content', undefined, 84, 'FR'])).toBe('Fetched R2 plain text.');
    expect(freshQc.getQueryData(['book-content', undefined, 84])).toBeUndefined();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('\x1f\uFFFD\x08\x00' + '\uFFFD'.repeat(40), { status: 200 }))
    );
    const corruptedQc = new QueryClient();
    await expect(resolvePlainTextForExport(85, false, false, corruptedQc, undefined, 'US')).rejects.toThrow(
      /corrupted binary book content/i
    );
    expect(corruptedQc.getQueryData(['book-content', undefined, 85, 'US'])).toBeUndefined();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Restricted' }), { status: 451 }))
    );
    await expect(resolvePlainTextForExport(99, false, false, new QueryClient())).rejects.toThrow(
      'Restricted'
    );
  });

  it('resolves cover assets from IndexedDB or bounded fetch and rejects oversized payloads', async () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const mockBlob = {
      size: jpegBytes.byteLength,
      type: 'image/jpeg',
      arrayBuffer: async () => jpegBytes.buffer,
    } as unknown as Blob;
    vi.mocked(offlineStorage.getOfflineBookCover).mockResolvedValueOnce(mockBlob);

    const offlineCover = await resolveCoverAssetForExport(1342, true);
    expect(offlineCover?.mimeType).toBe('image/jpeg');
    expect(offlineCover?.bytes.length).toBe(jpegBytes.byteLength);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(null, {
          status: 200,
          headers: { 'content-length': String(MAX_EXPORT_COVER_BYTES + 10) },
        })
      )
    );
    expect(await resolveCoverAssetForExport(1342, false)).toBeNull();
  });

  it('executes rich archive and plain-text exports cleanly and respects abort guards', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-archive');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const zipBytes = zipSync({ 'index.html': strToU8('<html><body><p>Archive text</p></body></html>') });
    vi.mocked(offlineStorage.getOfflineBookRecord).mockResolvedValueOnce({
      bookId: 777,
      title: 'Archive Book',
      text: 'Archive Book fallback text',
      downloadedAt: '2026-12-09T00:00:00.000Z',
      byteSize: zipBytes.byteLength,
      archiveBlob: {
        size: zipBytes.byteLength,
        arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength),
      } as unknown as Blob,
    });

    expect(
      Array.from(await resolveArchiveBytesForExport(777, 'epub', true, true))
    ).toEqual(Array.from(zipBytes));

    const richBook: CatalogBook = { ...mockBooks[0], id: 777, content_format: 'html_zip' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response(zipBytes.slice(), { status: 200 }))
    );
    const completed = await executeBookExport({
      book: richBook,
      extension: '.html',
      activeTheme: 'light',
      isOffline: false,
      isNetworkOffline: false,
      queryClient: undefined,
      isAborted: () => false,
    });
    expect(completed).toBe(true);

    const aborted = await executeBookExport({
      book: richBook,
      extension: '.html',
      activeTheme: 'light',
      isOffline: false,
      isNetworkOffline: false,
      queryClient: undefined,
      isAborted: () => true,
    });
    expect(aborted).toBe(false);
  });

  it('short-circuits createLinkedAbortSignal synchronously when any input signal is already aborted', () => {
    const preAborted = new AbortController();
    preAborted.abort();
    const freshController = new AbortController();
    const addListenerSpy = vi.spyOn(freshController.signal, 'addEventListener');

    const linked = createLinkedAbortSignal([preAborted.signal, freshController.signal]);
    expect(linked.signal?.aborted).toBe(true);
    expect(addListenerSpy).not.toHaveBeenCalled();
    linked.cleanup();
  });

  it('enforces local copyright restriction checks for protected authors and translators before offline or cached export', async () => {
    const protectedTranslatorBook: CatalogBook = {
      ...mockBooks[0],
      id: 88101,
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [{ name: 'Modern Translator', birth_year: 1930, death_year: 1995 }],
    };

    await expect(
      executeBookExport({
        book: protectedTranslatorBook,
        extension: '.epub',
        activeTheme: 'light',
        clientCountry: 'DE',
        isOffline: true,
        isNetworkOffline: true,
        queryClient: undefined,
        isAborted: () => false,
      })
    ).rejects.toMatchObject({ status: 451, isLegalRestriction: true });

    const usResult = await (async () => {
      vi.mocked(offlineStorage.getOfflineBook).mockResolvedValueOnce('Offline pride text');
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ok');
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      return executeBookExport({
        book: protectedTranslatorBook,
        extension: '.txt',
        activeTheme: 'light',
        clientCountry: 'US',
        isOffline: true,
        isNetworkOffline: true,
        queryClient: undefined,
        isAborted: () => false,
      });
    })();
    expect(usResult).toBe(true);
  });

  it('covers pre-aborted AbortSignal guards, cover fetch error/timeout fallbacks, 404/500 error mapping, and epub->html exports', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:export-extra');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const preAborted = new AbortController();
    preAborted.abort();

    await expect(
      resolvePlainTextForExport(1342, false, false, undefined, preAborted.signal)
    ).rejects.toThrow(/Aborted/);
    expect(await resolveCoverAssetForExport(1342, false, preAborted.signal)).toBeNull();
    await expect(
      resolveArchiveBytesForExport(1342, 'epub', false, false, preAborted.signal)
    ).rejects.toThrow(/Aborted/);

    // Plain-text 404 & 500 fallback errors + empty text guard
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not found', { status: 404 })));
    await expect(resolvePlainTextForExport(1342, false, false, undefined)).rejects.toThrow(
      /currently unavailable in archive storage/
    );

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('err', { status: 500 })));
    await expect(resolvePlainTextForExport(1342, false, false, undefined)).rejects.toThrow(
      /Unable to download plain text right now/
    );

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('   ', { status: 200 })));
    await expect(resolvePlainTextForExport(1342, false, false, undefined)).rejects.toThrow(
      /Received empty text/
    );

    // Cover fetch offline / non-OK / empty bytes / fetch throw
    expect(await resolveCoverAssetForExport(1342, true)).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('missing', { status: 404 })));
    expect(await resolveCoverAssetForExport(1342, false)).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(0), { status: 200 })));
    expect(await resolveCoverAssetForExport(1342, false)).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));
    expect(await resolveCoverAssetForExport(1342, false)).toBeNull();

    // Archive bytes offline and 451 errors
    await expect(resolveArchiveBytesForExport(1342, 'epub', false, true)).rejects.toThrow(
      /Connect to the internet/
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('legal', { status: 451 })));
    await expect(resolveArchiveBytesForExport(1342, 'epub', false, false)).rejects.toThrow(
      /restricted in your region/
    );

    // epub -> .html conversion via buildRichHtmlFromArchive and epub -> .epub binary export
    const epubZip = zipSync({
      'META-INF/container.xml': strToU8(
        '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
      ),
      'OEBPS/content.opf': strToU8(
        '<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'
      ),
      'OEBPS/ch1.xhtml': strToU8(
        '<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter 1</h1><p>EPUB body.</p></body></html>'
      ),
    });
    const epubBook: CatalogBook = { ...mockBooks[0], id: 778, content_format: 'epub' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () => new Response(epubZip.slice(), { status: 200 }))
    );

    expect(
      await executeBookExport({
        book: epubBook,
        extension: '.epub',
        activeTheme: 'light',
        isOffline: false,
        isNetworkOffline: false,
        queryClient: undefined,
        isAborted: () => false,
      })
    ).toBe(true);

    expect(
      await executeBookExport({
        book: epubBook,
        extension: '.html',
        activeTheme: 'dark',
        isOffline: false,
        isNetworkOffline: false,
        queryClient: undefined,
        isAborted: () => false,
      })
    ).toBe(true);

    // Abort checked immediately after archive fetch settles returns false without downloading
    let abortCallCount = 0;
    expect(
      await executeBookExport({
        book: epubBook,
        extension: '.html',
        activeTheme: 'light',
        isOffline: false,
        isNetworkOffline: false,
        queryClient: undefined,
        isAborted: () => {
          abortCallCount += 1;
          return abortCallCount >= 2;
        },
      })
    ).toBe(false);
  });

  it('covers html_zip->epub export, single-signal createLinkedAbortSignal, non-browser triggerBlobDownload guard, and corrupted offline prose fallback', async () => {
    vi.useFakeTimers();
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-revoke');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      // Single-signal linked abort returns signal directly & empty returns undefined
      const s = new AbortController().signal;
      expect(createLinkedAbortSignal([]).signal).toBeUndefined();
      expect(createLinkedAbortSignal([s]).signal).toBe(s);

      // triggerBlobDownload schedules URL.revokeObjectURL via setTimeout
      expect(triggerBlobDownload(['abc'], 'text/plain', 'a.txt')).toBe(true);
      vi.advanceTimersByTime(1100);
      expect(revokeSpy).toHaveBeenCalledWith('blob:mock-revoke');

      // Corrupted offline text is skipped and fetched cleanly from R2
      vi.mocked(offlineStorage.getOfflineBook).mockResolvedValueOnce(
        '\x1f\uFFFD\x08\x00' + '\uFFFD'.repeat(40)
      );
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(new Response('Clean fallback text', { status: 200 }))
      );
      expect(await resolvePlainTextForExport(1342, true, false, undefined)).toBe(
        'Clean fallback text'
      );

      // Empty archive bytes rejected
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(new Response(new Uint8Array(0), { status: 200 }))
      );
      await expect(resolveArchiveBytesForExport(1342, 'html_zip', false, false)).rejects.toThrow(
        /Received empty archive/
      );

      // html_zip -> .epub conversion via buildEpubFromHtmlZipArchive
      const htmlZip = zipSync({
        'index.html': strToU8('<html><body><h1>Title</h1><p>Content</p></body></html>'),
      });
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(new Response(htmlZip.slice(), { status: 200 }))
      );
      const htmlZipBook: CatalogBook = { ...mockBooks[0], id: 779, content_format: 'html_zip' };
      expect(
        await executeBookExport({
          book: htmlZipBook,
          extension: '.epub',
          activeTheme: 'light',
          isOffline: false,
          isNetworkOffline: false,
          queryClient: undefined,
          isAborted: () => false,
        })
      ).toBe(true);
      expect(createSpy).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
