import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import {
  fetchAuthorStatsClient,
  fetchCatalogTaxonomiesClient,
  fetchCollectionStatsClient,
  fetchCorpusStatsClient,
  useAuthorStats,
  useCatalogTaxonomies,
  useCollectionStats,
  useCorpusStats,
  prefetchCatalogTaxonomies,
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
        retryDelay: 0,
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
    expect(payload.genres).toEqual([]);
    expect(payload.languages).toEqual([]);
    expect(payload.eras).toEqual([]);

    const { result } = renderHook(() => useCatalogTaxonomies({ enabled: true }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.data?.source).toBe('supabase');
    });
    expect(result.current.data?.categories[0]?.book_count).toBe(820);
  });

  it('throws on HTTP 503 or malformed JSON so outages never poison React Query while UI still receives curated fallback', async () => {
    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({ error: 'down' }, { status: 503 })
      )
    );

    await expect(fetchCatalogTaxonomiesClient()).rejects.toThrow(/Failed to fetch catalog taxonomies/i);

    const { result } = renderHook(() => useCatalogTaxonomies({ enabled: true }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(result.current.data.categories).toEqual(CURATED_CATEGORY_TAXONOMIES);
    expect(result.current.data.readingLists).toEqual(CURATED_READING_LIST_TAXONOMIES);

    server.use(
      http.get('/api/books/taxonomies', () => HttpResponse.json({ invalid: true }))
    );
    await expect(fetchCatalogTaxonomiesClient()).rejects.toThrow(/malformed catalog taxonomies/i);
  });

  it('hydrates synchronously from initialData with zero /api/books/taxonomies requests within 1h staleTime', async () => {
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
    await Promise.resolve();
    await Promise.resolve();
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

    await expect(fetchAuthorStatsClient('error-author')).rejects.toThrow(/Failed to fetch author stats/i);

    const populatedClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const populatedWrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: populatedClient }, children);
    const { result } = renderHook(() => useAuthorStats('jane-austen', { enabled: true }), {
      wrapper: populatedWrapper,
    });
    await waitFor(() => {
      expect(result.current.data?.stats?.totalVolumes).toBe(330);
    });
    const populatedQuery = populatedClient.getQueryCache().find({ queryKey: ['author-stats', 'jane-austen'] });
    const populatedStaleTime = (populatedQuery?.options as { staleTime?: unknown } | undefined)?.staleTime;
    expect(typeof populatedStaleTime === 'function' ? populatedStaleTime(populatedQuery) : populatedStaleTime).toBe(1000 * 60 * 60);

    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({ slug: 'pending-author', stats: null, source: 'supabase' })
      )
    );
    const pendingClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const pendingWrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: pendingClient }, children);
    const pendingHook = renderHook(() => useAuthorStats('pending-author', { enabled: true }), {
      wrapper: pendingWrapper,
    });
    await waitFor(() => {
      expect(pendingHook.result.current.isSuccess).toBe(true);
    });
    const pendingQuery = pendingClient.getQueryCache().find({ queryKey: ['author-stats', 'pending-author'] });
    const pendingStaleTime = (pendingQuery?.options as { staleTime?: unknown } | undefined)?.staleTime;
    expect(typeof pendingStaleTime === 'function' ? pendingStaleTime(pendingQuery) : pendingStaleTime).toBe(1000 * 60);
  });

  it('fetches per-collection stats via ?collection_kind=&collection_slug= with 1h/60s staleTime gating', async () => {
    const sampleCollectionStats = {
      version: 1 as const,
      totalVolumes: 50,
      totalReads: 200000,
      uniqueAuthors: 20,
      distinctLanguages: 5,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
      topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 5, reads: 90000 }],
      topSubjects: [{ label: 'Fiction', count: 40 }],
      eras: { c19: 35, c18: 15 },
      formats: { txt: 45, epub: 5 },
      languages: { en: 48, fr: 2 },
      clearance: { us: 50, life70: 48, life80: 45, life100: 40 },
    };

    server.use(
      http.get('/api/books/taxonomies', ({ request }) => {
        const url = new URL(request.url);
        const slug = url.searchParams.get('collection_slug');
        if (slug === 'error-list') {
          return HttpResponse.json({ error: 'down' }, { status: 503 });
        }
        if (slug === 'pending-list') {
          return HttpResponse.json({
            kind: 'reading_list',
            slug,
            stats: null,
            source: 'supabase',
          });
        }
        return HttpResponse.json({
          kind: url.searchParams.get('collection_kind'),
          slug,
          stats: sampleCollectionStats,
          source: 'supabase',
        });
      })
    );

    const fetched = await fetchCollectionStatsClient('reading_list', 'Harvard-Classics');
    expect(fetched).toEqual({
      kind: 'reading_list',
      slug: 'harvard-classics',
      stats: sampleCollectionStats,
      source: 'supabase',
    });

    await expect(fetchCollectionStatsClient('reading_list', 'error-list')).rejects.toThrow(
      /Failed to fetch collection stats/i
    );

    const populatedClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const populatedWrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: populatedClient }, children);
    const { result } = renderHook(
      () => useCollectionStats('reading_list', 'harvard-classics', { enabled: true }),
      { wrapper: populatedWrapper }
    );
    await waitFor(() => {
      expect(result.current.data?.stats?.totalVolumes).toBe(50);
    });
    const populatedQuery = populatedClient
      .getQueryCache()
      .find({ queryKey: ['catalog-collection-stats', 'reading_list', 'harvard-classics'] });
    const populatedStaleTime = (populatedQuery?.options as { staleTime?: unknown } | undefined)
      ?.staleTime;
    expect(
      typeof populatedStaleTime === 'function'
        ? populatedStaleTime(populatedQuery)
        : populatedStaleTime
    ).toBe(1000 * 60 * 60);

    const pendingClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const pendingWrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: pendingClient }, children);
    const pendingHook = renderHook(
      () => useCollectionStats('reading_list', 'pending-list', { enabled: true }),
      { wrapper: pendingWrapper }
    );
    await waitFor(() => {
      expect(pendingHook.result.current.isSuccess).toBe(true);
    });
    const pendingQuery = pendingClient
      .getQueryCache()
      .find({ queryKey: ['catalog-collection-stats', 'reading_list', 'pending-list'] });
    const pendingStaleTime = (pendingQuery?.options as { staleTime?: unknown } | undefined)
      ?.staleTime;
    expect(
      typeof pendingStaleTime === 'function' ? pendingStaleTime(pendingQuery) : pendingStaleTime
    ).toBe(1000 * 60);
  });

  it('fetches global archive observatory stats via ?corpus_stats=1 with 1h/60s staleTime gating', async () => {
    const sampleCorpus = {
      version: 1 as const,
      totalVolumes: 78215,
      totalReads: 12000000,
      datedAuthorsCount: 480,
      distinctLanguages: 68,
      topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
      topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 42, reads: 350000 }],
      topSubjects: [{ label: 'Fiction', count: 24000 }],
      centuries: { c19: 38000 },
      formats: { txt: 70000, epub: 8215 },
      languages: { en: 62000 },
      clearance: { us: 78215, life70: 68000, life80: 62000, life100: 55000 },
    };

    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({ stats: sampleCorpus, source: 'supabase' })
      )
    );

    const fetched = await fetchCorpusStatsClient();
    expect(fetched).toEqual({ stats: sampleCorpus, source: 'supabase' });

    const populatedClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: populatedClient }, children);
    const { result } = renderHook(() => useCorpusStats({ enabled: true }), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.stats?.totalVolumes).toBe(78215);
    });
    const q = populatedClient.getQueryCache().find({ queryKey: ['catalog-corpus-stats'] });
    const st = (q?.options as { staleTime?: unknown } | undefined)?.staleTime;
    expect(typeof st === 'function' ? st(q) : st).toBe(1000 * 60 * 60);

    server.use(
      http.get('/api/books/taxonomies', () =>
        HttpResponse.json({ error: 'down' }, { status: 503 })
      )
    );
    await expect(fetchCorpusStatsClient()).rejects.toThrow(/Failed to fetch corpus stats/i);
  });

  it('pre-warms the shared catalog-taxonomies query cache via prefetchCatalogTaxonomies', async () => {
    let fetchCount = 0;
    server.use(
      http.get('/api/books/taxonomies', () => {
        fetchCount += 1;
        return HttpResponse.json({
          categories: [],
          readingLists: [],
          authors: [
            {
              kind: 'author',
              slug: 'jane-austen',
              raw_value: 'Austen, Jane',
              label: 'Jane Austen',
              book_count: 10,
              us_book_count: 10,
            },
          ],
          source: 'supabase',
        });
      })
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await prefetchCatalogTaxonomies(queryClient);
    expect(fetchCount).toBe(1);
    const cached = queryClient.getQueryData<{ authors: Array<{ slug: string }> }>(['catalog-taxonomies']);
    expect(cached?.authors[0]?.slug).toBe('jane-austen');
  });

  it('uses retry: 0 and 24h gcTime in prefetchCatalogTaxonomies even when the QueryClient defaults to retry: 1', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
    const prefetchSpy = vi.spyOn(queryClient, 'prefetchQuery').mockResolvedValue(undefined);
    await prefetchCatalogTaxonomies(queryClient);
    expect(prefetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['catalog-taxonomies'],
        staleTime: 1000 * 60 * 60,
        gcTime: 1000 * 60 * 60 * 24,
        retry: 0,
      })
    );
  });
});
