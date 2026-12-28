import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  useFellowshipStore,
  useHydratedFellowship,
  isPlaceholderUsername,
  formatFellowScholarLabel,
  fetchScholarProfilesMap,
  resolveBookSymposiumState,
  selectIncomingInviteCount,
} from './useFellowshipStore';
import { useAuthStore } from './useAuthStore';
import { useAnnotationStore } from './useAnnotationStore';

const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
  }),
}));

describe('useFellowshipStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useFellowshipStore.getState().clearFellowshipState();
    useAuthStore.setState({
      user: {
        id: 'user-host',
        email: 'austen@bookarium.test',
        user_metadata: { display_name: 'Jane Austen' },
      } as any,
      profile: {
        id: 'user-host',
        username: 'jane_austen',
        display_name: 'Jane Austen',
      } as any,
    });

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
      delete: vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
        or: vi.fn().mockResolvedValue({ error: null }),
      }),
      ilike: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      }),
    });
  });

  it('invites a Fellow Scholar by @username via invite_scholar_by_username RPC (masking private display_name) and accepts invitation', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          status: 'invited',
          circle_id: 'circle-rpc-1',
          recipient_id: 'user-fellow',
          username: 'charlotte_bronte',
          display_name: null,
        },
      ],
      error: null,
    });

    const { error, circle } = await useFellowshipStore
      .getState()
      .inviteFellowByUsername('@charlotte_bronte');

    expect(mockRpc).toHaveBeenCalledWith('invite_scholar_by_username', {
      target_username: 'charlotte_bronte',
    });
    expect(error).toBeNull();
    expect(circle).toBeDefined();
    expect(circle?.recipient_username).toBe('charlotte_bronte');
    expect(circle?.recipient_display_name).toBe('charlotte_bronte');
    expect(circle?.status).toBe('pending');

    // Rate-limited and already-connected RPC statuses map cleanly
    mockRpc.mockResolvedValueOnce({
      data: [{ status: 'rate_limited' }],
      error: null,
    });
    const rateLimited = await useFellowshipStore.getState().inviteFellowByUsername('mary_shelley');
    expect(rateLimited.error?.message).toMatch(/too many/i);

    mockRpc.mockResolvedValueOnce({
      data: [{ status: 'already_connected' }],
      error: null,
    });
    const alreadyConn = await useFellowshipStore.getState().inviteFellowByUsername('mary_shelley');
    expect(alreadyConn.error?.message).toMatch(/already in your Reader Circle/i);

    // Prevent duplicate invitation via direct profile helper
    const duplicate = await useFellowshipStore
      .getState()
      .inviteFellowByProfile({
        id: 'user-fellow',
        username: 'charlotte_bronte',
        displayName: 'Charlotte Brontë',
      });
    expect(duplicate.error?.message).toMatch(/already pending/i);

    // Accept the circle invite
    await useFellowshipStore.getState().respondToCircleInvite(circle!.id, 'accept');
    const accepted = useFellowshipStore.getState().getAcceptedFellows('user-host');
    expect(accepted).toHaveLength(1);
    expect(accepted[0].username).toBe('charlotte_bronte');
  });

  it('validates empty and self @username invitations and handles missing handles', async () => {
    const emptyRes = await useFellowshipStore.getState().inviteFellowByUsername('   ');
    expect(emptyRes.error?.message).toMatch(/valid @username/i);

    const selfRes = await useFellowshipStore.getState().inviteFellowByUsername('jane_austen');
    expect(selfRes.error?.message).toMatch(/cannot invite yourself/i);

    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    const missingRes = await useFellowshipStore.getState().inviteFellowByUsername('unknown_scholar');
    expect(missingRes.error?.message).toMatch(/No scholar sanctuary found/i);
  });

  it('creates a Literary Symposium invite, accepts it, and synchronizes reading progress to completion', async () => {
    const { error, session } = await useFellowshipStore.getState().createSymposiumInvite({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      fellowId: 'user-fellow',
      fellowUsername: 'charlotte_bronte',
      fellowDisplayName: 'Charlotte Brontë',
    });

    expect(error).toBeNull();
    expect(session?.book_id).toBe(1342);
    expect(session?.status).toBe('pending');

    // Accept symposium
    await useFellowshipStore.getState().respondToSymposiumInvite(session!.id, 'accept');
    const active = useFellowshipStore.getState().getActiveSymposiumForBook(1342, 'user-host');
    expect(active?.status).toBe('active');

    // Sync host progress
    await useFellowshipStore.getState().syncSymposiumProgress(1342, 4, 50);
    expect(
      useFellowshipStore.getState().getActiveSymposiumForBook(1342, 'user-host')?.host_progress
    ).toBe(50);

    // Switch to fellow user and sync to 100% after host reaches 100%
    await useFellowshipStore.getState().syncSymposiumProgress(1342, 10, 100);
    useAuthStore.setState({ user: { id: 'user-fellow' } as any });
    await useFellowshipStore.getState().syncSymposiumProgress(1342, 10, 100);

    const completed = useFellowshipStore.getState().getActiveSymposiumForBook(1342, 'user-fellow');
    expect(completed?.status).toBe('completed');
    expect(completed?.fellow_progress).toBe(100);

    // No-op when progress and chapter have not changed (prevents re-render cascades / infinite loops)
    const stateBefore = useFellowshipStore.getState().symposiums;
    await useFellowshipStore.getState().syncSymposiumProgress(1342, 10, 100);
    expect(useFellowshipStore.getState().symposiums).toBe(stateBefore);
  });

  it('calculates incoming pending invite count and cascades fellow removal to symposiums', async () => {
    useFellowshipStore.setState({
      circles: [
        {
          id: 'c-in',
          requester_id: 'user-fellow',
          requester_username: 'charlotte',
          requester_display_name: 'Charlotte',
          recipient_id: 'user-host',
          recipient_username: 'jane_austen',
          recipient_display_name: 'Jane Austen',
          status: 'pending',
          created_at: '',
          updated_at: '',
        },
      ],
      symposiums: [
        {
          id: 's-in',
          book_id: 84,
          book_title: 'Frankenstein',
          host_id: 'user-fellow',
          host_username: 'charlotte',
          host_display_name: 'Charlotte',
          fellow_id: 'user-host',
          fellow_username: 'jane_austen',
          fellow_display_name: 'Jane Austen',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        },
      ],
    });

    expect(useFellowshipStore.getState().getPendingInviteCount('user-host')).toBe(2);

    // Declining circle invite removes the fellow and any symposiums with that fellow
    await useFellowshipStore.getState().respondToCircleInvite('c-in', 'decline');
    expect(useFellowshipStore.getState().circles).toHaveLength(0);
    expect(useFellowshipStore.getState().symposiums).toHaveLength(0);
  });

  it('fetches fellowship data and exposes hydrated fellowship hook', async () => {
    await useFellowshipStore.getState().fetchFellowshipData('user-host');
    expect(useFellowshipStore.getState().isLoading).toBe(false);

    const { result } = renderHook(() => useHydratedFellowship());
    expect(result.current.isHydrated).toBe(true);
    expect(result.current.circles).toEqual([]);
  });

  it('covers unauthenticated guards, profile lookup fallback, duplicate symposiums, decline symposium, and error recovery', async () => {
    // 1. Unauthenticated guards
    useAuthStore.setState({ user: null, profile: null });
    await useFellowshipStore.getState().fetchFellowshipData();
    expect((await useFellowshipStore.getState().inviteFellowByUsername('@plato')).error?.message).toMatch(
      /Sign in required/i
    );
    expect(
      (
        await useFellowshipStore.getState().inviteFellowByProfile({
          id: 'u2',
          username: 'plato',
          displayName: 'Plato',
        })
      ).error?.message
    ).toMatch(/Sign in required/i);
    expect(
      (
        await useFellowshipStore.getState().createSymposiumInvite({
          bookId: 1342,
          bookTitle: 'Pride',
          fellowId: 'u2',
          fellowUsername: 'plato',
          fellowDisplayName: 'Plato',
        })
      ).error?.message
    ).toMatch(/Sign in required/i);
    expect(useFellowshipStore.getState().getAcceptedFellows()).toEqual([]);
    expect(useFellowshipStore.getState().getPendingInviteCount()).toBe(0);
    expect(useFellowshipStore.getState().getActiveSymposiumForBook(1342)).toBeUndefined();
    await useFellowshipStore.getState().syncSymposiumProgress(1342, 1, 20);

    // Restore authenticated user
    useAuthStore.setState({
      user: { id: 'user-host', email: 'austen@bookarium.test' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      profile: { id: 'user-host', username: 'jane_austen', display_name: 'Jane Austen' } as unknown as ReturnType<typeof useAuthStore.getState>['profile'],
    });

    // 2. Self-invite by profile ID
    expect(
      (
        await useFellowshipStore.getState().inviteFellowByProfile({
          id: 'user-host',
          username: 'other_handle',
          displayName: 'Other',
        })
      ).error?.message
    ).toMatch(/cannot invite yourself/i);

    // 3. Fallback to profiles.ilike.maybeSingle when RPC throws, and insert returning server data
    mockRpc.mockRejectedValueOnce(new Error('RPC missing'));
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnThis(),
      ilike: vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: { id: 'user-emily', username: 'emily_bronte', display_name: 'Emily Brontë' },
          error: null,
        }),
      }),
    });
    mockFrom.mockReturnValueOnce({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'srv-circle-1',
              requester_id: 'user-emily',
              requester_username: 'emily_bronte',
              requester_display_name: 'Emily Brontë',
              recipient_id: 'user-host',
              recipient_username: 'jane_austen',
              recipient_display_name: 'Jane Austen',
              status: 'accepted',
              created_at: '',
              updated_at: '',
            },
            error: null,
          }),
        }),
      }),
    });

    const fallbackInvite = await useFellowshipStore.getState().inviteFellowByUsername('@emily_bronte');
    expect(fallbackInvite.error).toBeNull();
    expect(fallbackInvite.circle?.id).toBe('srv-circle-1');

    // Duplicate invite when already accepted
    const dupAccepted = await useFellowshipStore.getState().inviteFellowByProfile({
      id: 'user-emily',
      username: 'emily_bronte',
      displayName: 'Emily Brontë',
    });
    expect(dupAccepted.error?.message).toMatch(/already in your Reader Circle/i);

    // getAcceptedFellows when currentUserId is the recipient (isRequester === false)
    const fellowsAsRecipient = useFellowshipStore.getState().getAcceptedFellows('user-host');
    expect(fellowsAsRecipient[0].fellowId).toBe('user-emily');
    expect(fellowsAsRecipient[0].username).toBe('emily_bronte');

    // 4. createSymposiumInvite with server data, duplicate check, and decline (leaveSymposium)
    mockFrom.mockReturnValueOnce({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'srv-sym-1',
              book_id: 768,
              book_title: 'Wuthering Heights',
              host_id: 'user-host',
              host_username: 'jane_austen',
              host_display_name: 'Jane Austen',
              fellow_id: 'user-emily',
              fellow_username: 'emily_bronte',
              fellow_display_name: 'Emily Brontë',
              status: 'pending',
              host_chapter: 0,
              host_progress: 0,
              fellow_chapter: 0,
              fellow_progress: 0,
              created_at: '',
              updated_at: '',
            },
            error: null,
          }),
        }),
      }),
    });
    const symCreated = await useFellowshipStore.getState().createSymposiumInvite({
      bookId: 768,
      bookTitle: 'Wuthering Heights',
      fellowId: 'user-emily',
      fellowUsername: 'emily_bronte',
      fellowDisplayName: 'Emily Brontë',
    });
    expect(symCreated.session?.id).toBe('srv-sym-1');

    const dupSym = await useFellowshipStore.getState().createSymposiumInvite({
      bookId: 768,
      bookTitle: 'Wuthering Heights',
      fellowId: 'user-emily',
      fellowUsername: 'emily_bronte',
      fellowDisplayName: 'Emily Brontë',
    });
    expect(dupSym.error?.message).toMatch(/already exists/i);

    await useFellowshipStore.getState().respondToSymposiumInvite('srv-sym-1', 'decline');
    expect(useFellowshipStore.getState().symposiums).toHaveLength(0);

    // 5. fetchFellowshipData error catch
    mockFrom.mockImplementationOnce(() => {
      throw new Error('Database unreachable');
    });
    await useFellowshipStore.getState().fetchFellowshipData('user-host');
    expect(useFellowshipStore.getState().error).toBe('Database unreachable');
  });

  it('heals companion placeholder identities during fetchFellowshipData and covers companion progress and fellow removal', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'reader_circles') {
        return {
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'circle-stale-1',
                requester_id: 'user-host',
                requester_username: 'jane_austen',
                requester_display_name: 'Jane Austen',
                recipient_id: 'user-stale-fellow',
                recipient_username: 'scholar',
                recipient_display_name: '',
                status: 'accepted',
                created_at: '',
                updated_at: '',
              },
              {
                id: 'circle-stale-2',
                requester_id: 'user-stale-fellow',
                requester_username: 'scholar',
                requester_display_name: '',
                recipient_id: 'user-host',
                recipient_username: 'jane_austen',
                recipient_display_name: 'Jane Austen',
                status: 'accepted',
                created_at: '',
                updated_at: '',
              },
            ],
            error: null,
          }),
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === 'symposium_sessions') {
        return {
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'sym-stale-1',
                book_id: 1342,
                book_title: 'Pride and Prejudice',
                host_id: 'user-stale-fellow',
                host_username: 'fellow_scholar',
                host_display_name: '',
                fellow_id: 'user-host',
                fellow_username: 'jane_austen',
                fellow_display_name: 'Jane Austen',
                status: 'active',
                host_chapter: 3,
                host_progress: 45,
                fellow_chapter: 1,
                fellow_progress: 15,
                created_at: '',
                updated_at: '',
              },
              {
                id: 'sym-stale-2',
                book_id: 84,
                book_title: 'Frankenstein',
                host_id: 'user-host',
                host_username: 'jane_austen',
                host_display_name: 'Jane Austen',
                fellow_id: 'user-stale-fellow',
                fellow_username: 'scholar',
                fellow_display_name: '',
                status: 'active',
                host_chapter: 0,
                host_progress: 0,
                fellow_chapter: 0,
                fellow_progress: 0,
                created_at: '',
                updated_at: '',
              },
            ],
            error: null,
          }),
          delete: vi.fn().mockReturnValue({
            or: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnThis(),
          in: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'user-stale-fellow',
                username: 'mary_shelley',
                display_name: 'Mary Shelley',
              },
            ],
            error: null,
          }),
        };
      }
      return {
        select: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };
    });

    await useFellowshipStore.getState().fetchFellowshipData('user-host');

    const circles = useFellowshipStore.getState().circles;
    expect(circles[0].recipient_username).toBe('mary_shelley');
    expect(circles[0].recipient_display_name).toBe('Mary Shelley');

    const syms = useFellowshipStore.getState().symposiums;
    expect(syms[0].host_username).toBe('mary_shelley');
    expect(syms[0].host_display_name).toBe('Mary Shelley');

    // Verify getActiveSymposiumForBook
    const activeSym = useFellowshipStore
      .getState()
      .getActiveSymposiumForBook(1342, 'user-host');
    expect(activeSym?.host_username).toBe('mary_shelley');
    expect(activeSym?.host_display_name).toBe('Mary Shelley');
    expect(activeSym?.host_progress).toBe(45);
    expect(activeSym?.host_chapter).toBe(3);
    expect(activeSym?.fellow_progress).toBe(15);
    expect(activeSym?.fellow_chapter).toBe(1);

    // removeFellow
    await useFellowshipStore.getState().removeFellow('circle-stale-1');
    expect(useFellowshipStore.getState().circles).toHaveLength(1);
    await useFellowshipStore.getState().removeFellow('circle-stale-2');
    expect(useFellowshipStore.getState().circles).toHaveLength(0);
    expect(useFellowshipStore.getState().symposiums).toHaveLength(0);
  });

  it('resolves stale placeholder recipient identities via profiles lookup in inviteFellowByProfile and createSymposiumInvite', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: 'user-healed-fellow', username: 'hypatia_real', display_name: 'Hypatia of Alexandria' },
              error: null,
            }),
          }),
        };
      }
      if (table === 'reader_circles') {
        return {
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  id: 'circle-healed-1',
                  requester_id: 'user-host',
                  requester_username: 'jane_austen',
                  recipient_id: 'user-healed-fellow',
                  recipient_username: 'hypatia_real',
                  recipient_display_name: 'Hypatia of Alexandria',
                  status: 'pending',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'symposium_sessions') {
        return {
          insert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: {
                  id: 'sym-healed-1',
                  book_id: 11,
                  book_title: 'Alice in Wonderland',
                  host_id: 'user-host',
                  fellow_id: 'user-healed-fellow',
                  fellow_username: 'hypatia_real',
                  fellow_display_name: 'Hypatia of Alexandria',
                  status: 'pending',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return { select: vi.fn().mockReturnThis() };
    });

    const inviteRes = await useFellowshipStore.getState().inviteFellowByProfile({
      id: 'user-healed-fellow',
      username: 'scholar',
      displayName: '',
    });
    expect(inviteRes.error).toBeNull();
    expect(inviteRes.circle?.recipient_username).toBe('hypatia_real');

    const symRes = await useFellowshipStore.getState().createSymposiumInvite({
      bookId: 11,
      bookTitle: 'Alice in Wonderland',
      fellowId: 'user-healed-fellow',
      fellowUsername: 'scholar',
      fellowDisplayName: '',
    });
    expect(symRes.error).toBeNull();
    expect(symRes.session?.fellow_username).toBe('hypatia_real');

    // Also test when current host profile is not hydrated in useAuthStore (null profile)
    useAuthStore.setState({
      user: { id: 'user-host', email: 'jane@bookarium.test' } as any,
      profile: null,
    });
    const inviteFallbackRes = await useFellowshipStore.getState().inviteFellowByProfile({
      id: 'user-healed-fellow-2',
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
    });
    expect(inviteFallbackRes.error).toBeNull();

    const hostFallbackRes = await useFellowshipStore.getState().createSymposiumInvite({
      bookId: 84,
      bookTitle: 'Frankenstein',
      fellowId: 'user-healed-fellow-2',
      fellowUsername: 'ada_lovelace',
      fellowDisplayName: 'Ada Lovelace',
    });
    expect(hostFallbackRes.error).toBeNull();

    // Verify syncSymposiumProgress preserves non-matching symposiums
    useFellowshipStore.setState({
      symposiums: [
        {
          id: 's-other',
          book_id: 9999,
          host_id: 'user-host',
          fellow_id: 'user-other',
          status: 'pending',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        } as any,
        {
          id: 's-active',
          book_id: 11,
          host_id: 'user-host',
          fellow_id: 'user-healed-fellow',
          status: 'active',
          host_chapter: 0,
          host_progress: 0,
          fellow_chapter: 0,
          fellow_progress: 0,
          created_at: '',
          updated_at: '',
        } as any,
      ],
    });
    await useFellowshipStore.getState().syncSymposiumProgress(11, 2, 30);
    const preservedOther = useFellowshipStore.getState().symposiums.find((s) => s.id === 's-other');
    expect(preservedOther?.host_progress).toBe(0);
    const updatedActive = useFellowshipStore.getState().symposiums.find((s) => s.id === 's-active');
    expect(updatedActive?.host_progress).toBe(30);
  });

  it('queues pendingSymposiumProgress when offline and flushes to Supabase on syncWithCloud', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

    try {
      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-offline-1',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-host',
            host_username: 'jane_austen',
            host_display_name: 'Jane Austen',
            fellow_id: 'user-fellow',
            fellow_username: 'charlotte_bronte',
            fellow_display_name: 'Charlotte Brontë',
            status: 'active',
            host_chapter: 1,
            host_progress: 10,
            fellow_chapter: 1,
            fellow_progress: 10,
            created_at: '',
            updated_at: '',
          },
        ],
        pendingSymposiumProgress: {},
      });

      await useFellowshipStore.getState().syncSymposiumProgress(1342, 5, 65);

      const stateOffline = useFellowshipStore.getState();
      expect(stateOffline.symposiums[0].host_chapter).toBe(5);
      expect(stateOffline.symposiums[0].host_progress).toBe(65);
      expect(stateOffline.pendingSymposiumProgress['sym-offline-1']).toEqual(
        expect.objectContaining({
          chapterIndex: 5,
          progressPct: 65,
          status: 'active',
          isHost: true,
        })
      );

      // Reconnect and flush via syncWithCloud
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'symposium_sessions') {
          return {
            update: mockUpdate,
            select: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: stateOffline.symposiums,
              error: null,
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      });

      await useFellowshipStore.getState().syncWithCloud('user-host');
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          host_chapter: 5,
          host_progress: 65,
          status: 'active',
        })
      );
      expect(mockUpdateEq).toHaveBeenCalledWith('id', 'sym-offline-1');
      expect(useFellowshipStore.getState().pendingSymposiumProgress).toEqual({});

      // Test online syncSymposiumProgress when update returns an error -> queues pendingSymposiumProgress,
      // followed by successful online syncSymposiumProgress -> clears pendingSymposiumProgress
      mockUpdateEq.mockResolvedValueOnce({ error: new Error('Update failed') });
      await useFellowshipStore
        .getState()
        .syncSymposiumProgress(1342, 6, 75, { immediate: true });
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-offline-1']).toBeDefined();

      mockUpdateEq.mockResolvedValueOnce({ error: null });
      await useFellowshipStore
        .getState()
        .syncSymposiumProgress(1342, 7, 85, { immediate: true });
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-offline-1']).toBeUndefined();

      // Test fellow (isHost: false) pendingSymposiumProgress flush when flushErr occurs and when offline fetchFellowshipData aborts
      useFellowshipStore.setState({
        pendingSymposiumProgress: {
          'sym-offline-fellow': {
            chapterIndex: 4,
            progressPct: 50,
            status: 'active',
            isHost: false,
            updatedAt: '2026-10-20T00:00:00Z',
          },
        },
      });
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      await useFellowshipStore.getState().fetchFellowshipData('user-fellow');
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-offline-fellow']).toBeDefined();

      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      mockUpdateEq.mockResolvedValueOnce({ error: new Error('Flush error') });
      await useFellowshipStore.getState().fetchFellowshipData('user-fellow');
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-offline-fellow']).toBeDefined();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });

  describe('isPlaceholderUsername and formatFellowScholarLabel helpers', () => {
    it('correctly identifies placeholder usernames', () => {
      expect(isPlaceholderUsername(null)).toBe(true);
      expect(isPlaceholderUsername(undefined)).toBe(true);
      expect(isPlaceholderUsername('')).toBe(true);
      expect(isPlaceholderUsername('   ')).toBe(true);
      expect(isPlaceholderUsername('scholar')).toBe(true);
      expect(isPlaceholderUsername('SCHOLAR')).toBe(true);
      expect(isPlaceholderUsername('fellow_scholar')).toBe(true);
      expect(isPlaceholderUsername('FELLOW_SCHOLAR')).toBe(true);

      expect(isPlaceholderUsername('johndoe')).toBe(false);
      expect(isPlaceholderUsername('jane_austen')).toBe(false);
    });

    it('formats fellow scholar labels cleanly avoiding (@scholar)', () => {
      // With custom handle
      expect(formatFellowScholarLabel('John Doe', 'johndoe')).toBe('John Doe (@johndoe)');
      // Identical display name and username
      expect(formatFellowScholarLabel('johndoe', 'johndoe')).toBe('@johndoe');
      // Empty display name with custom handle
      expect(formatFellowScholarLabel('', 'johndoe')).toBe('@johndoe');
      // Placeholder username with real display name should not append (@scholar)
      expect(formatFellowScholarLabel('John Doe', 'scholar')).toBe('John Doe');
      expect(formatFellowScholarLabel('John Doe', 'fellow_scholar')).toBe('John Doe');
      expect(formatFellowScholarLabel('John Doe', '')).toBe('John Doe');
      // No display name and placeholder handle
      expect(formatFellowScholarLabel('', 'scholar')).toBe('Fellow Scholar');
      expect(formatFellowScholarLabel(null, null)).toBe('Fellow Scholar');
    });

    it('fetchScholarProfilesMap returns empty map for empty input or failed query', async () => {
      const emptyRes = await fetchScholarProfilesMap({} as never, []);
      expect(emptyRes.size).toBe(0);

      const throwingSupabase = {
        from: () => {
          throw new Error('Offline');
        },
      };
      const errorRes = await fetchScholarProfilesMap(throwingSupabase as never, ['u1']);
      expect(errorRes.size).toBe(0);
    });

    it('prunes orphaned pendingSymposiumProgress and fellowAnnotations on removeFellow, leaveSymposium, and fetchFellowshipData', async () => {
      const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
      useAuthStore.setState({
        user: { id: 'user-host', email: 'host@bookarium.test' } as never,
      });

      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fa-sym-1',
            userId: 'user-fellow',
            bookId: 1342,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Fellow highlight on 1342',
            color: 'amber',
            createdAt: '',
            updatedAt: '',
            isFellow: true,
            fellowUsername: 'fellow_u',
          },
          {
            id: 'fa-sym-2',
            userId: 'user-fellow',
            bookId: 84,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Fellow highlight on 84',
            color: 'mint',
            createdAt: '',
            updatedAt: '',
            isFellow: true,
            fellowUsername: 'fellow_u',
          },
        ],
      });

      useFellowshipStore.setState({
        circles: [
          {
            id: 'circle-prune-1',
            requester_id: 'user-fellow',
            requester_username: 'fellow_u',
            requester_display_name: 'Fellow U',
            recipient_id: 'user-host',
            recipient_username: 'host_u',
            recipient_display_name: 'Host U',
            status: 'accepted',
            created_at: '',
            updated_at: '',
          },
        ],
        symposiums: [
          {
            id: 'sym-prune-1',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-fellow',
            host_username: 'fellow_u',
            host_display_name: 'Fellow U',
            fellow_id: 'user-host',
            fellow_username: 'host_u',
            fellow_display_name: 'Host U',
            status: 'active',
            host_chapter: 1,
            host_progress: 25,
            fellow_chapter: 1,
            fellow_progress: 30,
            created_at: '',
            updated_at: '',
          },
          {
            id: 'sym-prune-2',
            book_id: 84,
            book_title: 'Frankenstein',
            host_id: 'user-host',
            host_username: 'host_u',
            host_display_name: 'Host U',
            fellow_id: 'user-fellow',
            fellow_username: 'fellow_u',
            fellow_display_name: 'Fellow U',
            status: 'active',
            host_chapter: 0,
            host_progress: 10,
            fellow_chapter: 0,
            fellow_progress: 10,
            created_at: '',
            updated_at: '',
          },
        ],
        pendingSymposiumProgress: {
          'sym-prune-1': {
            chapterIndex: 2,
            progressPct: 40,
            status: 'active',
            isHost: false,
            updatedAt: '2026-10-30T00:00:00Z',
          },
          'sym-prune-2': {
            chapterIndex: 1,
            progressPct: 20,
            status: 'active',
            isHost: true,
            updatedAt: '2026-10-30T00:00:00Z',
          },
        },
      });

      const mockOrDelete = vi.fn().mockResolvedValue({ error: null });
      const mockEqDelete = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: mockEqDelete,
          or: mockOrDelete,
        }),
      });

      // 1. leaveSymposium prunes sym-prune-1 from pendingSymposiumProgress and fa-sym-1 from fellowAnnotations
      await useFellowshipStore.getState().leaveSymposium('sym-prune-1');
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-prune-1']).toBeUndefined();
      expect(useAnnotationStore.getState().fellowAnnotations.map((a) => a.id)).toEqual(['fa-sym-2']);

      // 2. removeFellow deletes both reader_circles and shared symposium_sessions in Supabase and prunes remaining fellow annotations
      await useFellowshipStore.getState().removeFellow('circle-prune-1');
      expect(mockOrDelete).toHaveBeenCalledWith(
        'and(host_id.eq.user-host,fellow_id.eq.user-fellow),and(host_id.eq.user-fellow,fellow_id.eq.user-host)'
      );
      expect(useFellowshipStore.getState().pendingSymposiumProgress['sym-prune-2']).toBeUndefined();
      expect(useAnnotationStore.getState().fellowAnnotations).toHaveLength(0);

      // 3. fetchFellowshipData reconciles fellowAnnotations when remote symposiums were deleted (e.g. deleted fellow account)
      useAnnotationStore.setState({
        fellowAnnotations: [
          {
            id: 'fa-orphan-remote',
            userId: 'user-deleted-fellow',
            bookId: 1342,
            chapterIndex: 0,
            chapterPage: 1,
            selectedText: 'Orphaned remote quote',
            note: 'Note',
            color: 'amber',
            createdAt: '2026-10-30T00:00:00Z',
            updatedAt: '2026-10-30T00:00:00Z',
            isFellow: true,
            fellowUsername: 'deleted_u',
          },
        ],
      });
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: [], error: null }),
      });
      await useFellowshipStore.getState().fetchFellowshipData('user-host');
      expect(useAnnotationStore.getState().fellowAnnotations).toHaveLength(0);
    });

    it('respects minSyncIntervalMs passive cooldown and invalidates on pending progress, explicit refresh, clear, or membership mutations', async () => {
      vi.useFakeTimers();
      const annotationSyncSpy = vi
        .spyOn(useAnnotationStore.getState(), 'syncWithCloud');

      try {
        vi.setSystemTime(new Date('2026-11-13T10:00:00.000Z'));

        mockFrom.mockReturnValue({
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        });

        // 1. Initial passive fetch executes both reader_circles & symposium_sessions queries
        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom).toHaveBeenCalledTimes(2);

        // 2. Subsequent passive fetch and syncWithCloud within 15s skip redundant queries
        vi.advanceTimersByTime(4_000);
        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        await useFellowshipStore.getState().syncWithCloud('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom).toHaveBeenCalledTimes(2);

        // 3. Explicit unthrottled fetchFellowshipData always executes
        await useFellowshipStore.getState().fetchFellowshipData('user-host');
        expect(mockFrom).toHaveBeenCalledTimes(4);

        // 4. Queued pendingSymposiumProgress bypasses cooldown immediately
        useFellowshipStore.setState({
          pendingSymposiumProgress: {
            'sym-q-1': {
              isHost: true,
              chapterIndex: 2,
              progressPct: 35,
              status: 'active',
              updatedAt: new Date().toISOString(),
            },
          },
        });
        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom.mock.calls.length).toBeGreaterThan(4);
        const countAfterPendingFlush = mockFrom.mock.calls.length;
        useFellowshipStore.setState({ pendingSymposiumProgress: {} });

        // 5. Membership mutation (respondToSymposiumInvite) invalidates passive cooldown immediately
        useFellowshipStore.setState({
          symposiums: [
            {
              id: 'sym-mut-1',
              book_id: 1342,
              book_title: 'Pride and Prejudice',
              host_id: 'user-fellow',
              host_username: 'fellow',
              host_display_name: 'Fellow',
              fellow_id: 'user-host',
              fellow_username: 'jane_austen',
              fellow_display_name: 'Jane Austen',
              status: 'pending',
              host_chapter: 0,
              host_progress: 0,
              fellow_chapter: 0,
              fellow_progress: 0,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        });
        await useFellowshipStore.getState().respondToSymposiumInvite('sym-mut-1', 'accept');
        const countAfterAccept = mockFrom.mock.calls.length;

        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom.mock.calls.length).toBe(countAfterAccept + 2);

        // 6. clearFellowshipState clears cooldown immediately
        useFellowshipStore.getState().clearFellowshipState();
        useAuthStore.setState({
          user: {
            id: 'user-host',
            email: 'austen@bookarium.test',
            user_metadata: { display_name: 'Jane Austen' },
          } as never,
        });
        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom.mock.calls.length).toBe(countAfterAccept + 4);

        // 7. Advancing past 15s allows passive refresh again
        vi.advanceTimersByTime(15_001);
        await useFellowshipStore.getState().fetchFellowshipData('user-host', {
          minSyncIntervalMs: 15_000,
        });
        expect(mockFrom.mock.calls.length).toBe(countAfterAccept + 6);
        expect(countAfterPendingFlush).toBeGreaterThan(4);
      } finally {
        annotationSyncSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('skips fellowship Supabase queries when verifyActiveCloudSession fails under an auth-capable client', async () => {
      const authModule = await import('./useAuthStore');
      const hasSessionSpy = vi
        .spyOn(authModule, 'hasVerifiedCloudSyncSession')
        .mockResolvedValueOnce(false);

      mockFrom.mockClear();
      await useFellowshipStore.getState().fetchFellowshipData('user-host');
      expect(mockFrom).not.toHaveBeenCalled();

      hasSessionSpy.mockRestore();
    });

    it('writes strictly relational payloads on invite creation and hydrates lean DB rows from public.profiles (including cold-device self & renames)', async () => {
      const circleInsertSpy = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'lean-circle-1',
              requester_id: 'user-host',
              recipient_id: 'user-fellow',
              status: 'pending',
              created_at: '2026-11-28T00:00:00Z',
              updated_at: '2026-11-28T00:00:00Z',
            },
            error: null,
          }),
        }),
      });
      const symInsertSpy = vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: {
              id: 'lean-sym-1',
              book_id: 1342,
              book_title: 'Pride and Prejudice',
              host_id: 'user-host',
              fellow_id: 'user-fellow',
              status: 'pending',
              host_chapter: 0,
              host_progress: 0,
              fellow_chapter: 0,
              fellow_progress: 0,
              created_at: '2026-11-28T00:00:00Z',
              updated_at: '2026-11-28T00:00:00Z',
            },
            error: null,
          }),
        }),
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'reader_circles') {
          return { insert: circleInsertSpy };
        }
        if (table === 'symposium_sessions') {
          return { insert: symInsertSpy };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const circleRes = await useFellowshipStore.getState().inviteFellowByProfile({
        id: 'user-fellow',
        username: 'old_fellow_handle',
        displayName: 'Old Fellow Name',
      });
      expect(circleRes.error).toBeNull();
      expect(circleInsertSpy).toHaveBeenCalledWith({
        requester_id: 'user-host',
        recipient_id: 'user-fellow',
        status: 'pending',
      });
      const circleArg = circleInsertSpy.mock.calls[0][0] as Record<string, unknown>;
      expect(circleArg).not.toHaveProperty('requester_username');
      expect(circleArg).not.toHaveProperty('requester_display_name');
      expect(circleArg).not.toHaveProperty('recipient_username');
      expect(circleArg).not.toHaveProperty('recipient_display_name');
      expect(circleRes.circle?.recipient_username).toBe('old_fellow_handle');
      expect(circleRes.circle?.requester_username).toBe('jane_austen');

      const symRes = await useFellowshipStore.getState().createSymposiumInvite({
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        fellowId: 'user-fellow',
        fellowUsername: 'old_fellow_handle',
        fellowDisplayName: 'Old Fellow Name',
      });
      expect(symRes.error).toBeNull();
      expect(symInsertSpy).toHaveBeenCalledWith({
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: 'user-host',
        fellow_id: 'user-fellow',
        status: 'pending',
      });
      const symArg = symInsertSpy.mock.calls[0][0] as Record<string, unknown>;
      expect(symArg).not.toHaveProperty('host_username');
      expect(symArg).not.toHaveProperty('host_display_name');
      expect(symArg).not.toHaveProperty('fellow_username');
      expect(symArg).not.toHaveProperty('fellow_display_name');
      expect(symRes.session?.fellow_username).toBe('old_fellow_handle');

      // Simulate cold device (profile not yet hydrated in useAuthStore) + fellow renamed handle in public.profiles
      useAuthStore.setState({
        user: { id: 'user-host', email: 'austen@bookarium.test', user_metadata: {} } as never,
        profile: null,
      });
      const profilesInSpy = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'user-host',
            username: 'jane_austen_reloaded',
            display_name: 'Jane Austen',
            is_public: false,
          },
          {
            id: 'user-fellow',
            username: 'renamed_bronte',
            display_name: 'Charlotte Brontë',
            is_public: true,
          },
        ],
        error: null,
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'reader_circles') {
          return {
            select: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'lean-circle-1',
                  requester_id: 'user-host',
                  recipient_id: 'user-fellow',
                  status: 'accepted',
                  created_at: '2026-11-28T00:00:00Z',
                  updated_at: '2026-11-28T00:00:00Z',
                },
              ],
              error: null,
            }),
          };
        }
        if (table === 'symposium_sessions') {
          return {
            select: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({
              data: [
                {
                  id: 'lean-sym-1',
                  book_id: 1342,
                  book_title: 'Pride and Prejudice',
                  host_id: 'user-host',
                  fellow_id: 'user-fellow',
                  status: 'active',
                  host_chapter: 2,
                  host_progress: 30,
                  fellow_chapter: 1,
                  fellow_progress: 15,
                  created_at: '2026-11-28T00:00:00Z',
                  updated_at: '2026-11-28T00:00:00Z',
                },
              ],
              error: null,
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: vi.fn().mockReturnThis(),
            in: profilesInSpy,
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      await useFellowshipStore.getState().fetchFellowshipData('user-host');

      expect(profilesInSpy).toHaveBeenCalledWith(
        'id',
        expect.arrayContaining(['user-host', 'user-fellow'])
      );
      const syncedCircle = useFellowshipStore.getState().circles[0];
      expect(syncedCircle.requester_username).toBe('jane_austen_reloaded');
      expect(syncedCircle.requester_is_public).toBe(false);
      expect(syncedCircle.recipient_username).toBe('renamed_bronte');
      expect(syncedCircle.recipient_display_name).toBe('Charlotte Brontë');
      expect(syncedCircle.recipient_is_public).toBe(true);

      const syncedSym = useFellowshipStore.getState().symposiums[0];
      expect(syncedSym.host_username).toBe('jane_austen_reloaded');
      expect(syncedSym.host_is_public).toBe(false);
      expect(syncedSym.fellow_username).toBe('renamed_bronte');
      expect(syncedSym.fellow_display_name).toBe('Charlotte Brontë');
      expect(syncedSym.fellow_is_public).toBe(true);
    });

    it('rejects SQL wildcard handles in inviteFellowByUsername and surfaces Supabase write errors', async () => {
      const wildcardRes = await useFellowshipStore.getState().inviteFellowByUsername('ali%');
      expect(wildcardRes.error?.message).toContain('valid @username');

      mockFrom.mockImplementation((table: string) => {
        if (table === 'reader_circles') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: 'RLS denied' } }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: 'Delete denied' } }),
            }),
          };
        }
        if (table === 'symposium_sessions') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: 'Symposium update denied' } }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: { message: 'Symposium delete denied' } }),
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });

      const acceptRes = await useFellowshipStore.getState().respondToCircleInvite('c1', 'accept');
      expect(acceptRes.error?.message).toBe('RLS denied');

      const removeRes = await useFellowshipStore.getState().removeFellow('c1');
      expect(removeRes.error?.message).toBe('Delete denied');

      const symAcceptRes = await useFellowshipStore
        .getState()
        .respondToSymposiumInvite('s1', 'accept');
      expect(symAcceptRes.error?.message).toBe('Symposium update denied');

      const leaveRes = await useFellowshipStore.getState().leaveSymposium('s1');
      expect(leaveRes.error?.message).toBe('Symposium delete denied');

      // Surfaces server-side BEFORE INSERT append-only invite rate-limit trigger errors cleanly
      mockFrom.mockImplementation((table: string) => {
        if (table === 'reader_circles') {
          return {
            insert: vi.fn().mockReturnValue({
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({
                  data: null,
                  error: { code: 'P0001', message: 'Too many Reader Circle invitations sent recently.' },
                }),
              }),
            }),
          };
        }
        return { select: vi.fn().mockReturnThis() };
      });
      const rateLimitRes = await useFellowshipStore.getState().inviteFellowByProfile({
        id: 'user-target-rl',
        username: 'target_rl',
        displayName: 'Target Scholar',
      });
      expect(rateLimitRes.error?.message).toContain('Too many Reader Circle invitations');
    });

    it('debounces rapid mid-book syncSymposiumProgress ticks, flushes 100% completion & fetchFellowshipData immediately, and cancels timers on clearFellowshipState', async () => {
      vi.useFakeTimers();
      const { SYMPOSIUM_PROGRESS_DEBOUNCE_MS, hasSyncedFellowshipForUser } = await import(
        './useFellowshipStore'
      );

      useAuthStore.setState({
        user: { id: 'user-debounce', email: 'deb@test.com' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
      });

      const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'symposium_sessions') {
          return {
            update: mockUpdate,
            select: vi.fn().mockReturnThis(),
            or: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          or: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      });

      useFellowshipStore.setState({
        symposiums: [
          {
            id: 'sym-deb-1',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-debounce',
            host_username: 'deb_host',
            host_display_name: 'Deb Host',
            fellow_id: 'fellow-2',
            fellow_username: 'fellow_two',
            fellow_display_name: 'Fellow Two',
            status: 'active',
            host_chapter: 0,
            host_progress: 0,
            fellow_chapter: 0,
            fellow_progress: 100,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
      });

      try {
        // 1. Rapid mid-book ticks update local store synchronously without firing immediate DB writes
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 1, 15);
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 1, 25);
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 2, 40);
        expect(useFellowshipStore.getState().symposiums[0].host_progress).toBe(40);
        expect(mockUpdate).not.toHaveBeenCalled();

        // Advancing past SYMPOSIUM_PROGRESS_DEBOUNCE_MS coalesces all 3 ticks into 1 DB UPDATE
        await vi.advanceTimersByTimeAsync(SYMPOSIUM_PROGRESS_DEBOUNCE_MS);
        expect(mockUpdate).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({
            host_chapter: 2,
            host_progress: 40,
            status: 'active',
          })
        );

        // 2. Pending debounced update is flushed ahead of fetchFellowshipData remote pull
        mockUpdate.mockClear();
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 3, 60);
        expect(mockUpdate).not.toHaveBeenCalled();
        await useFellowshipStore.getState().fetchFellowshipData('user-debounce');
        expect(mockUpdate).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ host_chapter: 3, host_progress: 60 })
        );
        expect(hasSyncedFellowshipForUser('user-debounce')).toBe(true);

        // 3. Reaching 100% completion flushes immediately (0ms) without waiting for debounce timer
        useFellowshipStore.setState({
          symposiums: [
            {
              id: 'sym-deb-1',
              book_id: 1342,
              book_title: 'Pride and Prejudice',
              host_id: 'user-debounce',
              host_username: 'deb_host',
              host_display_name: 'Deb Host',
              fellow_id: 'fellow-2',
              fellow_username: 'fellow_two',
              fellow_display_name: 'Fellow Two',
              status: 'active',
              host_chapter: 3,
              host_progress: 60,
              fellow_chapter: 10,
              fellow_progress: 100,
              created_at: '2026-01-01T00:00:00Z',
              updated_at: '2026-01-01T00:00:00Z',
            },
          ],
        });
        mockUpdate.mockClear();
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 10, 100);
        expect(mockUpdate).toHaveBeenCalledTimes(1);
        expect(mockUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ host_progress: 100, status: 'completed' })
        );

        // 4. clearFellowshipState cancels pending debounce timers cleanly
        mockUpdate.mockClear();
        await useFellowshipStore.getState().syncSymposiumProgress(1342, 9, 90);
        useFellowshipStore.getState().clearFellowshipState();
        await vi.advanceTimersByTimeAsync(SYMPOSIUM_PROGRESS_DEBOUNCE_MS);
        expect(mockUpdate).not.toHaveBeenCalled();
        expect(hasSyncedFellowshipForUser('user-debounce')).toBe(false);

        // 5. flushPendingSymposiumProgress short-circuits when clean and flushes persisted pendingSymposiumProgress entries
        await useFellowshipStore.getState().flushPendingSymposiumProgress('user-debounce');
        expect(mockUpdate).not.toHaveBeenCalled();

        useFellowshipStore.setState({
          pendingSymposiumProgress: {
            'sym-offline-1': {
              chapterIndex: 6,
              progressPct: 72,
              status: 'active',
              isHost: false,
              updatedAt: '2026-12-03T11:00:00.000Z',
            },
          },
        });
        await useFellowshipStore.getState().flushPendingSymposiumProgress('user-debounce');
        expect(mockUpdate).toHaveBeenCalledWith({
          fellow_chapter: 6,
          fellow_progress: 72,
          status: 'active',
          updated_at: '2026-12-03T11:00:00.000Z',
        });
        expect(useFellowshipStore.getState().pendingSymposiumProgress).toEqual({});
      } finally {
        useFellowshipStore.getState().clearFellowshipState();
        vi.useRealTimers();
      }
    });

    it('resolves highest-precedence Symposium status and companion label via resolveBookSymposiumState', () => {
      const resultNone = resolveBookSymposiumState([], 1342, 'user-host');
      expect(resultNone).toEqual({
        matchingSymposium: null,
        hasActiveSymposium: false,
        hasPendingSymposium: false,
        companionLabel: null,
      });

      const activeFirst = resolveBookSymposiumState(
        [
          {
            id: 'sym-pending',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'user-host',
            host_username: 'jane_austen',
            host_display_name: 'Jane Austen',
            fellow_id: 'fellow-pending',
            fellow_username: 'pending_user',
            fellow_display_name: '',
            status: 'pending',
            host_chapter: 0,
            host_progress: 0,
            fellow_chapter: 0,
            fellow_progress: 0,
            created_at: '',
            updated_at: '',
          },
          {
            id: 'sym-active',
            book_id: 1342,
            book_title: 'Pride and Prejudice',
            host_id: 'other-host',
            host_username: 'clara_v',
            host_display_name: 'Clara Vance',
            fellow_id: 'user-host',
            fellow_username: 'jane_austen',
            fellow_display_name: 'Jane Austen',
            status: 'active',
            host_chapter: 2,
            host_progress: 40,
            fellow_chapter: 1,
            fellow_progress: 15,
            created_at: '',
            updated_at: '',
          },
        ],
        1342,
        'user-host'
      );

      expect(activeFirst.hasActiveSymposium).toBe(true);
      expect(activeFirst.hasPendingSymposium).toBe(false);
      expect(activeFirst.companionLabel).toBe('Clara Vance (@clara_v)');

      const pendingHandleOnly = resolveBookSymposiumState(
        [
          {
            id: 'sym-pending-2',
            book_id: 84,
            book_title: 'Frankenstein',
            host_id: 'user-host',
            host_username: 'jane_austen',
            host_display_name: 'Jane Austen',
            fellow_id: 'fellow-2',
            fellow_username: 'mary_s',
            fellow_display_name: '',
            status: 'pending',
            host_chapter: 0,
            host_progress: 0,
            fellow_chapter: 0,
            fellow_progress: 0,
            created_at: '',
            updated_at: '',
          },
        ],
        84,
        'user-host'
      );
      expect(pendingHandleOnly.hasActiveSymposium).toBe(false);
      expect(pendingHandleOnly.hasPendingSymposium).toBe(true);
      expect(pendingHandleOnly.companionLabel).toBe('@mary_s');
    });

    it('surfaces lookup failures cleanly, avoids phantom invite inserts, and rolls back state on Supabase write errors', async () => {
      useAuthStore.setState({
        user: { id: 'u-rollback', email: 'rb@test.com' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
        profile: { id: 'u-rollback', username: 'host_rb', is_public: true } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['profile'],
      });

      const initialCircle = {
        id: 'c-rb-1',
        requester_id: 'fellow-rb',
        requester_username: 'fellow_rb',
        requester_display_name: 'Fellow RB',
        recipient_id: 'u-rollback',
        recipient_username: 'host_rb',
        recipient_display_name: 'Host RB',
        status: 'pending' as const,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const initialSym = {
        id: 's-rb-1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: 'fellow-rb',
        host_username: 'fellow_rb',
        host_display_name: 'Fellow RB',
        fellow_id: 'u-rollback',
        fellow_username: 'host_rb',
        fellow_display_name: 'Host RB',
        status: 'pending' as const,
        host_chapter: 0,
        host_progress: 0,
        fellow_chapter: 0,
        fellow_progress: 0,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      useFellowshipStore.setState({
        circles: [initialCircle],
        symposiums: [initialSym],
      });

      // 1. Lookup failure distinguishes DB error from non-existent handle
      mockRpc.mockRejectedValueOnce(new Error('rpc unavailable'));
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          ilike: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'timeout' } }),
          }),
        }),
      });
      const lookupErr = await useFellowshipStore.getState().inviteFellowByUsername('real_user');
      expect(lookupErr.error?.message).toBe(
        'Unable to verify that scholar handle right now. Please try again.'
      );

      // 2. inviteFellowByProfile and createSymposiumInvite leave zero phantom rows when insert fails
      mockFrom.mockReturnValue({
        insert: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Insert failed' } }),
          }),
        }),
      });
      const circleInsertErr = await useFellowshipStore.getState().inviteFellowByProfile({
        id: 'new-fellow',
        username: 'new_fellow',
        displayName: 'New Fellow',
      });
      expect(circleInsertErr.error?.message).toBe('Insert failed');
      expect(useFellowshipStore.getState().circles).toHaveLength(1);

      const symInsertErr = await useFellowshipStore.getState().createSymposiumInvite({
        bookId: 84,
        bookTitle: 'Frankenstein',
        fellowId: 'fellow-rb',
        fellowUsername: 'fellow_rb',
        fellowDisplayName: 'Fellow RB',
      });
      expect(symInsertErr.error?.message).toBe('Insert failed');
      expect(useFellowshipStore.getState().symposiums).toHaveLength(1);

      // 3. Optimistic mutations roll back completely when Supabase returns { error }
      mockFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: { message: 'Update denied' } }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: { message: 'Delete denied' } }),
          or: vi.fn().mockResolvedValue({ error: { message: 'Or delete denied' } }),
        }),
      });

      await useFellowshipStore.getState().respondToCircleInvite('c-rb-1', 'accept');
      expect(useFellowshipStore.getState().circles[0].status).toBe('pending');

      await useFellowshipStore.getState().removeFellow('c-rb-1');
      expect(useFellowshipStore.getState().circles).toHaveLength(1);

      await useFellowshipStore.getState().respondToSymposiumInvite('s-rb-1', 'accept');
      expect(useFellowshipStore.getState().symposiums[0].status).toBe('pending');

      await useFellowshipStore.getState().leaveSymposium('s-rb-1');
      expect(useFellowshipStore.getState().symposiums).toHaveLength(1);
    });

    it('suppresses stale in-flight optimistic rollbacks after clearFellowshipState() advances fellowshipStateEpoch', async () => {
      useAuthStore.setState({ user: { id: 'u-epoch' } as any });

      let resolveUpdate: ((value: { error: { message: string } }) => void) | undefined;
      let resolveDelete: ((value: { error: { message: string } }) => void) | undefined;
      mockFrom.mockImplementation(() => ({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation(
            () =>
              new Promise<{ error: { message: string } }>((resolve) => {
                resolveUpdate = resolve;
              })
          ),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation(
            () =>
              new Promise<{ error: { message: string } }>((resolve) => {
                resolveDelete = resolve;
              })
          ),
        }),
      }));

      const staleCircle = {
        id: 'c-epoch-1',
        requester_id: 'fellow-ep',
        requester_username: 'fellow_ep',
        requester_display_name: 'Fellow EP',
        recipient_id: 'u-epoch',
        recipient_username: 'host_ep',
        recipient_display_name: 'Host EP',
        status: 'pending' as const,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const staleSym = {
        id: 's-epoch-1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: 'fellow-ep',
        host_username: 'fellow_ep',
        host_display_name: 'Fellow EP',
        fellow_id: 'u-epoch',
        fellow_username: 'host_ep',
        fellow_display_name: 'Host EP',
        status: 'pending' as const,
        host_chapter: 0,
        host_progress: 0,
        fellow_chapter: 0,
        fellow_progress: 0,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };

      // 1. respondToCircleInvite ('accept') & respondToSymposiumInvite ('accept')
      useFellowshipStore.setState({ circles: [staleCircle], symposiums: [staleSym] });
      resolveUpdate = undefined;
      const circlePromise = useFellowshipStore.getState().respondToCircleInvite('c-epoch-1', 'accept');
      await vi.waitFor(() => expect(resolveUpdate).toBeTypeOf('function'));
      useFellowshipStore.getState().clearFellowshipState();
      resolveUpdate!({ error: { message: 'Late circle error' } });
      await circlePromise;
      expect(useFellowshipStore.getState().circles).toEqual([]);

      useFellowshipStore.setState({ circles: [staleCircle], symposiums: [staleSym] });
      resolveUpdate = undefined;
      const symAcceptPromise = useFellowshipStore
        .getState()
        .respondToSymposiumInvite('s-epoch-1', 'accept');
      await vi.waitFor(() => expect(resolveUpdate).toBeTypeOf('function'));
      useFellowshipStore.getState().clearFellowshipState();
      resolveUpdate!({ error: { message: 'Late symposium error' } });
      await symAcceptPromise;
      expect(useFellowshipStore.getState().symposiums).toEqual([]);

      // 2. removeFellow & leaveSymposium
      useFellowshipStore.setState({ circles: [staleCircle], symposiums: [staleSym] });
      resolveDelete = undefined;
      const removePromise = useFellowshipStore.getState().removeFellow('c-epoch-1');
      await vi.waitFor(() => expect(resolveDelete).toBeTypeOf('function'));
      useFellowshipStore.getState().clearFellowshipState();
      resolveDelete!({ error: { message: 'Late delete circle error' } });
      await removePromise;
      expect(useFellowshipStore.getState().circles).toEqual([]);

      useFellowshipStore.setState({ circles: [staleCircle], symposiums: [staleSym] });
      resolveDelete = undefined;
      const leavePromise = useFellowshipStore.getState().leaveSymposium('s-epoch-1');
      await vi.waitFor(() => expect(resolveDelete).toBeTypeOf('function'));
      useFellowshipStore.getState().clearFellowshipState();
      resolveDelete!({ error: { message: 'Late leave error' } });
      await leavePromise;
      expect(useFellowshipStore.getState().symposiums).toEqual([]);
    });

    it('uses surgical entity rollbacks on failure and does not resurrect a deleted circle when symposium cancellation fails', async () => {
      useAuthStore.setState({ user: { id: 'u-surg' } as any });

      const circleTarget = {
        id: 'c-surg-1',
        requester_id: 'fellow-1',
        requester_username: 'fellow_one',
        requester_display_name: 'Fellow One',
        recipient_id: 'u-surg',
        recipient_username: 'host_surg',
        recipient_display_name: 'Host Surg',
        status: 'pending' as const,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const circleOther = {
        ...circleTarget,
        id: 'c-surg-other',
        requester_id: 'fellow-2',
        status: 'accepted' as const,
      };
      const symLinked = {
        id: 's-surg-1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: 'fellow-1',
        host_username: 'fellow_one',
        host_display_name: 'Fellow One',
        fellow_id: 'u-surg',
        fellow_username: 'host_surg',
        fellow_display_name: 'Host Surg',
        status: 'active' as const,
        host_chapter: 1,
        host_progress: 10,
        fellow_chapter: 1,
        fellow_progress: 10,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const symConcurrent = {
        ...symLinked,
        id: 's-surg-concurrent',
        book_id: 2701,
        book_title: 'Moby-Dick',
        host_id: 'fellow-99',
      };

      // 1. Concurrent addition during failed respondToCircleInvite is preserved
      let resolveCircleUpdate: ((v: { error: { message: string } }) => void) | undefined;
      mockFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockImplementation(
            () =>
              new Promise<{ error: { message: string } }>((resolve) => {
                resolveCircleUpdate = resolve;
              })
          ),
        }),
      });
      useFellowshipStore.setState({ circles: [circleTarget], symposiums: [] });
      const acceptPromise = useFellowshipStore.getState().respondToCircleInvite('c-surg-1', 'accept');
      await vi.waitFor(() => expect(resolveCircleUpdate).toBeTypeOf('function'));
      useFellowshipStore.setState((s) => ({ circles: [...s.circles, circleOther] }));
      resolveCircleUpdate!({ error: { message: 'Circle update denied' } });
      await acceptPromise;
      expect(useFellowshipStore.getState().circles.map((c) => [c.id, c.status])).toEqual([
        ['c-surg-1', 'pending'],
        ['c-surg-other', 'accepted'],
      ]);

      // 2. removeFellow: circle delete succeeds on server, but linked symposium cancellation fails -> circle stays removed while symposium rolls back
      mockFrom.mockImplementation((table: string) => {
        if (table === 'reader_circles') {
          return {
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }
        return {
          delete: vi.fn().mockReturnValue({
            or: vi.fn().mockResolvedValue({ error: { message: 'Symposium cleanup denied' } }),
          }),
        };
      });
      useFellowshipStore.setState({
        circles: [circleTarget, circleOther],
        symposiums: [symLinked, symConcurrent],
      });
      const removeResult = await useFellowshipStore.getState().removeFellow('c-surg-1');
      expect(removeResult.error?.message).toBe('Symposium cleanup denied');
      expect(useFellowshipStore.getState().circles.map((c) => c.id)).toEqual(['c-surg-other']);
      const restoredSymIds = useFellowshipStore.getState().symposiums.map((s) => s.id);
      expect(restoredSymIds).toHaveLength(2);
      expect(restoredSymIds).toEqual(
        expect.arrayContaining(['s-surg-1', 's-surg-concurrent'])
      );
    });
  });

  it('selectIncomingInviteCount counts only pending incoming circles and symposiums', () => {
    const sampleState = {
      circles: [
        { id: 'c1', requester_id: 'other-1', recipient_id: 'me', status: 'pending' },
        { id: 'c2', requester_id: 'me', recipient_id: 'other-2', status: 'pending' },
        { id: 'c3', requester_id: 'other-3', recipient_id: 'me', status: 'accepted' },
      ] as any,
      symposiums: [
        { id: 's1', host_id: 'other-1', fellow_id: 'me', status: 'pending' },
        { id: 's2', host_id: 'me', fellow_id: 'other-2', status: 'pending' },
        { id: 's3', host_id: 'other-3', fellow_id: 'me', status: 'active' },
      ] as any,
    };

    expect(selectIncomingInviteCount(null)(sampleState)).toBe(0);
    expect(selectIncomingInviteCount(undefined)(sampleState)).toBe(0);
    expect(selectIncomingInviteCount('me')(sampleState)).toBe(2);
  });

  it('Batch D (F-09.4): persists monotonic 25%-bucket dismissedSymposiumMilestones with FIFO cap and resets on clearFellowshipState', () => {
    const store = useFellowshipStore.getState();
    store.dismissSymposiumMilestone('sym-1', 28);
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones['sym-1']).toBe(25);

    // Lower value never regresses dismissed bucket
    store.dismissSymposiumMilestone('sym-1', 10);
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones['sym-1']).toBe(25);

    // Crossing next bucket advances cleanly
    store.dismissSymposiumMilestone('sym-1', 55);
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones['sym-1']).toBe(50);

    // FIFO cap at 100 entries
    for (let i = 2; i <= 105; i++) {
      useFellowshipStore.getState().dismissSymposiumMilestone(`sym-${i}`, 25);
    }
    const keys = Object.keys(useFellowshipStore.getState().dismissedSymposiumMilestones);
    expect(keys.length).toBeLessThanOrEqual(100);
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones['sym-1']).toBeUndefined();
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones['sym-105']).toBe(25);

    useFellowshipStore.getState().clearFellowshipState();
    expect(useFellowshipStore.getState().dismissedSymposiumMilestones).toEqual({});
  });
});


