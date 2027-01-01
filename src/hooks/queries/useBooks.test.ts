import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import {
  useBooks,
  canonicalizeUseBooksParams,
  fetchBooks,
  usePrefetchNextPage,
  fetchFeaturedQuotesMap,
  useFeaturedQuotes,
  fetchQuoteEnrichedBooks,
  useQuoteEnrichedBooks,
  readCachedQuoteEnrichedBooks,
  writeCachedQuoteEnrichedBooks,
  clearCachedQuotePool,
  QUOTE_ENRICHED_BOOKS_CACHE_KEY,
  QUOTE_FETCH_TIMEOUT_MS,
  QUOTE_POOL_SETTLE_TIMEOUT_MS,
  CatalogRequestError,
  shouldRetryCatalogQuery,
} from './useBooks';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import {
  clearCachedBookPassages,
  writeCachedBookPassages,
  readCachedBookPassages,
} from '@/hooks/useBookPassageShuffle';
import { server } from '@/mocks/server';
import { http, HttpResponse } from 'msw';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  const TestWrapper = ({ children }: { children: React.ReactNode }) => (
    React.createElement(QueryClientProvider, { client: queryClient }, children)
  );
  TestWrapper.displayName = 'TestWrapper';
  return { queryClient, TestWrapper };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  clearCachedBookPassages();
  useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
});

