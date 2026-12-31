/**
 * @module
 * @scope TanStack React Query hooks and fetchers for `/api/books` catalog search (`useBooks`),
 *        featured passage hydration (`useFeaturedQuotes`), popularity-ranked quote pools (`useQuoteEnrichedBooks`), and quote-pool cache teardown (`clearCachedQuotePool`).
 * @invariant Force `copyright=false` on every outbound `/api/books` request, canonicalize `useBooks` / `usePrefetchNextPage` query keys via `canonicalizeUseBooksParams` (sorting `ids`, dropping default `page: 1` and redundant `copyright: false`), forward TanStack Query `AbortSignal`s alongside a `15s` request controller on `fetchBooks` and `QUOTE_FETCH_TIMEOUT_MS` (`12s`) controllers on quote-pool / featured-quote fetches, never auto-retry `HTTP 504` / abort timeouts or `400`/`429` rejections, and re-filter returned books through `isBookPublicDomainInJurisdiction` unless `includeRestrictedMetadata` is requested.
 * @invariant Guard `useQuoteEnrichedBooks` with `bookarium-quote-enriched-books-v1` `localStorage` caching and `QUOTE_POOL_SETTLE_TIMEOUT_MS` (`1500ms`, skipped when warm cached books already exist) so UI quote consumers wait cleanly until `isPoolSettled` without swapping database text over fallback text in place; treat `>= 2` passages cached in `bookarium-quote-enriched-books-v1` as satisfied (`quotePoolSatisfiedIds`, matching `fetchQuoteEnrichedBooks`'s 2-spread cap) while still letting `bookarium-extracted-passages-v1` (`>= 3` locally extracted passages) upgrade read-only inside `fetchFeaturedQuotesMap` without writing server DB quotes back into `bookarium-extracted-passages-v1`, forward optional `includeQuotes` (`include_quotes=true`) in `fetchBooks` / `canonicalizeUseBooksParams` / `usePrefetchNextPage`, and expose `clearCachedQuotePool` for Rule 9 device teardown.
 * @rationale Client-side copyright filtering, deterministic quote sorting, and non-retrying timeout errors prevent regional/visual flash regressions and retry storms against timed-out catalog scans, while read-only passage reuse avoids redundant deep-quote requests without suppressing dynamic text extraction.
 * @adr ADR-004, ADR-036, ADR-038, ADR-080, ADR-086
 */

import {
  useQuery,
  useQueryClient,
  keepPreviousData,
  QueryClient,
  QueryClientContext,
} from '@tanstack/react-query';
import React, { useEffect } from 'react';
import type { CatalogBook, CatalogResponse, BookPassage } from '@/types/book.types';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { SITE_CONFIG } from '@/config/site-config';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { LITERARY_QUOTES } from '@/config/literary-quotes';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import {
  isBookPublicDomainInJurisdiction,
  getJurisdictionRule,
} from '@/lib/copyright-engine';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import {
  filterValidBookPassages,
  mapQuotePoolRowsToCatalogBooks,
  sortQuoteEnrichedBooksDeterministically,
  selectRotatingQuotePoolCandidateIds,
  QUOTE_POOL_COLUMNS,
  QUOTE_POOL_ID_SCAN_SPECS,
  DEFAULT_QUOTE_POOL_LIMIT,
  DEFAULT_QUOTE_POOL_WINDOW_MS as QUOTE_POOL_CACHE_TTL_MS,
} from '@/lib/catalog/catalog-mappers';
import { useHasMounted } from '@/hooks/useHasMounted';
import { readCachedBookPassages } from '@/hooks/useBookPassageShuffle';

export { DEFAULT_QUOTE_POOL_LIMIT, QUOTE_POOL_CACHE_TTL_MS };

export interface UseBooksParams {
  ids?: string | number;
  search?: string;
  topic?: string;
  bookshelf?: string;
  languages?: string;
  page?: number;
  limit?: number;
  copyright?: boolean;
  authorYearStart?: number;
  authorYearEnd?: number;
  sort?: 'popular' | 'descending' | 'ascending' | '';
  mimeType?: string;
  includeRestrictedMetadata?: boolean;
  includeQuotes?: boolean;
}

export interface UseBooksOptions {
  enabled?: boolean;
  initialData?: CatalogResponse | null;
}

