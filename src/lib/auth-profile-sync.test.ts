import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/types/database.types';
import { createUserSyncController } from '@/lib/sync-primitives';
import { createAuthProfileActions } from './auth-profile-sync';
import type { AuthState } from '@/stores/useAuthStore';

const { mockRpc, mockUpdateEq, mockUpdate, mockSingle, mockSelectEq, mockSelect, mockFrom } =
  vi.hoisted(() => ({
    mockRpc: vi.fn(),
    mockUpdateEq: vi.fn(),
    mockUpdate: vi.fn(),
    mockSingle: vi.fn(),
    mockSelectEq: vi.fn(),
    mockSelect: vi.fn(),
    mockFrom: vi.fn(),
  }));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    rpc: mockRpc,
    from: mockFrom,
  }),
}));

const mockReconcileCloudPreferences = vi.fn();
vi.mock('@/lib/preferences-sync', () => ({
  reconcileCloudPreferencesWithLocal: (...args: unknown[]) => mockReconcileCloudPreferences(...args),
}));

const mockFetchFellowshipData = vi.fn().mockResolvedValue(undefined);
let mockHasSyncedFellowship = false;
let mockFellowshipCircles: unknown[] = [];
let mockFellowshipSymposiums: unknown[] = [];
vi.mock('@/stores/useFellowshipStore', () => ({
  hasSyncedFellowshipForUser: () => mockHasSyncedFellowship,
  useFellowshipStore: {
    getState: () => ({
      circles: mockFellowshipCircles,
      symposiums: mockFellowshipSymposiums,
      fetchFellowshipData: mockFetchFellowshipData,
    }),
  },
}));

const mockClearPublicScholarProfileCache = vi.fn();
vi.mock('@/hooks/usePublicScholarProfile', () => ({
  clearPublicScholarProfileCache: () => mockClearPublicScholarProfileCache(),
}));

const mockEnrichFellowAnnotations = vi.fn();
vi.mock('@/stores/useAnnotationStore', () => ({
  useAnnotationStore: {
    getState: () => ({
      enrichFellowAnnotations: mockEnrichFellowAnnotations,
    }),
  },
}));

