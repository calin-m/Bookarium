/**
 * @module src/lib/catalog/supabase-provider
 * @scope Authoritative Supabase PostgreSQL catalog facade delegating pure mappers (`catalog-mappers.ts`), batched PK/Edge hydrators (`book-hydrator.ts`), query builders (`supabase-query-builder.ts`), and the FRBR translation cluster index (`translation-cluster-index.ts`) alongside bounded `BoundedLruCache` L4 caches (`__bookariumCatalogQueryCache`, `__bookariumTranslationCache`) and `coalesceInFlightWithLeader` cold-miss coalescing.
 * @invariant Never chain `.order('id', { ascending: true })` onto `.order('download_count', { ascending: false })` in SQL across the 78k-row `public.books` table; perform deterministic `id ASC` tie-breaking in memory in JS via `catalog-mappers.ts`.
 * @invariant Never combine `.neq('quotes', '[]')` with `ORDER BY download_count DESC` without a Primary Key `.in('id', chunk)` bound (`books_pkey`); cap quote pool transfers at `DEFAULT_QUOTE_POOL_LIMIT` (`48`) using `quote0:quotes->0, quote1:quotes->1`, preserve `content_format` in `fetchQuoteEnrichedPool` (`buildR2BookFormats`), strip 1-item bibliographic sentinel rows, short-circuit unsupported `?mime_type=` requests (`isSupportedR2MimeTypeFilter`) before touching PostgreSQL, share `fetchQuoteEnrichedPool` across countries while normalizing `searchBooks` (including deduplicated ascending-sorted `ids`) and `getBookTranslations` L4 `BoundedLruCache` keys by `jurisdictionRule` (re-exporting `resolveBookTranslationClusterEditions`, `clearBookTranslationIndexCache`, and `MAX_IN_MEMORY_TRANSLATION_ROWS` from `translation-cluster-index.ts`), and coalesce concurrent cold misses via `coalesceInFlightWithLeader` / `coalesceInFlight` (`bounded-lru.ts`).
 * @invariant Use `{ count: 'planned' }` inside `buildCatalogSearchQuery` (`supabase-query-builder.ts`) on multi-predicate filtered initial queries (`search`/`topic`/`bookshelf`/`languages`/`era`), run a single GIN prefix-rescue query (`usePrefixFallback: true`) only when `from === 0` returns zero search rows, route pure bookshelf and non-English language facet probes through `public.query_books_by_facet(...)` (transparently falling back on `PGRST202`), omit count options during `backfillQuery` chunks, fail fast with `HTTP 504` without retrying SQLSTATE `57014` (`isStatementTimeoutError`), short-circuit deep pagination past `MAX_CATALOG_OFFSET` (`48_000`), and enforce `limit + 1` dynamic backfill under non-US copyright filters while re-exporting all submodules for zero-break facade compatibility.
 * @rationale Keeping SQL query builders, mappers, hydrators, and the translation cluster index modular behind a full facade decouples client callers from server singletons while preserving 78k-row B-Tree index bounds, low Supabase catalog egress, and thundering-herd protection.
 * @adr ADR-038, ADR-080, ADR-086, ADR-087
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ICatalogProvider,
  CatalogQueryOptions,
  CatalogQueryResult,
} from '@/types/catalog.types';
import { CatalogProviderError } from '@/types/catalog.types';
import type { Database, DatabaseBook } from '@/types/database.types';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  isBookPublicDomainInJurisdiction,
  getJurisdictionRule,
  type JurisdictionRule,
} from '@/lib/copyright-engine';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { LITERARY_QUOTES } from '@/config/literary-quotes';
import {
  BoundedLruCache,
  coalesceInFlightWithLeader,
} from '@/lib/bounded-lru';
import {
  CATALOG_METADATA_COLUMNS,
  CATALOG_WITH_QUOTES_COLUMNS,
  QUOTE_POOL_COLUMNS,
  DEFAULT_QUOTE_POOL_LIMIT,
  QUOTE_POOL_ID_SCAN_SPECS,
  isSupportedR2MimeTypeFilter,
  isStatementTimeoutError,
  mapDatabaseBookToCatalogBook,
  mapQuotePoolRowsToCatalogBooks,
  parseAuthorJsonArray,
  selectRotatingQuotePoolCandidateIds,
  sortQuoteEnrichedBooksDeterministically,
  type CatalogMetadataRow,
} from './catalog-mappers';
import {
  warmBookMetadataCache,
  clearClientCatalogHydrationCache,
  fetchCatalogBooksByIdsEdgeFirst,
  fetchCatalogBooksByIds,
  type EdgeFirstBookHydrationOptions,
} from './book-hydrator';
import {
  buildCatalogFacetRpcParams,
  buildCatalogSearchQuery,
  buildCatalogSearchTsQuery,
  filterCatalogBatch,
} from './supabase-query-builder';
import {
  TRANSLATIONS_QUERY_TIMEOUT_MS,
  MAX_IN_MEMORY_TRANSLATION_ROWS,
  clearBookTranslationIndexCache,
  resolveBookTranslationClusterEditions,
  applyOptionalAbortTimeout,
  isAbortOrTimeoutFailure,
} from './translation-cluster-index';

export {
  isSupabaseConfigured,
  CATALOG_METADATA_COLUMNS,
  CATALOG_WITH_QUOTES_COLUMNS,
  QUOTE_POOL_COLUMNS,
  DEFAULT_QUOTE_POOL_LIMIT,
  isSupportedR2MimeTypeFilter,
  isStatementTimeoutError,
  mapDatabaseBookToCatalogBook,
  selectRotatingQuotePoolCandidateIds,
  sortQuoteEnrichedBooksDeterministically,
  clearClientCatalogHydrationCache,
  fetchCatalogBooksByIdsEdgeFirst,
  fetchCatalogBooksByIds,
  MAX_IN_MEMORY_TRANSLATION_ROWS,
  clearBookTranslationIndexCache,
  resolveBookTranslationClusterEditions,
  type EdgeFirstBookHydrationOptions,
};

export const MAX_CATALOG_OFFSET = 48_000;

/**
 * 12-hour cache lifetime (ms) for Quote Pool batches. Over 7 days (Sunday -> Sunday = 14 half-day windows),
 * 14 batches x 48 books = 672 book slots, cycling through all ~564 weekly quote-enriched books.
 */
