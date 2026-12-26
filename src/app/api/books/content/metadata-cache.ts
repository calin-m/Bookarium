/**
 * @module src/app/api/books/content/metadata-cache
 * @scope Server-side shared LRU metadata (`MAX_METADATA_CACHE_ENTRIES` = `MAX_SHARED_BOOK_METADATA_ENTRIES` via `getSharedBookMetadataCache()`) and bounded `BoundedLruCache` plain-text (`MAX_CACHED_BOOKS`, `MAX_CACHEABLE_BOOK_CHARS`, `CACHE_TTL_MS`) caches powering `/api/books/content` copyright resolution and private Cloudflare R2 streaming across Supabase and curated fixtures.
 * @invariant Reuse shared `globalThis.__bookariumMetadataCache` via `getSharedBookMetadataCache()` (`bounded-lru.ts`), track confirmed missing volumes (`bookNotFoundLruCache`) alongside transient configured Supabase errors via `resolveBookMetadataStatus()` / `consumeBookMetadataStatus()`, coalesce concurrent cold misses via `coalesceInFlight` (`inFlightMetadataLookups`) backed by a 24h `createOptionalDataCache` (`bookarium-content-metadata-v1`, throwing `MetadataNotFoundSentinel` / `MetadataUnavailableSentinel` so neither missing rows nor outages persist in Next.js Data Cache), and back `bookContentLruCache` with `BoundedLruCache` (`MAX_CACHED_BOOKS` FIFO-LRU eviction), skipping empty or oversized (`> MAX_CACHEABLE_BOOK_CHARS`) payloads cleanly.
 * @invariant Enrich Supabase book metadata missing author lifespans from `FEATURED_HERO_BOOKS` (`enrichWithFeaturedLifespans`) after filtering malformed JSONB elements (`sanitizeMetadataContributors`) and distinguish `'found' | 'not_found' | 'unavailable' | 'unconfigured'` outcomes cleanly via `resolveBookMetadataStatus` / `resolveBookMetadata` without throwing.
 * @rationale Sharing `BoundedLruCache` primitives and server metadata entries across routes keeps serverless cold/warm invocations predictable without risking OOM memory spikes on massive omnibus volumes.
 * @adr ADR-036, ADR-070, ADR-082, ADR-084, ADR-086
 */

import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import {
  BoundedLruCache,
  MAX_SHARED_BOOK_METADATA_ENTRIES,
  coalesceInFlight,
  getSharedBookMetadataCache,
  type SharedBookMetadataCacheEntry,
} from '@/lib/bounded-lru';
import type { Author } from '@/types/book.types';
import { parseLifespansFromName, type GenericBookInput } from '@/lib/copyright-engine';
import { createOptionalDataCache } from '@/lib/server-data-cache';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type CachedMetadata = SharedBookMetadataCacheEntry;