export class CatalogRequestError extends Error {
  public readonly status?: number;
  public readonly isTimeout: boolean;

  constructor(message: string, status?: number, isTimeout = false) {
    super(message);
    this.name = 'CatalogRequestError';
    this.status = status;
    this.isTimeout = isTimeout;
  }
}

export function shouldRetryCatalogQuery(
  failureCount: number,
  error: unknown,
  defaultRetry?: boolean | number | ((failureCount: number, error: Error) => boolean)
): boolean {
  if (defaultRetry === false) {
    return false;
  }
  if (
    error instanceof CatalogRequestError &&
    (error.isTimeout ||
      error.status === 400 ||
      error.status === 429 ||
      error.status === 504)
  ) {
    return false;
  }
  if (typeof defaultRetry === 'number') {
    return failureCount < defaultRetry;
  }
  if (typeof defaultRetry === 'function') {
    const normalizedError = error instanceof Error ? error : new Error(String(error));
    return defaultRetry(failureCount, normalizedError);
  }
  if (defaultRetry === true) {
    return true;
  }
  return failureCount < 1;
}

export const QUOTE_FETCH_TIMEOUT_MS = 12_000;

function createTimeoutLinkedController(
  timeoutMs: number,
  externalSignal?: AbortSignal
): { controller: AbortController; cleanup: () => void } {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let abortListener: (() => void) | null = null;

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      abortListener = () => controller.abort();
      externalSignal.addEventListener('abort', abortListener, { once: true });
    }
  }

  return {
    controller,
    cleanup: () => {
      clearTimeout(timeoutId);
      if (externalSignal && abortListener) {
        externalSignal.removeEventListener('abort', abortListener);
      }
    },
  };
}

export async function fetchBooks(
  params: UseBooksParams = {},
  externalSignal?: AbortSignal
): Promise<CatalogResponse> {
  const searchParams = new URLSearchParams();

  // Always enforce upstream public domain clearance
  searchParams.set('copyright', 'false');

  if (params.includeRestrictedMetadata) {
    searchParams.set('include_restricted_metadata', 'true');
  }
  if (params.includeQuotes) {
    searchParams.set('include_quotes', 'true');
  }
  if (params.ids) {
    searchParams.set('ids', String(params.ids).trim());
  }
  if (params.search?.trim()) {
    searchParams.set('search', params.search.trim().toLowerCase());
  }
  if (params.topic?.trim()) {
    searchParams.set('topic', params.topic.trim().toLowerCase());
  }
  if (params.bookshelf?.trim()) {
    searchParams.set('bookshelf', params.bookshelf.trim());
  }
  if (params.languages?.trim()) {
    searchParams.set('languages', params.languages.trim());
  }
  if (params.page && params.page > 1) {
    searchParams.set('page', String(params.page));
  }
  if (typeof params.limit === 'number' && Number.isFinite(params.limit)) {
    const boundedLimit = Math.min(100, Math.max(1, Math.trunc(params.limit)));
    searchParams.set('limit', String(boundedLimit));
  }
  if (params.authorYearStart !== undefined) {
    searchParams.set('author_year_start', String(params.authorYearStart));
  }
  if (params.authorYearEnd !== undefined) {
    searchParams.set('author_year_end', String(params.authorYearEnd));
  }
  if (params.sort) {
    searchParams.set('sort', params.sort);
  }
  if (params.mimeType?.trim()) {
    searchParams.set('mime_type', params.mimeType.trim());
  }

  const isBrowser = typeof window !== 'undefined';
  const targetUrl = isBrowser
    ? `${API_ENDPOINTS.INTERNAL_API_BOOKS}?${searchParams.toString()}`
    : `${SITE_CONFIG.SITE_URL}${API_ENDPOINTS.INTERNAL_API_BOOKS}?${searchParams.toString()}`;

  const { controller, cleanup: cleanupAbort } = createTimeoutLinkedController(15000, externalSignal);
  const requestStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (netErr: unknown) {
    cleanupAbort();
    const isAbortTimeout =
      controller.signal.aborted ||
      (netErr instanceof Error && netErr.name === 'AbortError');
    const msg = netErr instanceof Error ? netErr.message : 'Network error';
    throw new CatalogRequestError(
      `Failed to fetch books: ${msg}`,
      isAbortTimeout ? 504 : undefined,
      isAbortTimeout
    );
  }
  cleanupAbort();

  if (!res.ok) {
    throw new CatalogRequestError(
      `Failed to fetch books: ${res.statusText || res.status}`,
      res.status,
      res.status === 504
    );
  }

  let data: CatalogResponse;
  try {
    data = await res.json();
  } catch {
    throw new Error('Failed to fetch books: Invalid JSON response from server');
  }

  if (!data || (!Array.isArray(data.results) && data.count === undefined)) {
    throw new Error('Failed to fetch books: Unexpected catalog payload');
  }

  const elapsedMs =
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - requestStartMs;

  const clientCountry = isBrowser
    ? useJurisdictionStore.getState().getEffectiveCountry() || 'US'
    : 'US';
  const originalResults = Array.isArray(data.results) ? data.results : [];
  const filteredResults = params.includeRestrictedMetadata
    ? originalResults
    : originalResults.filter((b: CatalogBook) => {
        if (b.copyright !== true) {
          const evaluation = isBookPublicDomainInJurisdiction(b, clientCountry);
          return evaluation.isAllowed;
        }
        return false;
      });

  return {
    ...data,
    results: filteredResults,
    count: data.count !== undefined ? data.count : filteredResults.length,
    source: data.source || 'supabase',
    latencyMs: Math.max(1, Math.round(elapsedMs)),
    clientCountry: data.clientCountry || clientCountry,
    jurisdictionRule: data.jurisdictionRule || getJurisdictionRule(clientCountry),
  };
}