describe('useBooks hook', () => {
  it('should fetch public domain books list successfully', async () => {
    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useBooks(), {
      wrapper: TestWrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.results.length).toBeGreaterThan(0);
    expect(result.current.data?.results[0].title).toBe('Pride and Prejudice');
  });

  it('seeds initialData only when jurisdictionRule aligns with the effective client jurisdiction', async () => {
    const seededResponse = {
      count: 1,
      next: null,
      previous: null,
      results: [
        {
          id: 999001,
          title: 'SSR Seeded Classic',
          authors: [{ name: 'Author, Seed', birth_year: 1800, death_year: 1860 }],
          translators: [],
          subjects: ['Fiction'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 1000,
        },
      ],
      source: 'supabase' as const,
      clientCountry: 'US',
      jurisdictionRule: 'US_PUBLIC_DOMAIN',
    };

    const { TestWrapper } = createWrapper();
    const { result: matching, unmount: unmountMatching } = renderHook(
      () => useBooks({}, { initialData: seededResponse }),
      { wrapper: TestWrapper }
    );
    expect(matching.current.data?.results[0]?.title).toBe('SSR Seeded Classic');
    unmountMatching();

    useJurisdictionStore.setState({ country: 'DE', overrideCountry: null });
    const { TestWrapper: GermanWrapper } = createWrapper();
    const { result: mismatched } = renderHook(
      () => useBooks({}, { initialData: seededResponse }),
      { wrapper: GermanWrapper }
    );
    expect(mismatched.current.data).toBeUndefined();
    await waitFor(() => expect(mismatched.current.isSuccess).toBe(true));
  });

  it('should filter books by search term, topic, languages, era, and sort', async () => {
    const { TestWrapper } = createWrapper();
    const { result } = renderHook(
      () =>
        useBooks({
          search: 'Frankenstein',
          topic: 'science fiction',
          languages: 'en',
          authorYearStart: 1700,
          authorYearEnd: 1900,
          sort: 'popular',
          mimeType: 'text/html',
          page: 1,
          copyright: false,
        }),
      {
        wrapper: TestWrapper,
      }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const books = result.current.data?.results || [];
    expect(books.some((b) => b.title.includes('Frankenstein'))).toBe(true);
  });

  it('should execute fetchBooks directly and attach measured client latencyMs', async () => {
    const data = await fetchBooks({
      search: 'Republic',
      topic: 'philosophy',
      languages: 'en',
      authorYearStart: -500,
      authorYearEnd: 0,
      sort: 'popular',
      mimeType: 'text/plain',
      page: 2,
    });
    expect(data.results.length).toBeGreaterThan(0);
    expect(data.results[0].title).toBe('The Republic');
    expect(typeof data.latencyMs).toBe('number');
    expect(data.latencyMs).toBeGreaterThanOrEqual(1);
  });

  it('should support predictive prefetching for next page', async () => {
    const { queryClient, TestWrapper } = createWrapper();
    const prefetchSpy = vi.spyOn(queryClient, 'prefetchQuery');

    const { result } = renderHook(
      () => usePrefetchNextPage({ search: 'Austen', page: 1 }, true),
      { wrapper: TestWrapper }
    );

    expect(typeof result.current).toBe('function');
    act(() => {
      result.current();
    });

    expect(prefetchSpy).toHaveBeenCalled();
    prefetchSpy.mockRestore();
  });

  it('propagates HTTP error status from internal /api/books without direct external fallback', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Database offline' }), {
        status: 503,
        statusText: 'Service Unavailable',
      })
    );

    await expect(fetchBooks({ search: 'Pride', topic: 'Classic Fiction' })).rejects.toThrow(
      'Failed to fetch books: Service Unavailable'
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const outgoingUrl = String(fetchSpy.mock.calls[0][0]);
    expect(outgoingUrl).toContain('/api/books?');
    expect(outgoingUrl).toContain('search=pride');
    expect(outgoingUrl).toContain('topic=classic+fiction');
    fetchSpy.mockRestore();
  });

  it('throws on network error and unexpected non-JSON or malformed payloads', async () => {
    const netSpy = vi.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('Network connection failed'));
    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Failed to fetch books: Network connection failed');
    netSpy.mockRestore();

    const htmlSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response('<html>502 Bad Gateway</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })
    );
    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Invalid JSON response');
    htmlSpy.mockRestore();

    const badPayloadSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ unexpected: true }), { status: 200 })
    );
    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Unexpected catalog payload');
    badPayloadSpy.mockRestore();
  });

  it('fetches from SITE_URL in server environment when window is undefined and throws on failure', async () => {
    const originalWindow = global.window;
    delete (global as unknown as Record<string, unknown>).window;

    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          count: 1,
          results: [{ id: 1342, title: 'Server Gutenberg Pride', copyright: false, authors: [] }],
          source: 'supabase',
        }),
        { status: 200 }
      )
    );

    const data = await fetchBooks({ search: 'Pride' });
    expect(data.results[0].title).toBe('Server Gutenberg Pride');
    expect(String(fetchSpy.mock.calls[0][0])).toMatch(/^https?:\/\/.+\/api\/books\?/);
    fetchSpy.mockRestore();

    const failSpy = vi.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('Server socket error'));
    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Failed to fetch books:');
    failSpy.mockRestore();
    (global as unknown as Record<string, unknown>).window = originalWindow;
  });

  it('handles simulated offline network drop in useBooks hook', async () => {
    const { TestWrapper } = createWrapper();
    const fetchSpy = vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('NetworkError: Failed to fetch'));

    const { result } = renderHook(() => useBooks({ search: 'NonExistent' }), {
      wrapper: TestWrapper,
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeDefined();
    fetchSpy.mockRestore();
  });

  it('respects enabled: false and includes effectiveCountry in React Query key to isolate jurisdictions', async () => {
    const { queryClient, TestWrapper } = createWrapper();
    const fetchSpy = vi.spyOn(global, 'fetch');

    const { result: disabled, unmount: unmountDisabled } = renderHook(
      () => useBooks({ ids: '9999' }, { enabled: false }),
      { wrapper: TestWrapper }
    );

    expect(disabled.current.isFetching).toBe(false);
    expect(disabled.current.data).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
    unmountDisabled();

    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });
    const { result: gbHook, unmount: unmountGb } = renderHook(
      () => useBooks({ search: 'Pride' }),
      { wrapper: TestWrapper }
    );
    await waitFor(() => expect(gbHook.current.isSuccess).toBe(true));

    const cachedGbQuery = queryClient.getQueryCache().find({
      queryKey: ['books', { search: 'Pride' }, 'GB'],
    });
    expect(cachedGbQuery).toBeDefined();
    unmountGb();

    act(() => {
      useJurisdictionStore.getState().setCountry('MX');
    });
    const { result: mxHook, unmount: unmountMx } = renderHook(
      () => useBooks({ search: 'Pride' }),
      { wrapper: TestWrapper }
    );
    await waitFor(() => expect(mxHook.current.isSuccess).toBe(true));

    const cachedMxQuery = queryClient.getQueryCache().find({
      queryKey: ['books', { search: 'Pride' }, 'MX'],
    });
    expect(cachedMxQuery).toBeDefined();
    unmountMx();

    fetchSpy.mockRestore();
    act(() => {
      useJurisdictionStore.getState().resetOverride();
    });
  });

  it('filters protected books client-side for international users unless includeRestrictedMetadata is true', async () => {
    useJurisdictionStore.getState().setCountry('GB');

    const payload = {
      count: 2,
      results: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          copyright: false,
        },
        {
          id: 863,
          title: 'The Mysterious Affair at Styles',
          authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
          translators: [],
          copyright: false,
        },
      ],
    };

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    const filtered = await fetchBooks({ search: 'detective' });
    expect(filtered.results).toHaveLength(1);
    expect(filtered.results[0].title).toBe('Pride and Prejudice');

    const unrestricted = await fetchBooks({ search: 'detective', includeRestrictedMetadata: true });
    expect(unrestricted.results).toHaveLength(2);
    expect(unrestricted.results.some((b) => b.title.includes('Mysterious Affair'))).toBe(true);

    fetchSpy.mockRestore();
    useJurisdictionStore.getState().resetOverride();
  });

  it('should schedule idle prefetch via requestIdleCallback when available and cancel on unmount', () => {
    const { queryClient, TestWrapper } = createWrapper();
    const prefetchSpy = vi.spyOn(queryClient, 'prefetchQuery').mockResolvedValue(undefined);
    let capturedCb: (() => void) | null = null;
    const cancelSpy = vi.fn();

    (window as unknown as Record<string, unknown>).requestIdleCallback = vi.fn((cb: () => void) => {
      capturedCb = cb;
      return 77;
    });
    (window as unknown as Record<string, unknown>).cancelIdleCallback = cancelSpy;

    const { unmount } = renderHook(
      () => usePrefetchNextPage({ search: 'Dickens', page: 2 }, true),
      { wrapper: TestWrapper }
    );

    expect(capturedCb).not.toBeNull();
    act(() => {
      capturedCb?.();
    });
    expect(prefetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['books', { search: 'Dickens', page: 3 }, 'US'],
      })
    );

    unmount();
    expect(cancelSpy).toHaveBeenCalledWith(77);

    delete (window as unknown as Record<string, unknown>).requestIdleCallback;
    delete (window as unknown as Record<string, unknown>).cancelIdleCallback;
    prefetchSpy.mockRestore();
  });

  it('should fallback to setTimeout in usePrefetchNextPage and skip when hasNextPage is false', () => {
    vi.useFakeTimers();
    const { queryClient, TestWrapper } = createWrapper();
    const prefetchSpy = vi.spyOn(queryClient, 'prefetchQuery').mockResolvedValue(undefined);

    const { result: disabledResult } = renderHook(
      () => usePrefetchNextPage({ search: 'Austen', page: 1 }, false),
      { wrapper: TestWrapper }
    );
    act(() => {
      disabledResult.current();
      vi.advanceTimersByTime(500);
    });
    expect(prefetchSpy).not.toHaveBeenCalled();

    renderHook(
      () => usePrefetchNextPage({ search: 'Austen' }, true),
      { wrapper: TestWrapper }
    );
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(prefetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['books', { search: 'Austen', page: 2 }, 'US'],
      })
    );

    // enableIdlePrefetch: false suppresses speculative idle prefetch while keeping manual callback active
    prefetchSpy.mockClear();
    const { result: manualHook } = renderHook(
      () => usePrefetchNextPage({ search: 'Shelley', page: 1 }, true, { enableIdlePrefetch: false }),
      { wrapper: TestWrapper }
    );
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(prefetchSpy).not.toHaveBeenCalled();
    act(() => {
      manualHook.current();
    });
    expect(prefetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['books', { search: 'Shelley', page: 2 }, 'US'],
      })
    );

    prefetchSpy.mockRestore();
    vi.useRealTimers();
  });

  it('should handle server runtime non-ok status, invalid JSON, and copyright filtering', async () => {
    const originalWindow = global.window;
    delete (global as unknown as Record<string, unknown>).window;

    const fetchSpy = vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('Error', { status: 503, statusText: 'Service Unavailable' }))
      .mockResolvedValueOnce(new Response('not-json', { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              { id: 1342, title: 'Pride', copyright: false, authors: [] },
              { id: 9999, title: 'Copyrighted Work', copyright: true, authors: [] },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [{ id: 9999, title: 'Copyrighted Work', copyright: true, authors: [] }],
          }),
          { status: 200 }
        )
      );

    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Service Unavailable');
    await expect(fetchBooks({ search: 'Pride' })).rejects.toThrow('Invalid JSON response');

    const filteredData = await fetchBooks({ search: 'Pride' });
    expect(filteredData.results).toHaveLength(1);
    expect(filteredData.count).toBe(1);

    const unrestrictedData = await fetchBooks({ search: 'Pride', includeRestrictedMetadata: true });
    expect(unrestrictedData.results).toHaveLength(1);

    fetchSpy.mockRestore();
    (global as unknown as Record<string, unknown>).window = originalWindow;
  });

  it('fetches featured quotes map from Supabase with fail-safe fallback when unconfigured, offline, or errored', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');

    // 1. Empty IDs or unconfigured Supabase returns {}
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    expect(await fetchFeaturedQuotesMap([])).toEqual({});

    // 1b. Resolves directly from local bookarium-quote-enriched-books-v1 cache when present
    window.localStorage.setItem(
      'bookarium-quote-enriched-books-v1',
      JSON.stringify({
        updatedAt: Date.now(),
        books: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            quotes: [
              {
                chapterLabel: 'Cached Chapter I',
                openingLine: 'Cached opening line',
                quoteExcerpt: 'Cached quote excerpt',
              },
            ],
          },
        ],
      })
    );
    const cachedMap = await fetchFeaturedQuotesMap([1342]);
    expect(cachedMap[1342]?.[0].chapterLabel).toBe('Cached Chapter I');
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');

    const configSpy = vi
      .spyOn(supabaseClientModule, 'isSupabaseConfigured')
      .mockReturnValue(true);

    // 2. Offline browser returns {}
    const onLineGetter = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await fetchFeaturedQuotesMap([1342])).toEqual({});
    onLineGetter.mockReturnValue(true);

    // 3. Valid Supabase response maps valid BookPassage rows
    const inMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: 1342,
            quotes: [
              {
                chapterLabel: 'Chapter I',
                openingLine: 'It is a truth universally acknowledged...',
                quoteExcerpt: 'I declare after all there is no enjoyment like reading!',
              },
              { invalid: true },
            ],
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'column quotes does not exist' },
      })
      .mockRejectedValueOnce(new Error('Network failure'));

    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: inMock,
        })),
      })),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const quotesMap = await fetchFeaturedQuotesMap([1342, 84]);
    expect(quotesMap[1342]).toHaveLength(1);
    expect(quotesMap[1342][0].chapterLabel).toBe('Chapter I');

    // 4. PostgREST error or rejected promise safely returns {}
    expect(await fetchFeaturedQuotesMap([1342])).toEqual({});
    expect(await fetchFeaturedQuotesMap([1342])).toEqual({});

    // 5. useFeaturedQuotes hook resolves quotes map
    inMock.mockResolvedValueOnce({
      data: [
        {
          id: 84,
          quotes: [
            {
              chapterLabel: 'Letter I',
              openingLine: 'You will rejoice to hear...',
              quoteExcerpt: 'Beware; for I am fearless, and therefore powerful.',
            },
          ],
        },
      ],
      error: null,
    });

    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useFeaturedQuotes([84]), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[84]?.[0].chapterLabel).toBe('Letter I');

    // 6. Resolves directly from 7-day Edge-cached /api/books?ids=...&has_quotes=true without hitting Supabase client
    server.use(
      http.get('/api/books', ({ request }) => {
        const url = new URL(request.url, 'http://localhost:3000');
        if (url.searchParams.get('has_quotes') === 'true') {
          return HttpResponse.json({
            count: 1,
            source: 'supabase',
            results: [
              {
                id: 2701,
                title: 'Moby Dick',
                quotes: [
                  {
                    chapterLabel: 'Loomings',
                    openingLine: 'Call me Ishmael.',
                    quoteExcerpt: 'Whenever I find myself growing grim about the mouth...',
                  },
                ],
              },
            ],
          });
        }
        return HttpResponse.json({ results: [], count: 0 });
      })
    );
    const edgeQuotesMap = await fetchFeaturedQuotesMap([2701]);
    expect(edgeQuotesMap[2701]?.[0].chapterLabel).toBe('Loomings');
    server.resetHandlers();

    clientSpy.mockRestore();
    configSpy.mockRestore();
  });

  it('fetches quote-enriched books from Supabase, filters sentinel records, and falls back when unconfigured or offline', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');

    // 1. Unconfigured returns []
    const configSpy = vi
      .spyOn(supabaseClientModule, 'isSupabaseConfigured')
      .mockReturnValueOnce(false)
      .mockReturnValue(true);
    expect(await fetchQuoteEnrichedBooks()).toEqual([]);

    // 2. Offline returns []
    const onLineGetter = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValueOnce(false);
    expect(await fetchQuoteEnrichedBooks()).toEqual([]);
    onLineGetter.mockRestore();

    // 2.5. Primary Edge API route (/api/books?pool=quotes) succeeds, slices to 2 spreads, and caches
    let requestedPoolUrl = '';
    server.use(
      http.get('/api/books', ({ request }) => {
        const url = new URL(request.url, 'http://localhost:3000');
        requestedPoolUrl = request.url;
        if (url.searchParams.get('pool') === 'quotes') {
          return HttpResponse.json({
            count: 1,
            next: null,
            previous: null,
            results: [
              {
                id: 1342,
                title: 'Pride and Prejudice',
                authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                translators: [],
                subjects: ['Classic Literature'],
                bookshelves: ['Best Books Ever'],
                languages: ['en'],
                copyright: false,
                media_type: 'Text',
                formats: { 'text/plain; charset=utf-8': 'https://gutenberg.pglaf.org/1/3/4/1342/1342-0.txt' },
                download_count: 50000,
                quotes: [
                  { chapterLabel: 'Passage I', openingLine: 'Line 1', quoteExcerpt: 'Excerpt 1', commentary: 'Comm 1' },
                  { chapterLabel: 'Passage II', openingLine: 'Line 2', quoteExcerpt: 'Excerpt 2', commentary: 'Comm 2' },
                  { chapterLabel: 'Passage III', openingLine: 'Line 3', quoteExcerpt: 'Excerpt 3', commentary: 'Comm 3' },
                ],
              },
            ],
          });
        }
        return HttpResponse.json({ results: [], count: 0 });
      })
    );
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    const edgeBooks = await fetchQuoteEnrichedBooks(250);
    expect(requestedPoolUrl).toContain('limit=48');
    expect(edgeBooks.length).toBeGreaterThan(0);
    expect(edgeBooks[0].quotes).toHaveLength(2);
    expect(readCachedQuoteEnrichedBooks(30)?.books.length).toBe(edgeBooks.length);
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    server.resetHandlers();

    // 3. Fallback to client Supabase when Edge API fails (MSW returns 503 by default for pool=quotes):
    // valid rows + sentinel row filtering + error/reject handling
    const fetchFailSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Edge route offline'));
    const limitMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: 1400,
            title: 'Great Expectations',
            authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
            translators: [],
            subjects: ['Bildungsromans'],
            bookshelves: ['Best Books Ever'],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'text/plain; charset=utf-8': 'https://gutenberg.pglaf.org/1/4/0/1400/1400-0.txt' },
            download_count: 35000,
            quotes: [
              {
                chapterLabel: 'Passage I • Great Expectations',
                openingLine: '“My father’s family name being Pirrip, and my Christian name Philip.”',
                quoteExcerpt: '“Suffering has been stronger than all other teaching.”',
              },
            ],
          },
          {
            id: 29999,
            title: 'Index Volume',
            quotes: [
              {
                chapterLabel: 'Edition Record • Project Gutenberg',
                openingLine: '“Index Volume” — preserved in the Bookarium archive.',
                quoteExcerpt: 'Unabridged public domain text.',
                commentary: 'Bibliographic sentinel record — automated passage extraction completed.',
              },
            ],
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Query error' },
      })
      .mockRejectedValueOnce(new Error('Connection error'));

    const inEnrichedMock = vi.fn(() => ({
      eq: vi.fn(() => ({
        neq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: limitMock,
          })),
        })),
      })),
    }));

    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn((cols: string) =>
          cols === 'id'
            ? {
                order: vi.fn(() => ({
                  limit: vi.fn().mockResolvedValue({ data: [{ id: 1400 }], error: null }),
                })),
              }
            : {
                in: inEnrichedMock,
                eq: vi.fn(() => ({
                  neq: vi.fn(() => ({
                    order: vi.fn(() => ({
                      limit: limitMock,
                    })),
                  })),
                })),
              }
        ),
      })),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    const books = await fetchQuoteEnrichedBooks(30);
    expect(books).toHaveLength(1);
    expect(books[0].id).toBe(1400);
    expect(books[0].quotes).toHaveLength(1);
    const inCallIds = (inEnrichedMock.mock.calls[0] as unknown as [string, number[]])?.[1] ?? [];
    expect(inCallIds).toContain(1342);
    expect(inCallIds).toContain(35);
    expect(inCallIds).toContain(120);

    // Persisted localStorage cache is returned when offline or on transient query errors, and [] when cache is cleared
    expect((await fetchQuoteEnrichedBooks(30))[0].id).toBe(1400);
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    expect(await fetchQuoteEnrichedBooks(30)).toEqual([]);

    // 4. useQuoteEnrichedBooks hook resolves enriched books
    limitMock.mockResolvedValueOnce({
      data: [
        {
          id: 1400,
          title: 'Great Expectations',
          authors: [{ name: 'Dickens, Charles', birth_year: 1812, death_year: 1870 }],
          quotes: [
            {
              chapterLabel: 'Passage I • Great Expectations',
              openingLine: '“My father’s family name being Pirrip.”',
              quoteExcerpt: '“Suffering has been stronger than all other teaching.”',
            },
          ],
        },
      ],
      error: null,
    });

    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useQuoteEnrichedBooks({ limit: 25 }), {
      wrapper: TestWrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.title).toBe('Great Expectations');

    // 5. Exercises candidate id ordering with download_count and id fallbacks
    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    const singleScanMock = vi.fn().mockResolvedValue({ data: null, error: new Error('Scan fail') });
    clientSpy.mockReturnValueOnce({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: singleScanMock,
          })),
        })),
      })),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);
    const emptyScanBooks = await fetchQuoteEnrichedBooks(10);
    expect(emptyScanBooks).toEqual([]);

    window.localStorage.removeItem('bookarium-quote-enriched-books-v1');
    fetchFailSpy.mockRestore();
    clientSpy.mockRestore();
    configSpy.mockRestore();
  });
});

