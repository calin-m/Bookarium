'use client';

/**
 * @module src/hooks/useOfflineCatalogFallback
 * @scope Adaptive offline catalog query, smart-search, topic/language/author-era filtering, sorting, and pagination hook over local IndexedDB books (`useOfflineCatalogFallback`).
 * @invariant Activate filtering solely when `isOffline` is true (returning an empty list when online), mirror catalog `filterBooksSmart`, multi-topic, multi-language, author era, and `sort` semantics over `resolvedOfflineBooks`, and slice deterministic `(page - 1) * pageSize` pages locally without network traffic.
 * @rationale Maintaining search, filter, and pagination parity for offline IndexedDB volumes preserves Core Principle 3 offline-first browsing resilience when connectivity drops.
 * @adr ADR-020, ADR-069, ADR-086
 */

import { useMemo } from 'react';
import { expandTopicTokens } from '@/config/catalog-filters';
import type { CatalogBook } from '@/types/book.types';
import { filterBooksSmart } from '@/lib/smart-search';

export interface UseOfflineCatalogFallbackParams {
  isOffline: boolean;
  resolvedOfflineBooks: CatalogBook[];
  search: string;
  topic: string;
  bookshelf?: string;
  language: string;
  authorYearStart?: number;
  authorYearEnd?: number;
  sort: string;
  page: number;
  pageSize: number;
}

export function useOfflineCatalogFallback({
  isOffline,
  resolvedOfflineBooks,
  search,
  topic,
  bookshelf = '',
  language,
  authorYearStart,
  authorYearEnd,
  sort,
  page,
  pageSize,
}: UseOfflineCatalogFallbackParams) {
  const filteredOfflineCatalogBooks = useMemo(() => {
    if (!isOffline) return [];
    let list = filterBooksSmart(resolvedOfflineBooks, search);
    if (topic.trim()) {
      const topics = expandTopicTokens(topic);
      if (topics.length > 0) {
        list = list.filter((b) =>
          [...b.subjects, ...b.bookshelves].some((s) => {
            const lower = s.toLowerCase();
            return topics.some((t) => lower.includes(t));
          })
        );
      }
    }
    if (bookshelf.trim()) {
      const shelves = new Set(
        bookshelf
          .split(',')
          .map((item) => item.trim().toLowerCase())
          .filter(Boolean)
      );
      if (shelves.size > 0) {
        list = list.filter((b) =>
          (b.bookshelves || []).some((entry) => shelves.has(entry.toLowerCase()))
        );
      }
    }
    if (language.trim()) {
      const langs = language
        .split(',')
        .map((l) => l.trim().toLowerCase())
        .filter(Boolean);
      if (langs.length > 0) {
        list = list.filter((b) =>
          b.languages.some((l) => langs.includes(l.toLowerCase()))
        );
      }
    }
    if (authorYearStart !== undefined || authorYearEnd !== undefined) {
      list = list.filter((b) => {
        const author = b.authors?.[0];
        if (!author) return false;
        const birthYear = author.birth_year;
        const deathYear = author.death_year;
        const spanStart = birthYear ?? deathYear;
        const spanEnd = deathYear ?? birthYear;
        if (
          spanStart === null ||
          spanStart === undefined ||
          spanEnd === null ||
          spanEnd === undefined
        ) {
          return false;
        }
        if (authorYearStart !== undefined && spanEnd < authorYearStart) return false;
        if (authorYearEnd !== undefined && spanStart > authorYearEnd) return false;
        return true;
      });
    }
    if (sort === 'ascending') {
      return [...list].sort((a, b) => a.id - b.id);
    }
    if (sort === 'descending') {
      return [...list].sort((a, b) => b.id - a.id);
    }
    return [...list].sort((a, b) => (b.download_count || 0) - (a.download_count || 0));
  }, [
    isOffline,
    resolvedOfflineBooks,
    search,
    topic,
    bookshelf,
    language,
    authorYearStart,
    authorYearEnd,
    sort,
  ]);

  const offlineSliceStart = (page - 1) * pageSize;
  const offlineSliceEnd = offlineSliceStart + pageSize;
  const paginatedOfflineCatalogBooks = useMemo(
    () => filteredOfflineCatalogBooks.slice(offlineSliceStart, offlineSliceEnd),
    [filteredOfflineCatalogBooks, offlineSliceStart, offlineSliceEnd]
  );

  return {
    filteredOfflineCatalogBooks,
    paginatedOfflineCatalogBooks,
    offlineSliceStart,
    offlineSliceEnd,
    hasNextOfflinePage: offlineSliceEnd < filteredOfflineCatalogBooks.length,
  };
}
