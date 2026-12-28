/**
 * @module src/lib/smart-search
 * @scope Order-independent multi-token fuzzy search (`foldSearchDiacritics`, `normalizeSearchText`, `extractSearchTokens`, `CLASSICAL_AUTHOR_TRANSLITERATION_GROUPS`, `expandSearchTokenVariants`, `matchesSmartSearch`, `filterBooksSmart`) paired with exact `#ID` volume query parsing (`parseBookIdSearchQuery`, `resolvePureBookIdSet`).
 * @invariant Treat only `#`-prefixed positive integer tokens capped at `MAX_ID_SEARCH_BATCH` as pure `#ID` queries in `parseBookIdSearchQuery` so unprefixed years (e.g. `"1984"`), mixed keyword queries, and invalid tokens fall back to Latin-ligature/diacritic-folded, transliteration-expanded multi-token text matching without partial-ID substring collisions.
 * @rationale Sharing one client/URL `#ID` parser and NFD-normalized AND-matcher across Catalog API query promotion, Offline Catalog fallback, Bookshelf, Favorites, Bookmarks, Notebook, and Profile bio highlight pickers prevents divergent search semantics or numeric-title regressions.
 * @adr ADR-008, ADR-080, ADR-081
 */

import type { CatalogBook } from '@/types/book.types';

export const MAX_ID_SEARCH_BATCH = 100;

export interface BookIdSearchParseResult {
  isPureIdQuery: boolean;
  ids: number[];
}

/**
 * Parses pure `#ID` search queries (e.g. `#1342`, `#7`, `#1342, #84`) into positive
 * deduplicated numeric book IDs capped at `MAX_ID_SEARCH_BATCH`. Leaves unprefixed numbers
 * (e.g. `1984`) and mixed text/keyword queries as non-ID text searches.
 */
export function parseBookIdSearchQuery(
  query: string | null | undefined
): BookIdSearchParseResult {
  const trimmed = (query || '').trim();
  if (!trimmed) {
    return { isPureIdQuery: false, ids: [] };
  }

  const tokens = trimmed.split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) {
    return { isPureIdQuery: false, ids: [] };
  }

  const parsedIds: number[] = [];
  const seen = new Set<number>();

  for (const token of tokens) {
    const match = /^#(\d{1,8})$/.exec(token);
    if (!match) {
      return { isPureIdQuery: false, ids: [] };
    }
    const id = parseInt(match[1], 10);
    if (!Number.isInteger(id) || id <= 0) {
      return { isPureIdQuery: false, ids: [] };
    }
    if (!seen.has(id) && parsedIds.length < MAX_ID_SEARCH_BATCH) {
      seen.add(id);
      parsedIds.push(id);
    }
  }

  return {
    isPureIdQuery: parsedIds.length > 0,
    ids: parsedIds,
  };
}

/**
 * Returns a deduplicated Set of positive book IDs for pure `#ID` queries,
 * or `null` when the query should be evaluated as regular text.
 */
export function resolvePureBookIdSet(
  query: string | null | undefined
): Set<number> | null {
  const parsed = parseBookIdSearchQuery(query);
  return parsed.isPureIdQuery ? new Set(parsed.ids) : null;
}

const LATIN_SPECIAL_CHAR_MAP: Record<string, string> = {
  ß: 'ss',
  ẞ: 'SS',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  þ: 'th',
  Þ: 'TH',
};

const LATIN_SPECIAL_CHAR_REGEX = /[ßẞæÆœŒøØłŁđĐðÐþÞ]/g;

export const CLASSICAL_AUTHOR_TRANSLITERATION_GROUPS: readonly (readonly string[])[] = [
  ['dostoevsky', 'dostoyevsky', 'dostoievsky'],
  ['tolstoy', 'tolstoi'],
  ['chekhov', 'tchekhov', 'chekov', 'tchekhoff'],
  ['turgenev', 'turgenieff', 'tourgueniev'],
  ['pushkin', 'poushkin'],
  ['virgil', 'vergil'],
  ['homer', 'homeros'],
  ['aesop', 'esop'],
  ['confucius', 'kongzi'],
  ['laozi', 'laotze', 'laotzu'],
  ['sunzi', 'suntzu'],
  ['scheherazade', 'shahrazad'],
];

const TRANSLITERATION_VARIANT_MAP = new Map<string, readonly string[]>();
for (const group of CLASSICAL_AUTHOR_TRANSLITERATION_GROUPS) {
  for (const variant of group) {
    TRANSLITERATION_VARIANT_MAP.set(variant, group);
  }
}

/**
 * Folds Unicode combining diacritics and non-NFD Latin ligatures/letters (`ß`, `æ`, `œ`, `ø`, `ł`, `đ`, `ð`, `þ`)
 * while preserving case, quotes, and search operators for downstream PostgreSQL FTS builders.
 */
export function foldSearchDiacritics(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(LATIN_SPECIAL_CHAR_REGEX, (ch) => LATIN_SPECIAL_CHAR_MAP[ch] ?? ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Expands known classical author transliteration variants bidirectionally (e.g. `tolstoi` <-> `tolstoy`,
 * `dostoyevsky` <-> `dostoevsky`). Returns `[normalizedToken]` for ordinary tokens.
 */
export function expandSearchTokenVariants(token: string): readonly string[] {
  const normalized = foldSearchDiacritics(token).toLowerCase().trim();
  if (!normalized) return [];
  return TRANSLITERATION_VARIANT_MAP.get(normalized) ?? [normalized];
}

/**
 * Normalizes text for search indexing and matching:
 * 1. Folds Latin ligatures/special letters and strips Unicode NFD diacritics (e.g., é -> e, ñ -> n, ß -> ss).
 * 2. Lowercases the string.
 * 3. Replaces punctuation and special symbols with spaces to prevent punctuation clumping.
 * 4. Normalizes multiple whitespace into a single space and trims.
 */
export function normalizeSearchText(text: string | null | undefined): string {
  if (!text) return '';
  return foldSearchDiacritics(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts whitespace-separated search tokens from a search query.
 */
export function extractSearchTokens(query: string | null | undefined): string[] {
  const normalized = normalizeSearchText(query);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

/**
 * Checks if all tokens in the query match somewhere within the haystack string.
 * Order-independent (AND-matching).
 */
export function matchesSmartSearch<T>(
  item: T,
  query: string,
  extractHaystack: (item: T) => string
): boolean {
  const tokens = extractSearchTokens(query);
  if (tokens.length === 0) return true;

  const haystack = normalizeSearchText(extractHaystack(item));
  if (!haystack) return false;

  return tokens.every((token) =>
    expandSearchTokenVariants(token).some((variant) => haystack.includes(variant))
  );
}

/**
 * Builds a comprehensive search haystack for a CatalogBook object.
 */
export function getBookSearchHaystack(book: CatalogBook): string {
  const parts: string[] = [
    book.title || '',
    ...(book.authors || []).map((a) => a.name || ''),
    ...(book.translators || []).map((t) => t.name || ''),
    ...(book.subjects || []),
    ...(book.bookshelves || []),
    ...(book.languages || []),
  ];
  return parts.join(' ');
}

/**
 * Filters an array of CatalogBook items using exact `#ID` lookup or order-independent multi-token search.
 */
export function filterBooksSmart(books: CatalogBook[], query: string): CatalogBook[] {
  if (!query || !query.trim()) return books;
  const idSet = resolvePureBookIdSet(query);
  if (idSet) {
    return books.filter((book) => idSet.has(book.id));
  }
  return books.filter((book) =>
    matchesSmartSearch(book, query, getBookSearchHaystack)
  );
}

