import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import {
  MAX_IN_MEMORY_TRANSLATION_BYTES,
  MAX_IN_MEMORY_TRANSLATION_ROWS,
  TRANSLATIONS_QUERY_TIMEOUT_MS,
  clearBookTranslationIndexCache,
  resolveBookTranslationClusterEditions,
  applyOptionalAbortTimeout,
  isAbortOrTimeoutFailure,
} from './translation-cluster-index';

vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => true,
  createClient: () => ({}),
}));

function makeIndexedClient(
  rows: Array<{ work_id: string; book_id: number; language: string; is_original: boolean }>,
  options?: {
    error?: { message: string; name?: string; code?: string };
    omitRange?: boolean;
    estimatedCount?: number | null;
  }
): { client: SupabaseClient<Database>; calls: string[] } {
  const calls: string[] = [];

  const client = {
    from: () => ({
      select: (cols: string, selectOpts?: { count?: string; head?: boolean }) => {
        if (selectOpts?.head && selectOpts?.count === 'estimated') {
          calls.push('head:estimated');
          return Promise.resolve({
            count: options?.estimatedCount ?? null,
            error: null,
          });
        }
        if (cols.includes('work_id, book_id') && !options?.omitRange) {
          const runRange = async (from: number, to: number) => {
            calls.push(`range:${from}-${to}`);
            if (options?.error) return { data: null, error: options.error };
            return { data: rows.slice(from, to + 1), error: null };
          };
          const builder = {
            order: (orderCol: string) => {
              calls.push(`order:${orderCol}`);
              return builder;
            },
            range: runRange,
          };
          return builder;
        }
        return {
          eq: async (_col: string, value: number) => {
            calls.push(`eq:${value}`);
            if (options?.error) return { data: null, error: options.error };
            return {
              data: rows.filter((r) => r.book_id === value).map((r) => ({ work_id: r.work_id })),
              error: null,
            };
          },
          in: async (_col: string, values: string[]) => {
            calls.push(`in:${values.join(',')}`);
            if (options?.error) return { data: null, error: options.error };
            return {
              data: rows
                .filter((r) => values.includes(r.work_id))
                .map(({ book_id, language, is_original }) => ({ book_id, language, is_original })),
              error: null,
            };
          },
        };
      },
    }),
  } as unknown as SupabaseClient<Database>;

  return { client, calls };
}

