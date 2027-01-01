/**
 * @module src/lib/catalog/query-parser
 * @scope Authoritative input parser and sanitizer (`parseCatalogQuery`) normalizing `/api/books` search parameters and resolving active client copyright jurisdiction.
 * @invariant Enforce strict upper bounds (`MAX_CATALOG_PAGE`, `MAX_SEARCH_LENGTH`, `MAX_TOPIC_LENGTH`, `MAX_BOOKSHELF_LENGTH`, `MAX_IDS_BATCH`, `MAX_LANGUAGES`, `MAX_MIME_TYPE_LENGTH`, `MIN_ERA_YEAR`..`MAX_ERA_YEAR`, and `DEFAULT_QUOTE_POOL_LIMIT` when `pool === 'quotes'`), export `validateCatalogQueryParams` to fail-fast malformed `copyright`/`sort`/`pool`/boolean params with HTTP `400`, gate both `includeRestrictedMetadata` and `includeQuotes` strictly on `Boolean(ids)`, validate regex patterns for ISO languages/IDs/MIME types, promote pure `#ID` `?search=` tokens via `parseBookIdSearchQuery` into bounded `ids`, and delegate jurisdiction resolution exclusively to `resolveClientCountry`.
 * @rationale Bounding page offsets, ID batch counts, string lengths, and quote pool limits upfront shields the 78k-row PostgreSQL database and Vercel Edge cache keys from unconstrained offset scans and cache-busting payloads, while `#ID` promotion routes exact volume lookups to `books_pkey`.
 * @adr ADR-008, ADR-022, ADR-036, ADR-038, ADR-080, ADR-091
 */

import { NextRequest } from 'next/server';
import type { CatalogQueryOptions } from '@/types/catalog.types';
import { resolveClientCountry } from '@/lib/country-resolver';
import { parseBookIdSearchQuery } from '@/lib/smart-search';

/**
 * Default and maximum volume count for the homepage Quote Pool (`?pool=quotes`), sized to cover
 * 24-hour deterministic rotation, 3-card Literary Quotes variety, and international copyright buffer
 * while keeping payload transfer at ~22 KB and preventing bulk quote-pool harvesting.
 */
export const DEFAULT_QUOTE_POOL_LIMIT = 48;
export const MAX_CATALOG_PAGE = 1500;
export const MAX_SEARCH_LENGTH = 120;
export const MAX_TOPIC_LENGTH = 120;
export const MAX_BOOKSHELF_LENGTH = 180;
export const MAX_IDS_BATCH = 100;
export const MAX_LANGUAGES = 5;
export const MAX_MIME_TYPE_LENGTH = 64;
export const MIN_ERA_YEAR = -4000;
export const MAX_ERA_YEAR = 3000;

const VALID_CATALOG_SORTS = new Set(['popular', 'descending', 'ascending']);
const VALID_CATALOG_BOOL_VALUES = new Set(['true', 'false']);

/**
 * Validates strict enum and boolean `/api/books` query parameters ahead of CDN caching
 * so malformed inputs fail closed (`400 no-store`) instead of fragmenting Edge cache keys.
 */
export function validateCatalogQueryParams(searchParams: URLSearchParams): string | null {
  const rawCopyright = searchParams.get('copyright');
  if (rawCopyright !== null && rawCopyright.trim() !== '') {
    if (rawCopyright.trim().toLowerCase() !== 'false') {
      return 'Invalid copyright parameter. Only copyright=false is supported.';
    }
  }

  const rawSort = searchParams.get('sort');
  if (rawSort !== null && rawSort.trim() !== '') {
    if (!VALID_CATALOG_SORTS.has(rawSort.trim())) {
      return 'Invalid sort parameter.';
    }
  }

  const rawPool = searchParams.get('pool');
  if (rawPool !== null && rawPool.trim() !== '') {
    if (rawPool.trim().toLowerCase() !== 'quotes') {
      return 'Invalid pool parameter.';
    }
  }

  for (const boolKey of ['has_quotes', 'include_quotes', 'include_restricted_metadata'] as const) {
    const rawVal = searchParams.get(boolKey);
    if (rawVal !== null && rawVal.trim() !== '') {
      if (!VALID_CATALOG_BOOL_VALUES.has(rawVal.trim().toLowerCase())) {
        return `Invalid ${boolKey} parameter.`;
      }
    }
  }

  return null;
}

/**
 * Extracts, sanitizes, and normalizes query options from an incoming Next.js request.
 * Enforces security boundaries, length/range caps, single-character search defense,
 * and legal jurisdiction resolution.
 */
