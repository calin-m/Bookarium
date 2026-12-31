/**
 * @module src/lib/book-export-runner
 * @scope Client-side book export orchestration resolving IndexedDB, React Query, or same-origin R2 payloads and executing plain-text, HTML, EPUB, and EPUB<->HTML cross-conversion downloads with cancellation safety.
 * @invariant Read cached offline text, `archiveBlob`, and cover blobs from IndexedDB (`offline-storage.ts`) ahead of same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` fetches, read/write plain-text React Query entries via canonical 4-tuple `buildBookContentQueryKey` while rejecting corrupted binary text via `isCorruptedBinaryBookText`, evaluate `evaluateLocalBookCopyright` across author and translator lifespans ahead of exporting local or streamed volumes, validate cover JPEG/PNG magic-byte signatures and size (`MAX_EXPORT_COVER_BYTES`, `COVER_FETCH_TIMEOUT_MS`), abort cleanly via `isAborted()` before triggering Blob downloads, and defer `URL.revokeObjectURL` after `link.click()`.
 * @rationale Decoupling pure export resolution and Blob dispatch from `DownloadDrawer.tsx` removes 350+ lines of imperative I/O from the React modal while keeping it directly unit-testable without store or UI framework coupling.
 * @adr ADR-020, ADR-069, ADR-082, ADR-084, ADR-089
 */

import type { QueryClient } from '@tanstack/react-query';
import type { CatalogBook } from '@/types/book.types';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import {
  buildBookContentQueryKey,
  evaluateLocalBookCopyright,
  isCorruptedBinaryBookText,
} from '@/lib/book-metadata';
import { buildR2CoverUrl, detectRasterImageMimeType } from '@/lib/utils';
import {
  getOfflineBook,
  getOfflineBookCover,
  getOfflineBookRecord,
} from '@/lib/offline-storage';
import {
  buildExportFilename,
  type BookExportExtension,
  type ExportBookMetadata,
  type ExportCoverAsset,
} from '@/lib/gutenberg/export-shared';

export type ExportThemePreference = 'light' | 'dark' | 'sepia';

export const MAX_EXPORT_COVER_BYTES = 2 * 1024 * 1024;
export const COVER_FETCH_TIMEOUT_MS = 3000;

export const EXPORT_SUCCESS_LABELS: Record<BookExportExtension, string> = {
  '.txt': 'Plain text (.txt) download started.',
  '.html': 'Web HTML (.html) edition download started.',
  '.epub': 'EPUB (.epub) e-book download started.',
};

export function detectCoverMimeType(
  _contentTypeHeader: string | null,
  bytes: Uint8Array
): 'image/jpeg' | 'image/png' | null {
  const detected = detectRasterImageMimeType(bytes);
  if (detected === 'image/png' || detected === 'image/jpeg') {
    return detected;
  }
  return null;
}

export function buildExportMetadataFromBook(book: CatalogBook): ExportBookMetadata {
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    translators: book.translators,
    languages: book.languages,
    subjects: book.subjects,
    bookshelves: book.bookshelves,
  };
}

