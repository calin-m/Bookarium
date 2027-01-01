import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/mocks/server';
import { ScholarDirectorySubTab } from './ScholarDirectorySubTab';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('ScholarDirectorySubTab', () => {
  it('stays collapsed by default with zero network calls and expands to show non-bio opted-in scholars', async () => {
    const onInviteScholar = vi.fn();
    let requestCount = 0;

    server.use(
      http.get('/api/profiles/directory', ({ request }) => {
        requestCount += 1;
        const page = Number(new URL(request.url, 'http://localhost:3000').searchParams.get('page') || 1);
        return HttpResponse.json({
          scholars: [
            {
              username: 'alice_scholar',
              displayName: 'Alice Scholar',
              bioBookId: 1342,
              bioBookTitle: 'Pride and Prejudice',
              bioBookAuthor: 'Jane Austen',
              pinnedAccoladeIds: ['seasonal-anthologist'],
              publicShelfCount: 2,
              updatedAt: '2027-01-01T12:00:00Z',
            },
            {
              username: 'bob_reader',
              displayName: 'Bob Reader',
              bioBookId: null,
              bioBookTitle: null,
              bioBookAuthor: null,
              pinnedAccoladeIds: [],
              publicShelfCount: 0,
              updatedAt: '2027-01-01T11:00:00Z',
            },
          ],
          page,
          pageSize: 24,
          totalCount: 30,
          totalPages: 2,
          hasNextPage: page < 2,
        });
      })
    );

    renderWithQuery(
      <ScholarDirectorySubTab
        currentUsername="jane_austen"
        connectedUsernames={['bob_reader']}
        pendingUsernames={[]}
        isOffline={false}
        onInviteScholar={onInviteScholar}
      />
    );

    expect(requestCount).toBe(0);
    expect(screen.queryByTestId('directory-scholar-card-alice_scholar')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Browse Scholar Directory/i }));

    await waitFor(() => {
      expect(screen.getByTestId('directory-scholar-card-alice_scholar')).toBeInTheDocument();
    });
    expect(requestCount).toBe(1);
    expect(screen.getByText('Pride and Prejudice', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Seasonal Anthologist')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In Circle' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /^Invite$/i }));
    await waitFor(() => {
      expect(onInviteScholar).toHaveBeenCalledWith('alice_scholar');
    });

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => {
      expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    });
  });

  it('shows offline message instead of fetching when offline', () => {
    renderWithQuery(
      <ScholarDirectorySubTab
        currentUsername="jane_austen"
        connectedUsernames={[]}
        pendingUsernames={[]}
        isOffline={true}
        onInviteScholar={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Browse Scholar Directory/i }));
    expect(
      screen.getByText(/Browsing the Public Scholar Directory requires an internet connection\./i)
    ).toBeInTheDocument();
  });
});
