/**
 * @module src/lib/catalog/book-hydrator
 * @scope Client & server primary-key and Edge-CDN-first batch catalog book metadata hydrators (`fetchCatalogBooksByIds`, `fetchCatalogBooksByIdsEdgeFirst`) with shared server metadata cache warming.
 * @invariant Deduplicate positive integer book IDs, check caller `localBookMap` and bounded `500`-entry / `10m` `clientBookHydrationCache` ahead of Edge CDN `/api/books?ids=...&include_restricted_metadata=true` fetches (`100`-ID canonical ascending chunks), fall back cleanly to batched `.in('id', chunk)` Supabase primary-key reads (`warmBookMetadataCache`) and bundled `FEATURED_HERO_BOOKS`, and expose `clearClientCatalogHydrationCache()` for deterministic test isolation.
 * @rationale Separating primary-key/Edge hydration from `SupabaseCatalogProvider` lets client stores (`useBookshelfStore`, `useReaderStore`, `bookshelf-cloud-sync`) hydrate lean metadata rows without pulling server-side catalog search classes or quote fixtures into client bundles.
 * @adr ADR-068, ADR-080, ADR-086, ADR-087
 */

import type { CatalogBook } from '@/types/book.types';
import type { DatabaseBook } from '@/types/database.types';
import type { createClient } from '@/lib/supabase/client';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { featuredHeroToCatalogBook } from '@/lib/book-metadata';
import { BoundedLruCache, getSharedBookMetadataCache } from '@/lib/bounded-lru';
import { CATALOG_METADATA_COLUMNS, mapDatabaseBookToCatalogBook } from './catalog-mappers';

const METADATA_WARM_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const BOOK_HYDRATION_CHUNK_SIZE = 100;
const MAX_CLIENT_HYDRATION_CACHE_ENTRIES = 500;
const CLIENT_HYDRATION_CACHE_TTL_MS = 10 * 60 * 1000;

interface ClientHydrationCacheEntry {
  book: CatalogBook;
  expiresAt: number;
}

const clientBookHydrationCache = new BoundedLruCache<number, ClientHydrationCacheEntry>({
  maxEntries: MAX_CLIENT_HYDRATION_CACHE_ENTRIES,
  isExpired: (entry, now) => entry.expiresAt <= now,
});

function readClientHydrationCache(id: number, now: number): CatalogBook | null {
  return clientBookHydrationCache.get(id, now)?.book ?? null;
}

function writeClientHydrationCache(book: CatalogBook, now: number): void {
  clientBookHydrationCache.set(book.id, {
    book,
    expiresAt: now + CLIENT_HYDRATION_CACHE_TTL_MS,
  });
}

/**
 * Warms the isolate-shared server metadata cache with hydrated `GenericBookInput` slices.
 */
export function warmBookMetadataCache(books: CatalogBook[]): void {
  if (!books || books.length === 0) return;
  const metadataCache = getSharedBookMetadataCache();
  const expiresAt = Date.now() + METADATA_WARM_TTL_MS;

  for (const book of books) {
    if (!book || typeof book.id !== 'number') continue;
    metadataCache.set(book.id, {
      book: {
        id: book.id,
        title: book.title,
        authors: book.authors,
        translators: book.translators,
        copyright: book.copyright,
      },
      expiresAt,
    });
  }
}

/**
 * Clears the bounded client-side in-memory catalog hydration cache.
 * Intended for deterministic test isolation and manual resets.
 */
export function clearClientCatalogHydrationCache(): void {
  clientBookHydrationCache.clear();
}

export interface EdgeFirstBookHydrationOptions {
  localBookMap?: ReadonlyMap<number, CatalogBook>;
  skipEdge?: boolean;
}

/**
 * Reusable client-side Edge-CDN-first batch book metadata hydrator.
 * Resolves IDs from optional local store maps and a bounded 10-minute/500-entry
 * in-memory cache first, then queries canonical ascending-sorted 100-ID chunks via
 * `/api/books?ids=...&include_restricted_metadata=true` (`s-maxage=604800`,
 * `Vary: Accept-Encoding`), falling back automatically to direct `fetchCatalogBooksByIds`
 * and bundled `FEATURED_HERO_BOOKS` if any Edge chunk fails or runs outside the browser.
 */
