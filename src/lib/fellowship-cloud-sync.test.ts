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
  type FellowshipSyncSlice,
} from './fellowship-cloud-sync';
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
});

