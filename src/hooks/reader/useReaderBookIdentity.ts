'use client';

/**
 * @module src/hooks/reader/useReaderBookIdentity
 * @scope Focus Reader multi-pool book identity, author lifespan, position-metadata, and `content_format` resolver (`useReaderBookIdentity`).
 * @invariant Resolve book titles, contributor lifespans, and `contentFormat` across live catalog queries (`includeRestrictedMetadata: true`), authoritative SSR `initialBook` (treated as complete without requiring non-null author lifespans), local shelf pools (`hasCompleteLocalShelfBook`), raw Gutenberg text headers, and IndexedDB `getOfflineBookRecord` fallback (including `activeOfflineRecord?.contentFormat` ahead of `'txt'` and `isOfflineFormatPending` while an offline format probe is unsettled) so offline/direct links never revert to placeholder `"Anonymous"` or `"Volume #<id>"` labels, refetch undated works unnecessarily, or misroute unshelved offline `.epub`/`.html.zip` archives to plain-text mode.
 * @rationale Centralizing identity healing across all reader data pools preserves Core Principle 2 contributor lifespan accuracy and prevents format-routing regressions.
 * @adr ADR-036, ADR-086, ADR-087, ADR-089
 */

import { useState, useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useBooks } from '@/hooks/queries/useBooks';
import { extractGutenbergHeaderMetadata } from '@/lib/gutenberg-parser';
import {
  resolveBookMetadata,
  resolveBookOpeningSnippet,
  truncateTextAtWordBoundary,
  hasAuthorLifespans,
  isPlaceholderTitle,
  isPlaceholderAuthor,
} from '@/lib/book-metadata';
import {
  extractBookPositionMetadata,
  hasAuthenticPositionTitle,
} from '@/lib/reader-cloud-sync';
import { getOfflineBookRecord, type OfflineBookRecord } from '@/lib/offline-storage';
import { resolveBookTags } from '@/lib/book-tags';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import type { Book, BookContentFormat, CatalogBook } from '@/types/book.types';

export interface UseReaderBookIdentityParams {
  numericId: number;
  currentBook: CatalogBook | Book | null;
  initialBook?: CatalogBook | null;
  contentText?: string;
  isOffline: boolean;
}

/**
 * Coordinates multi-tier Focus Reader book identity resolution across the reader store, SSR initial
 * payload, local shelves, catalog API, raw Gutenberg text headers, and offline IndexedDB records.
 */
