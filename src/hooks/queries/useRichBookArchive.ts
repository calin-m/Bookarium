'use client';

/**
 * @module src/hooks/queries/useRichBookArchive
 * @scope Client React Query hook (`useRichBookArchive`) fetching, unpacking, and lifecycle-managing sanitized `.epub` and `.html.zip` `ParsedRichArchive` payloads from IndexedDB `archiveBlob` or `/api/books/content`.
 * @invariant Read IndexedDB `record.archiveBlob` directly via `Blob.arrayBuffer()` (never `fetch(blobUrl)` to honor CSP `connect-src`), fall back to `/api/books/content?id=<bookId>&type=<epub|html_zip>` with `LegalRestrictionError` on `HTTP 451`, keep `parseRichArchive` one-time per volume (leaving font-size re-pagination pure in `useMemo`), and revoke all generated `blob:` image URLs deterministically on `bookId` changes and unmount.
 * @rationale Separating one-time archive unpacking from synchronous font-size pagination prevents `blob:` URL thrashing and memory leaks across typography adjustments and translation switches.
 * @adr ADR-020, ADR-084, ADR-089
 */

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { getOfflineBookRecord } from '@/lib/offline-storage';
import { parseRichArchive, type ParsedRichArchive } from '@/lib/epub/epub-reader';
import {
  BOOK_CONTENT_CACHE_TTL_MS,
  LegalRestrictionError,
  type LegalRestrictionDetails,
} from '@/hooks/queries/useBookContent';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';

export type RichArchiveFormat = 'epub' | 'html_zip';

async function fetchAndParseRichArchive(
  bookId: number,
  format: RichArchiveFormat,
  clientCountry: string
): Promise<ParsedRichArchive> {
  if (!Number.isInteger(bookId) || bookId <= 0) {
    throw new Error('A valid numeric bookId is required to open this archive.');
  }

  // 1. Check local IndexedDB binary archiveBlob first via Blob.arrayBuffer()
  try {
    const offlineRecord =
      typeof getOfflineBookRecord === 'function' ? await getOfflineBookRecord(bookId) : null;
    if (offlineRecord?.archiveBlob && offlineRecord.archiveBlob.size > 0) {
      const localFormat: RichArchiveFormat =
        offlineRecord.contentFormat === 'html_zip' ? 'html_zip' : format;
      const localBytes = new Uint8Array(await offlineRecord.archiveBlob.arrayBuffer());
      return await parseRichArchive(localBytes, localFormat, { createBlobUrls: true });
    }
  } catch {
    // Non-blocking fallback to network stream
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Connect to the internet to read this archive edition.');
  }

  const res = await fetch(
    `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${bookId}&type=${format}`
  );

  if (!res.ok) {
    if (res.status === 451) {
      let details: LegalRestrictionDetails = { country: clientCountry, rule: 'LIFE_70' };
      try {
        details = (await res.json()) as LegalRestrictionDetails;
      } catch {
        // Use default details
      }
      throw new LegalRestrictionError(details);
    }
    throw new Error(`Failed to fetch archive edition (${res.statusText || res.status}).`);
  }

  const arrayBuffer = await res.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  return await parseRichArchive(bytes, format, { createBlobUrls: true });
}

export function useRichBookArchive(
  bookId: number,
  format: RichArchiveFormat | null | undefined,
  options?: { enabled?: boolean }
) {
  const effectiveCountry = useJurisdictionStore((s) => s.overrideCountry || s.country || 'US');
  const isEnabled =
    Boolean(format === 'epub' || format === 'html_zip') &&
    Number.isInteger(bookId) &&
    bookId > 0 &&
    (options?.enabled ?? true);

  const query = useQuery<ParsedRichArchive>({
    queryKey: ['rich-book-archive', bookId, format ?? 'none', effectiveCountry],
    queryFn: () => fetchAndParseRichArchive(bookId, format as RichArchiveFormat, effectiveCountry),
    enabled: isEnabled,
    networkMode: 'always',
    staleTime: BOOK_CONTENT_CACHE_TTL_MS,
    gcTime: BOOK_CONTENT_CACHE_TTL_MS,
    retry: (failureCount, error) => {
      if (error instanceof LegalRestrictionError) return false;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      return failureCount < 1;
    },
  });

  // Deterministic blob: Object URL revocation on bookId/data change and unmount
  const archiveData = query.data;
  useEffect(() => {
    return () => {
      archiveData?.revokeAssetUrls();
    };
  }, [archiveData, bookId]);

  return query;
}