describe('useQuoteEnrichedBooks isPoolSettled hydration signal', () => {
  const CACHE_KEY = 'bookarium-quote-enriched-books-v1';

  const writeWarmCache = () => {
    window.localStorage.setItem(
      CACHE_KEY,
      JSON.stringify({
        updatedAt: Date.now(),
        books: [
          {
            id: 1400,
            title: 'Great Expectations',
            authors: [],
            quotes: [
              {
                chapterLabel: 'Passage I • Great Expectations',
                openingLine: '“My father’s family name being Pirrip.”',
                quoteExcerpt: '“Suffering has been stronger than all other teaching.”',
              },
            ],
          },
        ],
      })
    );
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.localStorage.removeItem(CACHE_KEY);
  });

  it('is false during server rendering when Supabase is configured, so static fallback text is never painted as final', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    writeWarmCache();

    const { TestWrapper } = createWrapper();
    const Probe = () => {
      const { isPoolSettled } = useQuoteEnrichedBooks();
      return React.createElement('span', { 'data-settled': String(isPoolSettled) });
    };
    const html = renderToString(React.createElement(TestWrapper, null, React.createElement(Probe)));
    expect(html).toContain('data-settled="false"');
  });

  it('is true immediately when Supabase is unconfigured or the caller opts out with enabled: false', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const configSpy = vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(false);
    const { TestWrapper } = createWrapper();

    const unconfigured = renderHook(() => useQuoteEnrichedBooks(), { wrapper: TestWrapper });
    expect(unconfigured.result.current.isPoolSettled).toBe(true);
    unconfigured.unmount();

    configSpy.mockReturnValue(true);
    const optedOut = renderHook(() => useQuoteEnrichedBooks({ enabled: false }), {
      wrapper: TestWrapper,
    });
    expect(optedOut.result.current.isPoolSettled).toBe(true);
  });

  it('is true on mount with a warm localStorage cache and exposes the cached books', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    writeWarmCache();

    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useQuoteEnrichedBooks(), { wrapper: TestWrapper });

    expect(result.current.isPoolSettled).toBe(true);
    expect(result.current.data?.[0]?.id).toBe(1400);
  });

  it('stays false with a cold cache while the fetch is pending, then settles via the timeout safety net', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(() => new Promise(() => {})),
          })),
        })),
      })),
    } as unknown as ReturnType<typeof supabaseClientModule.createClient>);
    window.localStorage.removeItem(CACHE_KEY);

    vi.useFakeTimers();
    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useQuoteEnrichedBooks(), { wrapper: TestWrapper });
    expect(result.current.isPoolSettled).toBe(false);

    act(() => {
      vi.advanceTimersByTime(QUOTE_POOL_SETTLE_TIMEOUT_MS - 1);
    });
    expect(result.current.isPoolSettled).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current.isPoolSettled).toBe(true);
  });

  it('settles with a cold cache once the fetch completes, including when the fetch fails', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Edge route offline'));
    vi.spyOn(supabaseClientModule, 'createClient').mockImplementation(() => {
      throw new Error('Supabase unavailable');
    });
    window.localStorage.removeItem(CACHE_KEY);

    const { TestWrapper } = createWrapper();
    const { result } = renderHook(() => useQuoteEnrichedBooks(), { wrapper: TestWrapper });

    await waitFor(() => expect(result.current.isPoolSettled).toBe(true));
    expect(result.current.data ?? []).toEqual([]);
  });

  it('forwards all optional query parameters in usePrefetchNextPage and sorts cached quote-enriched books deterministically', () => {
    const { queryClient, TestWrapper } = createWrapper();
    const prefetchSpy = vi.spyOn(queryClient, 'prefetchQuery');

    const { result } = renderHook(
      () =>
        usePrefetchNextPage(
          {
            ids: '1342,84',
            search: 'Austen',
            topic: 'fiction',
            languages: 'en',
            copyright: false,
            authorYearStart: 1800,
            authorYearEnd: 1900,
            sort: 'popular',
            mimeType: 'text/plain',
            includeRestrictedMetadata: true,
          },
          true
        ),
      { wrapper: TestWrapper }
    );

    act(() => {
      result.current();
    });

    expect(prefetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          'books',
          {
            ids: '84,1342',
            search: 'Austen',
            topic: 'fiction',
            languages: 'en',
            authorYearStart: 1800,
            authorYearEnd: 1900,
            sort: 'popular',
            mimeType: 'text/plain',
            includeRestrictedMetadata: true,
            page: 2,
          },
          'US',
        ],
      })
    );

    // Test writeCachedQuoteEnrichedBooks & readCachedQuoteEnrichedBooks deterministic sorting and edge cases
    writeCachedQuoteEnrichedBooks([]);
    window.localStorage.setItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY, '{invalid-json');
    expect(readCachedQuoteEnrichedBooks()).toBeUndefined();

    window.localStorage.setItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY, JSON.stringify({ books: [] }));
    expect(readCachedQuoteEnrichedBooks()).toBeUndefined();

    window.localStorage.setItem(
      QUOTE_ENRICHED_BOOKS_CACHE_KEY,
      JSON.stringify({ books: [{ invalid: true }] })
    );
    expect(readCachedQuoteEnrichedBooks()).toBeUndefined();

    const baseBook = {
      authors: [],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 100,
    };

    writeCachedQuoteEnrichedBooks([
      { ...baseBook, id: 99992, title: 'Low Popularity Book', download_count: 50 },
      { ...baseBook, id: 84, title: 'Frankenstein', download_count: 50000 },
      { ...baseBook, id: 99991, title: 'High Popularity Book', download_count: 500 },
      { ...baseBook, id: 1342, title: 'Pride and Prejudice', download_count: 60000 },
    ]);

    const cached = readCachedQuoteEnrichedBooks(10);
    expect(cached).toBeDefined();
    expect(cached?.books.map((b) => b.id)).toEqual([1342, 84, 99991, 99992]);
    expect(cached?.isFresh).toBe(true);

    // Excludes entries flagged with copyright: true from localStorage, Edge /api/books?pool=quotes, and Supabase quote maps
    window.localStorage.setItem(
      QUOTE_ENRICHED_BOOKS_CACHE_KEY,
      JSON.stringify({
        updatedAt: Date.now(),
        books: [
          { ...baseBook, id: 1342, title: 'Pride and Prejudice', copyright: false },
          { ...baseBook, id: 90123, title: 'Copyrighted Title', copyright: true },
        ],
      })
    );
    const filteredCached = readCachedQuoteEnrichedBooks(10);
    expect(filteredCached?.books.map((b) => b.id)).toEqual([1342]);
    clearCachedQuotePool();
    expect(window.localStorage.getItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY)).toBeNull();
  });

  it('excludes copyright === true entries from fetchQuoteEnrichedBooks and fetchFeaturedQuotesMap', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);

    const onLineGetter = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
    try {
      server.use(
        http.get('/api/books', ({ request }) => {
          const url = new URL(request.url, 'http://localhost:3000');
          if (url.searchParams.get('pool') === 'quotes') {
            return HttpResponse.json({
              count: 2,
              source: 'supabase',
              results: [
                {
                  id: 1342,
                  title: 'Pride and Prejudice',
                  copyright: false,
                  quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Open', quoteExcerpt: 'Allowed quote' }],
                },
                {
                  id: 90123,
                  title: 'Copyrighted Title',
                  copyright: true,
                  quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Locked', quoteExcerpt: 'Blocked quote' }],
                },
              ],
            });
          }
          return HttpResponse.json({ count: 0, results: [] });
        })
      );

      const poolBooks = await fetchQuoteEnrichedBooks(10);
      expect(poolBooks.map((b) => b.id)).toEqual([1342]);

      const inMock = vi.fn().mockResolvedValueOnce({
        data: [
          {
            id: 1342,
            copyright: false,
            quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Open', quoteExcerpt: 'Allowed quote' }],
          },
          {
            id: 90123,
            copyright: true,
            quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Locked', quoteExcerpt: 'Blocked quote' }],
          },
        ],
        error: null,
      });
      vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            in: inMock,
          })),
        })),
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

      vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('Edge unavailable'));
      window.localStorage.removeItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY);

      const featuredMap = await fetchFeaturedQuotesMap([1342, 90123]);
      expect(featuredMap[1342]).toHaveLength(1);
      expect(featuredMap[90123]).toBeUndefined();
    } finally {
      onLineGetter.mockRestore();
    }
  });

  it('does not retry HTTP 504 gateway timeouts even when QueryClient default retry is enabled, while retrying transient HTTP 503', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: 1,
          retryDelay: 0,
        },
      },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);

    let timeoutCalls = 0;
    server.use(
      http.get('/api/books', () => {
        timeoutCalls += 1;
        return HttpResponse.json(
          { error: 'Catalog query timed out. Try narrowing your filters or search terms.' },
          { status: 504 }
        );
      })
    );

    const { result: timeoutResult } = renderHook(
      () => useBooks({ search: 'timeout-check', page: 1 }),
      { wrapper }
    );
    await waitFor(() => expect(timeoutResult.current.isError).toBe(true));
    expect(timeoutCalls).toBe(1);

    let transientCalls = 0;
    server.use(
      http.get('/api/books', () => {
        transientCalls += 1;
        if (transientCalls === 1) {
          return HttpResponse.json({ error: 'Temporary database blip' }, { status: 503 });
        }
        return HttpResponse.json({ count: 0, next: null, previous: null, results: [] });
      })
    );

    const { result: recoveryResult } = renderHook(
      () => useBooks({ search: 'transient-503-recovery', page: 1 }),
      { wrapper }
    );
    await waitFor(() => expect(recoveryResult.current.isSuccess).toBe(true));
    expect(transientCalls).toBe(2);
  });

  it('evaluates shouldRetryCatalogQuery across non-retryable timeouts/status codes and QueryClient retry modes', () => {
    const timeoutErr = new CatalogRequestError('Request timed out', undefined, true);
    const gatewayTimeoutErr = new CatalogRequestError('Gateway timeout', 504);
    const badRequestErr = new CatalogRequestError('Invalid query', 400);
    const rateLimitErr = new CatalogRequestError('Rate limited', 429);
    const serverErr = new CatalogRequestError('Transient 503', 503);

    expect(shouldRetryCatalogQuery(0, serverErr, false)).toBe(false);
    expect(shouldRetryCatalogQuery(0, timeoutErr, 2)).toBe(false);
    expect(shouldRetryCatalogQuery(0, gatewayTimeoutErr, 2)).toBe(false);
    expect(shouldRetryCatalogQuery(0, badRequestErr, 2)).toBe(false);
    expect(shouldRetryCatalogQuery(0, rateLimitErr, 2)).toBe(false);

    expect(shouldRetryCatalogQuery(0, serverErr, 2)).toBe(true);
    expect(shouldRetryCatalogQuery(2, serverErr, 2)).toBe(false);
    expect(shouldRetryCatalogQuery(0, serverErr, true)).toBe(true);
    expect(shouldRetryCatalogQuery(0, serverErr, undefined)).toBe(true);
    expect(shouldRetryCatalogQuery(1, serverErr, undefined)).toBe(false);

    const fnRetry = vi.fn((_count: number, err: Error) => err.message.includes('stringified'));
    expect(shouldRetryCatalogQuery(0, 'stringified error', fnRetry)).toBe(true);
    expect(fnRetry).toHaveBeenCalledWith(0, expect.any(Error));
  });

  it('reuses >= 3 locally extracted passages read-only without writing server quotes back into extracted passages cache', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    const onLineGetter = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    try {
      clearCachedBookPassages();
      window.localStorage.removeItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY);

      writeCachedBookPassages(1342, [
        { chapterLabel: 'Ch I', openingLine: 'Open 1', quoteExcerpt: 'Quote 1' },
        { chapterLabel: 'Ch II', openingLine: 'Open 2', quoteExcerpt: 'Quote 2' },
        { chapterLabel: 'Ch III', openingLine: 'Open 3', quoteExcerpt: 'Quote 3' },
      ]);
      // < 3 extracted spreads should still trigger server resolution
      writeCachedBookPassages(84, [
        { chapterLabel: 'L I', openingLine: 'Open L1', quoteExcerpt: 'Quote L1' },
        { chapterLabel: 'L II', openingLine: 'Open L2', quoteExcerpt: 'Quote L2' },
      ]);

      const requestedIds: string[] = [];
      server.use(
        http.get('/api/books', ({ request }) => {
          const url = new URL(request.url, 'http://localhost:3000');
          requestedIds.push(url.searchParams.get('ids') || '');
          return HttpResponse.json({
            count: 1,
            source: 'supabase',
            results: [
              {
                id: 84,
                title: 'Frankenstein',
                quotes: [
                  { chapterLabel: 'DB 1', openingLine: 'DB Open 1', quoteExcerpt: 'DB Quote 1' },
                  { chapterLabel: 'DB 2', openingLine: 'DB Open 2', quoteExcerpt: 'DB Quote 2' },
                  { chapterLabel: 'DB 3', openingLine: 'DB Open 3', quoteExcerpt: 'DB Quote 3' },
                ],
              },
            ],
          });
        })
      );

      const resolved = await fetchFeaturedQuotesMap([1342, 84]);
      expect(requestedIds).toEqual(['84']);
      expect(resolved[1342]).toHaveLength(3);
      expect(resolved[84]).toHaveLength(3);
      // Confirm DB quotes were not written back into bookarium-extracted-passages-v1
      expect(readCachedBookPassages(84)).toHaveLength(2);
    } finally {
      onLineGetter.mockRestore();
      vi.restoreAllMocks();
    }
  });

  it('treats >= 2 quote-pool cached passages as satisfied while still forwarding include_quotes=true in fetchBooks and canonicalizeUseBooksParams', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    const onLineGetter = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    try {
      clearCachedBookPassages();
      window.localStorage.setItem(
        QUOTE_ENRICHED_BOOKS_CACHE_KEY,
        JSON.stringify({
          updatedAt: Date.now(),
          books: [
            {
              id: 1342,
              title: 'Pride and Prejudice',
              quotes: [
                { chapterLabel: 'Ch 1', openingLine: 'O1', quoteExcerpt: 'Q1' },
                { chapterLabel: 'Ch 2', openingLine: 'O2', quoteExcerpt: 'Q2' },
              ],
            },
          ],
        })
      );

      let apiCalls = 0;
      const requestedIncludeQuotes: string[] = [];
      server.use(
        http.get('/api/books', ({ request }) => {
          const url = new URL(request.url, 'http://localhost:3000');
          apiCalls += 1;
          requestedIncludeQuotes.push(url.searchParams.get('include_quotes') || '');
          return HttpResponse.json({
            count: 1,
            source: 'supabase',
            results: [{ id: 84, title: 'Frankenstein', quotes: [] }],
          });
        })
      );

      const satisfied = await fetchFeaturedQuotesMap([1342]);
      expect(satisfied[1342]).toHaveLength(2);
      expect(apiCalls).toBe(0);

      await fetchBooks({ ids: 84, includeRestrictedMetadata: true, includeQuotes: true });
      expect(requestedIncludeQuotes).toEqual(['true']);
      expect(canonicalizeUseBooksParams({ ids: 84, includeQuotes: true })).toEqual({
        ids: '84',
        includeQuotes: true,
      });
    } finally {
      window.localStorage.removeItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY);
      onLineGetter.mockRestore();
      vi.restoreAllMocks();
    }
  });

  it('forwards caller AbortSignal in fetchQuoteEnrichedBooks and skips 1500ms settle timer when pool is warm', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const configSpy = vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const controller = new AbortController();

    server.use(
      http.get('/api/books', () =>
        HttpResponse.json({
          count: 1,
          source: 'supabase',
          results: [
            {
              id: 1342,
              title: 'Pride and Prejudice',
              authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
              quotes: [
                { chapterLabel: 'Chapter 1', openingLine: 'It is a truth...', quoteExcerpt: 'Truth' },
              ],
            },
          ],
        })
      )
    );

    try {
      await fetchQuoteEnrichedBooks(undefined, controller.signal);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/books'),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );

      // Warm quote-enriched cache skips QUOTE_POOL_SETTLE_TIMEOUT_MS debounce delay
      writeCachedQuoteEnrichedBooks([
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 100,
          quotes: [
            { chapterLabel: 'Chapter 1', openingLine: 'It is a truth...', quoteExcerpt: 'Truth' },
          ],
        },
      ]);

      vi.useFakeTimers();
      const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
      const { TestWrapper } = createWrapper();
      const { result } = renderHook(() => useQuoteEnrichedBooks({ enabled: true }), {
        wrapper: TestWrapper,
      });

      expect(result.current.isLoading).toBe(false);
      const settleCalls = setTimeoutSpy.mock.calls.filter(
        ([, delay]) => delay === QUOTE_POOL_SETTLE_TIMEOUT_MS
      );
      expect(settleCalls).toHaveLength(0);
    } finally {
      configSpy.mockRestore();
      clearCachedQuotePool();
      vi.useRealTimers();
      vi.restoreAllMocks();
    }
  });

  it('keeps timeout timer alive through Supabase fallback when primary /api/books fails and skips fallback once aborted', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const configSpy = vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    let resolveFallback!: (val: { data: unknown[]; error: null }) => void;
    let notifyFallbackEntered!: () => void;
    const fallbackEntered = new Promise<void>((resolve) => {
      notifyFallbackEntered = resolve;
    });

    const fromSpy = vi.fn(() => ({
      select: vi.fn((cols: string) =>
        cols === 'id'
          ? {
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({ data: [{ id: 1400 }], error: null }),
              })),
            }
          : {
              in: vi.fn(() => ({
                eq: vi.fn(() => ({
                  neq: vi.fn(() => ({
                    order: vi.fn(() => ({
                      limit: vi.fn(() => {
                        notifyFallbackEntered();
                        return new Promise<{ data: unknown[]; error: null }>((resolve) => {
                          resolveFallback = resolve;
                        });
                      }),
                    })),
                  })),
                })),
              })),
            }
      ),
    }));
    const clientSpy = vi
      .spyOn(supabaseClientModule, 'createClient')
      .mockReturnValue({ from: fromSpy } as never);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Unavailable' }), { status: 503 })
    );

    try {
      clearCachedQuotePool();
      const pendingPromise = fetchQuoteEnrichedBooks(12);
      await fallbackEntered;

      const timerEntryIndex = setTimeoutSpy.mock.calls.findIndex(
        ([, delay]) => delay === QUOTE_FETCH_TIMEOUT_MS
      );
      expect(timerEntryIndex).toBeGreaterThanOrEqual(0);
      const quoteTimerId = setTimeoutSpy.mock.results[timerEntryIndex]?.value as ReturnType<
        typeof globalThis.setTimeout
      >;

      // Primary /api/books failed and Supabase fallback is active: specific timeout handle must still be live
      expect(clearTimeoutSpy).not.toHaveBeenCalledWith(quoteTimerId);

      resolveFallback({ data: [], error: null });
      await pendingPromise;
      expect(clearTimeoutSpy).toHaveBeenCalledWith(quoteTimerId);

      // Mid-flight external abort during primary fetch skips secondary Supabase fallback cleanly
      const midFlightController = new AbortController();
      fromSpy.mockClear();
      fetchSpy.mockImplementationOnce(async () => {
        midFlightController.abort();
        throw new DOMException('Aborted', 'AbortError');
      });
      await fetchQuoteEnrichedBooks(12, midFlightController.signal);
      expect(fromSpy).not.toHaveBeenCalled();
    } finally {
      configSpy.mockRestore();
      clientSpy.mockRestore();
      clearCachedQuotePool();
      vi.restoreAllMocks();
    }
  });

  it('canonicalizeUseBooksParams collapses divergent ids, default page, and redundant copyright params', () => {
    expect(
      canonicalizeUseBooksParams({ ids: 1342, includeRestrictedMetadata: true })
    ).toEqual({ ids: '1342', includeRestrictedMetadata: true });
    expect(
      canonicalizeUseBooksParams({
        ids: '1342',
        page: 1,
        copyright: false,
        includeRestrictedMetadata: true,
      })
    ).toEqual({ ids: '1342', includeRestrictedMetadata: true });
    expect(
      canonicalizeUseBooksParams({ ids: '1342, 84, 1342', sort: '' })
    ).toEqual({ ids: '84,1342' });
  });

  it('covers quote pool cache malformed/empty/quota guards and copyrighted row filtering', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const configSpy = vi.spyOn(supabaseClientModule, 'isSupabaseConfigured').mockReturnValue(true);
    const {
      readCachedQuoteEnrichedBooks,
      writeCachedQuoteEnrichedBooks,
      QUOTE_ENRICHED_BOOKS_CACHE_KEY,
    } = await import('./useBooks');

    try {
      clearCachedQuotePool();
      expect(readCachedQuoteEnrichedBooks(10)).toBeUndefined();
      window.localStorage.setItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY, 'not-json');
      expect(readCachedQuoteEnrichedBooks(10)).toBeUndefined();
      window.localStorage.setItem(QUOTE_ENRICHED_BOOKS_CACHE_KEY, JSON.stringify({ books: [] }));
      expect(readCachedQuoteEnrichedBooks(10)).toBeUndefined();

      // Empty write is a no-op; quota error swallowed cleanly
      writeCachedQuoteEnrichedBooks([]);
      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
        throw new Error('QuotaExceededError');
      });
      expect(() =>
        writeCachedQuoteEnrichedBooks([
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 100,
          },
        ])
      ).not.toThrow();
      setSpy.mockRestore();

      // Filters copyright === true rows in /api/books?pool=quotes
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                id: 999,
                title: 'Copyrighted',
                copyright: true,
                quotes: [{ chapterLabel: 'Ch', openingLine: 'O', quoteExcerpt: 'Q' }],
              },
              {
                id: 1342,
                title: 'Pride and Prejudice',
                copyright: false,
                quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Truth', quoteExcerpt: 'Enjoyment' }],
              },
            ],
          }),
          { status: 200 }
        )
      );
      const pool = await fetchQuoteEnrichedBooks(12);
      expect(pool.map((b) => b.id)).toEqual([1342]);
      fetchSpy.mockRestore();
    } finally {
      clearCachedQuotePool();
      configSpy.mockRestore();
    }
  });
});

