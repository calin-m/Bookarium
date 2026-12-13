import { renderHook } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useOfflineCatalogFallback } from './useOfflineCatalogFallback';
import type { CatalogBook } from '@/types/book.types';

describe('useOfflineCatalogFallback', () => {
  const sampleBooks: CatalogBook[] = [
    {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Domestic fiction', 'Courtship'],
      bookshelves: ['Best Books Ever Listings'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
    },
    {
      id: 2701,
      title: 'Moby-Dick; or, The Whale',
      authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
      translators: [],
      subjects: ['Whaling', 'Sea stories'],
      bookshelves: ['Adventure'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 35000,
    },
  ];

  it('returns empty results when online and filters/sorts/paginates downloaded books when offline', () => {
    const { result: onlineResult } = renderHook(() =>
      useOfflineCatalogFallback({
        isOffline: false,
        resolvedOfflineBooks: sampleBooks,
        search: '',
        topic: '',
        language: '',
        sort: 'popular',
        page: 1,
        pageSize: 8,
      })
    );
    expect(onlineResult.current.filteredOfflineCatalogBooks).toHaveLength(0);

    const { result: offlineFiltered } = renderHook(() =>
      useOfflineCatalogFallback({
        isOffline: true,
        resolvedOfflineBooks: sampleBooks,
        search: '',
        topic: 'Whaling',
        language: 'en',
        authorYearStart: 1800,
        authorYearEnd: 1900,
        sort: 'ascending',
        page: 1,
        pageSize: 1,
      })
    );
    expect(offlineFiltered.current.filteredOfflineCatalogBooks).toHaveLength(1);
    expect(offlineFiltered.current.paginatedOfflineCatalogBooks[0].id).toBe(2701);
    expect(offlineFiltered.current.hasNextOfflinePage).toBe(false);

    // Exact #ID lookup finds only matching offline volume
    const { result: idFiltered } = renderHook(() =>
      useOfflineCatalogFallback({
        isOffline: true,
        resolvedOfflineBooks: sampleBooks,
        search: '#1342',
        topic: '',
        language: '',
        sort: 'popular',
        page: 1,
        pageSize: 8,
      })
    );
    expect(idFiltered.current.filteredOfflineCatalogBooks).toHaveLength(1);
    expect(idFiltered.current.filteredOfflineCatalogBooks[0].id).toBe(1342);

    // Comma-separated bookshelf matching and undated / out-of-range author lifespan exclusion
    const mixedAuthorBooks: CatalogBook[] = [
      ...sampleBooks,
      {
        ...sampleBooks[0],
        id: 5001,
        authors: [],
        bookshelves: ['Adventure'],
      },
      {
        ...sampleBooks[0],
        id: 5002,
        authors: [{ name: 'Undated Scribe', birth_year: null, death_year: null }],
        bookshelves: ['Adventure'],
      },
    ];
    const { result: shelfAndEraFiltered } = renderHook(() =>
      useOfflineCatalogFallback({
        isOffline: true,
        resolvedOfflineBooks: mixedAuthorBooks,
        search: '',
        topic: '',
        bookshelf: ' Adventure , Mystery ',
        language: '',
        authorYearStart: 1900,
        authorYearEnd: 1950,
        sort: 'popular',
        page: 1,
        pageSize: 8,
      })
    );
    // All Adventure entries either lack author lifespans or died before 1900 (1891 < 1900)
    expect(shelfAndEraFiltered.current.filteredOfflineCatalogBooks).toHaveLength(0);

    const { result: matchingShelfAndLaterEra } = renderHook(() =>
      useOfflineCatalogFallback({
        isOffline: true,
        resolvedOfflineBooks: mixedAuthorBooks,
        search: '',
        topic: '',
        bookshelf: 'best books ever listings, adventure',
        language: '',
        authorYearStart: 1700,
        authorYearEnd: 1800,
        sort: 'popular',
        page: 1,
        pageSize: 8,
      })
    );
    // Excludes Melville (birth 1819 > 1800) and undated entries, matching Pride and Prejudice (1775-1817)
    expect(matchingShelfAndLaterEra.current.filteredOfflineCatalogBooks.map((b) => b.id)).toEqual([
      1342,
    ]);
  });
});

