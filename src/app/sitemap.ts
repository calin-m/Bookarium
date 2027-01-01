/**
 * @module src/app/sitemap
 * @scope 7-day ISR dynamic XML sitemap indexing core views, info/legal pages (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`), indexable Genre, Reading List (`book_count >= SITEMAP_MIN_COLLECTION_BOOKS`), Author (top `SITEMAP_MAX_AUTHORS`), Era, Popular, and Language discovery hubs, priority curated classics, and the top `SITEMAP_TOP_BOOKS_LIMIT` US public-domain volumes.
 * @invariant Query strictly US public-domain volumes (`copyright = false`, `content_format != 'none'`, validated via `isBookPublicDomainInJurisdiction(..., 'US')`, ordered by `download_count DESC` up to `SITEMAP_TOP_BOOKS_LIMIT`) inside `createOptionalDataCache` (`revalidate = 604800`, tags `['sitemap', 'catalog']`), deduplicate against `FEATURED_CLASSIC_BOOK_IDS` and `FEATURED_HERO_BOOKS`, include `/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/compendium`, all `GENRE_HUBS`, `LANGUAGE_HUBS`, `ERA_HUBS`, collections with `book_count >= SITEMAP_MIN_COLLECTION_BOOKS`, and top `SITEMAP_MAX_AUTHORS` verified authors, emit authentic database `updated_at` timestamps only when available (zero synthetic rolling `new Date()` timestamps), and fall back gracefully to curated classics whenever Supabase is unconfigured or unavailable.
 * @rationale Bounding the sitemap to top `SITEMAP_TOP_BOOKS_LIMIT` classics, high-density collections, and flagship authors concentrates crawl budget on highest-demand pages and executes a single Supabase query per 7d weekly refresh instead of daily rebuilds.
 * @adr ADR-016, ADR-036, ADR-080, ADR-089, ADR-090, ADR-091, ADR-092, ADR-093
 */

import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/config/site-config';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { ROUTES } from '@/config/routes';
import { ERA_HUBS, GENRE_HUBS, LANGUAGE_HUBS } from '@/lib/seo-hubs';
import { fetchCatalogTaxonomiesByKind } from '@/lib/catalog/seo-hub-data';
import { isBookPublicDomainInJurisdiction } from '@/lib/copyright-engine';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { createOptionalDataCache } from '@/lib/server-data-cache';

export const revalidate = 604800;
export const SITEMAP_TOP_BOOKS_LIMIT = 1000;
export const SITEMAP_MAX_AUTHORS = 150;
export const SITEMAP_MIN_COLLECTION_BOOKS = 15;
const SITEMAP_PAGE_SIZE = 1000;

export const FEATURED_CLASSIC_BOOK_IDS = [
  84, // Frankenstein by Mary Wollstonecraft Shelley
  1342, // Pride and Prejudice by Jane Austen
  11, // Alice's Adventures in Wonderland by Lewis Carroll
  345, // Dracula by Bram Stoker
  64317, // The Great Gatsby by F. Scott Fitzgerald
  2701, // Moby Dick by Herman Melville
  1661, // The Adventures of Sherlock Holmes by Arthur Conan Doyle
  1232, // The Prince by Niccolò Machiavelli
  74, // The Adventures of Tom Sawyer by Mark Twain
  98, // A Tale of Two Cities by Charles Dickens
] as const;

export interface SitemapBookRow {
  id: number;
  updated_at?: string | null;
}

async function fetchTopPublicDomainBooksRaw(): Promise<SitemapBookRow[]> {
  const supabase = createClient();
  const rows: SitemapBookRow[] = [];

  for (let offset = 0; offset < SITEMAP_TOP_BOOKS_LIMIT; offset += SITEMAP_PAGE_SIZE) {
    const end = Math.min(SITEMAP_TOP_BOOKS_LIMIT - 1, offset + SITEMAP_PAGE_SIZE - 1);
    const { data, error } = await supabase
      .from('books')
      .select('id, updated_at, copyright')
      .eq('copyright', false)
      .neq('content_format', 'none')
      .order('download_count', { ascending: false })
      .range(offset, end)
      .abortSignal(AbortSignal.timeout(4000));

    if (error) {
      throw new Error(error.message || 'Failed to load sitemap catalog rows.');
    }

    if (!data || data.length === 0) {
      break;
    }

    for (const item of data) {
      if (
        typeof item.id === 'number' &&
        item.id > 0 &&
        isBookPublicDomainInJurisdiction(
          { id: item.id, copyright: (item as { copyright?: boolean | null }).copyright ?? false },
          'US'
        ).isAllowed
      ) {
        rows.push({
          id: item.id,
          updated_at: typeof item.updated_at === 'string' ? item.updated_at : null,
        });
      }
    }

    if (data.length < SITEMAP_PAGE_SIZE) {
      break;
    }
  }

  return rows;
}

