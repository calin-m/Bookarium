/**
 * @module
 * @scope Background metadata recovery hook (`useCollectionAutoHeal`) healing missing author lifespans
 *        and titles across Bookshelf, Favorites, Reading Positions, Annotations, and IndexedDB offline books.
 * @invariant Synchronously enrich matching `FEATURED_HERO_BOOKS` and sparse `readingPositions` from local collections (`savedBooks`, `favoriteBooks`, `recentBooks`) first, then batch remaining incomplete IDs (including `"Volume #<id>"` placeholder titles via `isBookIncomplete` and `!hasAuthenticPositionTitle(pos?.bookTitle) || !hasAuthorLifespans(pos?.bookAuthors)`) into a single canonical ascending-sorted `/api/books?ids=...` request (bounded to `MAX_AUTO_HEAL_IDS_BATCH`) gated by `hasMounted` and `!isOffline`.
 * @invariant Record queried book IDs inside `sessionStorage` (`bookarium_auto_heal_attempted`) and guard store/offline patching behind `patchOfflineBookAuthors` so un-annotated works never trigger infinite refetch loops or metadata regressions.
 * @rationale Older localStorage snapshots or sparse mobile sync records may omit author lifespan bounds needed for non-US copyright evaluation or lose titles/authors on direct client navigation; session-bounded batch healing repairs them silently without UI blocking or redundant DB reads.
 * @adr ADR-070, ADR-071
 */

import { useState, useMemo, useEffect, useRef } from 'react';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore, type BookReadingPosition } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useBooks } from '@/hooks/queries/useBooks';
import { useHasMounted } from '@/hooks/useHasMounted';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import {
  hasAuthorLifespans,
  hasAuthenticAuthors,
  featuredHeroToCatalogBook,
  isPlaceholderTitle,
} from '@/lib/book-metadata';
import {
  hasAuthenticPositionTitle,
  hasAuthenticPositionAuthors,
} from '@/lib/reader-cloud-sync';
import { patchOfflineBookAuthors } from '@/lib/offline-storage';
import { formatAuthorNames } from '@/lib/utils';
import type { CatalogBook } from '@/types/book.types';

const MAX_AUTO_HEAL_IDS_BATCH = 100;

export interface CollectionAutoHealResult {
  isHealing: boolean;
  missingFavoriteIds: number[];
  incompleteSavedIds: number[];
  totalMissingCount: number;
}

function isBookIncomplete(b: CatalogBook): boolean {
  return isPlaceholderTitle(b.title) || !hasAuthorLifespans(b.authors) || !b.content_format;
}

function isPositionIncomplete(bookAuthors?: string[]): boolean {
  return !hasAuthorLifespans(bookAuthors);
}

function isReadingPositionIncomplete(pos?: BookReadingPosition | null): boolean {
  return (
    !hasAuthenticPositionTitle(pos?.bookTitle) ||
    !hasAuthorLifespans(pos?.bookAuthors)
  );
}

function findFeaturedHero(bookId: number) {
  return FEATURED_HERO_BOOKS.find(
    (h) => h.id === bookId && (h.authorBirthYear ?? h.authorDeathYear) != null
  );
}

/**
 * Unified Collection Auto-Healing Hook.
 * Scans user collections (Bookshelf, Favorites, and Reading Positions) for volumes with missing or incomplete metadata,
 * performs a single deduplicated batch request to /api/books?ids=...,
 * and enriches local & cloud stores with authoritative author lifespans and book structures.
 */