export function canonicalizeUseBooksParams(params: UseBooksParams = {}): UseBooksParams {
  const normalized: UseBooksParams = {};

  if (params.ids !== undefined && params.ids !== null) {
    const raw = String(params.ids).trim();
    if (raw) {
      const numericTokens = raw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const allPositiveInts = numericTokens.every((t) => /^\d+$/.test(t) && Number(t) > 0);
      if (allPositiveInts) {
        normalized.ids = Array.from(new Set(numericTokens.map((t) => Number(t))))
          .sort((a, b) => a - b)
          .join(',');
      } else {
        normalized.ids = numericTokens.join(',');
      }
    }
  }

  if (params.search !== undefined && params.search !== '') normalized.search = params.search;
  if (params.topic !== undefined && params.topic !== '') normalized.topic = params.topic;
  if (params.bookshelf !== undefined && params.bookshelf !== '') {
    normalized.bookshelf = params.bookshelf;
  }
  if (params.languages !== undefined && params.languages !== '') {
    normalized.languages = params.languages;
  }
  if (params.page !== undefined && params.page !== 1) normalized.page = params.page;
  if (params.limit !== undefined) normalized.limit = params.limit;
  if (params.copyright !== undefined && params.copyright !== false) {
    normalized.copyright = params.copyright;
  }
  if (params.authorYearStart !== undefined) normalized.authorYearStart = params.authorYearStart;
  if (params.authorYearEnd !== undefined) normalized.authorYearEnd = params.authorYearEnd;
  if (params.sort !== undefined && params.sort !== '') normalized.sort = params.sort;
  if (params.mimeType !== undefined && params.mimeType !== '') normalized.mimeType = params.mimeType;
  if (params.includeRestrictedMetadata) {
    normalized.includeRestrictedMetadata = true;
  }
  if (params.includeQuotes) {
    normalized.includeQuotes = true;
  }

  return normalized;
}

export function useBooks(params: UseBooksParams = {}, options: UseBooksOptions = {}) {
  const queryClient = useQueryClient();
  const effectiveCountry = useJurisdictionStore((s) => s.overrideCountry || s.country || 'US');
  const defaultRetry = queryClient.getDefaultOptions().queries?.retry;
  const expectedRule = getJurisdictionRule(effectiveCountry);
  const canonicalParams = React.useMemo(() => canonicalizeUseBooksParams(params), [params]);
  const matchingInitialData =
    options.initialData &&
    (!options.initialData.jurisdictionRule ||
      options.initialData.jurisdictionRule === expectedRule)
      ? options.initialData
      : undefined;

  return useQuery({
    queryKey: ['books', canonicalParams, effectiveCountry],
    queryFn: ({ signal }) => fetchBooks(canonicalParams, signal),
    initialData: matchingInitialData,
    retry: (failureCount, error) => shouldRetryCatalogQuery(failureCount, error, defaultRetry),
    placeholderData: keepPreviousData, // Keep previous page data while new page is loading
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 30 * 60 * 1000,
    enabled: options.enabled ?? true,
  });
}

