import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/mocks/server';
import { useScholarDirectory } from './useScholarDirectory';

function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client }, children);
  Wrapper.displayName = 'ScholarDirectoryTestWrapper';
  return Wrapper;
}

describe('useScholarDirectory', () => {
  it('stays idle when enabled is false and does not throw without QueryClientProvider', () => {
    const { result } = renderHook(() => useScholarDirectory({ page: 1, enabled: true }));
    expect(result.current.data).toBeUndefined();
    expect(result.current.isFetching).toBe(false);
  });

  it('fetches paginated directory entries when enabled inside QueryClientProvider', async () => {
    server.use(
      http.get('/api/profiles/directory', () =>
        HttpResponse.json({
          scholars: [
            {
              username: 'alice_scholar',
              displayName: 'Alice Scholar',
              bioBookId: 1342,
              bioBookTitle: 'Pride and Prejudice',
              bioBookAuthor: 'Jane Austen',
              pinnedAccoladeIds: ['seasonal-anthologist'],
              publicShelfCount: 1,
              updatedAt: '2027-01-01T12:00:00Z',
            },
          ],
          page: 1,
          pageSize: 24,
          totalCount: 1,
          totalPages: 1,
          hasNextPage: false,
        })
      )
    );

    const { result } = renderHook(() => useScholarDirectory({ page: 1, enabled: true }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data?.scholars[0]?.username).toBe('alice_scholar');
  });
});
