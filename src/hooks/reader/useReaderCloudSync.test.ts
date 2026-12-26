import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';

const readerSyncMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const fellowshipState = vi.hoisted(() => ({
  symposiums: [] as SymposiumSessionRow[],
}));

vi.mock('@/stores/useReaderStore', () => ({
  useReaderStore: {
    getState: () => ({
      syncWithCloud: readerSyncMock,
    }),
  },
}));

vi.mock('@/stores/useFellowshipStore', async () => {
  const actual = await vi.importActual<typeof import('@/stores/useFellowshipStore')>(
    '@/stores/useFellowshipStore'
  );
  return {
    ...actual,
    useFellowshipStore: {
      getState: () => fellowshipState,
    },
  };
});

import { useReaderCloudSync } from './useReaderCloudSync';

const makeSymposium = (bookId = 2701): SymposiumSessionRow => ({
  id: 'symp-1',
  book_id: bookId,
  book_title: 'Moby-Dick',
  host_id: 'host-1',
  fellow_id: 'user-1',
  host_username: 'ishmael',
  host_display_name: 'Ishmael',
  fellow_username: 'queequeg',
  fellow_display_name: 'Queequeg',
  status: 'active',
  host_chapter: 1,
  host_progress: 10,
  fellow_chapter: 0,
  fellow_progress: 0,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('useReaderCloudSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fellowshipState.symposiums = [];
  });

  it('syncs annotations, reader position, fellowship state, and readable fellow marginalia when authenticated and online', async () => {
    const symp = makeSymposium(2701);
    fellowshipState.symposiums = [symp];

    const syncWithCloud = vi.fn().mockResolvedValue(undefined);
    const fetchFellowshipData = vi.fn().mockResolvedValue(undefined);
    const fetchFellowAnnotationsForBook = vi.fn().mockResolvedValue(undefined);
    const enrichFellowAnnotations = vi.fn();

    renderHook(() =>
      useReaderCloudSync({
        userId: 'user-1',
        isOffline: false,
        numericId: 2701,
        isAnnotationsOpen: false,
        fellowAnnotationsCount: 1,
        symposiums: [symp],
        circles: [] as ReaderCircleRow[],
        syncWithCloud,
        fetchFellowshipData,
        fetchFellowAnnotationsForBook,
        enrichFellowAnnotations,
      })
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(syncWithCloud).toHaveBeenCalledWith('user-1', {
      minSyncIntervalMs: 120_000,
      skipFellowAnnotations: true,
    });
    expect(readerSyncMock).toHaveBeenCalledWith('user-1', { minSyncIntervalMs: 120_000 });
    expect(fetchFellowshipData).toHaveBeenCalledWith('user-1', { minSyncIntervalMs: 120_000 });
    expect(fetchFellowAnnotationsForBook).toHaveBeenCalledWith(2701, 'user-1', undefined, {
      minSyncIntervalMs: 120_000,
    });
    expect(enrichFellowAnnotations).toHaveBeenCalled();
  });

  it('skips cloud sync when offline or guest, and refreshes marginalia when opening the annotations drawer', async () => {
    const symp = makeSymposium(2701);
    fellowshipState.symposiums = [symp];

    const syncWithCloud = vi.fn().mockResolvedValue(undefined);
    const fetchFellowshipData = vi.fn().mockResolvedValue(undefined);
    const fetchFellowAnnotationsForBook = vi.fn().mockResolvedValue(undefined);
    const enrichFellowAnnotations = vi.fn();

    const { rerender } = renderHook(
      ({ isOffline, isAnnotationsOpen }) =>
        useReaderCloudSync({
          userId: 'user-1',
          isOffline,
          numericId: 2701,
          isAnnotationsOpen,
          fellowAnnotationsCount: 0,
          symposiums: [symp],
          circles: [],
          syncWithCloud,
          fetchFellowshipData,
          fetchFellowAnnotationsForBook,
          enrichFellowAnnotations,
        }),
      { initialProps: { isOffline: true, isAnnotationsOpen: false } }
    );

    expect(syncWithCloud).not.toHaveBeenCalled();
    expect(readerSyncMock).not.toHaveBeenCalled();

    rerender({ isOffline: false, isAnnotationsOpen: false });
    await act(async () => {
      await Promise.resolve();
    });
    expect(syncWithCloud).toHaveBeenCalledTimes(1);

    rerender({ isOffline: false, isAnnotationsOpen: true });
    await act(async () => {
      await Promise.resolve();
    });
    expect(syncWithCloud).toHaveBeenCalledTimes(2);
    expect(fetchFellowAnnotationsForBook).toHaveBeenCalledTimes(2);
  });
});
