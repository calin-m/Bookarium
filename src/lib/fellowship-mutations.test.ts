import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFellowshipMutations } from './fellowship-mutations';
import type { FellowshipState } from '@/stores/useFellowshipStore';
import type { ReaderCircleRow, SymposiumSessionRow } from '@/types/database.types';

const {
  mockCreateClient,
  mockAuthState,
  mockInvalidateCooldowns,
  mockResolveSelfIdentity,
  mockPruneByFellow,
  mockPruneForSymposium,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockAuthState: {
    user: { id: '11111111-1111-4111-8111-111111111111', email: 'me@bookarium.org' } as {
      id: string;
      email: string;
    } | null,
    profile: { username: 'reader_one', display_name: 'Reader One', is_public: true } as {
      username: string;
      display_name: string;
      is_public: boolean;
    } | null,
  },
  mockInvalidateCooldowns: vi.fn().mockResolvedValue(undefined),
  mockResolveSelfIdentity: vi.fn().mockResolvedValue({
    myUsername: 'reader_one',
    myDisplayName: 'Reader One',
  }),
  mockPruneByFellow: vi.fn(),
  mockPruneForSymposium: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => mockCreateClient(),
}));

vi.mock('@/stores/useAuthStore', () => ({
  useAuthStore: {
    getState: () => mockAuthState,
  },
}));

vi.mock('@/stores/useAnnotationStore', () => ({
  useAnnotationStore: {
    getState: () => ({
      pruneFellowAnnotationsByFellow: mockPruneByFellow,
      pruneFellowAnnotationsForSymposium: mockPruneForSymposium,
    }),
  },
}));

vi.mock('@/lib/fellowship-cloud-sync', async () => {
  const actual = await vi.importActual<typeof import('@/lib/fellowship-cloud-sync')>(
    '@/lib/fellowship-cloud-sync'
  );
  return {
    ...actual,
    invalidateFellowshipAndAnnotationCooldowns: mockInvalidateCooldowns,
    resolveSelfScholarIdentity: mockResolveSelfIdentity,
  };
});