export interface CachedBookContentEntry {
  text: string;
  source: 'r2';
  cachedAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const NEGATIVE_NOT_FOUND_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_METADATA_CACHE_ENTRIES = MAX_SHARED_BOOK_METADATA_ENTRIES;
const MAX_NEGATIVE_NOT_FOUND_ENTRIES = 500;
const MAX_CACHED_BOOKS = 20;
export const MAX_CACHEABLE_BOOK_CHARS = 1_800_000;

export type BookMetadataResolution =
  | {
      status: 'found';
      book: GenericBookInput;
      contentFormat?: 'txt' | 'epub' | 'html_zip' | 'none' | null;
    }
  | { status: 'not_found' }
  | { status: 'unavailable' }
  | { status: 'unconfigured' };

const bookMetadataCache = getSharedBookMetadataCache();
const bookNotFoundLruCache = new BoundedLruCache<number, number>({
  maxEntries: MAX_NEGATIVE_NOT_FOUND_ENTRIES,
  globalKey: '__bookariumBookNotFoundLruCache',
  isExpired: (expiresAt, now) => now > expiresAt,
});
const bookContentLruCache = new BoundedLruCache<number, CachedBookContentEntry>({
  maxEntries: MAX_CACHED_BOOKS,
  globalKey: '__bookariumContentLruCache',
  isExpired: (entry, now) => now - entry.cachedAt > CACHE_TTL_MS,
});

export function getCachedBookContent(bookId: number): CachedBookContentEntry | undefined {
  return bookContentLruCache.get(bookId);
}

export function setCachedBookContent(
  bookId: number,
  text: string,
  source: 'r2'
): void {
  if (!text || text.length > MAX_CACHEABLE_BOOK_CHARS) {
    return;
  }
  bookContentLruCache.set(bookId, {
    text,
    source,
    cachedAt: Date.now(),
  });
}

export function clearBookContentCache(): void {
  bookContentLruCache.clear();
}

function getFeaturedHeroFallback(bookId: number): GenericBookInput | null {
  const hero = FEATURED_HERO_BOOKS.find((h) => h.id === bookId);
  if (hero && (hero.authorBirthYear != null || hero.authorDeathYear != null)) {
    return {
      id: hero.id,
      title: hero.title,
      authors: [
        {
          name: hero.author,
          birth_year: hero.authorBirthYear ?? null,
          death_year: hero.authorDeathYear ?? null,
        },
      ],
      translators: [],
      copyright: false,
    };
  }
  return null;
}

function sanitizeMetadataContributors(rawContributors: unknown): Author[] {
  if (!Array.isArray(rawContributors)) return [];
  const clean: Author[] = [];
  for (const item of rawContributors) {
    if (typeof item === 'string') {
      clean.push({ name: item, birth_year: null, death_year: null });
    } else if (
      item !== null &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof (item as { name?: unknown }).name === 'string'
    ) {
      clean.push(item as Author);
    }
  }
  return clean;
}

function enrichWithFeaturedLifespans(bookId: number, book: GenericBookInput): GenericBookInput {
  const hasLifespans = Boolean(
    book.authors?.some((a) => {
      if (!a) return false;
      if (typeof a !== 'string' && (a.birth_year != null || a.death_year != null)) return true;
      const parsed = parseLifespansFromName(typeof a === 'string' ? a : a.name);
      return parsed.birthYear != null || parsed.deathYear != null;
    })
  );

  if (hasLifespans) return book;

  const fallback = getFeaturedHeroFallback(bookId);
  return fallback ? { ...book, authors: fallback.authors } : book;
}

const inFlightMetadataLookups = new Map<number, Promise<BookMetadataResolution>>();

class MetadataNotFoundSentinel extends Error {
  constructor(bookId: number) {
    super(`METADATA_NOT_FOUND:${bookId}`);
    this.name = 'MetadataNotFoundSentinel';
  }
}

class MetadataUnavailableSentinel extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetadataUnavailableSentinel';
  }
}

function isMetadataNotFoundError(err: unknown): boolean {
  if (err instanceof MetadataNotFoundSentinel) return true;
  return err instanceof Error && err.message.startsWith('METADATA_NOT_FOUND:');
}

interface RawContentMetadataRow {
  id: number;
  title: string;
  authors: unknown;
  translators: unknown;
  copyright: boolean;
  content_format: string | null;
}

async function queryContentMetadataRowRaw(bookId: number): Promise<RawContentMetadataRow> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('books')
    .select('id, title, authors, translators, copyright, content_format')
    .eq('id', bookId)
    .abortSignal(AbortSignal.timeout(2500))
    .maybeSingle();

  if (error) {
    throw new MetadataUnavailableSentinel(error.message || 'Metadata lookup unavailable');
  }
  if (!data) {
    throw new MetadataNotFoundSentinel(bookId);
  }
  return data as unknown as RawContentMetadataRow;
}

const fetchCachedContentMetadataRow = createOptionalDataCache(
  queryContentMetadataRowRaw,
  ['bookarium-content-metadata-v1'],
  { revalidate: 86400, tags: ['books-metadata', 'catalog'] }
);