export const QUOTE_POOL_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CATALOG_CACHE_ENTRIES = 64;

interface CatalogQueryCacheEntry {
  result: CatalogQueryResult;
  expiresAt: number;
}

interface TranslationQueryCacheEntry {
  results: RelationalTranslationOption[];
  isGloballyPublicDomain: boolean;
  expiresAt: number;
}

const catalogQueryCache = new BoundedLruCache<string, CatalogQueryCacheEntry>({
  maxEntries: MAX_CATALOG_CACHE_ENTRIES,
  globalKey: '__bookariumCatalogQueryCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const translationQueryCache = new BoundedLruCache<string, TranslationQueryCacheEntry>({
  maxEntries: MAX_CATALOG_CACHE_ENTRIES,
  globalKey: '__bookariumTranslationCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

/**
 * Supabase PostgreSQL Catalog Provider
 * Queries dedicated Supabase PostgreSQL catalog with GIN indexed full-text search,
 * indexed language/subject matching, pre-computed lifespan filtering, and Berne Convention verification.
 */
export class SupabaseCatalogProvider implements ICatalogProvider {
  public readonly name = 'supabase' as const;
  private client: SupabaseClient<Database> | null;
  private readonly hasInjectedClient: boolean;
  private instanceQueryCache = new BoundedLruCache<string, CatalogQueryCacheEntry>({
    maxEntries: MAX_CATALOG_CACHE_ENTRIES,
    isExpired: (entry, now) => entry.expiresAt <= now,
  });
  private instanceTranslationCache = new BoundedLruCache<string, TranslationQueryCacheEntry>({
    maxEntries: MAX_CATALOG_CACHE_ENTRIES,
    isExpired: (entry, now) => entry.expiresAt <= now,
  });
  private inFlightCatalogQueries = new Map<string, Promise<CatalogQueryResult>>();
  private inFlightTranslationQueries = new Map<
    string,
    Promise<{ translations: RelationalTranslationOption[]; isGloballyPublicDomain: boolean }>
  >();
  private lastHealthCheckTime = 0;
  private lastHealthCheckResult = false;
  public static readonly HEALTH_CACHE_TTL_MS = 60 * 1000; // 60 seconds

  constructor(client?: SupabaseClient<Database>) {
    this.client = client || null;
    this.hasInjectedClient = Boolean(client);
  }

  public resetHealthCache(): void {
    this.lastHealthCheckTime = 0;
    this.lastHealthCheckResult = false;
    this.instanceQueryCache.clear();
    this.instanceTranslationCache.clear();
    this.inFlightCatalogQueries.clear();
    this.inFlightTranslationQueries.clear();
    if (!this.hasInjectedClient) {
      catalogQueryCache.clear();
      translationQueryCache.clear();
    }
  }

  private getQueryCache(): BoundedLruCache<string, CatalogQueryCacheEntry> {
    return this.hasInjectedClient ? this.instanceQueryCache : catalogQueryCache;
  }

  private getTranslationCache(): BoundedLruCache<string, TranslationQueryCacheEntry> {
    return this.hasInjectedClient ? this.instanceTranslationCache : translationQueryCache;
  }

  private cloneCatalogResult(
    result: CatalogQueryResult,
    clientCountry: string,
    jurisdictionRule: JurisdictionRule,
    latencyMs: number
  ): CatalogQueryResult {
    return {
      ...result,
      results: [...result.results],
      clientCountry,
      jurisdictionRule,
      latencyMs,
    };
  }

  private getCachedCatalogResult(
    cacheKey: string,
    now: number
  ): CatalogQueryResult | undefined {
    const cached = this.getQueryCache().get(cacheKey, now);
    if (!cached) return undefined;
    return {
      ...cached.result,
      results: [...cached.result.results],
      latencyMs: 0,
    };
  }

  private setCachedCatalogResult(
    cacheKey: string,
    result: CatalogQueryResult,
    now: number
  ): void {
    this.getQueryCache().set(cacheKey, {
      result,
      expiresAt: now + CATALOG_CACHE_TTL_MS,
    });
    warmBookMetadataCache(result.results);
  }

  private getSupabase(): SupabaseClient<Database> {
    if (!this.client) {
      this.client = createClient();
    }
    return this.client;
  }

  /**
   * Health check verifying Supabase connectivity and presence of catalog records.
   * Returns false if unconfigured, unreachable, or table is empty.
   * Caches result for 60 seconds to eliminate redundant network roundtrips on consecutive queries.
   */
  public async isHealthy(): Promise<boolean> {
    if (!isSupabaseConfigured() && !this.client) {
      return false;
    }

    const now = Date.now();
    if (now - this.lastHealthCheckTime < SupabaseCatalogProvider.HEALTH_CACHE_TTL_MS) {
      return this.lastHealthCheckResult;
    }

    try {
      const supabase = this.getSupabase();
      let query = supabase
        .from('books')
        .select('id', { count: 'estimated', head: true });

      const abortableQuery = query as typeof query & {
        abortSignal?: (signal: AbortSignal) => typeof query;
      };
      if (typeof abortableQuery.abortSignal === 'function') {
        query = abortableQuery.abortSignal(AbortSignal.timeout(2500));
      }

      const { count, error } = await query;

      if (error || count === null || count === undefined || count === 0) {
        this.lastHealthCheckResult = false;
      } else {
        this.lastHealthCheckResult = true;
      }
      this.lastHealthCheckTime = now;
      return this.lastHealthCheckResult;
    } catch {
      this.lastHealthCheckResult = false;
      this.lastHealthCheckTime = now;
      return false;
    }
  }

  /**
   * Fetches quote-enriched books (`WHERE quotes <> '[]'::jsonb`) bounded by the top popular
   * and recent candidate IDs (Primary Key scan), slicing each volume to 2 spreads to optimize
   * Vercel Edge caching and browser localStorage quota capacity.
   */
  public async fetchQuoteEnrichedPool(
    options: CatalogQueryOptions,
    jurisdictionRule: JurisdictionRule
  ): Promise<CatalogQueryResult> {
    const startTime = Date.now();
    const limit = Math.max(
      1,
      Math.min(DEFAULT_QUOTE_POOL_LIMIT, options.limit || DEFAULT_QUOTE_POOL_LIMIT)
    );
    const quoteCacheKey = JSON.stringify({
      mode: 'quotes',
      limit,
      quoteWindow: Math.floor(startTime / QUOTE_POOL_CACHE_TTL_MS),
    });
    const cachedQuotePool = this.getCachedCatalogResult(quoteCacheKey, startTime);
    if (cachedQuotePool) {
      return this.cloneCatalogResult(cachedQuotePool, options.country, jurisdictionRule, 0);
    }

    const { promise, isLeader } = coalesceInFlightWithLeader(
      this.inFlightCatalogQueries,
      quoteCacheKey,
      async (): Promise<CatalogQueryResult> => {
        const supabase = this.getSupabase();

        try {
          const candidateIdSet = new Set<number>([
            ...FEATURED_HERO_BOOKS.map((b) => b.id),
            ...LITERARY_QUOTES.map((q) => q.bookId),
          ]);
          const scanResults = await Promise.all(
            QUOTE_POOL_ID_SCAN_SPECS.map(async (spec) => {
              let idSelect = supabase.from('books').select('id');
              if (idSelect && typeof idSelect.eq === 'function') {
                idSelect = idSelect.eq('copyright', false);
              }
              if (idSelect && typeof idSelect.neq === 'function') {
                idSelect = idSelect.neq('content_format', 'none');
              }
              if (idSelect && typeof idSelect.order === 'function') {
                const ordered = idSelect.order(spec.col, { ascending: false });
                if (ordered && typeof ordered.limit === 'function') {
                  return ordered.limit(spec.scanLimit);
                }
              }
              return { data: null };
            })
          );

          for (const res of scanResults) {
            if (Array.isArray(res?.data)) {
              for (const row of res.data) {
                if (row && typeof row.id === 'number') {
                  candidateIdSet.add(row.id);
                }
              }
            }
          }

          const selectedCandidateIds = selectRotatingQuotePoolCandidateIds(
            Array.from(candidateIdSet),
            limit
          );

          const baseSelect = supabase
            .from('books')
            .select(QUOTE_POOL_COLUMNS);
          const scopedSelect =
            baseSelect && typeof baseSelect.in === 'function'
              ? baseSelect.in('id', selectedCandidateIds)
              : baseSelect;

          const { data, error } = await scopedSelect
            .neq('quotes', '[]')
            .order('download_count', { ascending: false })
            .limit(limit);

          if (error || !Array.isArray(data)) {
            throw new CatalogProviderError(
              `Supabase Quote Pool query error: ${error?.message || 'Empty or invalid response'}`,
              500,
              'supabase'
            );
          }

          this.lastHealthCheckTime = Date.now();
          this.lastHealthCheckResult = true;

          const books = mapQuotePoolRowsToCatalogBooks(
            data as ReadonlyArray<Record<string, unknown>>
          );

          const sortedBooks = sortQuoteEnrichedBooksDeterministically(books);

          const result: CatalogQueryResult = {
            count: sortedBooks.length,
            next: null,
            previous: null,
            results: sortedBooks,
            source: 'supabase',
            latencyMs: Date.now() - startTime,
            clientCountry: options.country,
            jurisdictionRule,
          };
          this.setCachedCatalogResult(quoteCacheKey, result, Date.now());
          return result;
        } catch (err: unknown) {
          if (err instanceof CatalogProviderError) throw err;
          throw new CatalogProviderError(
            `Supabase Quote Pool error: ${err instanceof Error ? err.message : String(err)}`,
            500,
            'supabase'
          );
        }
      }
    );

    const resolved = await promise;
    const resolvedCountry = options.country || 'US';
    return isLeader
      ? resolved
      : this.cloneCatalogResult(
          resolved,
          resolvedCountry,
          jurisdictionRule,
          Date.now() - startTime
        );
  }

  public async searchBooks(options: CatalogQueryOptions): Promise<CatalogQueryResult> {
    const startTime = Date.now();
    const country = options.country;
    const jurisdictionRule = getJurisdictionRule(country);
    const currentYear = new Date().getFullYear();

    if (options.pool === 'quotes') {
      return this.fetchQuoteEnrichedPool(options, jurisdictionRule);
    }

    const page = Math.max(1, options.page || 1);
    const limit = Math.max(1, Math.min(100, options.limit || 24));
    const from = (page - 1) * limit;

    if (from >= MAX_CATALOG_OFFSET || !isSupportedR2MimeTypeFilter(options.mimeType)) {
      return {
        count: 0,
        next: null,
        previous: page > 1 ? `/api/books?page=${page - 1}` : null,
        results: [],
        source: 'supabase',
        latencyMs: Date.now() - startTime,
        clientCountry: country,
        jurisdictionRule,
        totalFiltered: 0,
      };
    }

    const searchCacheKey = JSON.stringify({
      mode: 'search',
      search: options.search ? options.search.trim().toLowerCase() : '',
      topic: options.topic ? options.topic.trim().toLowerCase() : '',
      bookshelf: options.bookshelf ? options.bookshelf.trim().toLowerCase() : '',
      languages: Array.isArray(options.languages) ? [...options.languages].sort().join(',') : '',
      sort: options.sort ? options.sort.trim().toLowerCase() : 'popular',
      page,
      limit,
      mimeType: options.mimeType || '',
      authorYearStart: options.authorYearStart ?? null,
      authorYearEnd: options.authorYearEnd ?? null,
      ids: options.ids
        ? Array.from(
            new Set(
              String(options.ids)
                .split(',')
                .map((part) => part.trim())
                .filter(Boolean)
            )
          )
            .sort((a, b) => Number(a) - Number(b) || a.localeCompare(b))
            .join(',')
        : '',
      hasQuotes: Boolean(options.hasQuotes),
      includeQuotes: Boolean(options.includeQuotes),
      includeRestrictedMetadata: Boolean(options.includeRestrictedMetadata),
      jurisdictionRule,
      year: currentYear,
    });
    const cachedSearch = this.getCachedCatalogResult(searchCacheKey, startTime);
    if (cachedSearch) {
      return this.cloneCatalogResult(cachedSearch, country, jurisdictionRule, 0);
    }

    const { promise, isLeader } = coalesceInFlightWithLeader(
      this.inFlightCatalogQueries,
      searchCacheKey,
      async (): Promise<CatalogQueryResult> => {
        const supabase = this.getSupabase();

        try {
          const runFacetOrTableQuery = async (
            offset: number,
            batchLimit: number,
            includeCount: boolean,
            usePrefixFallback: boolean = false
          ): Promise<{ data: CatalogMetadataRow[]; count: number | null }> => {
            const facetParams = buildCatalogFacetRpcParams(
              options,
              jurisdictionRule,
              currentYear,
              offset,
              batchLimit,
              includeCount
            );
            if (facetParams && typeof supabase.rpc === 'function') {
              const rpcRes = await supabase.rpc('query_books_by_facet', facetParams);
              if (!rpcRes.error) {
                const rpcRows = (Array.isArray(rpcRes.data)
                  ? rpcRes.data
                  : []) as Database['public']['Functions']['query_books_by_facet']['Returns'];
                const cleanedRows: CatalogMetadataRow[] = rpcRows.map((row) => {
                  const { total_count: _total, ...bookRow } = row;
                  return bookRow;
                });
                const resolvedCount = includeCount
                  ? rpcRows.length > 0 && rpcRows[0].total_count !== null
                    ? Number(rpcRows[0].total_count)
                    : offset === 0
                      ? 0
                      : null
                  : null;
                return { data: cleanedRows, count: resolvedCount };
              }
              if (rpcRes.error.code !== 'PGRST202') {
                const isTimeout = isStatementTimeoutError(rpcRes.error);
                throw new CatalogProviderError(
                  `Supabase Catalog query error: ${rpcRes.error.message}`,
                  isTimeout ? 504 : 500,
                  'supabase'
                );
              }
            }

            const queryConfig =
              includeCount && !usePrefixFallback
                ? undefined
                : {
                    ...(includeCount ? {} : { includeCount: false }),
                    ...(usePrefixFallback ? { usePrefixFallback: true } : {}),
                  };

            const res = await buildCatalogSearchQuery(
              supabase,
              options,
              jurisdictionRule,
              currentYear,
              queryConfig
            ).range(offset, offset + batchLimit - 1);
            if (res.error) {
              const isTimeout = isStatementTimeoutError(res.error);
              throw new CatalogProviderError(
                `Supabase Catalog query error: ${res.error.message}`,
                isTimeout ? 504 : 500,
                'supabase'
              );
            }
            return {
              data: (res.data || []) as unknown as CatalogMetadataRow[],
              count: res.count ?? null,
            };
          };

          const executeInitialProbe = async () =>
            runFacetOrTableQuery(from, limit + 1, true);

          let initialProbe;
          try {
            initialProbe = await executeInitialProbe();
          } catch (probeErr: unknown) {
            if (isStatementTimeoutError(probeErr)) {
              throw probeErr;
            }
            // Single fast transient retry for cold serverless connection hiccups
            initialProbe = await executeInitialProbe();
          }

          let { data, count } = initialProbe;

          // Zero-result GIN prefix rescue strictly on page 1 for unquoted >=4-char search terms
          if (from === 0 && data.length === 0 && options.search?.trim()) {
            const prefixSpec = buildCatalogSearchTsQuery(options.search.trim(), {
              prefixFallback: true,
            });
            if (prefixSpec.isPrefixQuery) {
              const prefixProbe = await runFacetOrTableQuery(from, limit + 1, true, true);
              data = prefixProbe.data;
              count = prefixProbe.count;
            }
          }

          this.lastHealthCheckTime = Date.now();
          this.lastHealthCheckResult = true;

          const rawRows: CatalogMetadataRow[] = data;
          const initialBatch = filterCatalogBatch(rawRows, options, country, currentYear);
          const finalResults = [...initialBatch.validBooks];
          let totalFiltered = initialBatch.restrictedCount;
          let totalSentinelFiltered = initialBatch.sentinelCount;

          let sqlExhausted = rawRows.length < limit + 1;
          const targetValidCount = limit + 1;

          // Exact limit + 1 probing & bounded backfill: whenever runtime jurisdictional or format filtering
          // withholds rows and SQL has not reached EOF, top up toward limit + 1 compliant items so pagination
          // links accurately reflect real available items beyond inaccurate estimated row counts.
          if (
            finalResults.length < targetValidCount &&
            !sqlExhausted &&
            !options.includeRestrictedMetadata
          ) {
            let nextOffset = from + rawRows.length;
            let iterations = 0;
            const MAX_BACKFILL_ITERATIONS = 5;

            while (finalResults.length < targetValidCount && iterations < MAX_BACKFILL_ITERATIONS) {
              iterations++;
              const deficit = targetValidCount - finalResults.length;
              const fetchBatch = Math.max(deficit * 2, 24);
              let rawBackfill: CatalogMetadataRow[];
              try {
                const backfillRes = await runFacetOrTableQuery(nextOffset, fetchBatch, false);
                rawBackfill = backfillRes.data;
              } catch {
                break;
              }
              if (rawBackfill.length === 0) {
                sqlExhausted = true;
                break;
              }
              const backfillBatch = filterCatalogBatch(rawBackfill, options, country, currentYear);
              totalFiltered += backfillBatch.restrictedCount;
              totalSentinelFiltered += backfillBatch.sentinelCount;

              for (const book of backfillBatch.validBooks) {
                if (finalResults.length < targetValidCount) {
                  finalResults.push(book);
                } else {
                  break;
                }
              }

              nextOffset += rawBackfill.length;
              if (rawBackfill.length < fetchBatch) {
                sqlExhausted = true;
                break;
              }
            }
          }

          const pageResults = finalResults.slice(0, limit);
          const hasNext =
            finalResults.length > limit || (!sqlExhausted && pageResults.length === limit);

          const estimatedAdjusted =
            count !== null && count !== undefined
              ? Math.max(0, count - totalFiltered - totalSentinelFiltered)
              : 0;

          const totalCount =
            pageResults.length === 0 && sqlExhausted
              ? from === 0
                ? 0
                : Math.min(from, estimatedAdjusted)
              : sqlExhausted
                ? from + pageResults.length
                : count !== null && count !== undefined
                  ? Math.max(from + pageResults.length, count)
                  : from + pageResults.length;
          const latencyMs = Date.now() - startTime;

          // Next / previous pagination links
          const hasPrev = page > 1;

          const nextUrl = hasNext ? `/api/books?page=${page + 1}` : null;
          const prevUrl = hasPrev ? `/api/books?page=${page - 1}` : null;

          const result: CatalogQueryResult = {
            count: totalCount,
            next: nextUrl,
            previous: prevUrl,
            results: pageResults,
            source: 'supabase',
            latencyMs,
            clientCountry: country,
            jurisdictionRule,
            totalFiltered,
          };
          this.setCachedCatalogResult(searchCacheKey, result, Date.now());
          return result;
        } catch (err: unknown) {
          if (err instanceof CatalogProviderError) {
            throw err;
          }
          throw new CatalogProviderError(
            `Supabase Catalog unexpected failure: ${err instanceof Error ? err.message : String(err)}`,
            500,
            'supabase'
          );
        }
      }
    );

    const resolved = await promise;
    return isLeader
      ? resolved
      : this.cloneCatalogResult(resolved, country, jurisdictionRule, Date.now() - startTime);
  }

  /**
   * Retrieves verified multi-language translations and editions for a specific volume ID.
   * Performs an indexed relational join via public.book_translations using IN subquery defense,
   * strictly enforcing public domain copyright and regional jurisdiction rules.
   */
  public async getBookTranslations(
    bookId: number,
    country: string = 'US'
  ): Promise<RelationalTranslationOption[]> {
    const { translations } = await this.getBookTranslationsWithClearance(bookId, country);
    return translations;
  }

  /**
   * Same relational lookup as `getBookTranslations`, additionally reporting whether every
   * readable non-copyrighted edition in the pre-country work cluster passes both `US` and
   * `MX` (`Life+100`) so Edge CDN responses can safely collapse `Vary` to `Accept-Encoding`.
   */
  public async getBookTranslationsWithClearance(
    bookId: number,
    country: string = 'US'
  ): Promise<{ translations: RelationalTranslationOption[]; isGloballyPublicDomain: boolean }> {
    if (!bookId || bookId <= 0) {
      return { translations: [], isGloballyPublicDomain: true };
    }

    const now = Date.now();
    const jurisdictionRule = getJurisdictionRule(country);
    const cacheKey = `${bookId}:${jurisdictionRule}`;
    const cached = this.getTranslationCache().get(cacheKey, now);
    if (cached) {
      return {
        translations: [...cached.results],
        isGloballyPublicDomain: cached.isGloballyPublicDomain,
      };
    }

    const { promise } = coalesceInFlightWithLeader(
      this.inFlightTranslationQueries,
      cacheKey,
      async (): Promise<{
        translations: RelationalTranslationOption[];
        isGloballyPublicDomain: boolean;
      }> => {
        try {
          const supabase = this.getSupabase();

          const editions = await resolveBookTranslationClusterEditions(supabase, bookId, {
            timeoutMs: TRANSLATIONS_QUERY_TIMEOUT_MS,
            useGlobalCache: !this.hasInjectedClient,
          });
          if (editions.length === 0) {
            this.getTranslationCache().set(cacheKey, {
              results: [],
              isGloballyPublicDomain: true,
              expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
            });
            return { translations: [], isGloballyPublicDomain: true };
          }
          const editionBookIds = editions.map((e) => e.book_id);

          // 3. Fetch title, download_count, copyright, content_format, and creator lifespans for discovered books
          const booksQuery = applyOptionalAbortTimeout(
            supabase
              .from('books')
              .select('id, title, download_count, copyright, content_format, authors, translators')
              .in('id', editionBookIds),
            TRANSLATIONS_QUERY_TIMEOUT_MS
          );
          const { data: books, error: booksErr } = await booksQuery;

          if (booksErr || !books) {
            throw new CatalogProviderError(
              `Supabase translations books lookup error: ${booksErr?.message || 'Empty response'}`,
              isAbortOrTimeoutFailure(booksErr) ? 504 : 503,
              'supabase'
            );
          }

          const typedBooks = books as {
            id: number;
            title: string;
            download_count: number;
            copyright?: boolean | null;
            content_format?: DatabaseBook['content_format'] | null;
            authors?: DatabaseBook['authors'] | null;
            translators?: DatabaseBook['translators'] | null;
          }[];

          // Filter out any edition that is under copyright, unarchived ('none'), or restricted in the caller's jurisdiction
          const readableClusterBooks = typedBooks.filter(
            (b) => b.copyright !== true && b.content_format !== 'none'
          );
          const isGloballyPublicDomain = readableClusterBooks.every((b) => {
            const evalInput = {
              id: b.id,
              title: b.title,
              authors: parseAuthorJsonArray(b.authors),
              translators: parseAuthorJsonArray(b.translators),
              copyright: b.copyright ?? false,
            };
            return (
              isBookPublicDomainInJurisdiction(evalInput, 'US').isAllowed &&
              isBookPublicDomainInJurisdiction(evalInput, 'MX').isAllowed
            );
          });

          const allowedBooks = readableClusterBooks.filter((b) => {
            const evaluation = isBookPublicDomainInJurisdiction(
              {
                id: b.id,
                title: b.title,
                authors: parseAuthorJsonArray(b.authors),
                translators: parseAuthorJsonArray(b.translators),
                copyright: b.copyright ?? false,
              },
              country
            );
            return evaluation.isAllowed;
          });

          const booksMap = new Map(allowedBooks.map((b) => [b.id, b]));

          const results: RelationalTranslationOption[] = [];
          for (const ed of editions) {
            const book = booksMap.get(ed.book_id);
            if (book) {
              results.push({
                bookId: ed.book_id,
                title: book.title,
                languageCode: ed.language,
                isOriginal: Boolean(ed.is_original),
                isCurrent: ed.book_id === bookId,
              });
            }
          }

          // Sort: Current book first, then original edition, then by download_count
          const sorted = results.sort((a, b) => {
            if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
            if (a.isOriginal !== b.isOriginal) return a.isOriginal ? -1 : 1;
            const countA = booksMap.get(a.bookId)?.download_count ?? 0;
            const countB = booksMap.get(b.bookId)?.download_count ?? 0;
            return countB - countA;
          });

          this.getTranslationCache().set(cacheKey, {
            results: sorted,
            isGloballyPublicDomain,
            expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
          });
          return { translations: sorted, isGloballyPublicDomain };
        } catch (err: unknown) {
          if (err instanceof CatalogProviderError) {
            throw err;
          }
          throw new CatalogProviderError(
            `Supabase translations unexpected failure: ${err instanceof Error ? err.message : String(err)}`,
            isAbortOrTimeoutFailure(err) ? 504 : 503,
            'supabase'
          );
        }
      }
    );

    const resolved = await promise;
    return {
      translations: [...resolved.translations],
      isGloballyPublicDomain: resolved.isGloballyPublicDomain,
    };
  }
}

export interface RelationalTranslationOption {
  bookId: number;
  title: string;
  languageCode: string;
  isOriginal: boolean;
  isCurrent: boolean;
}

export const supabaseCatalogProvider = new SupabaseCatalogProvider();