/**
 * Predictive Next-Page Prefetcher
 * Background prefetches page N+1 during browser idle time or on user hover for 0ms transitions.
 */
export function usePrefetchNextPage(
  params: UseBooksParams = {},
  hasNextPage = true,
  options: { enableIdlePrefetch?: boolean } = {}
) {
  const enableIdlePrefetch = options.enableIdlePrefetch ?? true;
  const queryClient = useQueryClient();
  const effectiveCountry = useJurisdictionStore((s) => s.overrideCountry || s.country || 'US');
  const currentPage = params.page || 1;
  const {
    ids,
    search,
    topic,
    bookshelf,
    languages,
    copyright,
    authorYearStart,
    authorYearEnd,
    sort,
    mimeType,
    includeRestrictedMetadata,
    includeQuotes,
  } = params;

  const nextParams = React.useMemo<UseBooksParams>(() => {
    const base: UseBooksParams = {};
    if (ids !== undefined) base.ids = ids;
    if (search !== undefined) base.search = search;
    if (topic !== undefined) base.topic = topic;
    if (bookshelf !== undefined) base.bookshelf = bookshelf;
    if (languages !== undefined) base.languages = languages;
    if (copyright !== undefined) base.copyright = copyright;
    if (authorYearStart !== undefined) base.authorYearStart = authorYearStart;
    if (authorYearEnd !== undefined) base.authorYearEnd = authorYearEnd;
    if (sort !== undefined) base.sort = sort;
    if (mimeType !== undefined) base.mimeType = mimeType;
    if (includeRestrictedMetadata !== undefined) {
      base.includeRestrictedMetadata = includeRestrictedMetadata;
    }
    if (includeQuotes !== undefined) {
      base.includeQuotes = includeQuotes;
    }
    base.page = currentPage + 1;
    return canonicalizeUseBooksParams(base);
  }, [
    ids,
    search,
    topic,
    bookshelf,
    languages,
    copyright,
    authorYearStart,
    authorYearEnd,
    sort,
    mimeType,
    includeRestrictedMetadata,
    includeQuotes,
    currentPage,
  ]);

  useEffect(() => {
    if (!hasNextPage || !enableIdlePrefetch || typeof window === 'undefined') return;

    // Use requestIdleCallback if available, or fallback to setTimeout
    const prefetch = () => {
      queryClient.prefetchQuery({
        queryKey: ['books', nextParams, effectiveCountry],
        queryFn: () => fetchBooks(nextParams),
        staleTime: 5 * 60 * 1000,
      });
    };

    if (typeof window.requestIdleCallback === 'function' && typeof window.cancelIdleCallback === 'function') {
      const handle = window.requestIdleCallback(prefetch);
      return () => window.cancelIdleCallback(handle);
    } else {
      const timer = setTimeout(prefetch, 400);
      return () => clearTimeout(timer);
    }
  }, [queryClient, nextParams, hasNextPage, enableIdlePrefetch, effectiveCountry]);

  // Return manual prefetch trigger (e.g. for onMouseEnter on Next button)
  return React.useCallback(() => {
    if (!hasNextPage) return;
    queryClient.prefetchQuery({
      queryKey: ['books', nextParams, effectiveCountry],
      queryFn: () => fetchBooks(nextParams),
      staleTime: 5 * 60 * 1000,
    });
  }, [queryClient, nextParams, hasNextPage, effectiveCountry]);
}

/**
 * Queries `public.books.quotes` from Supabase for a list of featured book IDs.
 * Fail-safe: returns `{}` if Supabase is unconfigured, offline, or pre-migration.
 */
