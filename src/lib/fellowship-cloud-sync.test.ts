import { describe, it, expect, vi } from 'vitest';
import {
  isPlaceholderUsername,
  formatFellowScholarLabel,
  healProfileIdentity,
  hydrateReaderCircleRow,
  hydrateSymposiumSessionRow,
  fetchScholarProfilesMap,
  clearFellowProfileCache,
  resolveSelfScholarIdentity,
  executeFlushPendingSymposiumProgress,
  executeFetchFellowshipData,
  resetFellowshipSyncState,
  type FellowshipSyncSlice,
} from './fellowship-cloud-sync';
import { useAuthStore } from '@/stores/useAuthStore';
import type { createClient } from '@/lib/supabase/client';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/types/database.types';

describe('fellowship-cloud-sync', () => {
  it('evaluates placeholder usernames and formats fellow scholar labels', () => {
    expect(isPlaceholderUsername('')).toBe(true);
    expect(isPlaceholderUsername('scholar')).toBe(true);
    expect(isPlaceholderUsername('fellow_scholar')).toBe(true);
    expect(isPlaceholderUsername('jane_austen')).toBe(false);

    expect(formatFellowScholarLabel('Jane Austen', 'jane_austen')).toBe(
      'Jane Austen (@jane_austen)'
    );
    expect(formatFellowScholarLabel(null, 'jane_austen')).toBe('@jane_austen');
    expect(formatFellowScholarLabel('Jane Austen', 'scholar')).toBe('Jane Austen');
    expect(formatFellowScholarLabel('Scholar', 'scholar')).toBe('Fellow Scholar');
    expect(formatFellowScholarLabel('Fellow_Scholar', 'scholar')).toBe('Fellow Scholar');
    expect(formatFellowScholarLabel(null, 'scholar')).toBe('Fellow Scholar');
  });

  it('prefers authoritative live profile handles and falls back cleanly when offline or placeholder', () => {
    const map = new Map([
      ['u1', { username: 'healed_user', display_name: 'Healed Display' }],
      ['u2', { username: 'scholar', display_name: '' }],
    ]);
    expect(healProfileIdentity(map, 'u1', 'scholar', 'Old Name')).toEqual([
      'healed_user',
      'Healed Display',
    ]);
    expect(healProfileIdentity(map, 'u1', 'renamed_old_handle', 'Old Name')).toEqual([
      'healed_user',
      'Healed Display',
    ]);
    expect(healProfileIdentity(map, 'u2', 'cached_handle', 'Cached Name')).toEqual([
      'cached_handle',
      'Cached Name',
    ]);
    expect(healProfileIdentity(map, 'missing', 'scholar', 'Old Name')).toEqual([
      'scholar',
      'Old Name',
    ]);
    expect(healProfileIdentity(map, 'missing', '', '')).toEqual(['scholar', 'Scholar']);
  });

  it('hydrates lean normalized reader_circles and symposium_sessions rows from profiles and offline fallbacks', () => {
    const liveProfiles = new Map([
      ['u-host', { username: 'jane_new', display_name: 'Jane Austen' }],
      ['u-fellow', { username: 'mary_shelley', display_name: 'Mary Shelley' }],
    ]);
    const offlineFallback = new Map([
      ['u-offline', { username: 'cached_fellow', display_name: 'Cached Scholar' }],
    ]);

    const hydratedCircle = hydrateReaderCircleRow(
      {
        id: 'c-1',
        requester_id: 'u-host',
        recipient_id: 'u-fellow',
        status: 'accepted',
        created_at: '2026-11-28T00:00:00Z',
        updated_at: '2026-11-28T00:00:00Z',
      },
      liveProfiles,
      offlineFallback
    );
    expect(hydratedCircle).toEqual(
      expect.objectContaining({
        requester_username: 'jane_new',
        requester_display_name: 'Jane Austen',
        recipient_username: 'mary_shelley',
        recipient_display_name: 'Mary Shelley',
      })
    );

    const hydratedOfflineSym = hydrateSymposiumSessionRow(
      {
        id: 's-1',
        book_id: 84,
        book_title: 'Frankenstein',
        host_id: 'u-host',
        fellow_id: 'u-offline',
        status: 'active',
        host_chapter: 1,
        host_progress: 20,
        fellow_chapter: 2,
        fellow_progress: 35,
        created_at: '2026-11-28T00:00:00Z',
        updated_at: '2026-11-28T00:00:00Z',
      },
      liveProfiles,
      offlineFallback
    );
    expect(hydratedOfflineSym).toEqual(
      expect.objectContaining({
        host_username: 'jane_new',
        host_display_name: 'Jane Austen',
        fellow_username: 'cached_fellow',
        fellow_display_name: 'Cached Scholar',
      })
    );
  });

  it('fetches scholar profile maps via get_fellow_profiles RPC and resolves self scholar identity from Supabase', async () => {
    const rpcMock = vi.fn().mockResolvedValueOnce({
      data: [{ id: 'u-rpc', username: 'bronte', display_name: null, is_public: true }],
      error: null,
    });
    const rpcSupabase = { rpc: rpcMock } as any;
    const rpcMap = await fetchScholarProfilesMap(rpcSupabase, ['u-rpc']);
    expect(rpcMock).toHaveBeenCalledWith('get_fellow_profiles', { target_user_ids: ['u-rpc'] });
    expect(rpcMap.get('u-rpc')).toEqual({
      username: 'bronte',
      display_name: null,
      is_public: true,
    });

    const mockSupabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          in: vi.fn().mockResolvedValue({
            data: [
              { id: 'u1', username: 'melville', display_name: 'Herman Melville', is_public: false },
            ],
          }),
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { username: 'self_handle', display_name: 'Self Scholar' },
            }),
          })),
        })),
      })),
    } as unknown as ReturnType<typeof createClient>;

    const profileMap = await fetchScholarProfilesMap(mockSupabase, ['u1']);
    expect(profileMap.get('u1')).toEqual({
      username: 'melville',
      display_name: 'Herman Melville',
      is_public: false,
    });

    const selfIdentity = await resolveSelfScholarIdentity(
      { id: 'self-1', user_metadata: {} } as unknown as User,
      { username: 'scholar', display_name: null } as unknown as Profile,
      mockSupabase
    );
    expect(selfIdentity).toEqual({
      myUsername: 'self_handle',
      myDisplayName: 'Self Scholar',
    });

    const hydratedCircle = hydrateReaderCircleRow(
      {
        id: 'rc-pub',
        requester_id: 'u-rpc',
        recipient_id: 'u1',
        status: 'accepted',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      new Map([
        ...rpcMap.entries(),
        ...profileMap.entries(),
      ])
    );
    expect(hydratedCircle.requester_is_public).toBe(true);
    expect(hydratedCircle.recipient_is_public).toBe(false);
  });

  it('hasReadableSymposiums mirrors active/completed RLS visibility across users and optional bookId', async () => {
    const { hasReadableSymposiums } = await import('./fellowship-cloud-sync');
    const sessions = [
      { book_id: 1342, host_id: 'u1', fellow_id: 'u2', status: 'pending' as const },
      { book_id: 11, host_id: 'u3', fellow_id: 'u4', status: 'active' as const },
    ];
    expect(hasReadableSymposiums(sessions, 'u1')).toBe(false);
    expect(hasReadableSymposiums(sessions, '')).toBe(false);

    const activeSessions = [
      ...sessions,
      { book_id: 1342, host_id: 'u2', fellow_id: 'u1', status: 'active' as const },
      { book_id: 2701, host_id: 'u1', fellow_id: 'u2', status: 'completed' as const },
    ];
    expect(hasReadableSymposiums(activeSessions, 'u1')).toBe(true);
    expect(hasReadableSymposiums(activeSessions, 'u1', 1342)).toBe(true);
    expect(hasReadableSymposiums(activeSessions, 'u1', 2701)).toBe(true);
    expect(hasReadableSymposiums(activeSessions, 'u1', 9999)).toBe(false);
  });

  it('skips symposium progress DB updates and retains pendingSymposiumProgress when verifyActiveCloudSession fails', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const updateSpy = vi.fn();
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'other-token',
              user: { id: 'different-user-id' },
            },
          },
          error: null,
        }),
      },
      from: vi.fn().mockReturnValue({ update: updateSpy }),
    } as never);

    let symState: FellowshipSyncSlice = {
      circles: [],
      symposiums: [],
      isLoading: false,
      error: null,
      flushPendingSymposiumProgress: async () => {},
      pendingSymposiumProgress: {
        'sym-pending-flush': {
          chapterIndex: 3,
          progressPct: 45,
          status: 'active',
          isHost: true,
          updatedAt: '2026-12-01T10:00:00Z',
        },
      },
    };

    try {
      await executeFlushPendingSymposiumProgress(
        'u-expected-owner',
        () => symState,
        (partial) => {
          const patch = typeof partial === 'function' ? partial(symState) : partial;
          symState = { ...symState, ...patch };
        }
      );

      expect(updateSpy).not.toHaveBeenCalled();
      expect(symState.pendingSymposiumProgress['sym-pending-flush']).toBeDefined();
    } finally {
      clientSpy.mockRestore();
    }
  });

  it('aborts DB writes and catch-block state mutations if active user changes mid-flight during executeFlushPendingSymposiumProgress', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const supabaseClientModule = await import('@/lib/supabase/client');
    const updateSpy = vi.fn().mockRejectedValue(new Error('Should not execute'));
    const previousUser = useAuthStore.getState().user;

    useAuthStore.setState({ user: { id: 'u-original' } as User });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      auth: {
        getSession: vi.fn().mockImplementation(async () => {
          // Simulate sign-out / account switch while getSession awaits
          useAuthStore.setState({ user: { id: 'u-switched' } as User });
          return {
            data: {
              session: {
                access_token: 'tok-orig',
                user: { id: 'u-original' },
              },
            },
            error: null,
          };
        }),
      },
      from: vi.fn().mockReturnValue({ update: updateSpy }),
    } as never);

    let setCalls = 0;
    let symState: FellowshipSyncSlice = {
      circles: [],
      symposiums: [],
      isLoading: false,
      error: null,
      flushPendingSymposiumProgress: async () => {},
      pendingSymposiumProgress: {
        'sym-inflight': {
          chapterIndex: 2,
          progressPct: 30,
          status: 'active',
          isHost: true,
          updatedAt: '2026-12-02T10:00:00Z',
        },
      },
    };

    try {
      await executeFlushPendingSymposiumProgress(
        'u-original',
        () => symState,
        (partial) => {
          setCalls++;
          const patch = typeof partial === 'function' ? partial(symState) : partial;
          symState = { ...symState, ...patch };
        }
      );
      expect(updateSpy).not.toHaveBeenCalled();
      expect(setCalls).toBe(0);
    } finally {
      useAuthStore.setState({ user: previousUser });
      clientSpy.mockRestore();
    }
  });

  it('caches resolved non-placeholder fellow profiles for 15m and supports bypassCache', async () => {
    clearFellowProfileCache();
    const rpcSpy = vi.fn().mockResolvedValue({
      data: [
        { id: 'u-fellow-a', username: 'jane_austen', display_name: 'Jane Austen', is_public: true },
        { id: 'u-fellow-ph', username: 'scholar', display_name: 'Scholar', is_public: false },
      ],
      error: null,
    });
    const fakeClient = { rpc: rpcSpy } as unknown as ReturnType<typeof createClient>;

    const first = await fetchScholarProfilesMap(fakeClient, ['u-fellow-a', 'u-fellow-ph']);
    expect(rpcSpy).toHaveBeenCalledTimes(1);
    expect(rpcSpy).toHaveBeenCalledWith('get_fellow_profiles', {
      target_user_ids: ['u-fellow-a', 'u-fellow-ph'],
    });
    expect(first.get('u-fellow-a')?.username).toBe('jane_austen');

    // Warm non-placeholder u-fellow-a is served from cache; placeholder u-fellow-ph re-queries
    const second = await fetchScholarProfilesMap(fakeClient, ['u-fellow-a', 'u-fellow-ph']);
    expect(rpcSpy).toHaveBeenCalledTimes(2);
    expect(rpcSpy).toHaveBeenLastCalledWith('get_fellow_profiles', {
      target_user_ids: ['u-fellow-ph'],
    });
    expect(second.get('u-fellow-a')?.username).toBe('jane_austen');

    // All warm -> 0 RPC calls
    await fetchScholarProfilesMap(fakeClient, ['u-fellow-a']);
    expect(rpcSpy).toHaveBeenCalledTimes(2);

    // bypassCache forces fresh RPC fetch
    await fetchScholarProfilesMap(fakeClient, ['u-fellow-a'], { bypassCache: true });
    expect(rpcSpy).toHaveBeenCalledTimes(3);
    clearFellowProfileCache();
  });

  it('Batch B (F-08.3): chunks get_fellow_profiles RPC calls at 200 UUIDs per batch and paginates reader_circles/symposium_sessions', async () => {
    clearFellowProfileCache();
    const ids = Array.from({ length: 450 }, (_, i) => `fellow-${i + 1}`);
    const rpcSpy = vi.fn().mockImplementation((_fn: string, args: { target_user_ids: string[] }) =>
      Promise.resolve({
        data: args.target_user_ids.map((id) => ({
          id,
          username: `user_${id}`,
          display_name: id,
          is_public: true,
        })),
        error: null,
      })
    );
    const fakeClient = { rpc: rpcSpy } as unknown as ReturnType<typeof createClient>;

    const result = await fetchScholarProfilesMap(fakeClient, ids);
    expect(rpcSpy).toHaveBeenCalledTimes(3);
    expect(rpcSpy.mock.calls[0][1].target_user_ids).toHaveLength(200);
    expect(rpcSpy.mock.calls[1][1].target_user_ids).toHaveLength(200);
    expect(rpcSpy.mock.calls[2][1].target_user_ids).toHaveLength(50);
    expect(result.size).toBe(450);

    // Paginate reader_circles and symposium_sessions past 1,000 rows with id ASC tie-breaker
    const supabaseClientModule = await import('@/lib/supabase/client');
    const authModule = await import('@/stores/useAuthStore');
    const sessionSpy = vi.spyOn(authModule, 'hasVerifiedCloudSyncSession').mockResolvedValue(true);
    const secondaryOrders: string[] = [];
    const circleRows = Array.from({ length: 1020 }, (_, i) => ({
      id: `c-${i + 1}`,
      requester_id: 'u-page',
      recipient_id: `r-${i + 1}`,
      status: 'accepted',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }));
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
      from: (table: string) => ({
        select: () => ({
          or: () => ({
            order: () => ({
              order: (col: string) => {
                secondaryOrders.push(col);
                return {
                  range: (from: number, to: number) =>
                    Promise.resolve({
                      data: table === 'reader_circles' ? circleRows.slice(from, to + 1) : [],
                      error: null,
                    }),
                };
              },
            }),
          }),
        }),
      }),
    } as never);
    const previousUser = useAuthStore.getState().user;
    let sliceState: FellowshipSyncSlice = {
      circles: [],
      symposiums: [],
      isLoading: false,
      error: null,
      pendingSymposiumProgress: {},
      flushPendingSymposiumProgress: async () => {},
    };
    const get = () => sliceState;
    const set = (
      partial:
        | Partial<FellowshipSyncSlice>
        | ((s: FellowshipSyncSlice) => Partial<FellowshipSyncSlice>)
    ) => {
      const patch = typeof partial === 'function' ? partial(sliceState) : partial;
      sliceState = { ...sliceState, ...patch };
    };
    try {
      useAuthStore.setState({ user: { id: 'u-page' } as never });
      resetFellowshipSyncState();
      await executeFetchFellowshipData('u-page', undefined, get, set);
      expect(secondaryOrders).toEqual(['id', 'id', 'id']);
      expect(sliceState.circles).toHaveLength(1020);
    } finally {
      useAuthStore.setState({ user: previousUser });
      clientSpy.mockRestore();
      sessionSpy.mockRestore();
      clearFellowProfileCache();
    }
  });

  it('Batch D (F-09.3): merges server-promoted completed status and companion progress returned by update().select().maybeSingle()', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const authModule = await import('@/stores/useAuthStore');
    const sessionSpy = vi.spyOn(authModule, 'hasVerifiedCloudSyncSession').mockResolvedValue(true);
    const maybeSingleSpy = vi.fn().mockResolvedValue({
      data: {
        status: 'completed',
        host_chapter: 10,
        host_progress: 100,
        fellow_chapter: 10,
        fellow_progress: 100,
        updated_at: '2026-12-28T18:00:00Z',
      },
      error: null,
    });
    const selectSpy = vi.fn().mockReturnValue({ maybeSingle: maybeSingleSpy });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: () => ({
        update: () => ({
          eq: () => ({ select: selectSpy }),
        }),
      }),
    } as never);

    const previousUser = useAuthStore.getState().user;
    let sliceState: FellowshipSyncSlice = {
      circles: [],
      symposiums: [
        {
          id: 'sym-auto-complete',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u-auto',
          host_username: 'host',
          host_display_name: 'Host',
          fellow_id: 'u-fellow',
          fellow_username: 'fellow',
          fellow_display_name: 'Fellow',
          status: 'active',
          host_chapter: 9,
          host_progress: 90,
          fellow_chapter: 8,
          fellow_progress: 80,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      isLoading: false,
      error: null,
      pendingSymposiumProgress: {
        'sym-auto-complete': {
          chapterIndex: 10,
          progressPct: 100,
          status: 'active',
          isHost: true,
          updatedAt: '2026-12-28T17:59:59Z',
        },
      },
      flushPendingSymposiumProgress: async () => {},
    };
    const get = () => sliceState;
    const set = (
      partial:
        | Partial<FellowshipSyncSlice>
        | ((s: FellowshipSyncSlice) => Partial<FellowshipSyncSlice>)
    ) => {
      const patch = typeof partial === 'function' ? partial(sliceState) : partial;
      sliceState = { ...sliceState, ...patch };
    };

    try {
      useAuthStore.setState({ user: { id: 'u-auto' } as never });
      await executeFlushPendingSymposiumProgress('u-auto', get, set);
      expect(selectSpy).toHaveBeenCalledWith(
        'status, host_chapter, host_progress, fellow_chapter, fellow_progress, updated_at'
      );
      expect(sliceState.symposiums[0].status).toBe('completed');
      expect(sliceState.symposiums[0].fellow_progress).toBe(100);
      expect(sliceState.pendingSymposiumProgress['sym-auto-complete']).toBeUndefined();
    } finally {
      useAuthStore.setState({ user: previousUser });
      clientSpy.mockRestore();
      sessionSpy.mockRestore();
    }
  });

  it('handles executeSyncSymposiumProgress immediate flush, offline queueing, no-op redundant ticks, and debounce timer firing', async () => {
    vi.useFakeTimers();
    const { executeSyncSymposiumProgress } = await import('./fellowship-cloud-sync');
    const supabaseClientModule = await import('@/lib/supabase/client');
    const previousUser = useAuthStore.getState().user;
    const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    const flushSpy = vi.fn().mockResolvedValue(undefined);

    let sliceState: FellowshipSyncSlice = {
      circles: [],
      symposiums: [
        {
          id: 'sym-tick',
          book_id: 84,
          book_title: 'Frankenstein',
          host_id: 'u-tick',
          host_username: 'host',
          host_display_name: 'Host',
          fellow_id: 'u-peer',
          fellow_username: 'peer',
          fellow_display_name: 'Peer',
          status: 'active',
          host_chapter: 1,
          host_progress: 10,
          fellow_chapter: 2,
          fellow_progress: 100,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        },
      ],
      isLoading: false,
      error: null,
      pendingSymposiumProgress: {},
      flushPendingSymposiumProgress: flushSpy,
    };
    const get = () => sliceState;
    const set = (
      partial:
        | Partial<FellowshipSyncSlice>
        | ((s: FellowshipSyncSlice) => Partial<FellowshipSyncSlice>)
    ) => {
      const patch = typeof partial === 'function' ? partial(sliceState) : partial;
      sliceState = { ...sliceState, ...patch };
    };
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: () => ({ update: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }),
    } as never);

    try {
      // 1. No user or unchanged progress short-circuits
      useAuthStore.setState({ user: null });
      await executeSyncSymposiumProgress(84, 1, 10, undefined, get, set);
      useAuthStore.setState({ user: { id: 'u-tick' } as never });
      await executeSyncSymposiumProgress(84, 1, 10, undefined, get, set);
      await executeSyncSymposiumProgress(999, 1, 20, undefined, get, set);
      expect(flushSpy).not.toHaveBeenCalled();

      // 2. Mid-book online progress debounces and then calls flushPendingSymposiumProgress
      await executeSyncSymposiumProgress(84, 3, 45, undefined, get, set);
      expect(flushSpy).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(15_500);
      expect(flushSpy).toHaveBeenCalledWith('u-tick');

      // 3. Reaching 100% triggers immediate flush and auto-completes when fellow is at 100%
      flushSpy.mockClear();
      await executeSyncSymposiumProgress(84, 5, 100, undefined, get, set);
      expect(flushSpy).toHaveBeenCalledTimes(1);
      expect(sliceState.symposiums[0].status).toBe('completed');

      // 4. Offline tick queues directly to pendingSymposiumProgress
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      await executeSyncSymposiumProgress(84, 6, 95, undefined, get, set);
      expect(sliceState.pendingSymposiumProgress['sym-tick']).toBeDefined();
    } finally {
      vi.useRealTimers();
      if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
      useAuthStore.setState({ user: previousUser });
      clientSpy.mockRestore();
    }
  });
});

