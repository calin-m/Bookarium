import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import {
  fetchAuthorStatsClient,
  fetchCatalogTaxonomiesClient,
  useAuthorStats,
  useCatalogTaxonomies,
} from './useCatalogTaxonomies';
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

  it('hydrates synchronously from initialData with zero /api/books/taxonomies requests within 12h staleTime', async () => {
    let fetchCount = 0;
    server.use(
      http.get('/api/books/taxonomies', () => {
        fetchCount += 1;
        return HttpResponse.json({
          categories: [],
          readingLists: [],
          authors: [],
          source: 'supabase',
        });
      })
    );

    const seededData = {
      categories: [
        {
          kind: 'category' as const,
          slug: 'fiction',
          raw_value: 'Category: Fiction',
          label: 'Fiction',
          book_count: 500,
          us_book_count: 500,
        },
      ],
      readingLists: [
        {
          kind: 'reading_list' as const,
          slug: 'harvard-classics',
          raw_value: 'Harvard Classics',
          label: 'Harvard Classics',
          book_count: 50,
          us_book_count: 50,
        },
      ],
      authors: [
        {
          kind: 'author' as const,
          slug: 'jane-austen',
          raw_value: 'Austen, Jane',
          label: 'Jane Austen',
          book_count: 10,
          us_book_count: 10,
        },
      ],
      source: 'supabase' as const,
    };

    const { result } = renderHook(() => useCatalogTaxonomies({ initialData: seededData }), {
      wrapper: createWrapper(),
    });

    expect(result.current.data).toEqual(seededData);
    expect(result.current.isStale).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(fetchCount).toBe(0);
  });

  it('fetches per-author full-corpus stats via ?author_slug= and degrades safely on error', async () => {
    const sampleStats = {
      version: 1 as const,
      totalVolumes: 330,
      totalReads: 450000,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
      topSubjects: [{ label: 'Fiction', count: 200 }],
      topBookshelves: [{ label: 'Classics', count: 40 }],
      formats: { txt: 300, epub: 30 },
      languages: { en: 320, fr: 10 },
      authorship: { solo: 310, coAuthored: 20, translated: 15 },
      clearance: { us: 330, life70: 290, life80: 260, life100: 240 },
    };

    server.use(
      http.get('/api/books/taxonomies', ({ request }) => {
        const slug = new URL(request.url).searchParams.get('author_slug');
        if (slug === 'error-author') {
          return HttpResponse.json({ error: 'down' }, { status: 503 });
        }
        return HttpResponse.json({
          slug,
          stats: sampleStats,
          source: 'supabase',
        });
      })
    );

    const fetched = await fetchAuthorStatsClient('Jane-Austen');
    expect(fetched).toEqual({
      slug: 'jane-austen',
      stats: sampleStats,
      source: 'supabase',
    });

    const errored = await fetchAuthorStatsClient('error-author');
    expect(errored).toEqual({ slug: 'error-author', stats: null, source: 'cache' });

    const { result } = renderHook(() => useAuthorStats('jane-austen', { enabled: true }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.data?.stats?.totalVolumes).toBe(330);
    });
  });
});