export function isAbortException(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export function createLinkedAbortSignal(
  signals: Array<AbortSignal | undefined>
): { signal?: AbortSignal; cleanup: () => void } {
  const active = signals.filter((s): s is AbortSignal => Boolean(s));
  if (active.length === 0) {
    return { signal: undefined, cleanup: () => {} };
  }
  if (active.length === 1) {
    return { signal: active[0], cleanup: () => {} };
  }
  if (typeof AbortController === 'undefined') {
    return { signal: active[0], cleanup: () => {} };
  }
  const combined = new AbortController();
  const preAborted = active.find((s) => s.aborted);
  if (preAborted) {
    combined.abort(preAborted.reason);
    return { signal: combined.signal, cleanup: () => {} };
  }
  const handlers: Array<{ source: AbortSignal; fn: () => void }> = [];
  for (const source of active) {
    const fn = () => combined.abort(source.reason);
    source.addEventListener('abort', fn, { once: true });
    handlers.push({ source, fn });
  }
  return {
    signal: combined.signal,
    cleanup: () => {
      for (const { source, fn } of handlers) {
        source.removeEventListener('abort', fn);
      }
    },
  };
}

export function triggerBlobDownload(
  parts: BlobPart[],
  mimeType: string,
  filename: string
): boolean {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  const blob = new Blob(parts, { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof URL.revokeObjectURL === 'function') {
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
  }
  return true;
}

export async function resolvePlainTextForExport(
  targetBookId: number,
  isOfflineCached: boolean,
  isNetworkOffline: boolean,
  queryClient: QueryClient | undefined,
  signal?: AbortSignal,
  clientCountry = 'US'
): Promise<string> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const bookContentKey = buildBookContentQueryKey(targetBookId, clientCountry);
  let text: string | null = isOfflineCached ? await getOfflineBook(targetBookId) : null;
  if (text && isCorruptedBinaryBookText(text)) {
    text = null;
  }

  if (!text || text.trim().length === 0) {
    const cachedText = queryClient?.getQueryData<string>(bookContentKey);
    if (cachedText && cachedText.trim().length > 0 && !isCorruptedBinaryBookText(cachedText)) {
      text = cachedText;
    }
  }

  if (!text || text.trim().length === 0) {
    if (isNetworkOffline) {
      throw new Error('Connect to the internet to download this volume.');
    }
    const res = await fetch(
      `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${targetBookId}`,
      signal ? { signal } : undefined
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      const fallbackMessage =
        res.status === 451
          ? 'This title is restricted in your region under local copyright law.'
          : res.status === 404
            ? 'Plain text for this title is currently unavailable in archive storage.'
            : 'Unable to download plain text right now. Please try again.';
      throw new Error(payload?.error || fallbackMessage);
    }
    const fetchedText = await res.text();
    if (!fetchedText || fetchedText.trim().length === 0) {
      throw new Error('Received empty text from archive storage.');
    }
    if (isCorruptedBinaryBookText(fetchedText)) {
      throw new Error('Received corrupted binary book content from upstream.');
    }
    text = fetchedText;
    queryClient?.setQueryData(bookContentKey, text);
  }

  return text;
}

export async function resolveCoverAssetForExport(
  targetBookId: number,
  isNetworkOffline: boolean,
  externalSignal?: AbortSignal
): Promise<ExportCoverAsset | null> {
  if (externalSignal?.aborted) {
    return null;
  }
  try {
    const cachedCoverBlob = await getOfflineBookCover(targetBookId).catch(() => null);
    if (cachedCoverBlob && cachedCoverBlob.size > 0 && cachedCoverBlob.size <= MAX_EXPORT_COVER_BYTES) {
      const cachedBuffer = await cachedCoverBlob.arrayBuffer();
      const bytes = new Uint8Array(cachedBuffer);
      const mimeType = detectCoverMimeType(cachedCoverBlob.type, bytes);
      if (mimeType && bytes.length > 0 && bytes.length <= MAX_EXPORT_COVER_BYTES) {
        return { bytes, mimeType };
      }
    }
  } catch {
    // Ignore local cover decoding failures and proceed cleanly
  }

  if (isNetworkOffline || externalSignal?.aborted) {
    return null;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => {
        controller.abort();
      }, COVER_FETCH_TIMEOUT_MS)
    : null;
  const linked = createLinkedAbortSignal([controller?.signal, externalSignal]);

  try {
    const coverUrl = buildR2CoverUrl(targetBookId);
    if (!coverUrl) return null;
    const res = await fetch(
      coverUrl,
      linked.signal ? { signal: linked.signal } : undefined
    );
    if (!res.ok) return null;

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_EXPORT_COVER_BYTES) {
        return null;
      }
    }

    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_EXPORT_COVER_BYTES) {
      return null;
    }

    const mimeType = detectCoverMimeType(res.headers.get('content-type'), bytes);
    return mimeType ? { bytes, mimeType } : null;
  } catch {
    return null;
  } finally {
    linked.cleanup();
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  }
}

export async function resolveArchiveBytesForExport(
  targetBookId: number,
  archiveType: 'epub' | 'html_zip',
  isOfflineCached: boolean,
  isNetworkOffline: boolean,
  signal?: AbortSignal
): Promise<Uint8Array> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (isOfflineCached) {
    const offlineRecord = await getOfflineBookRecord(targetBookId).catch(() => null);
    if (offlineRecord?.archiveBlob && offlineRecord.archiveBlob.size > 0) {
      return new Uint8Array(await offlineRecord.archiveBlob.arrayBuffer());
    }
  }
  if (isNetworkOffline) {
    throw new Error('Connect to the internet to download this volume.');
  }
  const res = await fetch(
    `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${targetBookId}&type=${archiveType}`,
    signal ? { signal } : undefined
  );
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(
      payload?.error ||
        (res.status === 451
          ? 'This title is restricted in your region under local copyright law.'
          : 'Unable to download archive right now. Please try again.')
    );
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength === 0) {
    throw new Error('Received empty archive from storage.');
  }
  return bytes;
}

export interface ExecuteBookExportParams {
  book: CatalogBook;
  extension: BookExportExtension;
  activeTheme: ExportThemePreference;
  clientCountry?: string;
  isOffline: boolean;
  isNetworkOffline: boolean;
  queryClient: QueryClient | undefined;
  signal?: AbortSignal;
  isAborted: () => boolean;
}

/**
 * Resolves the requested `.txt`, `.html`, or `.epub` volume export payload and invokes browser download.
 * Returns `false` cleanly when aborted before completion, or throws user-friendly errors on failure.
 */
