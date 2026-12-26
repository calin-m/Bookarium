/**
 * @module src/lib/catalog/catalog-mappers
 * @scope Pure client+server catalog projection constants, `CatalogMetadataRow` slim-row contract, `parseAuthorJsonArray` runtime narrowing guard, `QUOTE_POOL_ID_SCAN_SPECS` & `mapQuotePoolRowsToCatalogBooks` quote-pool helpers, R2 MIME filter predicates, statement-timeout detection, bibliographic sentinel filtering, and deterministic Quote Pool windowing & sorting helpers.
 * @invariant Never execute network/Supabase queries inside `catalog-mappers.ts`; always synthesize deterministic R2 `formats` and `'Text'` `media_type` via `buildR2BookFormats(row.id, row.content_format ?? 'txt')`, strip 1-item bibliographic sentinel records cleanly, and enforce deterministic `(download_count DESC, id ASC)` tie-breaking in JS.
 * @rationale Isolating pure catalog mappers and column constants from `SupabaseCatalogProvider` prevents client hooks (`useBooks`) and stores from bundling server provider singletons or heavyweight static quote fixtures.
 * @adr ADR-038, ADR-080, ADR-086, ADR-087, ADR-089
 */

import type { CatalogBook, Author, BookPassage } from '@/types/book.types';
import type { DatabaseBook } from '@/types/database.types';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { buildR2BookFormats } from '@/lib/utils';

/**
 * Columns explicitly selected for catalog search to prevent transferring unrendered quote arrays,
 * retired template format/constant media_type columns, or internal indexing/timestamp columns.
 */
export const CATALOG_METADATA_COLUMNS =
  'id, title, authors, translators, subjects, bookshelves, languages, copyright, download_count, content_format' as const;

/**
 * Extended catalog columns including full quote passages when specifically requested by options.hasQuotes.
 */
export const CATALOG_WITH_QUOTES_COLUMNS =
  `${CATALOG_METADATA_COLUMNS}, quotes` as const;

/**
 * 2-spread quota-sliced columns for high-efficiency Quote Pool discovery via PostgREST native JSON array element projection.
 */
export const QUOTE_POOL_COLUMNS =
  'id, title, authors, translators, subjects, bookshelves, languages, copyright, download_count, content_format, quote0:quotes->0, quote1:quotes->1' as const;

/**
 * Default number of quote-enriched books transferred per Quote Pool batch (~22 KB).
 */
export const DEFAULT_QUOTE_POOL_LIMIT = 48;

/**
 * 12-hour cache window (ms) for rotating Quote Pool candidate subsets.
 */
export const DEFAULT_QUOTE_POOL_WINDOW_MS = 12 * 60 * 60 * 1000;

/**
 * Shared candidate-ID scan specs balancing popularity leaders with newest indexed volumes.
 */
export const QUOTE_POOL_ID_SCAN_SPECS = [
  { col: 'download_count', scanLimit: 500 },
  { col: 'id', scanLimit: 64 },
] as const;

/**
 * Pure mapper converting Quote Pool PostgREST rows (`quote0`/`quote1` or `quotes[]`)
 * into normalized `CatalogBook` records with canonical R2 `formats` (`buildR2BookFormats`).
 */
export function mapQuotePoolRowsToCatalogBooks(
  rows: ReadonlyArray<Record<string, unknown>>,
  options?: { txtOnly?: boolean }
): CatalogBook[] {
  const txtOnly = Boolean(options?.txtOnly);
  const books: CatalogBook[] = [];

  for (const row of rows) {
    if (!row || typeof row.id !== 'number' || typeof row.title !== 'string') continue;
    if (row.copyright === true) continue;

    const rawContentFormat = row.content_format;
    const contentFormat: CatalogBook['content_format'] =
      rawContentFormat === 'txt' ||
      rawContentFormat === 'epub' ||
      rawContentFormat === 'html_zip' ||
      rawContentFormat === 'none'
        ? rawContentFormat
        : undefined;

    if (txtOnly && contentFormat && contentFormat !== 'txt') continue;

    const rawQuotes = Array.isArray(row.quotes)
      ? row.quotes
      : [row.quote0, row.quote1].filter(Boolean);
    const validPassages = filterValidBookPassages(rawQuotes);
    if (validPassages.length === 0) continue;

    const resolvedFormat = txtOnly ? 'txt' : contentFormat;
    books.push({
      id: row.id,
      title: row.title,
      authors: parseAuthorJsonArray(row.authors),
      translators: parseAuthorJsonArray(row.translators),
      subjects: Array.isArray(row.subjects) ? (row.subjects as string[]) : [],
      bookshelves: Array.isArray(row.bookshelves) ? (row.bookshelves as string[]) : [],
      languages: Array.isArray(row.languages) ? (row.languages as string[]) : ['en'],
      copyright: typeof row.copyright === 'boolean' ? row.copyright : false,
      media_type: 'Text',
      formats: buildR2BookFormats(row.id, resolvedFormat),
      ...(resolvedFormat ? { content_format: resolvedFormat } : {}),
      download_count: typeof row.download_count === 'number' ? row.download_count : 0,
      quotes: validPassages.slice(0, 2),
    });
  }

  return books;
}