export function clearBookMetadataCache(): void {
  bookMetadataCache.clear();
  bookNotFoundLruCache.clear();
  bookContentLruCache.clear();
  inFlightMetadataLookups.clear();
}

export function setBookMetadataCache(bookId: number, metadata: CachedMetadata): void {
  bookNotFoundLruCache.delete(bookId);
  bookMetadataCache.set(bookId, metadata);
}

export function getBookMetadataCache(bookId: number): CachedMetadata | undefined {
  return bookMetadataCache.peek(bookId);
}

/**
 * Resolves typed metadata clearance outcome (`found | not_found | unavailable | unconfigured`).
 */
export async function resolveBookMetadataStatus(
  bookId: number
): Promise<BookMetadataResolution> {
  const now = Date.now();
  const cached = bookMetadataCache.get(bookId, now);
  if (cached) {
    return {
      status: 'found',
      book: cached.book,
      ...(cached.contentFormat !== undefined ? { contentFormat: cached.contentFormat } : {}),
    };
  }

  // Tier 2: Check dedicated Supabase PostgreSQL catalog (coalesced + 24h cross-isolate Data Cache)
  if (isSupabaseConfigured()) {
    if (bookNotFoundLruCache.get(bookId, now) !== undefined) {
      return { status: 'not_found' };
    }

    return coalesceInFlight(inFlightMetadataLookups, bookId, async (): Promise<BookMetadataResolution> => {
      try {
        const data = await fetchCachedContentMetadataRow(bookId);
        const contentFormat =
          data.content_format === 'txt' ||
          data.content_format === 'epub' ||
          data.content_format === 'html_zip' ||
          data.content_format === 'none'
            ? data.content_format
            : null;
        const book = enrichWithFeaturedLifespans(bookId, {
          id: data.id,
          title: data.title,
          authors: sanitizeMetadataContributors(data.authors),
          translators: sanitizeMetadataContributors(data.translators),
          copyright: data.copyright,
        });
        setBookMetadataCache(bookId, {
          book,
          contentFormat,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
        return { status: 'found', book, contentFormat };
      } catch (err) {
        if (isMetadataNotFoundError(err)) {
          const missingRowFallback = getFeaturedHeroFallback(bookId);
          if (missingRowFallback) {
            setBookMetadataCache(bookId, {
              book: missingRowFallback,
              expiresAt: Date.now() + CACHE_TTL_MS,
            });
            return { status: 'found', book: missingRowFallback };
          }
          bookNotFoundLruCache.set(bookId, Date.now() + NEGATIVE_NOT_FOUND_TTL_MS);
          return { status: 'not_found' };
        }
        const heroFallback = getFeaturedHeroFallback(bookId);
        if (heroFallback) {
          setBookMetadataCache(bookId, {
            book: heroFallback,
            expiresAt: Date.now() + CACHE_TTL_MS,
          });
          return { status: 'found', book: heroFallback };
        }
        return { status: 'unavailable' };
      }
    });
  }

  // Tier 3: Bundled curated classics fallback (zero external HTTP requests when unconfigured)
  const fallback = getFeaturedHeroFallback(bookId);
  if (fallback) {
    setBookMetadataCache(bookId, {
      book: fallback,
      expiresAt: now + CACHE_TTL_MS,
    });
    return { status: 'found', book: fallback };
  }
  return { status: 'unconfigured' };
}

/**
 * Resolves book metadata for copyright verification.
 * Priority Tier 1: In-memory LRU cache.
 * Priority Tier 2: Dedicated Supabase PostgreSQL catalog (`public.books`).
 * Priority Tier 3: Bundled curated classics fixtures (`FEATURED_HERO_BOOKS`).
 */
export async function resolveBookMetadata(bookId: number): Promise<GenericBookInput | null> {
  const resolution = await resolveBookMetadataStatus(bookId);
  return resolution.status === 'found' ? resolution.book : null;
}