export async function fetchFeaturedQuotesMap(
  bookIds: number[],
  externalSignal?: AbortSignal
): Promise<Record<number, BookPassage[]>> {
  const uniqueIds = Array.from(
    new Set(bookIds.filter((id) => Number.isInteger(id) && id > 0))
  ).sort((a, b) => a - b);

  if (uniqueIds.length === 0) {
    return {};
  }

  const quotesMap: Record<number, BookPassage[]> = {};
  const quotePoolSatisfiedIds = new Set<number>();
  const cachedPool = readCachedQuoteEnrichedBooks(DEFAULT_QUOTE_POOL_LIMIT)?.books;
  if (Array.isArray(cachedPool) && cachedPool.length > 0) {
    const cachedById = new Map<number, BookPassage[]>();
    for (const book of cachedPool) {
      if (book.copyright === true) continue;
      const validPassages = filterValidBookPassages(book.quotes);
      if (validPassages.length > 0) {
        cachedById.set(book.id, validPassages);
      }
    }
    for (const id of uniqueIds) {
      const cachedPassages = cachedById.get(id);
      if (cachedPassages) {
        quotesMap[id] = cachedPassages;
        if (cachedPassages.length >= 2) {
          quotePoolSatisfiedIds.add(id);
        }
      }
    }
  }

  for (const id of uniqueIds) {
    if ((quotesMap[id]?.length ?? 0) < 3) {
      const extractedPassages = readCachedBookPassages(id);
      if (extractedPassages && extractedPassages.length >= 3) {
        quotesMap[id] = extractedPassages;
      }
    }
  }

  const remainingIds = uniqueIds.filter(
    (id) => !quotePoolSatisfiedIds.has(id) && (quotesMap[id]?.length ?? 0) < 3
  );
  if (remainingIds.length === 0 || !isSupabaseConfigured()) {
    return quotesMap;
  }

  if (externalSignal?.aborted || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return quotesMap;
  }

  const { controller, cleanup: cleanupAbort } = createTimeoutLinkedController(
    QUOTE_FETCH_TIMEOUT_MS,
    externalSignal
  );

  try {
    // 1. Primary: Query the 7-day Edge-cached /api/books?ids=...&has_quotes=true endpoint (s-maxage=604800)
    try {
      const res = await fetch(
        `/api/books?ids=${remainingIds.join(',')}&has_quotes=true&include_restricted_metadata=true`,
        { headers: { Accept: 'application/json' }, signal: controller.signal }
      );
      if (res.ok) {
        const json = (await res.json()) as { results?: unknown; source?: string };
        if (Array.isArray(json?.results)) {
          for (const item of json.results) {
            if (item && typeof item === 'object' && typeof (item as CatalogBook).id === 'number') {
              const b = item as CatalogBook;
              if (b.copyright === true) continue;
              const validPassages = filterValidBookPassages(b.quotes);
              if (validPassages.length > 0) {
                quotesMap[b.id] = validPassages;
              }
            }
          }
          if (
            json.source === 'supabase' ||
            remainingIds.every((id) => (quotesMap[id]?.length ?? 0) > 0)
          ) {
            return quotesMap;
          }
        }
      }
    } catch {
      // Edge API unavailable or network glitch; gracefully fall through to direct Supabase client
    }

    if (controller.signal.aborted) {
      return quotesMap;
    }

    // 2. Secondary: Direct client Supabase fallback if Edge API is unreachable
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('books')
        .select('id, quotes, copyright')
        .in('id', remainingIds);

      if (error || !Array.isArray(data)) {
        return quotesMap;
      }

      for (const row of data) {
        if (row && typeof row.id === 'number') {
          if ((row as { copyright?: boolean | null }).copyright === true) continue;
          const validPassages = filterValidBookPassages(row.quotes);
          if (validPassages.length > 0) {
            quotesMap[row.id] = validPassages;
          }
        }
      }
      return quotesMap;
    } catch {
      return quotesMap;
    }
  } finally {
    cleanupAbort();
  }
}

export const QUOTE_ENRICHED_BOOKS_CACHE_KEY = 'bookarium-quote-enriched-books-v1' as const;

