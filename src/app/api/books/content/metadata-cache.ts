/**
 * @module src/app/api/books/content/metadata-cache
 * @scope Server-side shared LRU metadata (`MAX_METADATA_CACHE_ENTRIES` = `MAX_SHARED_BOOK_METADATA_ENTRIES` via `getSharedBookMetadataCache()`) and bounded `BoundedLruCache` plain-text (`MAX_CACHED_BOOKS`, `MAX_CACHEABLE_BOOK_CHARS`, `CACHE_TTL_MS`) cache powering `/api/books/content` copyright resolution and private Cloudflare R2 streaming across Supabase and curated fixtures.
 * @invariant Reuse shared `globalThis.__bookariumMetadataCache` via `getSharedBookMetadataCache()` (`bounded-lru.ts`) and back `bookContentLruCache` with `BoundedLruCache` (`MAX_CACHED_BOOKS` FIFO-LRU eviction), skipping empty or oversized (`> MAX_CACHEABLE_BOOK_CHARS`) payloads cleanly.
 * @invariant Enrich Supabase book metadata missing author lifespans from `FEATURED_HERO_BOOKS` (`enrichWithFeaturedLifespans`) after filtering malformed JSONB elements (`sanitizeMetadataContributors`) and return `null` cleanly rather than throwing on unconfigured or failed lookups.
 * @rationale Sharing `BoundedLruCache` primitives and server metadata entries across routes keeps serverless cold/warm invocations predictable without risking OOM memory spikes on massive omnibus volumes.
 * @adr ADR-036, ADR-039, ADR-070, ADR-082, ADR-084, ADR-086
 */

import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import {
  BoundedLruCache,
  MAX_SHARED_BOOK_METADATA_ENTRIES,
  getSharedBookMetadataCache,
  type SharedBookMetadataCacheEntry,
} from '@/lib/bounded-lru';
import type { Author } from '@/types/book.types';
import { parseLifespansFromName, type GenericBookInput } from '@/lib/copyright-engine';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export type CachedMetadata = SharedBookMetadataCacheEntry;

export interface CachedBookContentEntry {
  text: string;
  source: 'r2';
  cachedAt: number;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const MAX_METADATA_CACHE_ENTRIES = MAX_SHARED_BOOK_METADATA_ENTRIES;
const MAX_CACHED_BOOKS = 20;
const MAX_CACHEABLE_BOOK_CHARS = 1_800_000;

const bookMetadataCache = getSharedBookMetadataCache();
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

export function clearBookMetadataCache(): void {
  bookMetadataCache.clear();
  bookContentLruCache.clear();
}

export function setBookMetadataCache(bookId: number, metadata: CachedMetadata): void {
  bookMetadataCache.set(bookId, metadata);
}

export function getBookMetadataCache(bookId: number): CachedMetadata | undefined {
  return bookMetadataCache.peek(bookId);
}

/**
 * Resolves book metadata for copyright verification.
 * Priority Tier 1: In-memory LRU cache.
 * Priority Tier 2: Dedicated Supabase PostgreSQL catalog (`public.books`).
 * Priority Tier 3: Bundled curated classics fixtures (`FEATURED_HERO_BOOKS`).
 */
export async function resolveBookMetadata(bookId: number): Promise<GenericBookInput | null> {
  const now = Date.now();
  const cached = bookMetadataCache.get(bookId, now);
  if (cached) {
    return cached.book;
  }

  // Tier 2: Check dedicated Supabase PostgreSQL catalog
  if (isSupabaseConfigured()) {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('books')
        .select('id, title, authors, translators, copyright')
        .eq('id', bookId)
        .abortSignal(AbortSignal.timeout(2500))
        .maybeSingle();

      if (!error && data) {
        const book = enrichWithFeaturedLifespans(bookId, {
          id: data.id,
          title: data.title,
          authors: sanitizeMetadataContributors(data.authors),
          translators: sanitizeMetadataContributors(data.translators),
          copyright: data.copyright,
        });
        setBookMetadataCache(bookId, {
          book,
          expiresAt: now + CACHE_TTL_MS,
        });
        return book;
      }
    } catch {
      // Fall through to bundled curated classics fixture
    }
  }

  // Tier 3: Bundled curated classics fallback (zero external HTTP requests)
  const fallback = getFeaturedHeroFallback(bookId);
  if (fallback) {
    setBookMetadataCache(bookId, {
      book: fallback,
      expiresAt: now + CACHE_TTL_MS,
    });
  }
  return fallback;
}

