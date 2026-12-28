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

  it('handles source/color filtering, CRUD actions, reflection deletion, clear all, and pagination scroll fallback', async () => {
    const updateNoteSpy = vi.spyOn(useAnnotationStore.getState(), 'updateAnnotationNote').mockResolvedValue(true);
    const updateColorSpy = vi.spyOn(useAnnotationStore.getState(), 'updateAnnotationColor').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(useAnnotationStore.getState(), 'deleteAnnotation').mockResolvedValue(true);
    const clearAllSpy = vi.spyOn(useAnnotationStore.getState(), 'clearAllAnnotations').mockImplementation(() => {});

    useAnnotationStore.setState({
      annotations: [
        {
          id: 'ann-mine',
          bookId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Truth universally acknowledged.',
          color: 'yellow',
          note: 'My note',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'ann-blue',
          bookId: 84,
          bookTitle: 'Frankenstein',
          bookAuthor: 'Mary Shelley',
          chapterIndex: 0,
          chapterPage: 2,
          selectedText: 'It was on a dreary night.',
          color: 'sky',
          note: 'Sky note',
          createdAt: '2026-01-02T00:00:00Z',
          updatedAt: '2026-01-02T00:00:00Z',
        },
      ],
      fellowAnnotations: [
        {
          id: 'fa-1',
          bookId: 1342,
          bookTitle: 'Pride and Prejudice',
          bookAuthor: 'Jane Austen',
          chapterIndex: 0,
          chapterPage: 1,
          selectedText: 'Fellow quote',
          color: 'mint',
          note: 'Shared note',
          createdAt: '2026-01-03T00:00:00Z',
          updatedAt: '2026-01-03T00:00:00Z',
          isFellow: true,
          fellowUsername: 'peer',
          fellowDisplayName: 'Peer',
        },
      ],
      marginaliaSourceFilter: 'all',
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useNotebookViewController(), { wrapper });

    expect(result.current.drawerMarginaliaOptions).toEqual([
      { id: 'all', label: 'All Highlights', count: 3 },
      { id: 'mine', label: 'My Highlights', count: 2 },
      { id: 'fellows', label: "Fellows' Highlights", count: 1 },
    ]);

    act(() => {
      result.current.setMarginaliaSourceFilter('mine');
      result.current.setSelectedColor('sky');
    });
    expect(result.current.filteredAnnotations.map((a) => a.id)).toEqual(['ann-blue']);
    expect(result.current.activeFilterCount).toBe(2);

    act(() => {
      result.current.setMarginaliaSourceFilter('fellows');
      result.current.setSelectedColor('all');
    });
    expect(result.current.filteredAnnotations.some((a) => a.id === 'fa-1')).toBe(true);

    // Save note with changed color triggers both updateColor and updateNote
    await act(async () => {
      result.current.setEditingAnnotationId('ann-mine');
      await result.current.handleSaveNote('ann-mine', 'Edited', 'rose', 'yellow');
    });
    expect(updateColorSpy).toHaveBeenCalledWith('ann-mine', 'rose', undefined);
    expect(updateNoteSpy).toHaveBeenCalledWith('ann-mine', 'Edited', undefined);
    expect(result.current.editingAnnotationId).toBeNull();

    // Save note with unchanged color skips updateColor
    updateColorSpy.mockClear();
    await act(async () => {
      await result.current.handleSaveNote('ann-mine', 'Edited 2', 'yellow', 'yellow');
    });
    expect(updateColorSpy).not.toHaveBeenCalled();
    expect(updateNoteSpy).toHaveBeenCalledWith('ann-mine', 'Edited 2', undefined);

    // Direct color update & delete
    await act(async () => {
      await result.current.handleUpdateColor('ann-mine', 'mint');
      await result.current.handleDelete('ann-blue');
    });
    expect(updateColorSpy).toHaveBeenCalledWith('ann-mine', 'mint', undefined);
    expect(deleteSpy).toHaveBeenCalledWith('ann-blue', undefined);

    // Confirm delete reflection clears note and exits edit mode
    await act(async () => {
      result.current.setEditingAnnotationId('ann-mine');
      result.current.setReflectionToDelete(result.current.annotations[0]);
    });
    await act(async () => {
      await result.current.handleConfirmDeleteReflection();
    });
    expect(updateNoteSpy).toHaveBeenCalledWith('ann-mine', '', undefined);
    expect(result.current.editingAnnotationId).toBeNull();
    expect(result.current.reflectionToDelete).toBeNull();

    // Clear all closes confirm modal
    act(() => {
      result.current.setIsConfirmClearOpen(true);
    });
    act(() => {
      result.current.handleConfirmClearAll();
    });
    expect(clearAllSpy).toHaveBeenCalledTimes(1);
    expect(result.current.isConfirmClearOpen).toBe(false);

    // Pagination scroll fallback hits literary-notebook-section when anchor missing
    const sectionEl = document.createElement('div');
    sectionEl.id = 'literary-notebook-section';
    const scrollIntoView = vi.fn();
    sectionEl.scrollIntoView = scrollIntoView;
    document.body.appendChild(sectionEl);
    try {
      act(() => {
        result.current.handlePageChange(1);
      });
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    } finally {
      sectionEl.remove();
    }
  });

  it('Batch B (F-08.3): exposes isFellowMarginaliaTruncated from useAnnotationStore', () => {
    useAnnotationStore.setState({ isFellowMarginaliaTruncated: true });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(QueryClientProvider, { client: queryClient }, children);
    const { result } = renderHook(() => useNotebookViewController(), { wrapper });
    expect(result.current.isFellowMarginaliaTruncated).toBe(true);
    useAnnotationStore.setState({ isFellowMarginaliaTruncated: false });
  });
});
