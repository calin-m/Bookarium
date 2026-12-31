/**
 * @module src/lib/catalog/translation-cluster-index
 * @scope Server/client FRBR translation cluster index backed by a 24h `createOptionalDataCache` (`bookarium-translation-index-v2`, `tags: ['translations']`) using compact 4-tuples (`tuples`) and a `5m` isolate-level `__bookariumTranslationIndexCache` capped at `MAX_IN_MEMORY_TRANSLATION_ROWS` (`50_000`) and `MAX_IN_MEMORY_TRANSLATION_BYTES` (`1_800_000` UTF-8 bytes under Next.js's `2 MB` Data Cache cliff), with deterministic `work_id, book_id` paging, estimated-count overflow pre-check, automatic 2-step indexed Supabase fallback (`eq('book_id')` -> `in('work_id')`), and abort/timeout guards (`TRANSLATIONS_QUERY_TIMEOUT_MS`, `applyOptionalAbortTimeout`, `isAbortOrTimeoutFailure`).
 * @invariant Deduplicate multi-`work_id` cluster editions with `is_original` OR-merge; serialize cached index payloads as compact 4-tuples (`[workId, bookId, language, isOriginalBit]`, keeping legacy `rows` hydration backwards-compatible); enforce deterministic `.order('work_id').order('book_id')` paging, `MAX_IN_MEMORY_TRANSLATION_BYTES` serialized JSON byte guarding, and `TRANSLATIONS_QUERY_TIMEOUT_MS` `AbortSignal.timeout` on every query; fall back transparently to 2-step indexed lookups on index overflow, injected test clients, or mocks lacking `.range()`; coalesce concurrent cold index builds via `coalesceInFlight`; and propagate errors as `CatalogProviderError` `503`/`504` so callers never cache empty `[]` on outage.
 * @rationale Isolating the FRBR translation cluster cache and timeout primitives from `supabase-provider.ts` cuts module coupling while preserving exact 24h cache reuse, zero circular imports, and fail-closed outage semantics.
 * @adr ADR-038, ADR-080, ADR-086, ADR-087
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CatalogProviderError } from '@/types/catalog.types';
import type { Database } from '@/types/database.types';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { coalesceInFlight } from '@/lib/bounded-lru';
import { createOptionalDataCache } from '@/lib/server-data-cache';
import { isStatementTimeoutError } from './catalog-mappers';

export const TRANSLATIONS_QUERY_TIMEOUT_MS = 4000;
const TRANSLATION_INDEX_PAGE_SIZE = 1000;
export const MAX_IN_MEMORY_TRANSLATION_ROWS = 50_000;
export const MAX_IN_MEMORY_TRANSLATION_BYTES = 1_800_000;
const TRANSLATION_INDEX_TTL_MS = 5 * 60 * 1000;

export interface BookTranslationClusterEdition {
  book_id: number;
  language: string;
  is_original: boolean;
}

interface BookTranslationIndexRow extends BookTranslationClusterEdition {
  work_id: string;
}

export type BookTranslationIndexTuple = [
  workId: string,
  bookId: number,
  language: string,
  isOriginal: 0 | 1,
];

interface SerializedBookTranslationIndex {
  tuples?: BookTranslationIndexTuple[];
  rows?: BookTranslationIndexRow[];
  overflowed: boolean;
}

interface CachedBookTranslationIndex {
  byBookId: Map<number, string[]>;
  byWorkId: Map<string, BookTranslationClusterEdition[]>;
  overflowed: boolean;
  expiresAt: number;
}

const TRANSLATION_INDEX_GLOBAL_KEY = '__bookariumTranslationIndexCache';
const TRANSLATION_INDEX_INFLIGHT_KEY = '__bookariumTranslationIndexInFlight';

function getGlobalTranslationIndexCache(): CachedBookTranslationIndex | null {
  const store = globalThis as Record<string, unknown>;
  const existing = store[TRANSLATION_INDEX_GLOBAL_KEY];
  if (existing && typeof existing === 'object' && 'expiresAt' in existing) {
    return existing as CachedBookTranslationIndex;
  }
  return null;
}

function setGlobalTranslationIndexCache(entry: CachedBookTranslationIndex | null): void {
  const store = globalThis as Record<string, unknown>;
  if (entry) {
    store[TRANSLATION_INDEX_GLOBAL_KEY] = entry;
  } else {
    delete store[TRANSLATION_INDEX_GLOBAL_KEY];
  }
}

function getGlobalTranslationIndexInFlight(): Map<string, Promise<CachedBookTranslationIndex>> {
  const store = globalThis as Record<string, unknown>;
  const existing = store[TRANSLATION_INDEX_INFLIGHT_KEY];
  if (existing instanceof Map) {
    return existing as Map<string, Promise<CachedBookTranslationIndex>>;
  }
  const created = new Map<string, Promise<CachedBookTranslationIndex>>();
  store[TRANSLATION_INDEX_INFLIGHT_KEY] = created;
  return created;
}

export function clearBookTranslationIndexCache(): void {
  setGlobalTranslationIndexCache(null);
  getGlobalTranslationIndexInFlight().clear();
}

function buildBookTranslationIndex(
  serialized: SerializedBookTranslationIndex,
  now: number
): CachedBookTranslationIndex {
  const byBookId = new Map<number, string[]>();
  const byWorkId = new Map<string, BookTranslationClusterEdition[]>();

  const appendTuple = (
    workId: string,
    bookId: number,
    language: string,
    isOriginal: boolean
  ): void => {
    let workIds = byBookId.get(bookId);
    if (!workIds) {
      workIds = [];
      byBookId.set(bookId, workIds);
    }
    if (!workIds.includes(workId)) {
      workIds.push(workId);
    }

    let editions = byWorkId.get(workId);
    if (!editions) {
      editions = [];
      byWorkId.set(workId, editions);
    }
    editions.push({
      book_id: bookId,
      language,
      is_original: Boolean(isOriginal),
    });
  };

  if (!serialized.overflowed) {
    if (Array.isArray(serialized.tuples)) {
      for (const [workId, bookId, language, isOriginalBit] of serialized.tuples) {
        appendTuple(workId, bookId, language, isOriginalBit === 1);
      }
    } else if (Array.isArray(serialized.rows)) {
      for (const row of serialized.rows) {
        appendTuple(row.work_id, row.book_id, row.language, Boolean(row.is_original));
      }
    }
  }

  return {
    byBookId,
    byWorkId,
    overflowed: serialized.overflowed,
    expiresAt: now + TRANSLATION_INDEX_TTL_MS,
  };
}

function resolveEditionsFromIndex(
  index: CachedBookTranslationIndex,
  bookId: number
): BookTranslationClusterEdition[] {
  const workIds = index.byBookId.get(bookId);
  if (!workIds || workIds.length === 0) {
    return [];
  }
  const dedupedEditions = new Map<number, BookTranslationClusterEdition>();
  for (const workId of workIds) {
    const workEditions = index.byWorkId.get(workId);
    if (!workEditions) continue;
    for (const ed of workEditions) {
      const existing = dedupedEditions.get(ed.book_id);
      if (!existing) {
        dedupedEditions.set(ed.book_id, {
          book_id: ed.book_id,
          language: ed.language,
          is_original: Boolean(ed.is_original),
        });
      } else if (ed.is_original && !existing.is_original) {
        existing.is_original = true;
      }
    }
  }
  return Array.from(dedupedEditions.values());
}

async function fetchAllBookTranslationRowsRaw(
  supabase: SupabaseClient<Database>,
  timeoutMs: number,
  maxRows: number,
  firstPageSelect?: ReturnType<ReturnType<SupabaseClient<Database>['from']>['select']>,
  maxBytes: number = MAX_IN_MEMORY_TRANSLATION_BYTES
): Promise<SerializedBookTranslationIndex> {
  const tuples: BookTranslationIndexTuple[] = [];
  const safeMaxRows = Math.max(1, maxRows);
  const safeMaxBytes = Math.max(1, maxBytes);

  // Fast metadata-only overflow pre-check (duck-typed so lightweight test mocks without head-count stubs keep working).
  try {
    const tableRef = supabase.from('book_translations') as unknown as {
      select?: (
        cols: string,
        opts?: { count?: 'estimated'; head?: boolean }
      ) => Promise<{ count?: number | null; error?: unknown }>;
    };
    if (typeof tableRef?.select === 'function') {
      const countQuery = applyOptionalAbortTimeout(
        tableRef.select('work_id', { count: 'estimated', head: true }),
        timeoutMs
      );
      const countRes = await countQuery;
      if (
        countRes &&
        !countRes.error &&
        typeof countRes.count === 'number' &&
        countRes.count > safeMaxRows
      ) {
        return { tuples: [], overflowed: true };
      }
    }
  } catch {
    // Ignore head-count pre-check failure and proceed to standard paged query.
  }

  let offset = 0;

  while (tuples.length <= safeMaxRows) {
    const pageLimit = Math.min(TRANSLATION_INDEX_PAGE_SIZE, safeMaxRows - tuples.length + 1);
    const baseSelect =
      offset === 0 && firstPageSelect
        ? firstPageSelect
        : supabase.from('book_translations').select('work_id, book_id, language, is_original');
    const orderedBuilder =
      typeof (baseSelect as { order?: unknown }).order === 'function'
        ? (
            baseSelect as unknown as {
              order: (
                col: string,
                opts: { ascending: boolean }
              ) => {
                order: (
                  col: string,
                  opts: { ascending: boolean }
                ) => typeof baseSelect;
              };
            }
          )
            .order('work_id', { ascending: true })
            .order('book_id', { ascending: true })
        : baseSelect;
    const query = applyOptionalAbortTimeout(
      orderedBuilder.range(offset, offset + pageLimit - 1),
      timeoutMs
    );
    const { data, error } = await query;

    if (error) {
      throw new CatalogProviderError(
        `Supabase translations index lookup error: ${error.message || 'Unknown error'}`,
        isAbortOrTimeoutFailure(error) ? 504 : 503,
        'supabase'
      );
    }

    const batch = (data ?? []) as BookTranslationIndexRow[];
    if (batch.length === 0) {
      return { tuples, overflowed: false };
    }

    for (const row of batch) {
      tuples.push([row.work_id, row.book_id, row.language, row.is_original ? 1 : 0]);
    }
    if (tuples.length > safeMaxRows) {
      return { tuples: [], overflowed: true };
    }
    if (Buffer.byteLength(JSON.stringify(tuples), 'utf8') > safeMaxBytes) {
      return { tuples: [], overflowed: true };
    }

    if (batch.length < pageLimit) {
      return { tuples, overflowed: false };
    }
    offset += batch.length;
  }

  return { tuples: [], overflowed: true };
}

const fetchCachedBookTranslationIndex = createOptionalDataCache(
  async (): Promise<SerializedBookTranslationIndex> =>
    fetchAllBookTranslationRowsRaw(
      createClient(),
      TRANSLATIONS_QUERY_TIMEOUT_MS,
      MAX_IN_MEMORY_TRANSLATION_ROWS
    ),
  ['bookarium-translation-index-v2'],
  { revalidate: 86400, tags: ['translations'] }
);

async function queryBookTranslationClusterIndexed(
  supabase: SupabaseClient<Database>,
  bookId: number,
  timeoutMs: number
): Promise<BookTranslationClusterEdition[]> {
  // 1. Fetch work_id(s) for the target book
  const workQuery = applyOptionalAbortTimeout(
    supabase.from('book_translations').select('work_id').eq('book_id', bookId),
    timeoutMs
  );
  const { data: workMappings, error: workErr } = await workQuery;

  if (workErr) {
    throw new CatalogProviderError(
      `Supabase translations work lookup error: ${workErr.message || 'Unknown error'}`,
      isAbortOrTimeoutFailure(workErr) ? 504 : 503,
      'supabase'
    );
  }
  if (!workMappings || workMappings.length === 0) {
    return [];
  }

  const workIds = (workMappings as { work_id: string }[]).map((w) => w.work_id);

  // 2. Fetch all edition book_ids in the same work(s) (Defense 1: IN subquery defense)
  const clusterQuery = applyOptionalAbortTimeout(
    supabase
      .from('book_translations')
      .select('book_id, language, is_original')
      .in('work_id', workIds),
    timeoutMs
  );
  const { data: clusterEditions, error: clusterErr } = await clusterQuery;

  if (clusterErr) {
    throw new CatalogProviderError(
      `Supabase translations cluster lookup error: ${clusterErr.message || 'Unknown error'}`,
      isAbortOrTimeoutFailure(clusterErr) ? 504 : 503,
      'supabase'
    );
  }
  if (!clusterEditions || clusterEditions.length === 0) {
    return [];
  }

  const dedupedEditions = new Map<number, BookTranslationClusterEdition>();
  for (const ed of clusterEditions as BookTranslationClusterEdition[]) {
    const existing = dedupedEditions.get(ed.book_id);
    if (!existing) {
      dedupedEditions.set(ed.book_id, {
        book_id: ed.book_id,
        language: ed.language,
        is_original: Boolean(ed.is_original),
      });
    } else if (ed.is_original && !existing.is_original) {
      existing.is_original = true;
    }
  }
  return Array.from(dedupedEditions.values());
}

/**
 * Resolves deduplicated FRBR cluster editions for `bookId` using the 24h cached
 * `bookarium-translation-index-v2` compact 4-tuple snapshot when enabled and within
 * `MAX_IN_MEMORY_TRANSLATION_ROWS`, falling back transparently to the 2-step indexed
 * lookup on overflow, injected test clients, or mocks lacking `.range()`.
 */