describe('fellowship-mutations', () => {
  let epoch = 0;
  let state: FellowshipState;

  const set = (
    partial:
      | FellowshipState
      | Partial<FellowshipState>
      | ((s: FellowshipState) => FellowshipState | Partial<FellowshipState>)
  ) => {
    const next = typeof partial === 'function' ? partial(state) : partial;
    state = { ...state, ...next };
  };
  const get = () => state;

  beforeEach(() => {
    vi.clearAllMocks();
    epoch = 0;
    mockAuthState.user = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'me@bookarium.org',
    };
    mockAuthState.profile = {
      username: 'reader_one',
      display_name: 'Reader One',
      is_public: true,
    };
    state = {
      circles: [],
      symposiums: [],
      pendingSymposiumProgress: {},
      dismissedSymposiumMilestones: {},
      isLoading: false,
      error: null,
      fetchFellowshipData: vi.fn(),
      syncWithCloud: vi.fn(),
      flushPendingSymposiumProgress: vi.fn(),
      syncSymposiumProgress: vi.fn(),
      dismissSymposiumMilestone: vi.fn(),
      getAcceptedFellows: () => [],
      getPendingInviteCount: () => 0,
      getActiveSymposiumForBook: () => undefined,
      clearFellowshipState: () => {
        epoch += 1;
        state = { ...state, circles: [], symposiums: [], pendingSymposiumProgress: {} };
      },
      ...createFellowshipMutations(set, get, { getEpoch: () => epoch }),
    };
  });

  it('validates handles, blocks self-invites, and inserts circles via invite_scholar_by_username RPC', async () => {
    expect((await state.inviteFellowByUsername('bad handle!')).error?.message).toMatch(
      /valid @username/i
    );
    expect((await state.inviteFellowByUsername('@reader_one')).error?.message).toMatch(
      /cannot invite yourself/i
    );

    mockCreateClient.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: [
          {
            status: 'invited',
            circle_id: 'circle-new',
            recipient_id: '22222222-2222-4222-8222-222222222222',
            username: 'fellow_two',
            display_name: 'Fellow Two',
          },
        ],
        error: null,
      }),
    });

    const result = await state.inviteFellowByUsername('@fellow_two');
    expect(result.error).toBeNull();
    expect(result.circle?.id).toBe('circle-new');
    expect(state.circles).toHaveLength(1);
    expect(mockInvalidateCooldowns).toHaveBeenCalledWith(mockAuthState.user?.id);
  });

  it('guards respondToCircleInvite rollback by epoch and never resurrects deleted circles on partial removeFellow failure', async () => {
    const circle: ReaderCircleRow = {
      id: 'c-1',
      requester_id: '22222222-2222-4222-8222-222222222222',
      requester_username: 'fellow_two',
      requester_display_name: 'Fellow Two',
      recipient_id: '11111111-1111-4111-8111-111111111111',
      recipient_username: 'reader_one',
      recipient_display_name: 'Reader One',
      status: 'pending',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const symposium: SymposiumSessionRow = {
      id: 'sym-1',
      book_id: 1342,
      book_title: 'Pride and Prejudice',
      host_id: '11111111-1111-4111-8111-111111111111',
      host_username: 'reader_one',
      host_display_name: 'Reader One',
      fellow_id: '22222222-2222-4222-8222-222222222222',
      fellow_username: 'fellow_two',
      fellow_display_name: 'Fellow Two',
      status: 'active',
      host_chapter: 1,
      host_progress: 10,
      fellow_chapter: 1,
      fellow_progress: 12,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    state.circles = [circle];
    state.symposiums = [symposium];
    state.pendingSymposiumProgress = {
      'sym-1': {
        chapterIndex: 2,
        progressPct: 20,
        status: 'active',
        isHost: true,
        updatedAt: '2026-01-02T00:00:00Z',
      },
    };

    // Partial failure: reader_circles DELETE succeeds, symposium_sessions DELETE fails
    mockCreateClient.mockReturnValue({
      from: (table: string) => {
        if (table === 'reader_circles') {
          return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }) };
        }
        return {
          delete: () => ({
            or: () => Promise.resolve({ error: { message: 'symposium delete denied' } }),
          }),
        };
      },
    });

    const removeRes = await state.removeFellow('c-1');
    expect(removeRes.error?.message).toBe('symposium delete denied');
    expect(state.circles).toEqual([]); // circleDeleted = true -> NOT resurrected
    expect(state.symposiums).toHaveLength(1);
    expect(state.pendingSymposiumProgress['sym-1']).toBeDefined();

    // Epoch bump prevents stale accept rollback from mutating cleared state
    state.circles = [circle];
    mockCreateClient.mockReturnValue({
      from: () => ({
        update: () => ({
          eq: async () => {
            state.clearFellowshipState();
            return { error: { message: 'network down' } };
          },
        }),
      }),
    });
    const acceptRes = await state.respondToCircleInvite('c-1', 'accept');
    expect(acceptRes.error?.message).toBe('network down');
    expect(state.circles).toEqual([]);
  });

  it('creates, accepts, and leaves symposium sessions cleanly while pruning fellow annotations', async () => {
    mockCreateClient.mockReturnValue(null);

    const created = await state.createSymposiumInvite({
      bookId: 84,
      bookTitle: 'Frankenstein',
      fellowId: '22222222-2222-4222-8222-222222222222',
      fellowUsername: 'fellow_two',
      fellowDisplayName: 'Fellow Two',
    });
    expect(created.error).toBeNull();
    expect(created.session?.book_id).toBe(84);
    const sessionId = created.session!.id;

    const accepted = await state.respondToSymposiumInvite(sessionId, 'accept');
    expect(accepted.error).toBeNull();
    expect(state.symposiums[0].status).toBe('active');

    const left = await state.leaveSymposium(sessionId);
    expect(left.error).toBeNull();
    expect(state.symposiums).toEqual([]);
    expect(mockPruneForSymposium).toHaveBeenCalledWith(
      84,
      '22222222-2222-4222-8222-222222222222'
    );
  });

  it('maps invite RPC status error codes and rolls back accept/remove failures cleanly', async () => {
    const statusExpectations: Array<{ status: string; match: RegExp }> = [
      { status: 'already_connected', match: /already in your Reader Circle/i },
      { status: 'already_pending', match: /already pending/i },
      { status: 'rate_limited', match: /Too many Reader Circle invitations/i },
      { status: 'self_invite', match: /cannot invite yourself/i },
      { status: 'invalid_handle', match: /valid @username/i },
      { status: 'not_found', match: /No scholar sanctuary found/i },
    ];
    for (const { status, match } of statusExpectations) {
      mockCreateClient.mockReturnValueOnce({
        rpc: vi.fn().mockResolvedValue({ data: [{ status }], error: null }),
      });
      const res = await state.inviteFellowByUsername('@other_reader');
      expect(res.error?.message).toMatch(match);
    }

    const circle: ReaderCircleRow = {
      id: 'c-rollback',
      requester_id: '22222222-2222-4222-8222-222222222222',
      requester_username: 'fellow_two',
      requester_display_name: 'Fellow Two',
      recipient_id: '11111111-1111-4111-8111-111111111111',
      recipient_username: 'reader_one',
      recipient_display_name: 'Reader One',
      status: 'pending',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    state.circles = [circle];

    // Thrown exception during respondToCircleInvite accept rolls back status to pending
    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        update: () => ({
          eq: () => Promise.reject(new Error('socket hangup')),
        }),
      }),
    });
    const acceptThrowRes = await state.respondToCircleInvite('c-rollback', 'accept');
    expect(acceptThrowRes.error?.message).toBe('socket hangup');
    expect(state.circles[0].status).toBe('pending');

    // Full removeFellow failure before circle delete restores circle + symposium + pending progress
    state.symposiums = [
      {
        id: 'sym-rb',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: '11111111-1111-4111-8111-111111111111',
        host_username: 'reader_one',
        host_display_name: 'Reader One',
        fellow_id: '22222222-2222-4222-8222-222222222222',
        fellow_username: 'fellow_two',
        fellow_display_name: 'Fellow Two',
        status: 'active',
        host_chapter: 1,
        host_progress: 10,
        fellow_chapter: 1,
        fellow_progress: 12,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    state.pendingSymposiumProgress = {
      'sym-rb': {
        chapterIndex: 2,
        progressPct: 20,
        status: 'active',
        isHost: true,
        updatedAt: '2026-01-02T00:00:00Z',
      },
    };
    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        delete: () => ({
          eq: () => Promise.resolve({ error: { message: 'circle delete failed' } }),
        }),
      }),
    });
    const removeFailRes = await state.removeFellow('c-rollback');
    expect(removeFailRes.error?.message).toBe('circle delete failed');
    expect(state.circles).toHaveLength(1);
    expect(state.symposiums).toHaveLength(1);
    expect(state.pendingSymposiumProgress['sym-rb']).toBeDefined();
  });

  it('Batch D (F-09.2): normalizes P0001 rate-limit and 24h post-decline cooldown errors on createSymposiumInvite', async () => {
    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        insert: () => ({
          select: () => ({
            single: () =>
              Promise.resolve({
                data: null,
                error: {
                  code: 'P0001',
                  message:
                    'Too many Symposium invitations sent recently. Please wait before inviting this scholar again.',
                },
              }),
          }),
        }),
      }),
    });

    const res = await state.createSymposiumInvite({
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      fellowId: '22222222-2222-4222-8222-222222222222',
      fellowUsername: 'fellow_two',
      fellowDisplayName: 'Fellow Two',
    });

    expect(res.error?.message).toBe(
      'Too many Symposium invitations sent recently. Please wait before inviting this scholar again.'
    );
    expect(state.symposiums).toHaveLength(0);
  });

  it('covers legacy profile fallback error, optimistic offline circle/symposium creation, and invite/accept/leave rollback paths', async () => {
    // 1. Invite RPC throws -> falls back to direct profiles lookup -> lookup error returns friendly message
    mockCreateClient.mockReturnValueOnce({
      rpc: vi.fn().mockRejectedValue(new Error('RPC missing')),
      from: () => ({
        select: () => ({
          ilike: () => ({
            maybeSingle: () => Promise.resolve({ data: null, error: { message: 'DB error' } }),
          }),
        }),
      }),
    });
    const lookupErrRes = await state.inviteFellowByUsername('nobody_here');
    expect(lookupErrRes.error?.message).toMatch(/Unable to verify that scholar handle/i);

    // 2. inviteFellowByProfile catches thrown insert error cleanly
    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        insert: () => ({
          select: () => ({
            single: () => Promise.reject(new Error('Insert exploded')),
          }),
        }),
      }),
    });
    const inviteThrowRes = await state.inviteFellowByProfile({
      id: '33333333-3333-4333-8333-333333333333',
      username: 'new_scholar',
      displayName: 'New Scholar',
    });
    expect(inviteThrowRes.error?.message).toBe('Insert exploded');

    // 3. inviteFellowByProfile returns optimistic circle when Supabase client is null
    mockCreateClient.mockReturnValueOnce(null);
    const offlineCircleRes = await state.inviteFellowByProfile({
      id: '44444444-4444-4444-8444-444444444444',
      username: 'offline_peer',
      displayName: 'Offline Peer',
    });
    expect(offlineCircleRes.error).toBeNull();
    expect(state.circles.some((c) => c.recipient_username === 'offline_peer')).toBe(true);

    // 4. respondToCircleInvite decline routes to removeFellow; accept write error rolls back
    mockCreateClient.mockReturnValueOnce(null);
    const declineRes = await state.respondToCircleInvite(offlineCircleRes.circle!.id, 'decline');
    expect(declineRes.error).toBeNull();

    // 5. createSymposiumInvite catches thrown insert error; leaveSymposium rolls back on error
    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        insert: () => ({
          select: () => ({
            single: () => Promise.reject(new Error('Sym insert exploded')),
          }),
        }),
      }),
    });
    const symThrowRes = await state.createSymposiumInvite({
      bookId: 84,
      bookTitle: 'Frankenstein',
      fellowId: '55555555-5555-4555-8555-555555555555',
      fellowUsername: 'mary',
      fellowDisplayName: 'Mary Shelley',
    });
    expect(symThrowRes.error?.message).toBe('Sym insert exploded');

    // Optimistic symposium creation when Supabase is null, then leaveSymposium rollback on error
    mockCreateClient.mockReturnValueOnce(null);
    const optSymRes = await state.createSymposiumInvite({
      bookId: 84,
      bookTitle: 'Frankenstein',
      fellowId: '55555555-5555-4555-8555-555555555555',
      fellowUsername: 'mary',
      fellowDisplayName: 'Mary Shelley',
    });
    expect(optSymRes.error).toBeNull();
    const symId = optSymRes.session!.id;

    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        update: () => ({ eq: () => Promise.reject(new Error('Accept sym threw')) }),
      }),
    });
    const acceptSymThrow = await state.respondToSymposiumInvite(symId, 'accept');
    expect(acceptSymThrow.error?.message).toBe('Accept sym threw');
    expect(state.symposiums.find((s) => s.id === symId)?.status).toBe('pending');

    mockCreateClient.mockReturnValueOnce({
      from: () => ({
        delete: () => ({ eq: () => Promise.reject(new Error('Leave sym threw')) }),
      }),
    });
    const leaveThrow = await state.leaveSymposium(symId);
    expect(leaveThrow.error?.message).toBe('Leave sym threw');
    expect(state.symposiums.some((s) => s.id === symId)).toBe(true);
  });
});
