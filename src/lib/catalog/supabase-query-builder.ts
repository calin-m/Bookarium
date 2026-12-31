/**
 * @module src/lib/catalog/supabase-query-builder
 * @scope Server-side PostgREST query builder (`buildCatalogSearchQuery`, `buildCatalogSearchTsQuery`), GIN-first facet RPC parameter builder (`buildCatalogFacetRpcParams`), and multi-jurisdictional runtime batch filter (`filterCatalogBatch`) for `SupabaseCatalogProvider`.
 * @invariant Enforce `.eq('copyright', false)`, exclude `content_format = 'none'` on public catalog queries (`!options.ids && !options.includeRestrictedMetadata`), fold diacritics/ligatures (`foldSearchDiacritics`), expand classical author transliterations (`expandSearchTokenVariants`) and opt-in prefix rescue (`prefixFallback`) via `buildCatalogSearchTsQuery` while preserving `websearch` for quoted/negated/`or` queries, expand multi-term `topic` filters via `expandTopicTokens` with separate `.textSearch('search_vector', ...)` chaining for `search` + `topic`, filter `options.bookshelf` via `overlaps('bookshelves', ...)` on `idx_books_bookshelves`, route pure bookshelf and non-English language facet queries through `buildCatalogFacetRpcParams` (`public.query_books_by_facet`), push down `options.mimeType` to `content_format` (`'txt'`, `'epub'`, `'html_zip'`), select `CATALOG_WITH_QUOTES_COLUMNS` only when `options.hasQuotes || options.includeQuotes` (keeping `.neq('quotes', '[]')` and batch quote filtering strictly on `options.hasQuotes`), apply `{ count: hasSelectiveFilters ? 'planned' : 'estimated' }` on initial queries while omitting count during backfill (`queryConfig.includeCount === false`), apply indexed `max_author_death_year` SQL cutoffs via `getJurisdictionTermYears` for non-US rules, and never chain `.order('id')` onto `.order('download_count')`.
 * @rationale Extracting query assembly and batch verification isolates PostgREST planner and index contracts from caching/coalescing state inside `SupabaseCatalogProvider`.
 * @adr ADR-036, ADR-038, ADR-080, ADR-086, ADR-087, ADR-089, ADR-091
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { expandTopicTokens } from '@/config/catalog-filters';
import type { BookContentFormat, CatalogBook } from '@/types/book.types';
import type { CatalogQueryOptions } from '@/types/catalog.types';
import type { Database, DatabaseBook } from '@/types/database.types';
import {
  getJurisdictionTermYears,
  isBookPublicDomainInJurisdiction,
  type JurisdictionRule,
} from '@/lib/copyright-engine';
import { expandSearchTokenVariants, foldSearchDiacritics } from '@/lib/smart-search';
import {
  CATALOG_METADATA_COLUMNS,
  CATALOG_WITH_QUOTES_COLUMNS,
  mapDatabaseBookToCatalogBook,
  matchesBookMimeTypeFilter,
  type CatalogMetadataRow,
} from './catalog-mappers';

export interface CatalogFacetRpcParams {
  p_languages: string[] | null;
  p_bookshelves: string[] | null;
  p_max_death_year: number | null;
  p_min_death_year: number | null;
  p_max_birth_year: number | null;
  p_content_formats: string[] | null;
  p_sort: 'popular' | 'descending' | 'ascending';
  p_limit: number;
  p_offset: number;
  p_include_total: boolean;
}

function parseFacetFilterInputs(options: CatalogQueryOptions) {
  const cleanSearch =
    options.search && options.search.trim().length >= 2 ? options.search.trim() : null;
  const cleanTopic =
    options.topic && options.topic.trim().length > 0 ? options.topic.trim() : null;
  const topicTerms = cleanTopic ? expandTopicTokens(cleanTopic) : [];
  const cleanBookshelf =
    options.bookshelf && options.bookshelf.trim().length > 0 ? options.bookshelf.trim() : null;
  const bookshelfList = cleanBookshelf
    ? cleanBookshelf
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];
  const mimeTokens = options.mimeType
    ? options.mimeType
        .split(',')
        .map((m) => m.split(';')[0].trim().toLowerCase())
        .filter(Boolean)
    : [];
  const includesCoverMime = mimeTokens.includes('image/jpeg');
  const mappedFormats: BookContentFormat[] = [];
  if (!includesCoverMime && mimeTokens.length > 0) {
    for (const token of mimeTokens) {
      if (token === 'text/plain' && !mappedFormats.includes('txt')) mappedFormats.push('txt');
      else if (token === 'application/epub+zip' && !mappedFormats.includes('epub'))
        mappedFormats.push('epub');
      else if (token === 'text/html' && !mappedFormats.includes('html_zip'))
        mappedFormats.push('html_zip');
    }
  }
  return { cleanSearch, topicTerms, bookshelfList, includesCoverMime, mappedFormats };
}

/**
 * Builds parameters for the GIN-first `public.query_books_by_facet(...)` RPC when a catalog query
 * filters by bookshelf or non-English language(s) without FTS/ID/quote predicates, preventing
 * PostgreSQL's `LIMIT` startup-cost heuristic from walking `idx_books_readable_download_count`
 * into `anon`'s 3s `statement_timeout`. Returns `null` when direct PostgREST querying is optimal.
 */
