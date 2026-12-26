/**
 * @module
 * @scope Reader text fetcher and React Query hook (`useBookContent`) resolving IndexedDB offline storage,
 *        same-origin `/api/books/content?id=<bookId>` R2 streams, and typed `LegalRestrictionError` (`HTTP 451`) failures.
 * @invariant Configure `networkMode: 'always'` so locally persisted IndexedDB books resolve instantaneously when offline, and resolve authoritative local author & translator lifespans via `verifyLocalBookCopyrightAccess` (`evaluateLocalBookCopyright`) before serving offline volumes in non-US jurisdictions while online or offline.
 * @invariant Never dispatch legacy `?url=` proxy queries without a positive integer `bookId`, never retry `LegalRestrictionError` (`HTTP 451`) or requests while `!navigator.onLine`, reject corrupted binary network payloads and auto-heal corrupted cached IndexedDB entries via `isCorruptedBinaryBookText`, align React Query `staleTime` and `gcTime` on `BOOK_CONTENT_CACHE_TTL_MS` (`60m`), and fall back to verified local IndexedDB text on network timeouts (`BOOK_CONTENT_TIMEOUT_MS`).
 * @rationale Default React Query `online` mode pauses queries when the browser reports offline, breaking IndexedDB offline reading; `networkMode: 'always'` preserves local-first reading while enforcing territorial clearance and zero Project Gutenberg fallback.
 * @adr ADR-020, ADR-036, ADR-070, ADR-082, ADR-084, ADR-086, ADR-089
 */

import { useQuery } from '@tanstack/react-query';
import { sampleBookText } from '@/mocks/handlers';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { getOfflineBook, getOfflineBookRecord } from '@/lib/offline-storage';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import {
  LegalRestrictionError,
  type LegalRestrictionDetails,
} from '@/lib/copyright-engine';
import {
  evaluateLocalBookCopyright,
  type LocalCopyrightVerdict,
} from '@/lib/book-metadata';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { Author, Book } from '@/types/book.types';

export { LegalRestrictionError, type LegalRestrictionDetails };

export const BOOK_CONTENT_TIMEOUT_MS = 8000;
export const BOOK_CONTENT_CACHE_TTL_MS = 60 * 60 * 1000;

export function isCorruptedBinaryBookText(text: string): boolean {
  const sample = text.slice(0, 512);
  if (!sample) return false;
  if (sample.charCodeAt(0) === 0x1f) return true;

  let replacementCount = 0;
  let nulCount = 0;
  for (let i = 0; i < sample.length; i += 1) {
    const code = sample.charCodeAt(i);
    if (code === 0xfffd) {
      replacementCount += 1;
    } else if (code === 0x00) {
      nulCount += 1;
      if (nulCount >= 3) return true;
    }
  }

  return replacementCount >= 12 && replacementCount / sample.length >= 0.1;
}

export function verifyLocalBookCopyrightAccess(params: {
  bookId: number;
  clientCountry: string;
  recordAuthors?: (Author | string)[];
  recordTranslators?: (Author | string)[];
  isBrowser?: boolean;
  allowWithoutLifespans: boolean;
  copyright?: boolean | null;
}): LocalCopyrightVerdict {
  const {
    bookId,
    clientCountry,
    recordAuthors,
    recordTranslators,
    isBrowser = false,
    allowWithoutLifespans,
    copyright,
  } = params;

  let primaryCandidates: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined> = [
    recordAuthors,
  ];
  let translatorCandidates: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined> = [
    recordTranslators,
  ];
  let bookPools: ReadonlyArray<
    ReadonlyArray<Pick<Book, 'id'> & { authors: (Author | string)[]; translators?: Author[] }>
  > = [];
  let positionAuthors: ReadonlyArray<string> | undefined;

  if (isBrowser) {
    const readerState = useReaderStore.getState();
    const currentBook = readerState.currentBook;
    if (currentBook?.id === bookId) {
      primaryCandidates = [
        recordAuthors,
        (currentBook as Book).authorDetails,
        currentBook.authors,
      ];
      translatorCandidates = [recordTranslators, currentBook.translators];
    }
    const shelfState = useBookshelfStore.getState();
    bookPools = [
      shelfState.savedBooks,
      shelfState.favoriteBooks,
      shelfState.recentBooks,
    ];
    positionAuthors = readerState.readingPositions[bookId]?.bookAuthors;
  }

  return evaluateLocalBookCopyright({
    bookId,
    clientCountry,
    primaryCandidates,
    translatorCandidates,
    bookPools,
    positionAuthors,
    copyright,
    allowWithoutLifespans,
  });
}