export function parseCatalogQuery(request: NextRequest): CatalogQueryOptions {
  const { searchParams } = new URL(request.url);

  // Search query: collapse multi-whitespace, cap length, and drop single-character wildcard probes
  const rawSearch = (searchParams.get('search') || '').trim().replace(/\s+/g, ' ');
  const search = rawSearch.slice(0, MAX_SEARCH_LENGTH).trim();

  const rawTopic = (searchParams.get('topic') || '').trim().replace(/\s+/g, ' ');
  const topic = rawTopic.slice(0, MAX_TOPIC_LENGTH).trim();

  const rawBookshelf = (searchParams.get('bookshelf') || '').trim().replace(/\s+/g, ' ');
  const bookshelf = rawBookshelf.slice(0, MAX_BOOKSHELF_LENGTH).trim();

  // Languages: normalize lowercase ISO 639-1/2 tokens and bound to 5 values
  const rawLanguages = (searchParams.get('languages') || '').trim();
  const languages = rawLanguages
    ? Array.from(
        new Set(
          rawLanguages
            .split(',')
            .map((l) => l.trim().toLowerCase())
            .filter((l) => /^[a-z]{2,3}$/.test(l))
        )
      ).slice(0, MAX_LANGUAGES)
    : undefined;

  // Page parsing: enforce [1, MAX_CATALOG_PAGE] to block extreme SQL OFFSET / cache-busting probes
  const rawPage = parseInt(searchParams.get('page') || '1', 10);
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, MAX_CATALOG_PAGE) : 1;

  // MIME type: validate structured content-type pattern (supporting charset parameters like `text/plain; charset=utf-8`)
  const rawMimeType = (searchParams.get('mime_type') || '').trim();
  const mimeType =
    rawMimeType.length > 0 &&
    rawMimeType.length <= MAX_MIME_TYPE_LENGTH &&
    /^[a-z0-9.+-]+\/[a-z0-9.+-]+(?:\s*;\s*[a-z0-9.-]+=[a-z0-9._-]+)?$/i.test(rawMimeType)
      ? rawMimeType
      : undefined;

  // Book IDs: preserve strictly deduplicated positive 1-8 digit IDs up to MAX_IDS_BATCH
  // Also promote pure `#ID` search queries (e.g. `#1342`, `#7`, `#1342, #84`) when `ids` is absent
  const rawIds = (searchParams.get('ids') || '').trim();
  const normalizedIdTokens = rawIds
    ? Array.from(
        new Set(
          rawIds
            .split(',')
            .map((part) => part.trim())
            .filter((part) => /^\d{1,8}$/.test(part) && parseInt(part, 10) > 0)
        )
      ).slice(0, MAX_IDS_BATCH)
    : [];
  const promotedIdSearch =
    normalizedIdTokens.length === 0 ? parseBookIdSearchQuery(search) : null;
  const effectiveIdTokens =
    normalizedIdTokens.length > 0
      ? normalizedIdTokens
      : promotedIdSearch?.isPureIdQuery
      ? promotedIdSearch.ids.map((id) => String(id))
      : [];
  const ids = effectiveIdTokens.length > 0 ? effectiveIdTokens.join(',') : undefined;
  const idCount = effectiveIdTokens.length;

  const rawPool = (searchParams.get('pool') || '').trim().toLowerCase();
  const pool = rawPool === 'quotes' ? ('quotes' as const) : undefined;

  // Limit / batch size (default 24 / max 100 for catalog, fixed 48 ceiling for quote pool)
  const rawLimitParam = searchParams.get('limit');
  const rawLimit = rawLimitParam !== null ? parseInt(rawLimitParam, 10) : NaN;
  const maxLimit = pool === 'quotes' ? DEFAULT_QUOTE_POOL_LIMIT : 100;
  const defaultLimit =
    pool === 'quotes' ? DEFAULT_QUOTE_POOL_LIMIT : idCount > 24 ? Math.min(100, idCount) : 24;
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= maxLimit ? rawLimit : defaultLimit;

  // Author year bounds clamped safely within historical catalog bounds
  const rawAuthorYearStart = searchParams.get('author_year_start');
  const parsedYearStart =
    rawAuthorYearStart !== null && rawAuthorYearStart.trim() !== ''
      ? parseInt(rawAuthorYearStart.trim(), 10)
      : NaN;
  const authorYearStart =
    Number.isInteger(parsedYearStart) &&
    parsedYearStart >= MIN_ERA_YEAR &&
    parsedYearStart <= MAX_ERA_YEAR
      ? parsedYearStart
      : undefined;

  const rawAuthorYearEnd = searchParams.get('author_year_end');
  const parsedYearEnd =
    rawAuthorYearEnd !== null && rawAuthorYearEnd.trim() !== ''
      ? parseInt(rawAuthorYearEnd.trim(), 10)
      : NaN;
  const authorYearEnd =
    Number.isInteger(parsedYearEnd) &&
    parsedYearEnd >= MIN_ERA_YEAR &&
    parsedYearEnd <= MAX_ERA_YEAR
      ? parsedYearEnd
      : undefined;

  // Sort direction
  const rawSort = (searchParams.get('sort') || '').trim();
  const sort =
    rawSort === 'popular' || rawSort === 'descending' || rawSort === 'ascending'
      ? rawSort
      : '';

  const hasQuotes = searchParams.get('has_quotes') === 'true';
  const includeQuotes = Boolean(ids) && searchParams.get('include_quotes') === 'true';
  const includeRestrictedMetadata =
    Boolean(ids) && searchParams.get('include_restricted_metadata') === 'true';

  // Resolve user country through deterministic priority cascade (disable cookie fallback on stateless CDN API)
  const country = resolveClientCountry(request, searchParams, { allowCookieFallback: false });

  return {
    search: promotedIdSearch?.isPureIdQuery
      ? undefined
      : search.length >= 2
      ? search
      : undefined,
    topic: topic || undefined,
    bookshelf: bookshelf || undefined,
    languages: languages && languages.length > 0 ? languages : undefined,
    page,
    limit,
    authorYearStart,
    authorYearEnd,
    sort,
    mimeType,
    ids,
    hasQuotes: hasQuotes || undefined,
    includeQuotes: includeQuotes || undefined,
    pool,
    country,
    includeRestrictedMetadata: includeRestrictedMetadata || undefined,
  };
}