export function buildCatalogFacetRpcParams(
  options: CatalogQueryOptions,
  jurisdictionRule: string,
  currentYear: number,
  from: number,
  limit: number,
  includeTotal: boolean
): CatalogFacetRpcParams | null {
  const { cleanSearch, topicTerms, bookshelfList, includesCoverMime, mappedFormats } =
    parseFacetFilterInputs(options);

  if (
    cleanSearch ||
    topicTerms.length > 0 ||
    options.ids ||
    options.hasQuotes ||
    options.includeQuotes ||
    options.includeRestrictedMetadata ||
    includesCoverMime
  ) {
    return null;
  }

  const languages =
    Array.isArray(options.languages) && options.languages.length > 0
      ? options.languages.slice(0, 5)
      : [];
  const hasBookshelves = bookshelfList.length > 0;
  const hasNonEnglishLanguage = languages.length > 0 && !languages.includes('en');

  if (!hasBookshelves && !hasNonEnglishLanguage) {
    return null;
  }

  const pMaxDeathYear =
    jurisdictionRule !== 'US_PUBLIC_DOMAIN'
      ? currentYear - getJurisdictionTermYears(jurisdictionRule as JurisdictionRule) - 1
      : null;

  const pSort: CatalogFacetRpcParams['p_sort'] =
    options.sort === 'descending'
      ? 'descending'
      : options.sort === 'ascending'
        ? 'ascending'
        : 'popular';

  return {
    p_languages: languages.length > 0 ? languages : null,
    p_bookshelves: hasBookshelves ? bookshelfList : null,
    p_max_death_year: pMaxDeathYear,
    p_min_death_year: options.authorYearStart !== undefined ? options.authorYearStart : null,
    p_max_birth_year: options.authorYearEnd !== undefined ? options.authorYearEnd : null,
    p_content_formats: mappedFormats.length > 0 ? mappedFormats : null,
    p_sort: pSort,
    p_limit: Math.max(1, Math.min(101, limit)),
    p_offset: Math.max(0, from),
    p_include_total: includeTotal,
  };
}

export interface CatalogTsQuerySpec {
  query: string;
  type?: 'plain' | 'phrase' | 'websearch';
  config: 'english';
  isPrefixQuery: boolean;
}

/**
 * Normalizes a catalog search query for PostgreSQL `search_vector` matching (accent/ligature
 * folding, bidirectional classical author transliterations, and optional zero-result prefix
 * rescue) while preserving `websearch` syntax for quoted phrases, `-negation`, and `or` queries.
 */
export function buildCatalogSearchTsQuery(
  rawSearch: string,
  options?: { prefixFallback?: boolean }
): CatalogTsQuerySpec {
  const folded = foldSearchDiacritics(rawSearch).trim();
  const hasWebsearchOperators = /"|(?:^|\s)-\w|\bor\b/i.test(folded);
  if (hasWebsearchOperators) {
    return { query: folded, type: 'websearch', config: 'english', isPrefixQuery: false };
  }

  const tokens = (folded.toLowerCase().match(/[a-z0-9]+/g) ?? []).slice(0, 12);
  if (tokens.length === 0) {
    return { query: folded, type: 'websearch', config: 'english', isPrefixQuery: false };
  }

  if (options?.prefixFallback) {
    const hasPrefixableToken = tokens.some((token) => token.length >= 4);
    if (!hasPrefixableToken) {
      return { query: folded, type: 'websearch', config: 'english', isPrefixQuery: false };
    }
    const clauses = tokens.map((token) => {
      const variants = expandSearchTokenVariants(token);
      if (variants.length > 1) return `(${variants.join(' | ')})`;
      return token.length >= 4 ? `${token}:*` : token;
    });
    return { query: clauses.join(' & '), config: 'english', isPrefixQuery: true };
  }

  const hasTransliterationVariant = tokens.some(
    (token) => expandSearchTokenVariants(token).length > 1
  );
  if (!hasTransliterationVariant) {
    return { query: folded, type: 'websearch', config: 'english', isPrefixQuery: false };
  }

  const clauses = tokens.map((token) => {
    const variants = expandSearchTokenVariants(token);
    return variants.length > 1 ? `(${variants.join(' | ')})` : token;
  });
  return { query: clauses.join(' & '), config: 'english', isPrefixQuery: false };
}

/**
 * Constructs the base Supabase query with all filters and ordering applied (without range).
 */