async function resolveLocalOfflineBookContent(
  bookId: number,
  clientCountry: string,
  isBrowser: boolean,
  allowWithoutLifespans: boolean
): Promise<string | null> {
  try {
    const record = typeof getOfflineBookRecord === 'function' ? await getOfflineBookRecord(bookId) : null;
    const offlineText = record ? record.text : await getOfflineBook(bookId);

    if (offlineText && offlineText.trim().length > 0 && !isCorruptedBinaryBookText(offlineText)) {
      const verdict = verifyLocalBookCopyrightAccess({
        bookId,
        clientCountry,
        recordAuthors: record?.authors,
        recordTranslators: record?.translators,
        isBrowser,
        allowWithoutLifespans,
      });
      if (verdict === 'allowed') {
        return offlineText;
      }
    }
  } catch (err: unknown) {
    if (err instanceof LegalRestrictionError) {
      throw err;
    }
  }
  return null;
}

export async function fetchBookContent(
  url?: string,
  bookId?: number,
  externalSignal?: AbortSignal
): Promise<string> {
  const isBrowser = typeof window !== 'undefined';
  const clientCountry = isBrowser ? useJurisdictionStore.getState().getEffectiveCountry() : 'US';

  // 1. Check local offline storage (IndexedDB)
  if (bookId) {
    const isOfflineBrowser = isBrowser && typeof navigator !== 'undefined' && !navigator.onLine;
    const localText = await resolveLocalOfflineBookContent(bookId, clientCountry, isBrowser, isOfflineBrowser);
    if (localText) {
      return localText;
    }
  }

  if (!url && !bookId) {
    return sampleBookText;
  }

  if (!bookId || !Number.isInteger(bookId) || bookId <= 0) {
    throw new Error('A valid numeric bookId is required to stream book content from Bookarium R2 storage.');
  }

  const params = new URLSearchParams();
  params.set('id', String(bookId));

  const controller = new AbortController();
  const handleExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, BOOK_CONTENT_TIMEOUT_MS);

  try {
    if (externalSignal?.aborted) {
      throw externalSignal.reason instanceof Error
        ? externalSignal.reason
        : new DOMException('The operation was aborted.', 'AbortError');
    }
    const res = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?${params.toString()}`, {
      signal: controller.signal,
    });

    if (!res.ok) {
      if (res.status === 451) {
        let details: LegalRestrictionDetails = { country: clientCountry, rule: 'LIFE_70' };
        try {
          details = await res.json();
        } catch {
          // fallback
        }
        throw new LegalRestrictionError(details);
      }
      throw new Error(`Failed to fetch book content from upstream proxy: ${res.statusText || res.status}`);
    }

    const text = await res.text();
    if (!text || text.trim().length === 0) {
      throw new Error('Received empty text content from upstream.');
    }
    if (isCorruptedBinaryBookText(text)) {
      throw new Error('Received corrupted binary book content from upstream.');
    }
    return text;
  } catch (err: unknown) {
    if (err instanceof LegalRestrictionError || externalSignal?.aborted) {
      throw err;
    }
    // Fallback on network disconnect/timeout for offline reading
    if (bookId) {
      const fallbackText = await resolveLocalOfflineBookContent(bookId, clientCountry, isBrowser, true);
      if (fallbackText) {
        return fallbackText;
      }
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        `Book content request timed out after ${BOOK_CONTENT_TIMEOUT_MS}ms. Please check your connection.`
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }
}

export function useBookContent(
  contentUrl?: string,
  bookId?: number,
  options?: { enabled?: boolean }
) {
  const canonicalUrlKey = bookId && bookId > 0 ? undefined : contentUrl;
  const effectiveCountry = useJurisdictionStore((s) => s.overrideCountry || s.country || 'US');
  const isQueryEnabled = Boolean(contentUrl || bookId) && (options?.enabled ?? true);
  return useQuery({
    queryKey: ['book-content', canonicalUrlKey, bookId, effectiveCountry],
    queryFn: ({ signal }) => fetchBookContent(contentUrl, bookId, signal),
    enabled: isQueryEnabled,
    networkMode: 'always',
    staleTime: BOOK_CONTENT_CACHE_TTL_MS, // 1 hour caching for book text
    gcTime: BOOK_CONTENT_CACHE_TTL_MS,
    retry: (failureCount, error) => {
      // Never retry on HTTP 451 legal restrictions or when device is offline
      if (error instanceof LegalRestrictionError) return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      return failureCount < 2;
    },
  });
}