export async function executeBookExport({
  book,
  extension,
  activeTheme,
  clientCountry = 'US',
  isOffline,
  isNetworkOffline,
  queryClient,
  signal,
  isAborted,
}: ExecuteBookExportParams): Promise<boolean> {
  const targetBookId = book.id;
  let allowLocalCache = true;
  let offlineRecord: Awaited<ReturnType<typeof getOfflineBookRecord>> | null = null;
  if (clientCountry !== 'US' || book.copyright === true) {
    try {
      offlineRecord =
        typeof getOfflineBookRecord === 'function' ? await getOfflineBookRecord(targetBookId) : null;
    } catch {
      offlineRecord = null;
    }
    const verdict = evaluateLocalBookCopyright({
      bookId: targetBookId,
      clientCountry,
      primaryCandidates: [offlineRecord?.authors, book.authors],
      translatorCandidates: [offlineRecord?.translators, book.translators],
      copyright: book.copyright,
      allowWithoutLifespans: isNetworkOffline,
    });
    allowLocalCache = verdict === 'allowed';
  }
  const effectiveOfflineShortcut = allowLocalCache ? isOffline : false;
  const effectiveQueryClient = allowLocalCache ? queryClient : undefined;
  const contentFormat = book.content_format ?? 'txt';
  const exportMetadata = buildExportMetadataFromBook(book);
  let downloadPayload: { parts: BlobPart[]; mimeType: string; filename: string } | null = null;

  if (contentFormat === 'epub' && extension === '.epub') {
    const bytes = await resolveArchiveBytesForExport(
      targetBookId,
      'epub',
      effectiveOfflineShortcut,
      isNetworkOffline,
      signal
    );
    downloadPayload = {
      parts: [new Uint8Array(bytes)],
      mimeType: 'application/epub+zip',
      filename: buildExportFilename(targetBookId, book.title, '.epub'),
    };
  } else if (contentFormat === 'epub' && extension === '.html') {
    const bytes = await resolveArchiveBytesForExport(
      targetBookId,
      'epub',
      effectiveOfflineShortcut,
      isNetworkOffline,
      signal
    );
    if (isAborted()) return false;
    const { buildRichHtmlFromArchive } = await import('@/lib/epub/export-rich-formats');
    const htmlResult = await buildRichHtmlFromArchive(bytes, 'epub', exportMetadata, {
      theme: activeTheme,
    });
    downloadPayload = {
      parts: [htmlResult.content],
      mimeType: htmlResult.mimeType,
      filename: htmlResult.filename,
    };
  } else if (contentFormat === 'html_zip' && extension === '.html') {
    const bytes = await resolveArchiveBytesForExport(
      targetBookId,
      'html_zip',
      effectiveOfflineShortcut,
      isNetworkOffline,
      signal
    );
    downloadPayload = {
      parts: [new Uint8Array(bytes)],
      mimeType: 'application/zip',
      filename: buildExportFilename(targetBookId, book.title, '.html').replace(/\.html$/, '.html.zip'),
    };
  } else if (contentFormat === 'html_zip' && extension === '.epub') {
    const bytes = await resolveArchiveBytesForExport(
      targetBookId,
      'html_zip',
      effectiveOfflineShortcut,
      isNetworkOffline,
      signal
    );
    if (isAborted()) return false;
    const { buildEpubFromHtmlZipArchive } = await import('@/lib/epub/export-rich-formats');
    const epubResult = await buildEpubFromHtmlZipArchive(bytes, exportMetadata);
    downloadPayload = {
      parts: [new Uint8Array(epubResult.bytes)],
      mimeType: epubResult.mimeType,
      filename: epubResult.filename,
    };
  } else {
    const [text, coverAsset] = await Promise.all([
      resolvePlainTextForExport(
        targetBookId,
        effectiveOfflineShortcut,
        isNetworkOffline,
        effectiveQueryClient,
        signal,
        clientCountry
      ),
      extension === '.txt'
        ? Promise.resolve<ExportCoverAsset | null>(null)
        : resolveCoverAssetForExport(targetBookId, isNetworkOffline, signal),
    ]);
    if (isAborted()) return false;

    if (extension === '.txt') {
      downloadPayload = {
        parts: [text],
        mimeType: 'text/plain;charset=utf-8',
        filename: buildExportFilename(targetBookId, book.title, '.txt'),
      };
    } else if (extension === '.html') {
      const { buildBookHtmlDocument } = await import('@/lib/gutenberg/export-html');
      const htmlResult = buildBookHtmlDocument(text, exportMetadata, coverAsset, {
        theme: activeTheme,
      });
      downloadPayload = {
        parts: [htmlResult.content],
        mimeType: htmlResult.mimeType,
        filename: htmlResult.filename,
      };
    } else {
      const { buildBookEpubArchive } = await import('@/lib/gutenberg/export-epub');
      const epubResult = buildBookEpubArchive(text, exportMetadata, coverAsset);
      downloadPayload = {
        parts: [new Uint8Array(epubResult.bytes)],
        mimeType: epubResult.mimeType,
        filename: epubResult.filename,
      };
    }
  }

  if (isAborted()) return false;

  const triggered = downloadPayload
    ? triggerBlobDownload(downloadPayload.parts, downloadPayload.mimeType, downloadPayload.filename)
    : false;

  if (!triggered) {
    throw new Error('File export is not supported in this browser environment.');
  }

  return true;
}
