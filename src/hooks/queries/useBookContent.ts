/**
 * @module
 * @scope Reader text fetcher and React Query hook (`useBookContent`) resolving IndexedDB offline storage,
 *        same-origin `/api/books/content?id=<bookId>` R2 streams, and typed `LegalRestrictionError` (`HTTP 451`) failures.
 * @invariant Configure `networkMode: 'always'` so locally persisted IndexedDB books resolve instantaneously when offline, and resolve authoritative local author lifespans before serving offline volumes in non-US jurisdictions while online.
 * @invariant Never dispatch legacy `?url=` proxy queries without a positive integer `bookId`, never retry `LegalRestrictionError` (`HTTP 451`) or requests while `!navigator.onLine`, align React Query `staleTime` and `gcTime` on `BOOK_CONTENT_CACHE_TTL_MS` (`60m`), and fall back to local IndexedDB text on network timeouts (`BOOK_CONTENT_TIMEOUT_MS`).
 * @rationale Default React Query `online` mode pauses queries when the browser reports offline, breaking IndexedDB offline reading; `networkMode: 'always'` preserves local-first reading while enforcing territorial clearance and zero Project Gutenberg fallback.
 * @adr ADR-020, ADR-036, ADR-070, ADR-082, ADR-084, ADR-086
 */

import { useQuery } from '@tanstack/react-query';
import { sampleBookText } from '@/mocks/handlers';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { getOfflineBook, getOfflineBookRecord } from '@/lib/offline-storage';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { isBookPublicDomainInJurisdiction } from '@/lib/copyright-engine';
import { resolveBestAuthorListFromPools } from '@/lib/book-metadata';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { Author, Book } from '@/types/book.types';

export const BOOK_CONTENT_TIMEOUT_MS = 8000;
export const BOOK_CONTENT_CACHE_TTL_MS = 60 * 60 * 1000;

export interface LegalRestrictionDetails {
  country: string;
  rule: string;
  restrictingAuthor?: string;
  restrictingDeathYear?: number;
  publicDomainYear?: number;
  reason?: string;
}

export class LegalRestrictionError extends Error {
  public readonly isLegalRestriction = true;
  public readonly status = 451;
  public readonly details: LegalRestrictionDetails;

  constructor(details: LegalRestrictionDetails) {
    super(details.reason || 'This title is protected by copyright in your jurisdiction.');
    this.name = 'LegalRestrictionError';
    this.details = details;
  }
}

function resolveAuthoritativeLocalAuthors(
  bookId: number,
  recordAuthors?: (Author | string)[],
  isBrowser?: boolean
): (Author | string)[] | undefined {
  let primaryCandidates: ReadonlyArray<ReadonlyArray<Author | string> | null | undefined> = [
    recordAuthors,
  ];
  let bookPools: ReadonlyArray<ReadonlyArray<Pick<Book, 'id'> & { authors: (Author | string)[] }>> = [];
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
    }
    const shelfState = useBookshelfStore.getState();
    bookPools = [
      shelfState.savedBooks,
      shelfState.favoriteBooks,
      shelfState.recentBooks,
    ];
    positionAuthors = readerState.readingPositions[bookId]?.bookAuthors;
  }

  return resolveBestAuthorListFromPools({
    bookId,
    primaryCandidates,
    bookPools,
    positionAuthors,
    includeFeaturedFallback: true,
    requireLifespans: true,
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

    if (offlineText && offlineText.trim().length > 0) {
      if (clientCountry === 'US') {
        return offlineText;
      }

      const authors = resolveAuthoritativeLocalAuthors(bookId, record?.authors, isBrowser);
      if (authors && authors.length > 0) {
        const evaluation = isBookPublicDomainInJurisdiction({ authors }, clientCountry);
        if (!evaluation.isAllowed) {
          throw new LegalRestrictionError({
            country: clientCountry,
            rule: evaluation.rule,
            restrictingAuthor: evaluation.restrictingAuthor,
            restrictingDeathYear: evaluation.restrictingDeathYear,
            publicDomainYear: evaluation.publicDomainYear,
            reason: evaluation.reason,
          });
        }
        return offlineText;
      }

      if (allowWithoutLifespans) {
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

export async function fetchBookContent(url?: string, bookId?: number): Promise<string> {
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
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, BOOK_CONTENT_TIMEOUT_MS);

  try {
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
    return text;
  } catch (err: unknown) {
    if (err instanceof LegalRestrictionError) {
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
    queryFn: () => fetchBookContent(contentUrl, bookId),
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