const fetchCachedTopPublicDomainBooks = createOptionalDataCache(
  fetchTopPublicDomainBooksRaw,
  ['bookarium-sitemap-top-books-v3'],
  { revalidate: 86400, tags: ['sitemap', 'catalog'] }
);

export async function fetchTopPublicDomainSitemapBooks(): Promise<SitemapBookRow[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }
  try {
    return await fetchCachedTopPublicDomainBooks();
  } catch {
    return [];
  }
}

function parseOptionalLastModified(rawDate?: string | null): Date | undefined {
  if (!rawDate) return undefined;
  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_CONFIG.SITE_URL;
  const [readingLists, categories, authors] = await Promise.all([
    fetchCatalogTaxonomiesByKind('reading_list'),
    fetchCatalogTaxonomiesByKind('category'),
    fetchCatalogTaxonomiesByKind('author'),
  ]);
  const seenCollectionSlugs = new Set<string>();
  const uniqueCollections = [...readingLists, ...categories].filter((item) => {
    if (item.book_count < SITEMAP_MIN_COLLECTION_BOOKS) return false;
    if (seenCollectionSlugs.has(item.slug)) return false;
    seenCollectionSlugs.add(item.slug);
    return true;
  });
  const topAuthors = [...authors]
    .sort((a, b) => b.book_count - a.book_count)
    .slice(0, SITEMAP_MAX_AUTHORS);

  const entries: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}${ROUTES.GENRES}`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}${ROUTES.COLLECTIONS}`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}${ROUTES.AUTHORS}`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}${ROUTES.ERAS}`,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}${ROUTES.POPULAR}`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}${ROUTES.COMPENDIUM}`,
      changeFrequency: 'weekly',
      priority: 0.85,
    },
    {
      url: `${baseUrl}${ROUTES.ABOUT}`,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}${ROUTES.CONTACT}`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}${ROUTES.PRIVACY}`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}${ROUTES.TERMS}`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    {
      url: `${baseUrl}${ROUTES.COPYRIGHT}`,
      changeFrequency: 'monthly',
      priority: 0.5,
    },
    ...GENRE_HUBS.map((hub) => ({
      url: `${baseUrl}${ROUTES.GENRE(hub.slug)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    })),
    ...uniqueCollections.map((item) => ({
      url: `${baseUrl}${ROUTES.COLLECTION(item.slug)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...topAuthors.map((author) => ({
      url: `${baseUrl}${ROUTES.AUTHOR(author.slug)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...ERA_HUBS.map((era) => ({
      url: `${baseUrl}${ROUTES.ERA(era.slug)}`,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
    ...LANGUAGE_HUBS.map((hub) => ({
      url: `${baseUrl}${ROUTES.LANGUAGE(hub.code)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),
  ];

  const popularBooks = await fetchTopPublicDomainSitemapBooks();
  const updatedAtById = new Map<number, Date>();
  for (const row of popularBooks) {
    const parsed = parseOptionalLastModified(row.updated_at);
    if (parsed) {
      updatedAtById.set(row.id, parsed);
    }
  }

  const seenBookIds = new Set<number>();
  const curatedIds = [
    ...FEATURED_CLASSIC_BOOK_IDS,
    ...FEATURED_HERO_BOOKS.map((book) => book.id),
  ];

  for (const bookId of curatedIds) {
    if (seenBookIds.has(bookId)) continue;
    seenBookIds.add(bookId);
    const knownLastModified = updatedAtById.get(bookId);
    entries.push({
      url: `${baseUrl}${ROUTES.READ(bookId)}`,
      ...(knownLastModified ? { lastModified: knownLastModified } : {}),
      changeFrequency: 'weekly',
      priority: 0.9,
    });
  }

  for (const row of popularBooks) {
    if (seenBookIds.has(row.id)) continue;
    seenBookIds.add(row.id);

    const lastModified = parseOptionalLastModified(row.updated_at);
    entries.push({
      url: `${baseUrl}${ROUTES.READ(row.id)}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  }

  return entries;
}