export function buildCatalogSearchQuery(
  supabase: SupabaseClient<Database>,
  options: CatalogQueryOptions,
  jurisdictionRule: string,
  currentYear: number,
  queryConfig?: { includeCount?: boolean; usePrefixFallback?: boolean }
) {
  const selectedColumns =
    options.hasQuotes || options.includeQuotes
      ? CATALOG_WITH_QUOTES_COLUMNS
      : CATALOG_METADATA_COLUMNS;

  // Full-text search and topic filtering on GIN search_vector (title + authors + subjects + bookshelves)
  const { cleanSearch, topicTerms, bookshelfList, mappedFormats } =
    parseFacetFilterInputs(options);

  const hasSelectiveFilters = Boolean(
    cleanSearch ||
      topicTerms.length > 0 ||
      bookshelfList.length > 0 ||
      (options.languages && options.languages.length > 0) ||
      mappedFormats.length > 0 ||
      options.authorYearStart !== undefined ||
      options.authorYearEnd !== undefined
  );

  const table = supabase.from('books');
  let query =
    queryConfig?.includeCount === false
      ? table.select(selectedColumns as string)
      : table.select(selectedColumns as string, {
          count: hasSelectiveFilters ? 'planned' : 'estimated',
        });

  // Enforce zero-copyright
  query = query.eq('copyright', false);

  // Content format filtering & public catalog availability exclusion
  if (mappedFormats.length === 1) {
    query = query.eq('content_format', mappedFormats[0]);
  } else if (mappedFormats.length > 1) {
    query = query.in('content_format', mappedFormats);
  } else if (!options.ids && !options.includeRestrictedMetadata) {
    query = query.neq('content_format', 'none');
  }

  // IDs filter (comma-delimited)
  if (options.ids) {
    const idList = options.ids
      .split(',')
      .map((id) => parseInt(id.trim(), 10))
      .filter((id) => !isNaN(id));
    if (idList.length > 0) {
      query = query.in('id', idList);
    }
  }

  if (cleanSearch) {
    const tsSpec = buildCatalogSearchTsQuery(cleanSearch, {
      prefixFallback: queryConfig?.usePrefixFallback,
    });
    query = tsSpec.type
      ? query.textSearch('search_vector', tsSpec.query, {
          type: tsSpec.type,
          config: tsSpec.config,
        })
      : query.textSearch('search_vector', tsSpec.query, {
          config: tsSpec.config,
        });
  }

  if (topicTerms.length > 0) {
    const topicOrQuery = foldSearchDiacritics(topicTerms.join(' or '));
    query = query.textSearch('search_vector', topicOrQuery, {
      type: topicTerms.length === 1 ? 'plain' : 'websearch',
      config: 'english',
    });
  }

  // Exact PG Main Category / Reading List array overlap (idx_books_bookshelves GIN)
  if (bookshelfList.length > 0) {
    query = query.overlaps('bookshelves', bookshelfList);
  }

  // Languages filter (array overlap)
  if (options.languages && options.languages.length > 0) {
    query = query.overlaps('languages', options.languages);
  }

  // Quote-enriched volumes filter (uses partial index idx_books_with_quotes_popular)
  if (options.hasQuotes) {
    query = query.neq('quotes', '[]');
  }

  // Author era bounds
  if (options.authorYearStart !== undefined) {
    query = query.gte('max_author_death_year', options.authorYearStart);
  }
  if (options.authorYearEnd !== undefined) {
    query = query.lte('min_author_birth_year', options.authorYearEnd);
  }

  // Jurisdictional copyright filtering at query level (indexed B-Tree bounds)
  if (!options.includeRestrictedMetadata && jurisdictionRule !== 'US_PUBLIC_DOMAIN') {
    const termYears = getJurisdictionTermYears(jurisdictionRule as JurisdictionRule);
    const cutoffYear = currentYear - termYears - 1;
    query = query.lte('max_author_death_year', cutoffYear);
  }

  // Sorting
  if (options.sort === 'descending') {
    query = query.order('id', { ascending: false });
  } else if (options.sort === 'ascending') {
    query = query.order('id', { ascending: true });
  } else {
    // Default / 'popular' (aligned 1:1 with single-column idx_books_download_count)
    query = query.order('download_count', { ascending: false });
  }

  return query;
}

/**
 * Filters and verifies a raw database batch against copyright jurisdiction, MIME formats, and quote presence.
 */
export function filterCatalogBatch(
  rawRows: ReadonlyArray<CatalogMetadataRow | DatabaseBook>,
  options: CatalogQueryOptions,
  country: string,
  currentYear: number
): {
  validBooks: CatalogBook[];
  restrictedCount: number;
  sentinelCount: number;
} {
  const catalogBooks = rawRows.map(mapDatabaseBookToCatalogBook);
  const filteredResults = options.includeRestrictedMetadata
    ? catalogBooks
    : catalogBooks.filter((b) => {
        const evalResult = isBookPublicDomainInJurisdiction(b, country, currentYear);
        return evalResult.isAllowed;
      });

  const restrictedCount = catalogBooks.length - filteredResults.length;

  const mimeFilteredResults = options.mimeType
    ? filteredResults.filter((b) => matchesBookMimeTypeFilter(b, options.mimeType))
    : filteredResults;

  const finalResults = options.hasQuotes
    ? mimeFilteredResults.filter((b) => Array.isArray(b.quotes) && b.quotes.length > 0)
    : mimeFilteredResults;

  const sentinelCount = mimeFilteredResults.length - finalResults.length;

  return {
    validBooks: finalResults,
    restrictedCount,
    sentinelCount,
  };
}