const FEATURED_HERO_ORDER_MAP = new Map<number, number>(
  FEATURED_HERO_BOOKS.map((b, idx) => [b.id, idx])
);

/**
 * Checks whether any requested comma-delimited MIME type matches Bookarium's active R2 assets
 * (`text/plain`, `application/epub+zip`, `text/html`, or `image/jpeg` covers) so unsupported
 * formats short-circuit with zero DB load.
 */
export function isSupportedR2MimeTypeFilter(mimeType?: string): boolean {
  if (!mimeType || !mimeType.trim()) return true;
  const tokens = mimeType
    .split(',')
    .map((m) => m.split(';')[0].trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.some(
    (baseMime) =>
      baseMime === 'text/plain' ||
      baseMime === 'application/epub+zip' ||
      baseMime === 'text/html' ||
      baseMime === 'image/jpeg'
  );
}

/**
 * Evaluates whether a book's synthesized or curated `formats` map satisfies a comma-delimited
 * `?mime_type=` filter using exact or base-MIME prefix matching.
 */
export function matchesBookMimeTypeFilter(
  book: Pick<CatalogBook, 'formats'>,
  mimeType?: string
): boolean {
  if (!mimeType) return true;
  const mimeTokens = mimeType
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  if (mimeTokens.length === 0) return true;
  return mimeTokens.some((fmt) => {
    const baseMime = fmt.split(';')[0].trim();
    return Object.keys(book.formats || {}).some(
      (key) => key === fmt || key.startsWith(baseMime)
    );
  });
}

/**
 * Detects PostgreSQL `SQLSTATE 57014` (`canceling statement due to statement timeout`) errors
 * so catalog callers fail fast (`HTTP 504`) instead of doubling timeout latency with blind retries.
 */
export function isStatementTimeoutError(err: unknown): boolean {
  if (!err) return false;
  const candidate = err as { code?: unknown; statusCode?: unknown; message?: unknown };
  if (typeof candidate.code === 'string' && candidate.code.trim() === '57014') {
    return true;
  }
  if (candidate.statusCode === 504) {
    return true;
  }
  const message =
    typeof candidate.message === 'string'
      ? candidate.message
      : err instanceof Error
        ? err.message
        : String(err);
  return /canceling statement due to statement timeout|statement timeout/i.test(message);
}

/**
 * Strips empty objects and internal `Bibliographic sentinel record` placeholders from raw quote JSON arrays.
 */
export function filterValidBookPassages(rawQuotes: unknown): BookPassage[] {
  if (!Array.isArray(rawQuotes)) return [];
  return rawQuotes.filter(
    (item): item is BookPassage =>
      Boolean(
        item &&
          typeof item === 'object' &&
          typeof (item as BookPassage).openingLine === 'string' &&
          typeof (item as BookPassage).quoteExcerpt === 'string' &&
          !String((item as BookPassage).commentary || '').startsWith(
            'Bibliographic sentinel record'
          )
      )
  );
}

/**
 * Narrow structural row type matching `CATALOG_METADATA_COLUMNS` (plus optional `quotes`)
 * so callers selecting slim column lists cannot accidentally read unselected columns.
 */
export type CatalogMetadataRow = Pick<
  DatabaseBook,
  | 'id'
  | 'title'
  | 'authors'
  | 'translators'
  | 'subjects'
  | 'bookshelves'
  | 'languages'
  | 'copyright'
  | 'download_count'
  | 'content_format'
> & {
  quotes?: DatabaseBook['quotes'];
};

/**
 * Runtime-safe narrow parser converting PostgREST `Json` author/translator columns into `Author[]`,
 * preserving optional `birth_year`/`death_year` keys strictly when present on each raw entry.
 */
export function parseAuthorJsonArray(value: unknown): Author[] {
  if (!Array.isArray(value)) return [];
  const parsed: Author[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.name !== 'string') continue;
    const author: Author = { name: record.name };
    if (typeof record.birth_year === 'number' || record.birth_year === null) {
      author.birth_year = record.birth_year;
    }
    if (typeof record.death_year === 'number' || record.death_year === null) {
      author.death_year = record.death_year;
    }
    parsed.push(author);
  }
  return parsed;
}

