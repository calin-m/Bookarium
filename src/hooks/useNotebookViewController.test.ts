import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useNotebookViewController } from './useNotebookViewController';
import { useAnnotationStore } from '@/stores/useAnnotationStore';

const pushMock = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('@/hooks/useOfflineBooks', () => ({
  useOfflineBooks: () => ({
    offlineBooks: [],
    isBookOffline: () => true,
  }),
}));

describe('useNotebookViewController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAnnotationStore.setState({
      annotations: [
        {
          id: 'ann-1',
          bookId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'It is a truth universally acknowledged.',
          color: 'yellow',
          note: 'Opening line',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      fellowAnnotations: [],
      marginaliaSourceFilter: 'all',
    });
  });

  it('filters highlights, resets page on filter change, switches sort mode, and jumps to reader', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useNotebookViewController(), { wrapper });

    expect(result.current.filteredAnnotations).toHaveLength(1);
    expect(result.current.uniqueBookCount).toBe(1);

    act(() => {
      result.current.handlePageChange(3);
    });
    expect(result.current.safeCurrentPage).toBe(1);

    act(() => {
      result.current.setSearchQuery('nonexistent');
    });
    expect(result.current.filteredAnnotations).toHaveLength(0);
    expect(result.current.activeFilterCount).toBe(1);

    act(() => {
      result.current.setSearchQuery('');
      result.current.setGroupMode('chronological');
    });
    act(() => {
      result.current.handleNotebookBaseSortChange('author');
    });
    expect(result.current.currentNotebookBaseSort).toBe('author');

    act(() => {
      result.current.handleJumpToReader(result.current.annotations[0]);
    });
    expect(pushMock).toHaveBeenCalledWith(
      '/read/1342?chapter=0&page=1&annotationId=ann-1'
    );
  });
});