describe('translation-cluster-index', () => {
  beforeEach(() => {
    clearBookTranslationIndexCache();
  });

  it('exports expected cache & timeout constants', () => {
    expect(MAX_IN_MEMORY_TRANSLATION_ROWS).toBe(50_000);
    expect(TRANSLATIONS_QUERY_TIMEOUT_MS).toBe(4000);
  });

  it('builds and reuses the in-memory cluster index with is_original OR-merge', async () => {
    const { client, calls } = makeIndexedClient([
      { work_id: 'Q1', book_id: 1, language: 'en', is_original: false },
      { work_id: 'Q2', book_id: 1, language: 'en', is_original: true },
      { work_id: 'Q1', book_id: 2, language: 'fr', is_original: false },
      { work_id: 'Q2', book_id: 2, language: 'fr', is_original: false },
    ]);

    const first = await resolveBookTranslationClusterEditions(client, 1, { useGlobalCache: true });
    const second = await resolveBookTranslationClusterEditions(client, 2, { useGlobalCache: true });

    expect(first).toEqual([
      { book_id: 1, language: 'en', is_original: true },
      { book_id: 2, language: 'fr', is_original: false },
    ]);
    expect(second).toHaveLength(2);
    expect(calls).toEqual(['head:estimated', 'order:work_id', 'order:book_id', 'range:0-999']);
  });

  it('falls back to 2-step indexed queries when row count exceeds maxRows', async () => {
    const rows = [
      { work_id: 'Q1', book_id: 10, language: 'en', is_original: true },
      { work_id: 'Q1', book_id: 20, language: 'de', is_original: false },
      { work_id: 'Q2', book_id: 30, language: 'es', is_original: true },
    ];
    const { client, calls } = makeIndexedClient(rows);

    const editions = await resolveBookTranslationClusterEditions(client, 10, {
      useGlobalCache: true,
      maxRows: 2,
    });

    expect(editions).toEqual([
      { book_id: 10, language: 'en', is_original: true },
      { book_id: 20, language: 'de', is_original: false },
    ]);
    expect(calls).toEqual(['head:estimated', 'order:work_id', 'order:book_id', 'range:0-2', 'eq:10', 'in:Q1']);
  });

  it('short-circuits immediately via estimated head count when count exceeds maxRows', async () => {
    const { client, calls } = makeIndexedClient(
      [
        { work_id: 'Q1', book_id: 10, language: 'en', is_original: true },
        { work_id: 'Q1', book_id: 20, language: 'fr', is_original: false },
      ],
      { estimatedCount: 50_001 }
    );

    const editions = await resolveBookTranslationClusterEditions(client, 10, {
      useGlobalCache: true,
    });
    expect(editions).toEqual([
      { book_id: 10, language: 'en', is_original: true },
      { book_id: 20, language: 'fr', is_original: false },
    ]);
    expect(calls).toEqual(['head:estimated', 'eq:10', 'in:Q1']);
  });

  it('falls back to indexed lookup when serialized tuple index exceeds MAX_IN_MEMORY_TRANSLATION_BYTES', async () => {
    expect(MAX_IN_MEMORY_TRANSLATION_BYTES).toBe(1_800_000);
    const hugeWorkId = 'Q' + '1'.repeat(1_800_050);
    const { client, calls } = makeIndexedClient([
      { work_id: hugeWorkId, book_id: 10, language: 'en', is_original: true },
      { work_id: hugeWorkId, book_id: 20, language: 'fr', is_original: false },
    ]);

    const editions = await resolveBookTranslationClusterEditions(client, 10, {
      useGlobalCache: true,
    });
    expect(editions).toEqual([
      { book_id: 10, language: 'en', is_original: true },
      { book_id: 20, language: 'fr', is_original: false },
    ]);
    expect(calls).toContain('eq:10');
  });

  it('falls back to indexed lookup when client mock lacks .range()', async () => {
    const { client, calls } = makeIndexedClient(
      [{ work_id: 'Q9', book_id: 99, language: 'fr', is_original: true }],
      { omitRange: true }
    );

    const editions = await resolveBookTranslationClusterEditions(client, 99, {
      useGlobalCache: true,
    });
    expect(editions).toEqual([{ book_id: 99, language: 'fr', is_original: true }]);
    expect(calls).toEqual(['eq:99', 'in:Q9']);
  });

  it('propagates 504 on timeout and 503 on generic errors', async () => {
    const timeoutClient = makeIndexedClient([], {
      error: { message: 'aborted due to timeout', name: 'TimeoutError' },
      omitRange: true,
    }).client;
    await expect(resolveBookTranslationClusterEditions(timeoutClient, 1)).rejects.toMatchObject({
      statusCode: 504,
    });

    const outageClient = makeIndexedClient([], {
      error: { message: 'connection refused' },
      omitRange: true,
    }).client;
    await expect(resolveBookTranslationClusterEditions(outageClient, 1)).rejects.toMatchObject({
      statusCode: 503,
    });
  });

  it('attaches abort signal when supported and classifies timeout errors accurately', () => {
    const abortSignal = vi.fn().mockReturnValue('wrapped');
    expect(applyOptionalAbortTimeout({ abortSignal }, 1500)).toBe('wrapped');
    expect(abortSignal).toHaveBeenCalledTimes(1);

    const plain = { ok: true };
    expect(applyOptionalAbortTimeout(plain, 1500)).toBe(plain);

    expect(isAbortOrTimeoutFailure({ name: 'AbortError' })).toBe(true);
    expect(isAbortOrTimeoutFailure({ name: 'TimeoutError' })).toBe(true);
    expect(isAbortOrTimeoutFailure({ code: '57014' })).toBe(true);
    expect(isAbortOrTimeoutFailure({ message: 'TimeoutError: slow' })).toBe(true);
    expect(isAbortOrTimeoutFailure({ hint: 'The request was aborted' })).toBe(true);
    expect(isAbortOrTimeoutFailure({ message: 'network error' })).toBe(false);
    expect(isAbortOrTimeoutFailure(null)).toBe(false);
  });
});