export async function resolveBookTranslationClusterEditions(
  supabase: SupabaseClient<Database>,
  bookId: number,
  options?: { timeoutMs?: number; useGlobalCache?: boolean; maxRows?: number }
): Promise<BookTranslationClusterEdition[]> {
  const timeoutMs = options?.timeoutMs ?? TRANSLATIONS_QUERY_TIMEOUT_MS;
  const maxRows = options?.maxRows ?? MAX_IN_MEMORY_TRANSLATION_ROWS;
  const useGlobalCache = Boolean(options?.useGlobalCache);

  if (useGlobalCache && isSupabaseConfigured()) {
    const now = Date.now();
    const cachedIndex = getGlobalTranslationIndexCache();
    if (cachedIndex && cachedIndex.expiresAt > now) {
      if (!cachedIndex.overflowed) {
        return resolveEditionsFromIndex(cachedIndex, bookId);
      }
      return queryBookTranslationClusterIndexed(supabase, bookId, timeoutMs);
    }

    const firstPageSelect = process.env.VITEST
      ? supabase.from('book_translations').select('work_id, book_id, language, is_original')
      : undefined;
    const canUseRangePath =
      !process.env.VITEST ||
      typeof (firstPageSelect as { range?: unknown } | undefined)?.range === 'function';

    if (canUseRangePath) {
      const index = await coalesceInFlight(
        getGlobalTranslationIndexInFlight(),
        'global',
        async () => {
          const serialized = process.env.VITEST
            ? await fetchAllBookTranslationRowsRaw(supabase, timeoutMs, maxRows, firstPageSelect)
            : await fetchCachedBookTranslationIndex();
          const built = buildBookTranslationIndex(serialized, Date.now());
          setGlobalTranslationIndexCache(built);
          return built;
        }
      );

      if (!index.overflowed) {
        return resolveEditionsFromIndex(index, bookId);
      }
      return queryBookTranslationClusterIndexed(supabase, bookId, timeoutMs);
    }
  }

  return queryBookTranslationClusterIndexed(supabase, bookId, timeoutMs);
}

/**
 * Attaches `AbortSignal.timeout(timeoutMs)` when the query builder exposes `.abortSignal()`.
 */
export function applyOptionalAbortTimeout<T>(query: T, timeoutMs: number): T {
  const maybeAbortable = query as T & { abortSignal?: (signal: AbortSignal) => T };
  if (maybeAbortable && typeof maybeAbortable.abortSignal === 'function') {
    return maybeAbortable.abortSignal(AbortSignal.timeout(timeoutMs));
  }
  return query;
}

/**
 * Returns true when an error represents a PostgreSQL statement timeout (`57014`),
 * `AbortError`, or `TimeoutError`.
 */
export function isAbortOrTimeoutFailure(err: unknown): boolean {
  if (isStatementTimeoutError(err)) return true;
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  if (name === 'AbortError' || name === 'TimeoutError') {
    return true;
  }
  const message =
    typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : '';
  const hint =
    typeof (err as { hint?: unknown }).hint === 'string'
      ? (err as { hint: string }).hint
      : '';
  return (
    /^(?:AbortError|TimeoutError)\b|aborted due to timeout/i.test(message) ||
    /request was aborted/i.test(hint)
  );
}
