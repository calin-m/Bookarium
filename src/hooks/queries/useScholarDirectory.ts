'use client';

/**
 * @module src/hooks/queries/useScholarDirectory
 * @scope Lazy TanStack React Query hook fetching paginated double-opt-in scholar profiles from `/api/profiles/directory?page=N`.
 * @invariant Never execute requests until `enabled && !isOffline` and a `QueryClientProvider` exists (`useContext(QueryClientContext)` guard so standalone components never throw), clamp `page` strictly to `[1, 10]`, and cache responses for 5 minutes (`staleTime: 5 * 60 * 1000`, `gcTime: 30 * 60 * 1000`).
 * @rationale Keeping the directory fetch strictly lazy guarantees zero cold Account Hub API invocations while sharing the Edge-cached 10-page cardinality ceiling.
 * @adr ADR-033, ADR-080, ADR-097
 */

import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { ROUTES } from '@/config/routes';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { ScholarDirectoryResponse } from '@/app/api/profiles/directory/route';

const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false } },
});

const DIRECTORY_MAX_PAGES = 10;

async function fetchScholarDirectoryPage(page: number): Promise<ScholarDirectoryResponse> {
  const safePage = Math.max(1, Math.min(DIRECTORY_MAX_PAGES, Math.floor(page)));
  const res = await fetch(`${ROUTES.API_PROFILE_DIRECTORY}?page=${safePage}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Scholar directory request failed (${res.status}).`);
  }
  return (await res.json()) as ScholarDirectoryResponse;
}

export interface UseScholarDirectoryOptions {
  page: number;
  enabled: boolean;
}

export function useScholarDirectory({ page, enabled }: UseScholarDirectoryOptions) {
  const contextClient = useContext(QueryClientContext);
  const hasQueryClient = Boolean(contextClient);
  const { isOffline } = useNetworkStatus();
  const safePage = Math.max(1, Math.min(DIRECTORY_MAX_PAGES, Math.floor(page)));

  return useQuery<ScholarDirectoryResponse>(
    {
      queryKey: ['scholar-directory', safePage],
      queryFn: () => fetchScholarDirectoryPage(safePage),
      enabled: hasQueryClient && enabled && !isOffline,
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: false,
    },
    contextClient ?? FALLBACK_QUERY_CLIENT
  );
}