export async function fetchCatalogBooksByIdsEdgeFirst(
  supabase: ReturnType<typeof createClient>,
  bookIds: Iterable<number>,
  options?: EdgeFirstBookHydrationOptions
): Promise<Map<number, CatalogBook>> {
  const uniqueIds = Array.from(
    new Set(
      Array.from(bookIds).filter((id): id is number => Number.isInteger(id) && id > 0)
    )
  ).sort((a, b) => a - b);

  const result = new Map<number, CatalogBook>();
  if (uniqueIds.length === 0) return result;

  const now = Date.now();
  const missingIds: number[] = [];

  for (const id of uniqueIds) {
    const localBook = options?.localBookMap?.get(id);
    if (localBook) {
      result.set(id, localBook);
      continue;
    }
    const cachedBook = readClientHydrationCache(id, now);
    if (cachedBook) {
      result.set(id, cachedBook);
      continue;
    }
    missingIds.push(id);
  }

  if (missingIds.length === 0) return result;

  const canUseEdgeFetch =
    !options?.skipEdge &&
    typeof window !== 'undefined' &&
    typeof fetch === 'function';

  const fallbackIds: number[] = [];

  if (canUseEdgeFetch) {
    for (let i = 0; i < missingIds.length; i += BOOK_HYDRATION_CHUNK_SIZE) {
      const chunk = missingIds.slice(i, i + BOOK_HYDRATION_CHUNK_SIZE);
      try {
        const res = await fetch(
          `/api/books?ids=${chunk.join(',')}&include_restricted_metadata=true`
        );
        if (!res.ok) {
          fallbackIds.push(...chunk);
          continue;
        }
        const payload = (await res.json()) as { results?: unknown };
        if (!payload || !Array.isArray(payload.results)) {
          fallbackIds.push(...chunk);
          continue;
        }
        const fetchNow = Date.now();
        for (const item of payload.results) {
          if (item && typeof item === 'object' && typeof (item as CatalogBook).id === 'number') {
            const book = item as CatalogBook;
            result.set(book.id, book);
            writeClientHydrationCache(book, fetchNow);
          }
        }
      } catch {
        fallbackIds.push(...chunk);
      }
    }
  } else {
    fallbackIds.push(...missingIds);
  }

  if (fallbackIds.length > 0) {
    const directMap = await fetchCatalogBooksByIds(supabase, fallbackIds);
    const fallbackNow = Date.now();
    directMap.forEach((book, id) => {
      result.set(id, book);
      writeClientHydrationCache(book, fallbackNow);
    });
  }

  for (const id of uniqueIds) {
    if (!result.has(id)) {
      const hero = FEATURED_HERO_BOOKS.find((h) => h.id === id);
      if (hero) {
        result.set(id, featuredHeroToCatalogBook(hero));
      }
    }
  }

  return result;
}

/**
 * Batch-hydrates authoritative `CatalogBook` metadata from `public.books` via primary-key
 * `.in('id', chunk)` lookups (`100` IDs/chunk), warming the shared metadata cache and
 * falling back gracefully to bundled `FEATURED_HERO_BOOKS` when offline or unmocked.
 */
export async function fetchCatalogBooksByIds(
  supabase: ReturnType<typeof createClient>,
  bookIds: Iterable<number>
): Promise<Map<number, CatalogBook>> {
  const uniqueIds = Array.from(
    new Set(
      Array.from(bookIds).filter((id): id is number => Number.isInteger(id) && id > 0)
    )
  );
  const result = new Map<number, CatalogBook>();
  if (uniqueIds.length === 0) return result;

  try {
    const booksTable = supabase?.from?.('books');
    if (booksTable && typeof booksTable.select === 'function') {
      for (let i = 0; i < uniqueIds.length; i += BOOK_HYDRATION_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + BOOK_HYDRATION_CHUNK_SIZE);
        const selectQuery = booksTable.select(CATALOG_METADATA_COLUMNS);
        if (!selectQuery || typeof selectQuery.in !== 'function') break;
        const { data, error } = await selectQuery.in('id', chunk);
        if (!error && Array.isArray(data)) {
          const mappedChunk: CatalogBook[] = [];
          for (const rawRow of data) {
            if (rawRow && typeof rawRow.id === 'number') {
              const mapped = mapDatabaseBookToCatalogBook(rawRow as DatabaseBook);
              result.set(mapped.id, mapped);
              mappedChunk.push(mapped);
            }
          }
          if (mappedChunk.length > 0) {
            warmBookMetadataCache(mappedChunk);
          }
        }
      }
    }
  } catch {
    // Fail open: offline or unmocked clients fall back cleanly to local/featured metadata
  }

  for (const id of uniqueIds) {
    if (!result.has(id)) {
      const hero = FEATURED_HERO_BOOKS.find((h) => h.id === id);
      if (hero) {
        result.set(id, featuredHeroToCatalogBook(hero));
      }
    }
  }

  return result;
}