export function useCollectionAutoHeal(): CollectionAutoHealResult {
  const hasMounted = useHasMounted();
  const { isOffline } = useNetworkStatus();

  const favoriteBookIds = useBookshelfStore((s) => s.favoriteBookIds);
  const favoriteBooks = useBookshelfStore((s) => s.favoriteBooks);
  const savedBooks = useBookshelfStore((s) => s.savedBooks);
  const recentBooks = useBookshelfStore((s) => s.recentBooks);
  const readingPositions = useReaderStore((s) => s.readingPositions);
  const annotations = useAnnotationStore((s) => s.annotations);
  const fellowAnnotations = useAnnotationStore((s) => s.fellowAnnotations);
  const symposiums = useFellowshipStore((s) => s.symposiums);

  // Track book IDs queried this session to prevent infinite re-query loops on authors without known lifespans
  const [attemptedHealIds, setAttemptedHealIds] = useState<Set<number>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('bookarium_auto_heal_attempted');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            return new Set<number>(parsed);
          }
        }
      } catch {
        // Fallback to in-memory set on storage restriction
      }
    }
    return new Set<number>();
  });
  const [prevResults, setPrevResults] = useState<unknown>(null);

  // Fast-path synchronous healing for featured hero books and sparse reading positions from local stores
  useEffect(() => {
    if (!hasMounted) return;
    const candidateIds = new Set<number>();
    const existingFormats = new Map<number, Record<string, string>>();
    const existingDownloads = new Map<number, number>();
    const localShelfById = new Map<number, CatalogBook>();

    for (const b of recentBooks) {
      if (b?.id) localShelfById.set(b.id, b);
    }
    for (const b of savedBooks) {
      if (b?.id) localShelfById.set(b.id, b);
      if (isBookIncomplete(b)) {
        candidateIds.add(b.id);
        existingFormats.set(b.id, b.formats || {});
        existingDownloads.set(b.id, b.download_count || 0);
      }
    }
    for (const b of favoriteBooks) {
      if (b?.id) localShelfById.set(b.id, b);
      if (isBookIncomplete(b)) {
        candidateIds.add(b.id);
        if (!existingFormats.has(b.id)) existingFormats.set(b.id, b.formats || {});
        if (!existingDownloads.has(b.id)) existingDownloads.set(b.id, b.download_count || 0);
      }
    }
    const positionsToEnrichFromLocal: CatalogBook[] = [];
    for (const [idStr, pos] of Object.entries(readingPositions)) {
      const id = Number(idStr);
      if (!Number.isNaN(id) && pos && isReadingPositionIncomplete(pos)) {
        candidateIds.add(id);
        const localBook = localShelfById.get(id);
        if (localBook) {
          const canHealTitle =
            !hasAuthenticPositionTitle(pos.bookTitle) &&
            !isPlaceholderTitle(localBook.title);
          const canHealAuthors =
            !hasAuthenticPositionAuthors(pos.bookAuthors) &&
            hasAuthenticAuthors(localBook.authors);
          const canHealLifespans =
            !hasAuthorLifespans(pos.bookAuthors) &&
            hasAuthorLifespans(localBook.authors);
          if (canHealTitle || canHealAuthors || canHealLifespans) {
            positionsToEnrichFromLocal.push(localBook);
          }
        }
      }
    }
    for (const ann of [...annotations, ...fellowAnnotations]) {
      const id = ann?.bookId;
      if (id && id > 0 && (!ann.bookTitle || !ann.bookAuthor || isPositionIncomplete([ann.bookAuthor]))) {
        candidateIds.add(id);
      }
    }
    for (const sym of symposiums) {
      const id = sym?.book_id;
      if (id && id > 0) {
        candidateIds.add(id);
      }
    }

    if (positionsToEnrichFromLocal.length > 0) {
      useReaderStore.getState().enrichReadingPositions(positionsToEnrichFromLocal);
    }

    if (candidateIds.size === 0) return;

    const heroBooksToEnrich: CatalogBook[] = [];
    for (const id of candidateIds) {
      const hero = findFeaturedHero(id);
      if (hero) {
        heroBooksToEnrich.push(
          featuredHeroToCatalogBook(hero, {
            formats: existingFormats.get(hero.id) || {},
            downloadCount: existingDownloads.get(hero.id) || 0,
          })
        );
      }
    }
    if (heroBooksToEnrich.length > 0) {
      useBookshelfStore.getState().enrichSavedBooks(heroBooksToEnrich);
      useReaderStore.getState().enrichReadingPositions(heroBooksToEnrich);
      for (const book of heroBooksToEnrich) {
        const author = formatAuthorNames(book.authors);
        useAnnotationStore.getState().updateBookMetadata(book.id, book.title, author);
        if (book.authors?.length) {
          void patchOfflineBookAuthors(book.id, book.authors);
        }
      }
    }
  }, [hasMounted, savedBooks, favoriteBooks, recentBooks, readingPositions, annotations, fellowAnnotations, symposiums]);

  // 1. Detect favorite IDs in localStorage/cloud that lack full book metadata or author lifespans
  const missingFavoriteIds = useMemo(() => {
    if (!hasMounted) return [];
    const knownIds = new Set(favoriteBooks.map((b) => b.id));
    const missing = new Set<number>(favoriteBookIds.filter((id) => !knownIds.has(id)));
    for (const b of favoriteBooks) {
      if (attemptedHealIds.has(b.id)) continue;
      if (isBookIncomplete(b)) {
        if (findFeaturedHero(b.id)) continue;
        missing.add(b.id);
      }
    }
    return Array.from(missing);
  }, [favoriteBookIds, favoriteBooks, attemptedHealIds, hasMounted]);

  // 2. Detect saved books, active bookmarks, annotations, and symposiums that lack author lifespan metadata
  const incompleteSavedIds = useMemo(() => {
    if (!hasMounted) return [];
    const ids = new Set<number>();
    const completeBookIds = new Set<number>();

    for (const b of savedBooks) {
      if (!isBookIncomplete(b)) {
        completeBookIds.add(b.id);
        continue;
      }
      if (attemptedHealIds.has(b.id) || findFeaturedHero(b.id)) continue;
      ids.add(b.id);
    }

    for (const b of favoriteBooks) {
      if (!isBookIncomplete(b) && !isPlaceholderTitle(b.title)) completeBookIds.add(b.id);
    }
    for (const b of recentBooks) {
      if (!isBookIncomplete(b) && !isPlaceholderTitle(b.title)) completeBookIds.add(b.id);
    }

    for (const [idStr, pos] of Object.entries(readingPositions)) {
      const id = Number(idStr);
      if (Number.isNaN(id) || !pos || attemptedHealIds.has(id) || completeBookIds.has(id)) continue;
      if (isReadingPositionIncomplete(pos)) {
        if (findFeaturedHero(id)) continue;
        ids.add(id);
      } else {
        completeBookIds.add(id);
      }
    }

    for (const ann of [...annotations, ...fellowAnnotations]) {
      const id = ann?.bookId;
      if (!id || id <= 0 || attemptedHealIds.has(id) || completeBookIds.has(id)) continue;
      if (!ann.bookTitle || !ann.bookAuthor || isPositionIncomplete([ann.bookAuthor])) {
        if (findFeaturedHero(id)) continue;
        ids.add(id);
      }
    }

    for (const sym of symposiums) {
      const id = sym?.book_id;
      if (!id || id <= 0 || attemptedHealIds.has(id) || completeBookIds.has(id)) continue;
      if (findFeaturedHero(id)) continue;
      ids.add(id);
    }

    return Array.from(ids);
  }, [
    savedBooks,
    favoriteBooks,
    recentBooks,
    readingPositions,
    annotations,
    fellowAnnotations,
    symposiums,
    attemptedHealIds,
    hasMounted,
  ]);

  // 3. Combine, deduplicate, and canonically sort all IDs requiring fresh upstream metadata for Edge CDN key alignment
  const combinedMissingIds = useMemo(() => {
    const set = new Set<number>([...missingFavoriteIds, ...incompleteSavedIds]);
    return Array.from(set).sort((a, b) => a - b);
  }, [missingFavoriteIds, incompleteSavedIds]);

  const missingIdsParam =
    combinedMissingIds.length > 0
      ? combinedMissingIds.slice(0, MAX_AUTO_HEAL_IDS_BATCH).join(',')
      : undefined;

  // 4. Single batched query to /api/books?ids=... (dormant when combinedMissingIds is empty or offline)
  const { data: missingBooksData, isLoading: isHealing } = useBooks(
    missingIdsParam ? { ids: missingIdsParam, includeRestrictedMetadata: true } : undefined,
    { enabled: Boolean(missingIdsParam) && !isOffline }
  );

  // Adjust attempted heal session tracking during render when fresh upstream books arrive
  if (missingBooksData?.results && missingBooksData.results !== prevResults) {
    setPrevResults(missingBooksData.results);
    const freshResults = missingBooksData.results;
    const idsToRecord = [...freshResults.map((b) => b.id), ...combinedMissingIds];
    const newHealedIds = idsToRecord.filter((id) => !attemptedHealIds.has(id));
    if (newHealedIds.length > 0) {
      const next = new Set(attemptedHealIds);
      for (const id of newHealedIds) next.add(id);
      setAttemptedHealIds(next);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.setItem('bookarium_auto_heal_attempted', JSON.stringify(Array.from(next)));
        } catch {
          // Ignore storage quota/access errors
        }
      }
    }
  }

  // 5. Rehydrate and enrich stores when fresh books arrive (reference-guarded)
  const lastProcessedResultsRef = useRef<unknown>(null);

  useEffect(() => {
    if (!missingBooksData?.results || missingBooksData.results.length === 0) return;
    if (lastProcessedResultsRef.current === missingBooksData.results) return;
    lastProcessedResultsRef.current = missingBooksData.results;

    const freshResults = missingBooksData.results;

    // All enrichment methods are internally idempotent and self-guarded
    useBookshelfStore.getState().syncFavoriteBooks(freshResults);
    useBookshelfStore.getState().enrichSavedBooks(freshResults);
    useReaderStore.getState().enrichReadingPositions(freshResults);
    for (const book of freshResults) {
      const author = book.authors ? formatAuthorNames(book.authors) : undefined;
      useAnnotationStore.getState().updateBookMetadata(book.id, book.title, author);
      if (book.authors?.length) {
        void patchOfflineBookAuthors(book.id, book.authors);
      }
    }
  }, [missingBooksData?.results]);

  return {
    isHealing: Boolean(missingIdsParam && isHealing),
    missingFavoriteIds,
    incompleteSavedIds,
    totalMissingCount: combinedMissingIds.length,
  };
}

