'use client';

/**
 * @module src/hooks/queries/useDictionaryLookup
 * @scope Lazy TanStack React Query hook resolving classic English definitions from `/api/dictionary?prefix=` private R2 shards with graceful `CLASSIC_ARCHAIC_GLOSSARY` fallback offline or pre-upload.
 * @invariant Query strictly when `enabled && !isOffline && Boolean(prefix) && isEnglish` and a `QueryClientProvider` exists (`useContext(QueryClientContext)` fallback so standalone components never throw); keep `staleTime: Infinity` and `retry: false` so fetched 2-letter shards stay warm in memory for the session; and resolve through `resolveDefinitionFromShard` for archaic stemming and offline glossary continuity.
 * @rationale Prefix-shard caching in React Query pairs with 30-day Edge CDN caching so looking up dozens of words in a reading session typically triggers only a handful of tiny same-origin requests.
 * @adr ADR-080, ADR-084, ADR-095
 */

import { useContext, useMemo } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import {
  isEnglishBookLanguage,
  resolveDefinitionFromShard,
  resolveDictionaryShardPrefix,
  type DictionaryLookupResult,
  type DictionaryShardMap,
} from '@/lib/dictionary-lookup';

interface DictionaryShardResponse {
  prefix: string;
  entries: DictionaryShardMap;
  source?: string;
}

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

async function fetchDictionaryShard(prefix: string): Promise<DictionaryShardMap | null> {
  const res = await fetch(
    `${API_ENDPOINTS.INTERNAL_API_DICTIONARY}?prefix=${encodeURIComponent(prefix)}`,
    { headers: { Accept: 'application/json' } }
  );
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const payload = (await res.json()) as Partial<DictionaryShardResponse>;
  return payload?.entries && typeof payload.entries === 'object' ? payload.entries : null;
}

export interface UseDictionaryLookupOptions {
  word: string | null;
  bookLanguage?: string;
  enabled: boolean;
}

export interface UseDictionaryLookupReturn {
  result: DictionaryLookupResult | null;
  isLoading: boolean;
  isNonEnglish: boolean;
}

export function useDictionaryLookup({
  word,
  bookLanguage,
  enabled,
}: UseDictionaryLookupOptions): UseDictionaryLookupReturn {
  const contextClient = useContext(QueryClientContext);
  const hasQueryClient = Boolean(contextClient);
  const { isOffline } = useNetworkStatus();

  const isEnglish = isEnglishBookLanguage(bookLanguage);
  const prefix = word ? resolveDictionaryShardPrefix(word) : null;
  const shouldFetch = hasQueryClient && enabled && !isOffline && Boolean(prefix) && isEnglish;

  const { data: shardEntries, isFetching } = useQuery<DictionaryShardMap | null>(
    {
      queryKey: ['dictionary-shard', prefix],
      queryFn: () => fetchDictionaryShard(prefix!),
      enabled: shouldFetch,
      staleTime: Infinity,
      gcTime: 1000 * 60 * 60,
      retry: false,
    },
    contextClient ?? FALLBACK_QUERY_CLIENT
  );

  const result = useMemo(() => {
    if (!enabled || !word || !isEnglish) return null;
    return resolveDefinitionFromShard(word, shardEntries);
  }, [enabled, word, isEnglish, shardEntries]);

  return {
    result,
    isLoading: shouldFetch && isFetching && !result,
    isNonEnglish: Boolean(enabled && !isEnglish),
  };
}