export function readCachedQuoteEnrichedBooks(
  limit: number = DEFAULT_QUOTE_POOL_LIMIT
): { books: CatalogBook[]; updatedAt: number; isFresh?: boolean } | undefined {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return undefined;
  }
  try {
    const raw = window.localStorage.getItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { books?: unknown; updatedAt?: unknown };
    if (!Array.isArray(parsed?.books) || parsed.books.length === 0) {
      return undefined;
    }
    const validBooks = sortQuoteEnrichedBooksDeterministically(
      (parsed.books as CatalogBook[]).filter(
        (b) => b && typeof b.id === 'number' && typeof b.title === 'string' && b.copyright !== true
      )
    ).slice(0, Math.max(1, Math.min(DEFAULT_QUOTE_POOL_LIMIT, limit)));
    if (validBooks.length === 0) return undefined;
    const now = Date.now();
    const updatedAt = typeof parsed.updatedAt === 'number' ? parsed.updatedAt : now;
    return {
      books: validBooks,
      updatedAt,
      isFresh:
        typeof parsed.updatedAt === 'number' &&
        now - parsed.updatedAt < QUOTE_POOL_CACHE_TTL_MS,
    };
  } catch {
    return undefined;
  }
}

export function writeCachedQuoteEnrichedBooks(books: CatalogBook[]): void {
  if (
    typeof window === 'undefined' ||
    typeof window.localStorage === 'undefined' ||
    !Array.isArray(books) ||
    books.length === 0
  ) {
    return;
  }
  try {
    window.localStorage.setItem(
      QUOTE_ENRICHED_BOOKS_CACHE_KEY,
      JSON.stringify({ updatedAt: Date.now(), books })
    );
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}

export function clearCachedQuotePool(): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Queries top popular quote-enriched books (`WHERE quotes <> '[]'::jsonb`) via the Edge-cached
 * `/api/books?pool=quotes` endpoint (with graceful fallback to direct client Supabase and localStorage).
 * Trims quote spreads to 2 passages per volume to safely respect the 5 MB browser localStorage quota.
 */
export async function fetchQuoteEnrichedBooks(
  limit: number = DEFAULT_QUOTE_POOL_LIMIT,
  externalSignal?: AbortSignal
): Promise<CatalogBook[]> {
  const boundedLimit = Math.max(1, Math.min(DEFAULT_QUOTE_POOL_LIMIT, limit));

  if (!isSupabaseConfigured()) {
    return [];
  }

  if (externalSignal?.aborted || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return readCachedQuoteEnrichedBooks(boundedLimit)?.books ?? [];
  }

  const { controller, cleanup: cleanupAbort } = createTimeoutLinkedController(
    QUOTE_FETCH_TIMEOUT_MS,
    externalSignal
  );

  try {
    // 1. Primary: Query the Edge-cached /api/books?pool=quotes endpoint (s-maxage=43200)
    try {
      const res = await fetch(`/api/books?pool=quotes&limit=${boundedLimit}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as { results?: unknown };
        if (Array.isArray(json?.results) && json.results.length > 0) {
          const books: CatalogBook[] = [];
          for (const item of json.results) {
            if (item && typeof item === 'object' && typeof (item as CatalogBook).id === 'number') {
              const b = item as CatalogBook;
              if (b.copyright === true) continue;
              const validPassages = filterValidBookPassages(b.quotes);
              if (validPassages.length > 0) {
                books.push({
                  ...b,
                  quotes: validPassages.slice(0, 2),
                });
              }
            }
          }
          const sortedBooks = sortQuoteEnrichedBooksDeterministically(books);
          if (sortedBooks.length > 0) {
            writeCachedQuoteEnrichedBooks(sortedBooks);
            return sortedBooks;
          }
        }
      }
    } catch {
      // Edge API unavailable or network glitch; gracefully fall through to client Supabase fallback
    }

    if (controller.signal.aborted) {
      return readCachedQuoteEnrichedBooks(boundedLimit)?.books ?? [];
    }

    // 2. Secondary: Direct client Supabase fallback if Edge API is unreachable
    try {
      const supabase = createClient();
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
        boundedLimit
      );

      const baseSelect = supabase
        .from('books')
        .select(QUOTE_POOL_COLUMNS);
      const scopedSelect =
        baseSelect && typeof baseSelect.in === 'function'
          ? baseSelect.in('id', selectedCandidateIds)
          : baseSelect;

      const { data, error } = await scopedSelect
        .eq('content_format', 'txt')
        .neq('quotes', '[]')
        .order('download_count', { ascending: false })
        .limit(boundedLimit);

      if (error || !Array.isArray(data)) {
        return readCachedQuoteEnrichedBooks(boundedLimit)?.books ?? [];
      }

      const books = mapQuotePoolRowsToCatalogBooks(
        data as ReadonlyArray<Record<string, unknown>>,
        { txtOnly: true }
      );
      const sortedBooks = sortQuoteEnrichedBooksDeterministically(books);
      if (sortedBooks.length > 0) {
        writeCachedQuoteEnrichedBooks(sortedBooks);
      }
      return sortedBooks;
    } catch {
      return readCachedQuoteEnrichedBooks(boundedLimit)?.books ?? [];
    }
  } finally {
    cleanupAbort();
  }
}

const fallbackFeaturedQuotesClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
    },
  },
});

/**
 * React Query hook fetching `public.books.quotes` (`10–16` passages per volume) from Supabase
 * with a 1-hour cache and zero-error fallback to local TypeScript fixtures.
 */
export function useFeaturedQuotes(bookIds: number[], options: UseBooksOptions = {}) {
  const contextClient = React.useContext(QueryClientContext);
  const normalizedIds = React.useMemo(
    () =>
      Array.from(new Set(bookIds.filter((id) => Number.isInteger(id) && id > 0))).sort(
        (a, b) => a - b
      ),
    [bookIds]
  );

  return useQuery(
    {
      queryKey: ['featured-quotes', normalizedIds],
      queryFn: ({ signal }) => fetchFeaturedQuotesMap(normalizedIds, signal),
      staleTime: 60 * 60 * 1000, // 1 hour
      gcTime: 2 * 60 * 60 * 1000, // 2 hours
      enabled: (options.enabled ?? true) && normalizedIds.length > 0 && isSupabaseConfigured(),
    },
    contextClient ?? fallbackFeaturedQuotesClient
  );
}

/**
 * Upper bound (ms) a consumer waits for the quote pool before revealing its static fallback content,
 * so a hung network request can never keep quote areas hidden indefinitely.
 */
export const QUOTE_POOL_SETTLE_TIMEOUT_MS = 1500;

/**
 * React Query hook fetching quote-enriched books (`quotes <> '[]'::jsonb`) from Supabase
 * ordered by popularity (`download_count DESC`) to dynamically expand the Hero, Editorial,
 * and Literary Quotes pools.
 *
 * Also exposes `isPoolSettled`: `true` once the pool the consumer should render is final
 * (warm cache, completed fetch, caller opt-out, unconfigured Supabase, or settle timeout). Consumers hold
 * quote content invisible until then so static fallback text is never swapped for database text in place.
 */
export function useQuoteEnrichedBooks(
  options: UseBooksOptions & { limit?: number } = {}
) {
  const contextClient = React.useContext(QueryClientContext);
  const limit = options.limit ?? DEFAULT_QUOTE_POOL_LIMIT;
  const isEnabled = options.enabled ?? true;
  const hasMounted = useHasMounted();
  const cached = React.useMemo(
    () => (hasMounted ? readCachedQuoteEnrichedBooks(limit) : undefined),
    [hasMounted, limit]
  );
  const isCacheFresh = Boolean(cached?.isFresh);
  const hasCachedBooks = Boolean(cached?.books && cached.books.length > 0);
  const [hasTimedOut, setHasTimedOut] = React.useState(false);

  useEffect(() => {
    if (!hasMounted || !isEnabled || hasCachedBooks || !isSupabaseConfigured()) return;
    const timer = setTimeout(() => setHasTimedOut(true), QUOTE_POOL_SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [hasMounted, isEnabled, hasCachedBooks]);

  const query = useQuery(
    {
      queryKey: ['quote-enriched-books', limit],
      queryFn: ({ signal }) => fetchQuoteEnrichedBooks(limit, signal),
      staleTime: QUOTE_POOL_CACHE_TTL_MS, // 12 hours
      gcTime: QUOTE_POOL_CACHE_TTL_MS, // 12 hours
      enabled: isEnabled && hasMounted && isSupabaseConfigured() && !isCacheFresh,
    },
    contextClient ?? fallbackFeaturedQuotesClient
  );

  const isPoolSettled =
    !isEnabled ||
    !isSupabaseConfigured() ||
    (hasMounted && (hasCachedBooks || query.isFetched || hasTimedOut));

  return React.useMemo(
    () => ({
      ...query,
      data: query.data && query.data.length > 0 ? query.data : cached?.books,
      isPoolSettled,
    }),
    [query, cached, isPoolSettled]
  );
}
