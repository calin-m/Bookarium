import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { fetchCatalogTaxonomiesClient, useCatalogTaxonomies } from './useCatalogTaxonomies';
import {
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  Wrapper.displayName = 'QueryClientWrapper';
  return Wrapper;
}

describe('useCatalogTaxonomies hook & client loader', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches live pre-aggregated taxonomies from /api/books/taxonomies and populates defaults safely', async () => {
    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({
          categories: [
            {
              kind: 'category',
              slug: 'poetry',
              raw_value: 'Category: Poetry',
              label: 'Poetry',
              book_count: 820,
            },
          ],
          readingLists: [
            {
              kind: 'reading_list',
              slug: 'banned-books-list-from-the-american-library-association',
              raw_value: 'Banned Books List from the American Library Association',
              label: 'Banned Books List (ALA)',
              book_count: 95,
            },
          ],
          authors: [],
          source: 'supabase',
        })
      )
    );

    const payload = await fetchCatalogTaxonomiesClient();
    expect(payload.source).toBe('supabase');
    expect(payload.categories[0]?.slug).toBe('poetry');
    expect(payload.readingLists[0]?.label).toBe('Banned Books List (ALA)');
    expect(payload.authors.length).toBeGreaterThan(0);

    const { result } = renderHook(() => useCatalogTaxonomies({ enabled: true }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data?.source).toBe('supabase');
    });
    expect(result.current.data?.categories[0]?.book_count).toBe(820);
  });

  it('falls back deterministically to curated taxonomy lists on HTTP 503 or invalid JSON', async () => {
    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({ error: 'down' }, { status: 503 })
      )
    );

    const fallbackFromError = await fetchCatalogTaxonomiesClient();
    expect(fallbackFromError.source).toBe('cache');
    expect(fallbackFromError.categories).toEqual(CURATED_CATEGORY_TAXONOMIES);
    expect(fallbackFromError.readingLists).toEqual(CURATED_READING_LIST_TAXONOMIES);

    server.use(
      http.get('/api/books/taxonomies', () => HttpResponse.json({ invalid: true }))
    );
    const fallbackMalformed = await fetchCatalogTaxonomiesClient();
    expect(fallbackMalformed.source).toBe('cache');
    expect(fallbackMalformed.categories.length).toBeGreaterThan(0);
  });
});