function isNonSentinelBookPassage(item: unknown): item is BookPassage {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return !String(candidate.commentary || '').startsWith('Bibliographic sentinel record');
}

/**
 * Maps a database row from `public.books` (or slim `CatalogMetadataRow`) to standard CatalogBook format.
 */
export function mapDatabaseBookToCatalogBook(
  row: CatalogMetadataRow | DatabaseBook
): CatalogBook {
  const contentFormat = row.content_format ?? 'txt';
  const mapped: CatalogBook = {
    id: row.id,
    title: row.title,
    authors: parseAuthorJsonArray(row.authors),
    translators: parseAuthorJsonArray(row.translators),
    subjects: Array.isArray(row.subjects) ? row.subjects : [],
    bookshelves: Array.isArray(row.bookshelves) ? row.bookshelves : [],
    languages: Array.isArray(row.languages) ? row.languages : [],
    copyright: row.copyright,
    media_type: 'Text',
    content_format: contentFormat,
    formats: buildR2BookFormats(row.id, contentFormat),
    download_count: row.download_count ?? 0,
  };
  if (Array.isArray(row.quotes) && row.quotes.length > 0) {
    const validQuotes = (row.quotes as readonly unknown[]).filter(isNonSentinelBookPassage);
    if (validQuotes.length > 0) {
      mapped.quotes = validQuotes;
    }
  }
  return mapped;
}

/**
 * Deterministically slices a candidate ID pool for a 12-hour cache window when the total candidate
 * set exceeds `limit`. Preserves a rotating 12-book window of `FEATURED_HERO_BOOKS` for SSR hydration
 * parity and fills the remaining slots by striding through the dynamic candidate IDs (`500` top + `64` recent)
 * so 100% of the weekly Sunday-to-Sunday batch is showcased across the 14 weekly 12-hour windows.
 */
export function selectRotatingQuotePoolCandidateIds(
  allCandidateIds: number[],
  limit: number = DEFAULT_QUOTE_POOL_LIMIT,
  timestampMs: number = Date.now()
): number[] {
  const boundedLimit = Math.max(1, Math.min(DEFAULT_QUOTE_POOL_LIMIT, limit));
  const uniqueIds = Array.from(
    new Set(allCandidateIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (uniqueIds.length <= boundedLimit) {
    return uniqueIds;
  }

  const windowIndex = Math.max(0, Math.floor(timestampMs / DEFAULT_QUOTE_POOL_WINDOW_MS));
  const heroIdsInPool = uniqueIds.filter((id) => FEATURED_HERO_ORDER_MAP.has(id));
  const dynamicIds = uniqueIds.filter((id) => !FEATURED_HERO_ORDER_MAP.has(id));

  const heroQuota = Math.min(heroIdsInPool.length, Math.min(12, Math.ceil(boundedLimit / 4)));
  const selectedIds: number[] = [];

  if (heroIdsInPool.length > 0 && heroQuota > 0) {
    const heroStart = (windowIndex * heroQuota) % heroIdsInPool.length;
    for (let i = 0; i < heroQuota; i++) {
      selectedIds.push(heroIdsInPool[(heroStart + i) % heroIdsInPool.length]);
    }
  }

  const dynamicQuota = Math.min(dynamicIds.length, boundedLimit - selectedIds.length);
  if (dynamicIds.length > 0 && dynamicQuota > 0) {
    const dynamicStart = (windowIndex * dynamicQuota) % dynamicIds.length;
    for (let i = 0; i < dynamicQuota; i++) {
      selectedIds.push(dynamicIds[(dynamicStart + i) % dynamicIds.length]);
    }
  }

  if (selectedIds.length < boundedLimit) {
    const chosenSet = new Set(selectedIds);
    for (const id of uniqueIds) {
      if (selectedIds.length >= boundedLimit) break;
      if (!chosenSet.has(id)) {
        selectedIds.push(id);
        chosenSet.add(id);
      }
    }
  }

  return selectedIds;
}

/**
 * Sorts quote-enriched books deterministically by `FEATURED_HERO_BOOKS` position first,
 * then `(download_count DESC, id ASC)` in memory.
 */
export function sortQuoteEnrichedBooksDeterministically(books: CatalogBook[]): CatalogBook[] {
  return [...books].sort((a, b) => {
    const idxA = FEATURED_HERO_ORDER_MAP.get(a.id);
    const idxB = FEATURED_HERO_ORDER_MAP.get(b.id);
    if (idxA !== undefined && idxB !== undefined) {
      return idxA - idxB;
    }
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return (b.download_count ?? 0) - (a.download_count ?? 0) || a.id - b.id;
  });
}