describe('auth-profile-sync', () => {
  let state: AuthState;
  let profileSyncController: ReturnType<typeof createUserSyncController>;
  let actions: ReturnType<typeof createAuthProfileActions>;

  const get = () => state;
  const set = (
    partial: AuthState | Partial<AuthState> | ((prev: AuthState) => AuthState | Partial<AuthState>)
  ) => {
    const patch = typeof partial === 'function' ? partial(state) : partial;
    state = { ...state, ...patch };
  };

  const sampleUser = {
    id: 'user-profile-1',
    email: 'scholar@bookarium.org',
  } as unknown as User;

  const sampleProfile: Profile = {
    id: 'user-profile-1',
    username: 'jane_austen',
    display_name: 'Jane Austen',
    bio: 'Novelist',
    bio_book_id: 1342,
    bio_book_title: 'Pride and Prejudice',
    bio_book_author: 'Jane Austen',
    is_public: true,
    show_streak: true,
    show_challenge: true,
    show_bookshelves: true,
    show_saved_books: true,
    show_custom_shelves: true,
    preferences: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
      writable: true,
    });
    profileSyncController = createUserSyncController();
    mockUpdateEq.mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: mockUpdateEq });
    mockSingle.mockResolvedValue({ data: sampleProfile, error: null });
    mockSelectEq.mockReturnValue({ single: mockSingle });
    mockSelect.mockReturnValue({ eq: mockSelectEq });
    mockFrom.mockReturnValue({
      update: mockUpdate,
      select: mockSelect,
    });
    mockRpc.mockResolvedValue({ data: sampleProfile, error: null });

    actions = createAuthProfileActions(set, get, profileSyncController);
    state = {
      user: sampleUser,
      profile: null,
      pendingProfileUpdates: null,
      isLoading: false,
      isAuthModalOpen: false,
      authModalView: 'sign_in',
      isPasswordRecovery: false,
      error: null,
      statusMessage: null,
      ...actions,
    } as unknown as AuthState;
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
      writable: true,
    });
  });

  it('hydrates profile via get_own_profile RPC and falls back to explicit select on RPC miss', async () => {
    await state.fetchProfile();
    expect(mockRpc).toHaveBeenCalledWith('get_own_profile');
    expect(state.profile).toEqual(sampleProfile);
    expect(mockReconcileCloudPreferences).toHaveBeenCalledWith(sampleProfile);

    // Fallback when get_own_profile returns error
    profileSyncController.invalidateCooldown('user-profile-1');
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'missing' } });
    await state.fetchProfile();
    expect(mockSelect).toHaveBeenCalled();
    expect(state.profile?.username).toBe('jane_austen');
  });

  it('flushes matching pending profile updates on fetchProfile and drops cross-user entries', async () => {
    state.pendingProfileUpdates = {
      userId: 'other-user',
      patch: { display_name: 'Intruder' },
    };
    await state.fetchProfile();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(state.pendingProfileUpdates).toBeNull();

    profileSyncController.invalidateCooldown('user-profile-1');
    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: { bio: 'Queued bio' },
    };
    await state.fetchProfile();
    expect(mockUpdate).toHaveBeenCalledWith({ bio: 'Queued bio' });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'user-profile-1');
    expect(state.pendingProfileUpdates).toBeNull();
  });

  it('short-circuits flushPendingProfileUpdates when clean or offline and flushes write-only when dirty', async () => {
    // 1. Clean queue emits zero Supabase calls
    await state.flushPendingProfileUpdates('user-profile-1');
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();

    // 2. Offline skips flush cleanly without dropping queued patch
    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: { display_name: 'Offline Edit' },
    };
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    await state.flushPendingProfileUpdates('user-profile-1');
    expect(mockFrom).not.toHaveBeenCalled();
    expect(state.pendingProfileUpdates).toEqual({
      userId: 'user-profile-1',
      patch: { display_name: 'Offline Edit' },
    });

    // 3. Back online: write-only flush clears pending updates without calling get_own_profile()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    await state.flushPendingProfileUpdates('user-profile-1');
    expect(mockUpdate).toHaveBeenCalledWith({ display_name: 'Offline Edit' });
    expect(mockUpdateEq).toHaveBeenCalledWith('id', 'user-profile-1');
    expect(mockRpc).not.toHaveBeenCalled();
    expect(state.pendingProfileUpdates).toBeNull();
  });

  it('validates username edits, queues offline patches cleanly, and refreshes fellowship/marginalia on name changes', async () => {
    const invalidRes = await state.updateProfile({ username: 'x' });
    expect(invalidRes.error?.message).toContain('at least 3 characters');
    expect(mockUpdate).not.toHaveBeenCalled();

    // Offline queues update scoped to current userId
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    const offlineRes = await state.updateProfile({ bio: 'Written offline' });
    expect(offlineRes.error).toBeNull();
    expect(state.pendingProfileUpdates?.userId).toBe('user-profile-1');
    expect(state.pendingProfileUpdates?.patch.bio).toBe('Written offline');

    // Online username normalization routes username via update_scholar_username RPC and keeps direct update username-free
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
    mockRpc.mockResolvedValueOnce({
      data: [{ status: 'updated', username: 'jane_austen' }],
      error: null,
    });
    const onlineRes = await state.updateProfile({ username: '  Jane_Austen  ', display_name: 'Jane' });
    expect(onlineRes.error).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('update_scholar_username', {
      new_username: 'jane_austen',
    });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        display_name: 'Jane',
      })
    );
    expect(mockUpdate.mock.calls.at(-1)?.[0]).not.toHaveProperty('username');
    expect(mockFetchFellowshipData).toHaveBeenCalledWith('user-profile-1');
    expect(mockEnrichFellowAnnotations).toHaveBeenCalled();

    // Clearing username routes null through RPC and skips redundant .from('profiles').update()
    mockRpc.mockResolvedValueOnce({
      data: [{ status: 'cleared', username: null }],
      error: null,
    });
    mockUpdate.mockClear();
    const clearRes = await state.updateProfile({ username: '' });
    expect(clearRes.error).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('update_scholar_username', { new_username: null });
    expect(mockUpdate).not.toHaveBeenCalled();

    // Skips fellowship refetch when already synced with zero circles and zero symposiums
    mockFetchFellowshipData.mockClear();
    mockEnrichFellowAnnotations.mockClear();
    mockHasSyncedFellowship = true;
    mockFellowshipCircles = [];
    mockFellowshipSymposiums = [];
    const skippedRes = await state.updateProfile({ display_name: 'Jane A.' });
    expect(skippedRes.error).toBeNull();
    expect(mockFetchFellowshipData).not.toHaveBeenCalled();
    expect(mockEnrichFellowAnnotations).not.toHaveBeenCalled();
    mockHasSyncedFellowship = false;
  });

  it('honors minSyncIntervalMs cooldown in syncWithCloud unless pendingProfileUpdates exist', async () => {
    await state.syncWithCloud('user-profile-1', { minSyncIntervalMs: 15_000 });
    expect(mockRpc).toHaveBeenCalledTimes(1);

    await state.syncWithCloud('user-profile-1', { minSyncIntervalMs: 15_000 });
    expect(mockRpc).toHaveBeenCalledTimes(1);

    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: { display_name: 'Pending Override' },
    };
    await state.syncWithCloud('user-profile-1', { minSyncIntervalMs: 15_000 });
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockUpdate).toHaveBeenCalledWith({ display_name: 'Pending Override' });
  });

  it('clears public profile cache and triggers same-origin revalidation on public mutations, and queues transient preferences-only errors', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    state.profile = { ...sampleProfile, username: 'old_handle' };

    const pubRes = await state.updateProfile({ is_public: false, bio: 'Updated bio' });
    expect(pubRes.error).toBeNull();
    expect(mockClearPublicScholarProfileCache).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/profiles/revalidate',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        body: JSON.stringify({ previousUsername: 'old_handle' }),
      })
    );

    // Non-preference username RPC statuses must abort before non-username updates and must NOT be queued
    mockUpdate.mockClear();
    mockRpc.mockResolvedValueOnce({ data: [{ status: 'taken', username: null }], error: null });
    const takenRes = await state.updateProfile({ username: 'taken_handle', bio: 'Ignored bio' });
    expect(takenRes.error?.message).toContain('already taken');
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(state.pendingProfileUpdates).toBeNull();

    mockRpc.mockResolvedValueOnce({ data: [{ status: 'rate_limited', username: null }], error: null });
    const rateRes = await state.updateProfile({ username: 'other_handle' });
    expect(rateRes.error?.message).toContain('Too many username change attempts');
    expect(state.pendingProfileUpdates).toBeNull();

    mockRpc.mockResolvedValueOnce({ data: [{ status: 'invalid_handle', username: null }], error: null });
    const invalidRpcRes = await state.updateProfile({ username: 'bad_handle' });
    expect(invalidRpcRes.error?.message).toContain('Invalid username format');
    expect(state.pendingProfileUpdates).toBeNull();

    // PGRST202 legacy fallback sends username through direct .update() when RPC is missing
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.update_scholar_username' },
    });
    mockUpdateEq.mockResolvedValueOnce({ error: { message: 'duplicate username' } });
    const dupRes = await state.updateProfile({ username: 'legacy_taken' });
    expect(dupRes.error?.message).toBe('duplicate username');
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ username: 'legacy_taken' }));
    expect(state.pendingProfileUpdates).toBeNull();

    // Offline-queued pending patch containing username flushes via update_scholar_username
    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: { username: 'queued_handle', bio: 'Queued bio' },
    };
    mockUpdate.mockClear();
    mockRpc.mockResolvedValueOnce({
      data: [{ status: 'updated', username: 'queued_handle' }],
      error: null,
    });
    await state.flushPendingProfileUpdates('user-profile-1');
    expect(mockRpc).toHaveBeenCalledWith('update_scholar_username', { new_username: 'queued_handle' });
    expect(mockUpdate).toHaveBeenCalledWith({ bio: 'Queued bio' });
    expect(state.pendingProfileUpdates).toBeNull();

    // Transient online preferences-only DB error MUST be queued + invalidate cooldown for recovery
    const invalidateSpy = vi.spyOn(profileSyncController, 'invalidateCooldown');
    mockUpdateEq.mockResolvedValueOnce({ error: { message: 'timeout' } });
    const prefsPayload = { preferences: { updatedAt: '2026-12-26T00:00:00Z' } };
    const prefErrRes = await state.updateProfile(prefsPayload);
    expect(prefErrRes.error?.message).toBe('timeout');
    expect(state.pendingProfileUpdates).toEqual({
      userId: 'user-profile-1',
      patch: expect.objectContaining(prefsPayload),
    });
    expect(invalidateSpy).toHaveBeenCalledWith('user-profile-1');

    fetchSpy.mockRestore();
  });

  it('Batch B (F-03.2): drops stale pending preferences patch before flushing when remote preferences are newer', async () => {
    const newerRemotePrefs = {
      updatedAt: '2026-12-28T12:00:00.000Z',
      active: { theme: 'sepia' },
    };
    mockRpc.mockResolvedValueOnce({
      data: [{ ...sampleProfile, preferences: newerRemotePrefs, updated_at: '2026-12-28T12:00:00.000Z' }],
      error: null,
    });
    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: {
        preferences: { updatedAt: '2026-12-20T00:00:00.000Z', active: { theme: 'dark' } },
        updated_at: '2026-12-20T00:00:00.000Z',
      },
    };

    await state.fetchProfile();
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(state.pendingProfileUpdates).toBeNull();
    expect(state.profile?.preferences).toEqual(newerRemotePrefs);

    // Newer offline preferences patch flushes and merges onto profile without a second RPC read
    profileSyncController.invalidateCooldown('user-profile-1');
    mockRpc.mockResolvedValueOnce({
      data: [{ ...sampleProfile, preferences: newerRemotePrefs, updated_at: '2026-12-28T12:00:00.000Z' }],
      error: null,
    });
    const newerLocalPrefs = {
      updatedAt: '2026-12-29T08:00:00.000Z',
      active: { theme: 'dark' },
    };
    state.pendingProfileUpdates = {
      userId: 'user-profile-1',
      patch: { preferences: newerLocalPrefs, updated_at: '2026-12-29T08:00:00.000Z' },
    };

    await state.fetchProfile();
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ preferences: newerLocalPrefs })
    );
    expect(state.pendingProfileUpdates).toBeNull();
    expect(state.profile?.preferences).toEqual(newerLocalPrefs);
  });

  it('handles offline/missing-user guards, RPC thrown fallback, and handle-change fellowship skip cleanly', async () => {
    // Missing user short-circuits fetchProfile & syncWithCloud
    state.user = null;
    await state.fetchProfile();
    await state.syncWithCloud();
    await state.flushPendingProfileUpdates('');
    expect(mockRpc).not.toHaveBeenCalled();

    // Offline queues pending profile update without throwing
    state.user = sampleUser;
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    await state.fetchProfile();
    await state.syncWithCloud('user-profile-1');
    const offlineRes = await state.updateProfile({ bio: 'Offline bio' });
    expect(offlineRes.error).toBeNull();
    expect(state.pendingProfileUpdates?.patch).toMatchObject({ bio: 'Offline bio' });

    // Online fetchProfile falls back to direct SELECT when RPC throws
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
    profileSyncController.invalidateCooldown('user-profile-1');
    mockRpc.mockRejectedValueOnce(new Error('rpc offline'));
    state.pendingProfileUpdates = null;
    await state.fetchProfile();
    expect(mockSelect).toHaveBeenCalled();

    // Unrelated user syncWithCloud flushes pending updates cleanly
    state.pendingProfileUpdates = { userId: 'user-other', patch: { bio: 'Other' } };
    await state.syncWithCloud('user-other');
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ bio: 'Other' }));

    // Unexpected update throw returns Error cleanly
    mockUpdateEq.mockRejectedValueOnce(new Error('boom'));
    const throwRes = await state.updateProfile({ bio: 'Will throw' });
    expect(throwRes.error?.message).toBe('boom');
  });
});