export function useReaderBookIdentity({
  numericId,
  currentBook,
  initialBook = null,
  contentText,
  isOffline,
}: UseReaderBookIdentityParams) {
  const { savedBooks, favoriteBooks, recentBooks } = useBookshelfStore(
    useShallow((s) => ({
      savedBooks: s.savedBooks,
      favoriteBooks: s.favoriteBooks,
      recentBooks: s.recentBooks,
    }))
  );

  const matchingInitialBook = initialBook && initialBook.id === numericId ? initialBook : null;
  const localShelfBook = useMemo(() => {
    if (numericId <= 0) return null;
    return (
      favoriteBooks.find((b) => b.id === numericId) ??
      savedBooks.find((b) => b.id === numericId) ??
      recentBooks.find((b) => b.id === numericId) ??
      null
    );
  }, [numericId, favoriteBooks, savedBooks, recentBooks]);

  const [offlineRecord, setOfflineRecord] = useState<OfflineBookRecord | null>(null);
  const [checkedOfflineBookId, setCheckedOfflineBookId] = useState<number | null>(null);
  const hasCompleteCurrentBook = Boolean(
    currentBook &&
      currentBook.id === numericId &&
      !isPlaceholderTitle(currentBook.title) &&
      hasAuthorLifespans(currentBook.authors)
  );
  const hasCompleteInitialBook = Boolean(
    matchingInitialBook &&
      !isPlaceholderTitle(matchingInitialBook.title) &&
      Array.isArray(matchingInitialBook.authors) &&
      matchingInitialBook.authors.length > 0
  );
  const hasCompleteLocalShelfBook = Boolean(
    localShelfBook &&
      !isPlaceholderTitle(localShelfBook.title) &&
      hasAuthorLifespans(localShelfBook.authors)
  );

  const { data: fetchedBooksData } = useBooks(
    {
      ids: numericId > 0 ? String(numericId) : '',
      page: 1,
      copyright: false,
      includeRestrictedMetadata: true,
    },
    {
      enabled:
        !isOffline &&
        numericId > 0 &&
        !hasCompleteCurrentBook &&
        !hasCompleteInitialBook &&
        !hasCompleteLocalShelfBook,
    }
  );

  const booksData = useMemo(() => {
    if (fetchedBooksData?.results?.some((book) => book.id === numericId)) {
      return fetchedBooksData;
    }
    if (matchingInitialBook) {
      return {
        count: 1,
        next: null,
        previous: null,
        results: [matchingInitialBook],
      };
    }
    if (localShelfBook) {
      return {
        count: 1,
        next: null,
        previous: null,
        results: [localShelfBook],
      };
    }
    return fetchedBooksData;
  }, [fetchedBooksData, matchingInitialBook, localShelfBook, numericId]);

  const extractedMeta = useMemo(() => {
    return extractGutenbergHeaderMetadata(contentText);
  }, [contentText]);

  const hasSynchronousIdentity = useMemo(() => {
    const syncIdentity = resolveBookMetadata({
      id: numericId,
      currentBook,
      booksData,
      localBook: localShelfBook,
      extractedMeta,
    });
    return !isPlaceholderTitle(syncIdentity.title) && !isPlaceholderAuthor(syncIdentity.author);
  }, [numericId, currentBook, booksData, localShelfBook, extractedMeta]);

  const knownSyncContentFormat: BookContentFormat | undefined =
    booksData?.results?.find((b) => b.id === numericId)?.content_format ??
    matchingInitialBook?.content_format ??
    localShelfBook?.content_format ??
    (currentBook?.id === numericId
      ? ('content_format' in currentBook && currentBook.content_format
          ? currentBook.content_format
          : 'contentFormat' in currentBook && currentBook.contentFormat
            ? currentBook.contentFormat
            : undefined)
      : undefined);

  useEffect(() => {
    if (
      numericId <= 0 ||
      (hasSynchronousIdentity && (!isOffline || knownSyncContentFormat)) ||
      typeof getOfflineBookRecord !== 'function'
    ) {
      return;
    }

    let cancelled = false;
    void Promise.resolve(getOfflineBookRecord(numericId))
      .then((record) => {
        if (!cancelled) {
          if (record && record.bookId === numericId) {
            setOfflineRecord(record);
          }
          setCheckedOfflineBookId(numericId);
        }
      })
      .catch(() => {
        // IndexedDB may be unavailable in restricted environments
        if (!cancelled) {
          setCheckedOfflineBookId(numericId);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [numericId, isOffline, hasSynchronousIdentity, knownSyncContentFormat]);

  const activeOfflineRecord =
    offlineRecord && offlineRecord.bookId === numericId ? offlineRecord : null;

  const offlineLocalBook = useMemo<Book | null>(() => {
    if (!activeOfflineRecord) return null;
    const normalizedAuthors = (activeOfflineRecord.authors || [])
      .map((a) => (typeof a === 'string' ? a : a?.name))
      .filter((name): name is string => Boolean(name));
    return {
      id: activeOfflineRecord.bookId,
      title: activeOfflineRecord.title,
      authors: normalizedAuthors,
      authorDetails: activeOfflineRecord.authors || [],
      ...(activeOfflineRecord.translators && activeOfflineRecord.translators.length > 0
        ? { translators: activeOfflineRecord.translators }
        : {}),
      subjects:
        activeOfflineRecord.subjects && activeOfflineRecord.subjects.length > 0
          ? activeOfflineRecord.subjects
          : [],
      languages:
        activeOfflineRecord.languages && activeOfflineRecord.languages.length > 0
          ? activeOfflineRecord.languages
          : ['en'],
      coverUrl: null,
      epubUrl: null,
      htmlUrl: null,
      txtUrl: null,
      downloadCount: 0,
    };
  }, [activeOfflineRecord]);

  const resolvedLocalBook = localShelfBook ?? offlineLocalBook;

  const resolvedIdentity = useMemo(() => {
    return resolveBookMetadata({
      id: numericId,
      currentBook,
      booksData,
      localBook: resolvedLocalBook,
      extractedMeta,
    });
  }, [numericId, currentBook, booksData, resolvedLocalBook, extractedMeta]);

  const positionBookMetadata = useMemo(() => {
    const currentBookCover =
      currentBook?.id === numericId
        ? ('formats' in currentBook ? currentBook.formats?.['image/jpeg'] : undefined) ??
          ('coverUrl' in currentBook ? currentBook.coverUrl : undefined) ??
          null
        : null;
    const apiCover =
      booksData?.results?.find((b) => b.id === numericId)?.formats?.['image/jpeg'] ??
      localShelfBook?.formats?.['image/jpeg'] ??
      matchingInitialBook?.formats?.['image/jpeg'] ??
      null;
    const primaryMeta = extractBookPositionMetadata(numericId, {
      id: numericId,
      title: resolvedIdentity.title,
      authors: resolvedIdentity.authors,
      coverUrl: apiCover ?? currentBookCover,
    });
    return hasAuthenticPositionTitle(primaryMeta.bookTitle) ||
      (primaryMeta.bookAuthors && primaryMeta.bookAuthors.length > 0)
      ? primaryMeta
      : undefined;
  }, [
    numericId,
    resolvedIdentity.title,
    resolvedIdentity.authors,
    booksData,
    localShelfBook,
    currentBook,
    matchingInitialBook,
  ]);

  const loadingSubjects = useMemo(() => {
    const tags = resolveBookTags(resolvedIdentity.subjects, resolvedIdentity.bookshelves);
    return tags.primaryDesktop.length > 0
      ? tags.primaryDesktop
      : resolvedIdentity.primarySubject
        ? [resolvedIdentity.primarySubject]
        : [];
  }, [resolvedIdentity.subjects, resolvedIdentity.bookshelves, resolvedIdentity.primarySubject]);

  const loadingOpeningHook = useMemo(() => {
    const rawSnippet = resolveBookOpeningSnippet(
      numericId,
      booksData?.results?.[0] ?? matchingInitialBook
    );
    return truncateTextAtWordBoundary(rawSnippet, 160);
  }, [numericId, booksData, matchingInitialBook]);

  const resolvedContentFormat: BookContentFormat =
    knownSyncContentFormat ?? activeOfflineRecord?.contentFormat ?? 'txt';

  const isOfflineFormatPending = Boolean(
    isOffline &&
      numericId > 0 &&
      !knownSyncContentFormat &&
      typeof getOfflineBookRecord === 'function' &&
      checkedOfflineBookId !== numericId
  );

  return {
    booksData,
    resolvedIdentity,
    positionBookMetadata,
    contentFormat: resolvedContentFormat,
    isOfflineFormatPending,
    bookTitle: resolvedIdentity.title,
    bookAuthor: resolvedIdentity.author,
    loadingSubjects,
    loadingOpeningHook,
  };
}
