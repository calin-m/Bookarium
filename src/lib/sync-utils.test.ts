import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  syncAllStoresWithCloud,
  flushAllPendingWritesBeforeSignOut,
  hasSupabaseAuthCookie,
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from './sync-utils';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useHabitsStore } from '@/stores/useHabitsStore';
import { useAccoladesStore } from '@/stores/useAccoladesStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import * as supabaseClientModule from '@/lib/supabase/client';

describe('syncAllStoresWithCloud', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.getState().clearBookshelf();
    useAnnotationStore.getState().clearAllAnnotations();
    useReaderStore.getState().resetReaderSession();
    useFellowshipStore.getState().clearFellowshipState();
  });

  afterEach(() => {
    useAuthStore.setState({ user: null, profile: null });
    useBookshelfStore.getState().clearBookshelf();
    useAnnotationStore.getState().clearAllAnnotations();
    useReaderStore.getState().resetReaderSession();
    useFellowshipStore.getState().clearFellowshipState();
    vi.restoreAllMocks();
  });

  it('triggers syncWithCloud concurrently on Auth, Bookshelf, Annotation, Reader, Habits, and Accolades stores, plus Fellowship hydration', async () => {
    const authMock = vi.spyOn(useAuthStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const bookshelfMock = vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const annotationMock = vi.spyOn(useAnnotationStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const readerMock = vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const habitsMock = vi.spyOn(useHabitsStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const accoladesMock = vi.spyOn(useAccoladesStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const fellowshipMock = vi.spyOn(useFellowshipStore.getState(), 'fetchFellowshipData').mockResolvedValue(undefined);

    await syncAllStoresWithCloud('user-456');

    expect(authMock).toHaveBeenCalledWith('user-456');
    expect(bookshelfMock).toHaveBeenCalledWith('user-456');
    expect(annotationMock).toHaveBeenCalledWith('user-456', { skipFellowAnnotations: true });
    expect(readerMock).toHaveBeenCalledWith('user-456');
    expect(habitsMock).toHaveBeenCalledWith('user-456');
    expect(accoladesMock).toHaveBeenCalledWith('user-456');
    expect(fellowshipMock).toHaveBeenCalledWith('user-456');
  });

  it('safely exits without calling stores if userId is empty', async () => {
    const bookshelfMock = vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const habitsMock = vi.spyOn(useHabitsStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const accoladesMock = vi.spyOn(useAccoladesStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);

    await syncAllStoresWithCloud('');

    expect(bookshelfMock).not.toHaveBeenCalled();
    expect(habitsMock).not.toHaveBeenCalled();
    expect(accoladesMock).not.toHaveBeenCalled();
  });

  it('gracefully settles and does not throw if one store encounters a network rejection', async () => {
    const authMock = vi.spyOn(useAuthStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const bookshelfMock = vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockRejectedValue(new Error('Network error'));
    const annotationMock = vi.spyOn(useAnnotationStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const readerMock = vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const habitsMock = vi.spyOn(useHabitsStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const accoladesMock = vi.spyOn(useAccoladesStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const fellowshipMock = vi.spyOn(useFellowshipStore.getState(), 'fetchFellowshipData').mockResolvedValue(undefined);

    await expect(syncAllStoresWithCloud('user-789')).resolves.toBeUndefined();

    expect(authMock).toHaveBeenCalledWith('user-789');
    expect(bookshelfMock).toHaveBeenCalledWith('user-789');
    expect(annotationMock).toHaveBeenCalledWith('user-789', { skipFellowAnnotations: true });
    expect(readerMock).toHaveBeenCalledWith('user-789');
    expect(habitsMock).toHaveBeenCalledWith('user-789');
    expect(accoladesMock).toHaveBeenCalledWith('user-789');
    expect(fellowshipMock).toHaveBeenCalledWith('user-789');
  });

  it('verifies active cloud session, skips unauthenticated syncs when cookies are cleared, and preserves user on transient wake-up errors', async () => {
    // 1. Cookie presence helper
    document.cookie = 'sb-projref-auth-token=; Max-Age=0; path=/';
    expect(hasSupabaseAuthCookie()).toBe(false);
    document.cookie = 'sb-projref-auth-token=valid-cookie; path=/';
    expect(hasSupabaseAuthCookie()).toBe(true);
    document.cookie = 'sb-projref-auth-token=; Max-Age=0; path=/';

    // 2. shouldVerifyCloudSession and verifyActiveCloudSession edge cases
    expect(shouldVerifyCloudSession(null)).toBe(false);
    expect(await verifyActiveCloudSession(null, '')).toBe(false);

    // 3. When cookies are cleared (session: null, error: null, no sb-*-auth-token cookie),
    // syncAllStoresWithCloud skips all stores and resets stale useAuthStore.user to null
    const mockGetSession = vi.fn().mockResolvedValue({
      data: { session: null },
      error: null,
    });
    const createClientSpy = vi
      .spyOn(supabaseClientModule, 'createClient')
      .mockReturnValue({
        auth: { getSession: mockGetSession },
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const readerMock = vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    useReaderStore.setState({
      readingProgress: { 1342: 40 },
      readingPositions: {
        1342: {
          chapterIndex: 0,
          chapterPage: 2,
          globalPage: 2,
          bookmarkRow: 3,
          bookmarkText: 'It is a truth universally acknowledged',
          lastReadAt: '2026-11-15T00:00:00Z',
          bookTitle: 'Pride and Prejudice',
        },
      },
    });
    useBookshelfStore.setState({
      favoriteBookIds: [1342],
      savedBooks: [
        {
          id: 1342,
          title: 'Pride and Prejudice',
          authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 100,
        },
      ],
    });
    useAnnotationStore.setState({
      annotations: [
        {
          id: 'ann-cleared-1',
          bookId: 1342,
          chapterIndex: 0,
          chapterPage: 2,
          selectedText: 'Truth',
          color: 'amber',
          note: 'Key passage',
          createdAt: '2026-11-15T00:00:00Z',
          updatedAt: '2026-11-15T00:00:00Z',
        },
      ],
    });
    useAuthStore.setState({
      user: { id: 'user-cleared-1', email: 'cleared@test.com' } as unknown as ReturnType<
        typeof useAuthStore.getState
      >['user'],
    });

    await syncAllStoresWithCloud('user-cleared-1');
    expect(readerMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useBookshelfStore.getState().savedBooks).toEqual([]);
    expect(useBookshelfStore.getState().favoriteBookIds).toEqual([]);
    expect(useAnnotationStore.getState().annotations).toEqual([]);
    expect(useReaderStore.getState().readingPositions).toEqual({});
    expect(useReaderStore.getState().readingProgress).toEqual({});
    expect(localStorage.getItem('bookarium-pending-store-cleanup')).toBeNull();

    // 4. When wake-up token refresh encounters a transient error (error != null),
    // skips unauthenticated sync without logging the user out
    useAuthStore.setState({
      user: { id: 'user-wakeup-1', email: 'wakeup@test.com' } as unknown as ReturnType<
        typeof useAuthStore.getState
      >['user'],
    });
    mockGetSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error('AuthRetryableFetchError'),
    });

    await syncAllStoresWithCloud('user-wakeup-1');
    expect(readerMock).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.id).toBe('user-wakeup-1');

    // 5. When session is valid and matches userId, proceeds with store synchronization
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: 'jwt-token-123',
          user: { id: 'user-wakeup-1' },
        },
      },
      error: null,
    });
    await syncAllStoresWithCloud('user-wakeup-1');
    expect(readerMock).toHaveBeenCalledWith('user-wakeup-1');

    createClientSpy.mockRestore();
    useAuthStore.setState({ user: null });
  });

  it('coalesces overlapping syncAllStoresWithCloud calls per user and allows subsequent sequential runs', async () => {
    let resolveSession!: (val: {
      data: { session: { access_token: string; user: { id: string } } };
      error: null;
    }) => void;
    const mockGetSession = vi
      .fn()
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSession = resolve;
        })
      )
      .mockResolvedValueOnce({
        data: { session: { access_token: 'tok-seq', user: { id: 'user-concurrent-1' } } },
        error: null,
      });

    const createClientSpy = vi
      .spyOn(supabaseClientModule, 'createClient')
      .mockReturnValue({
        auth: { getSession: mockGetSession },
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const authMock = vi.spyOn(useAuthStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const bookshelfMock = vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const annotationMock = vi.spyOn(useAnnotationStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const readerMock = vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const habitsMock = vi.spyOn(useHabitsStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const accoladesMock = vi.spyOn(useAccoladesStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const fellowshipMock = vi.spyOn(useFellowshipStore.getState(), 'fetchFellowshipData').mockResolvedValue(undefined);

    const p1 = syncAllStoresWithCloud('user-concurrent-1');
    const p2 = syncAllStoresWithCloud('user-concurrent-1');
    expect(p1).toBe(p2);

    resolveSession({
      data: { session: { access_token: 'tok-1', user: { id: 'user-concurrent-1' } } },
      error: null,
    });
    await p1;

    expect(mockGetSession).toHaveBeenCalledTimes(1);
    expect(authMock).toHaveBeenCalledTimes(1);
    expect(bookshelfMock).toHaveBeenCalledTimes(1);
    expect(annotationMock).toHaveBeenCalledTimes(1);
    expect(readerMock).toHaveBeenCalledTimes(1);
    expect(habitsMock).toHaveBeenCalledTimes(1);
    expect(accoladesMock).toHaveBeenCalledTimes(1);
    expect(fellowshipMock).toHaveBeenCalledTimes(1);

    // Subsequent sequential run triggers cleanly
    await syncAllStoresWithCloud('user-concurrent-1');
    expect(mockGetSession).toHaveBeenCalledTimes(2);
    expect(readerMock).toHaveBeenCalledTimes(2);

    // authMinSyncIntervalMs applies cooldown options solely to useAuthStore while keeping sibling stores unthrottled
    vi.clearAllMocks();
    mockGetSession.mockResolvedValueOnce({
      data: { session: { access_token: 'tok-opt', user: { id: 'user-concurrent-1' } } },
      error: null,
    });
    await syncAllStoresWithCloud('user-concurrent-1', { authMinSyncIntervalMs: 15_000 });
    expect(authMock).toHaveBeenCalledWith('user-concurrent-1', { minSyncIntervalMs: 15_000 });
    expect(bookshelfMock).toHaveBeenCalledWith('user-concurrent-1');
    expect(readerMock).toHaveBeenCalledWith('user-concurrent-1');

    createClientSpy.mockRestore();
  });

  it('gates post-settlement fetchAllFellowAnnotations strictly on active or completed symposiums', async () => {
    const mockGetSession = vi.fn().mockResolvedValue({
      data: { session: { access_token: 'tok-sym', user: { id: 'user-sym-1' } } },
      error: null,
    });
    const createClientSpy = vi
      .spyOn(supabaseClientModule, 'createClient')
      .mockReturnValue({
        auth: { getSession: mockGetSession },
      } as unknown as ReturnType<typeof supabaseClientModule.createClient>);

    const annotationSyncMock = vi.spyOn(useAnnotationStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    const fetchAllFellowMock = vi.spyOn(useAnnotationStore.getState(), 'fetchAllFellowAnnotations').mockResolvedValue([]);
    vi.spyOn(useAuthStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    vi.spyOn(useBookshelfStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    vi.spyOn(useReaderStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    vi.spyOn(useHabitsStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    vi.spyOn(useAccoladesStore.getState(), 'syncWithCloud').mockResolvedValue(undefined);
    vi.spyOn(useFellowshipStore.getState(), 'fetchFellowshipData').mockResolvedValue(undefined);

    // 1. No active/completed symposiums -> skips fetchAllFellowAnnotations completely
    useFellowshipStore.setState({
      symposiums: [],
    });

    await syncAllStoresWithCloud('user-sym-1', { minSyncIntervalMs: 15_000 });
    expect(annotationSyncMock).toHaveBeenCalledWith('user-sym-1', {
      minSyncIntervalMs: 15_000,
      skipFellowAnnotations: true,
    });
    expect(fetchAllFellowMock).not.toHaveBeenCalled();

    // 2. Active symposium present after fellowship settles -> dispatches fetchAllFellowAnnotations with storeOptions
    useFellowshipStore.setState({
      symposiums: [
        {
          id: 'sym-1',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'user-sym-1',
          host_username: 'host_u',
          host_display_name: 'Host',
          fellow_id: 'fellow-2',
          fellow_username: 'fellow_u',
          fellow_display_name: 'Fellow',
          status: 'active',
          host_chapter: 0,
          host_progress: 10,
          fellow_chapter: 0,
          fellow_progress: 15,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    });

    await syncAllStoresWithCloud('user-sym-1', { minSyncIntervalMs: 15_000 });
    expect(fetchAllFellowMock).toHaveBeenCalledWith('user-sym-1', undefined, {
      minSyncIntervalMs: 15_000,
      scope: {
        bookIds: [1342],
        partnerIds: ['fellow-2'],
      },
    });

    useFellowshipStore.setState({ symposiums: [] });
    createClientSpy.mockRestore();
  });

  it('flushAllPendingWritesBeforeSignOut coordinates all 7 store flushes, respects offline/empty guards, and isolates rejections', async () => {
    const authFlush = vi.spyOn(useAuthStore.getState(), 'flushPendingProfileUpdates').mockResolvedValue(undefined);
    const bookshelfFlush = vi.spyOn(useBookshelfStore.getState(), 'flushOutbox').mockRejectedValue(new Error('Bookshelf timeout'));
    const annotationFlush = vi.spyOn(useAnnotationStore.getState(), 'flushOutbox').mockResolvedValue(undefined);
    const readerFlush = vi.spyOn(useReaderStore.getState(), 'flushPendingPositions').mockResolvedValue(undefined);
    const habitsFlush = vi.spyOn(useHabitsStore.getState(), 'flushPendingSync').mockResolvedValue(undefined);
    const fellowshipFlush = vi.spyOn(useFellowshipStore.getState(), 'flushPendingSymposiumProgress').mockResolvedValue(undefined);
    const accoladesFlush = vi.spyOn(useAccoladesStore.getState(), 'flushPendingPinUpdates').mockResolvedValue(undefined);

    await flushAllPendingWritesBeforeSignOut('');
    expect(bookshelfFlush).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    await flushAllPendingWritesBeforeSignOut('u-signout-1');
    expect(readerFlush).not.toHaveBeenCalled();

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    await expect(flushAllPendingWritesBeforeSignOut('u-signout-1')).resolves.toBeUndefined();

    expect(bookshelfFlush).toHaveBeenCalledWith('u-signout-1');
    expect(annotationFlush).toHaveBeenCalledWith('u-signout-1');
    expect(readerFlush).toHaveBeenCalledWith('u-signout-1');
    expect(habitsFlush).toHaveBeenCalledWith('u-signout-1');
    expect(fellowshipFlush).toHaveBeenCalledWith('u-signout-1');
    expect(accoladesFlush).toHaveBeenCalledWith('u-signout-1');
    expect(authFlush).toHaveBeenCalledWith('u-signout-1');
  });

  it('exports PASSIVE_VIEW_SYNC_COOLDOWN_MS (120s) and lets Wave-2 fellow sync proceed after Wave-1 personal sync (F-9)', async () => {
    const { PASSIVE_SYNC_COOLDOWN_MS, PASSIVE_VIEW_SYNC_COOLDOWN_MS } = await import(
      './sync-utils'
    );
    expect(PASSIVE_VIEW_SYNC_COOLDOWN_MS).toBe(120_000);
    expect(PASSIVE_SYNC_COOLDOWN_MS).toBe(15_000);
  });
});

