import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  useAuthStore,
  SESSION_VALIDITY_CHECK_COOLDOWN_MS,
  validateUsername,
  isDefinitiveAuthInvalidError,
  coalesceInFlightByUser,
  hasVerifiedCloudSyncSession,
  hasSupabaseAuthCookie,
  syncAuthCookieHint,
} from './useAuthStore';

import { clearConsumedRecoveryMarker, readConsumedRecoverySentAt } from '@/lib/auth-recovery';
import { SITE_CONFIG } from '@/config/site-config';

const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockSignInWithOtp = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockLinkIdentity = vi.fn();
const mockUnlinkIdentity = vi.fn();
const mockGetUserIdentities = vi.fn();
const mockSignOut = vi.fn();
const mockGetUser = vi.fn();
const mockRefreshSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockUpdateUser = vi.fn();
const mockResend = vi.fn();
const mockGetAuthenticatorAssuranceLevel = vi.fn().mockResolvedValue({
  data: { currentLevel: null, nextLevel: null, currentAuthenticationMethods: [] },
  error: null,
});
const mockFrom = vi.fn();

const mockRpc = vi.fn().mockResolvedValue({ error: null });

vi.mock('@/lib/supabase/client', () => ({
  SUPABASE_AUTH_COOKIE_PATTERN: /^sb-.*-auth-token(\.\d+)?$/,
  createClient: () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
      signUp: mockSignUp,
      resend: mockResend,
      signInWithOtp: mockSignInWithOtp,
      signInWithOAuth: mockSignInWithOAuth,
      linkIdentity: mockLinkIdentity,
      unlinkIdentity: mockUnlinkIdentity,
      getUserIdentities: mockGetUserIdentities,
      signOut: mockSignOut,
      getUser: mockGetUser,
      refreshSession: mockRefreshSession,
      onAuthStateChange: mockOnAuthStateChange,
      resetPasswordForEmail: mockResetPasswordForEmail,
      updateUser: mockUpdateUser,
      mfa: {
        getAuthenticatorAssuranceLevel: mockGetAuthenticatorAssuranceLevel,
      },
    },
    from: mockFrom,
    rpc: mockRpc,
  }),
}));


describe('useAuthStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      user: null,
      profile: null,
      isLoading: false,
      isAuthModalOpen: false,
      authModalView: 'sign_in',
      error: null,
      statusMessage: null,
    });
  });

  it('manages modal open, close, view, and statusMessage state transitions', () => {
    const store = useAuthStore.getState();

    store.openAuthModal('sign_up');
    expect(useAuthStore.getState().isAuthModalOpen).toBe(true);
    expect(useAuthStore.getState().authModalView).toBe('sign_up');

    store.setStatusMessage('Email verified!');
    expect(useAuthStore.getState().statusMessage).toBe('Email verified!');

    store.setAuthModalView('magic_link');
    expect(useAuthStore.getState().authModalView).toBe('magic_link');
    expect(useAuthStore.getState().statusMessage).toBeNull();

    store.setStatusMessage('Another notice');
    store.closeAuthModal();
    expect(useAuthStore.getState().isAuthModalOpen).toBe(false);
    expect(useAuthStore.getState().statusMessage).toBeNull();
  });

  it('handles signInWithPassword success and error states', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: { id: 'user-123', email: 'reader@bookarium.test' } },
      error: null,
    });

    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({
          single: vi.fn().mockResolvedValueOnce({
            data: { id: 'user-123', display_name: 'Test Reader', preferred_theme: 'sepia', font_size: 18 },
            error: null,
          }),
        }),
      }),
    });

    const result = await useAuthStore.getState().signInWithPassword('reader@bookarium.test', 'password123');

    expect(result.error).toBeNull();
    expect(useAuthStore.getState().user?.id).toBe('user-123');
    expect(useAuthStore.getState().isAuthModalOpen).toBe(false);
  });

  it('handles sign in error and sets error message', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Invalid login credentials' },
    });

    const result = await useAuthStore.getState().signInWithPassword('reader@bookarium.test', 'wrongpassword');

    expect(result.error?.message).toBe('Invalid login credentials');
    expect(useAuthStore.getState().error).toBe('Invalid login credentials');
  });

  it('handles signOut', async () => {
    useAuthStore.setState({ user: { id: 'user-123' } as any });
    mockSignOut.mockResolvedValueOnce({ error: null });

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().profile).toBeNull();
  });

  it('handles signUpWithPassword success (with session and unconfirmed)', async () => {
    // Unconfirmed (needs email confirmation)
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: 'new-user', email: 'new@bookarium.test' }, session: null },
      error: null,
    });

    const res1 = await useAuthStore.getState().signUpWithPassword('new@bookarium.test', 'password123', 'New User');
    expect(res1.error).toBeNull();
    expect(res1.needsEmailConfirmation).toBe(true);
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@bookarium.test',
        password: 'password123',
        options: expect.objectContaining({
          data: {
            full_name: 'New User',
            display_name: 'New User',
            tos_accepted_version: SITE_CONFIG.TOS_VERSION,
          },
        }),
      })
    );

    // Immediate session
    mockSignUp.mockResolvedValueOnce({
      data: { user: { id: 'new-user', email: 'new@bookarium.test' }, session: { access_token: 'abc' } },
      error: null,
    });

    const res2 = await useAuthStore.getState().signUpWithPassword('new@bookarium.test', 'password123', 'New User');
    expect(res2.error).toBeNull();
    expect(res2.needsEmailConfirmation).toBe(false);
    expect(useAuthStore.getState().user?.id).toBe('new-user');

    // Error case
    mockSignUp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Email already registered' },
    });

    const res3 = await useAuthStore.getState().signUpWithPassword('new@bookarium.test', 'password123');
    expect(res3.error?.message).toBe('Email already registered');
    expect(useAuthStore.getState().error).toBe('Email already registered');
  });

  it('handles resendVerificationEmail success and error', async () => {
    mockResend.mockResolvedValueOnce({ error: null });
    const res1 = await useAuthStore.getState().resendVerificationEmail('reader@bookarium.org');
    expect(res1.error).toBeNull();
    expect(mockResend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'signup',
        email: 'reader@bookarium.org',
      })
    );

    mockResend.mockResolvedValueOnce({ error: { message: 'Too many requests' } });
    const res2 = await useAuthStore.getState().resendVerificationEmail('reader@bookarium.org');
    expect(res2.error?.message).toBe('Too many requests');
    expect(useAuthStore.getState().error).toBe('Too many requests');
  });

  it('handles signInWithOtp (magic link) success and error with /auth/callback redirect', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({ error: null });
    const res1 = await useAuthStore.getState().signInWithOtp('reader@bookarium.org');
    expect(res1.error).toBeNull();
    expect(mockSignInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'reader@bookarium.org',
        options: expect.objectContaining({
          emailRedirectTo: expect.stringContaining('/auth/callback'),
        }),
      })
    );

    mockSignInWithOtp.mockResolvedValueOnce({ error: { message: 'Rate limit exceeded' } });
    const res2 = await useAuthStore.getState().signInWithOtp('reader@bookarium.org');
    expect(res2.error?.message).toBe('Rate limit exceeded');
    expect(useAuthStore.getState().error).toBe('Rate limit exceeded');
  });

  it('handles signInWithOAuth success, non-root next path preservation, and error with /auth/callback redirect', async () => {
    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });
    const res1 = await useAuthStore.getState().signInWithOAuth('google');
    expect(res1.error).toBeNull();
    expect(mockSignInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'google',
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback'),
        }),
      })
    );

    // Non-root route preserves ?next=
    window.location.pathname = '/read/1342';
    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });
    await useAuthStore.getState().signInWithOAuth('google');
    expect(mockSignInWithOAuth).toHaveBeenLastCalledWith(
      expect.objectContaining({
        provider: 'google',
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Fread%2F1342'),
        }),
      })
    );
    window.location.pathname = '/';

    mockSignInWithOAuth.mockResolvedValueOnce({ error: { message: 'OAuth failed' } });
    const res2 = await useAuthStore.getState().signInWithOAuth('github');
    expect(res2.error?.message).toBe('OAuth failed');
    expect(useAuthStore.getState().error).toBe('OAuth failed');
  });

  it('handles linkOAuthIdentity and unlinkOAuthIdentity with anti-lockout protection', async () => {
    // 1. linkOAuthIdentity success & error
    mockLinkIdentity.mockResolvedValueOnce({ error: null });
    const linkOk = await useAuthStore.getState().linkOAuthIdentity('google');
    expect(linkOk.error).toBeNull();
    expect(mockLinkIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'google',
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('/auth/callback?next=%2Faccount%3Ftab%3Dsecurity'),
        }),
      })
    );

    mockLinkIdentity.mockResolvedValueOnce({ error: { message: 'Manual linking disabled' } });
    const linkErr = await useAuthStore.getState().linkOAuthIdentity('google');
    expect(linkErr.error?.message).toBe('Manual linking disabled');

    // 2. unlinkOAuthIdentity with no user
    useAuthStore.setState({ user: null });
    const noUserRes = await useAuthStore.getState().unlinkOAuthIdentity('google');
    expect(noUserRes.error?.message).toBe('No active user session found');

    // 3. Anti-lockout guard when user only has 1 identity (Google-only)
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'reader@bookarium.org',
        identities: [{ id: 'id-google', provider: 'google' }],
        app_metadata: { providers: ['google'] },
      } as never,
    });
    const lockoutRes = await useAuthStore.getState().unlinkOAuthIdentity('google');
    expect(lockoutRes.error?.message).toContain('Set an account password first');
    expect(mockUnlinkIdentity).not.toHaveBeenCalled();

    // 4. Fallback to getUserIdentities() and missing target provider branch
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'reader@bookarium.org',
        identities: [],
        app_metadata: { providers: ['email', 'google'] },
      } as never,
    });
    mockGetUserIdentities.mockResolvedValueOnce({
      data: {
        identities: [
          { id: 'id-email', provider: 'email' },
          { id: 'id-google', provider: 'google' },
        ],
      },
    });
    const missingProviderRes = await useAuthStore.getState().unlinkOAuthIdentity('github');
    expect(missingProviderRes.error?.message).toBe('No linked github account found.');

    // 5. Unlink error & success when both email and google identities exist
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'reader@bookarium.org',
        identities: [
          { id: 'id-email', provider: 'email' },
          { id: 'id-google', provider: 'google' },
        ],
        app_metadata: { providers: ['email', 'google'] },
      } as never,
    });
    mockUnlinkIdentity.mockResolvedValueOnce({ error: { message: 'Unlink failed' } });
    const unlinkErr = await useAuthStore.getState().unlinkOAuthIdentity('google');
    expect(unlinkErr.error?.message).toBe('Unlink failed');

    mockUnlinkIdentity.mockResolvedValueOnce({ error: null });
    mockGetUser.mockResolvedValueOnce({
      data: {
        user: {
          id: 'u1',
          email: 'reader@bookarium.org',
          identities: [{ id: 'id-email', provider: 'email' }],
          app_metadata: { providers: ['email'] },
        },
      },
    });
    const unlinkOk = await useAuthStore.getState().unlinkOAuthIdentity('google');
    expect(unlinkOk.error).toBeNull();
    expect(mockUnlinkIdentity).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'id-google', provider: 'google' })
    );
    expect(useAuthStore.getState().user?.identities).toHaveLength(1);
  });

  it('hydrates user on initializeAuth when active session exists', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'init-user', email: 'init@bookarium.test' } },
    });
    mockOnAuthStateChange.mockReturnValueOnce({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    useAuthStore.getState().initializeAuth();
    expect(mockGetUser).toHaveBeenCalled();
    expect(mockOnAuthStateChange).toHaveBeenCalled();
  });

  it('short-circuits network getUser in initializeAuth when getSession reports no local session for anonymous visitors', async () => {
    const clientModule = await import('@/lib/supabase/client');
    const mockGetSession = vi
      .fn()
      .mockResolvedValueOnce({ data: { session: null }, error: null })
      .mockResolvedValueOnce({
        data: { session: { user: { id: 'session-user', email: 's@bookarium.test' } } },
        error: null,
      });

    const createClientSpy = vi.spyOn(clientModule, 'createClient').mockImplementation(
      () =>
        ({
          auth: {
            getSession: mockGetSession,
            getUser: mockGetUser,
            onAuthStateChange: mockOnAuthStateChange,
          },
          from: mockFrom,
          rpc: mockRpc,
        }) as unknown as ReturnType<typeof clientModule.createClient>
    );

    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });

    // 1. Anonymous visitor: getSession returns null -> getUser is NOT called
    useAuthStore.setState({ user: null, profile: null, isLoading: true });
    useAuthStore.getState().initializeAuth();
    await vi.waitFor(() => {
      expect(mockGetSession).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().isLoading).toBe(false);
    });
    expect(mockGetUser).not.toHaveBeenCalled();

    // 2. Signed-in visitor: getSession returns session -> getUser IS called
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'session-user', email: 's@bookarium.test' } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockReturnValueOnce({
          single: vi.fn().mockResolvedValueOnce({
            data: { id: 'session-user', display_name: 'Session Scholar' },
            error: null,
          }),
        }),
      }),
    });

    useAuthStore.getState().initializeAuth();
    await vi.waitFor(() => {
      expect(mockGetSession).toHaveBeenCalledTimes(2);
      expect(mockGetUser).toHaveBeenCalledTimes(1);
      expect(useAuthStore.getState().user?.id).toBe('session-user');
    });

    createClientSpy.mockRestore();
  });

  it('updates auth state when onAuthStateChange triggers SIGNED_OUT', async () => {
    let authChangeCallback: any;
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'init-user', email: 'init@bookarium.test' } },
    });
    mockOnAuthStateChange.mockImplementationOnce((callback: any) => {
      authChangeCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    useAuthStore.getState().initializeAuth();

    useAuthStore.setState({
      user: { id: 'init-user', email: 'init@bookarium.test' } as any,
      profile: { id: 'init-user', display_name: 'Init User' } as any,
    });

    expect(authChangeCallback).toBeTypeOf('function');
    authChangeCallback('PASSWORD_RECOVERY', {
      user: { id: 'init-user', email: 'init@bookarium.test' },
    });
    expect(useAuthStore.getState().isPasswordRecovery).toBe(true);

    authChangeCallback('SIGNED_OUT', null);
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().profile).toBeNull();
    expect(useAuthStore.getState().isPasswordRecovery).toBe(false);
  });

  it('clears local user stores when initializeAuth or onAuthStateChange switches from a cached user to a different user', async () => {
    const { useReaderStore } = await import('@/stores/useReaderStore');
    const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
    const resetReaderSessionSpy = vi.spyOn(useReaderStore.getState(), 'resetReaderSession');
    const clearBookshelfSpy = vi.spyOn(useBookshelfStore.getState(), 'clearBookshelf');

    let authChangeCallback: any;
    mockOnAuthStateChange.mockImplementationOnce((callback: any) => {
      authChangeCallback = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });

    // Seed cached User A
    useAuthStore.setState({
      user: { id: 'user-a', email: 'a@bookarium.test' } as any,
      profile: { id: 'user-a', display_name: 'Reader A' } as any,
      isLoading: true,
    });

    // Server returns User B on initializeAuth
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-b', email: 'b@bookarium.test' } },
      error: null,
    });
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'user-b', display_name: 'Reader B' },
            error: null,
          }),
        }),
      }),
    });

    useAuthStore.getState().initializeAuth();
    // Concurrent onAuthStateChange for User B while cleanup is running
    authChangeCallback('SIGNED_IN', {
      user: { id: 'user-b', email: 'b@bookarium.test' },
    });

    await vi.waitFor(() => {
      expect(useAuthStore.getState().user?.id).toBe('user-b');
      expect(useAuthStore.getState().isLoading).toBe(false);
    });
    expect(resetReaderSessionSpy).toHaveBeenCalledTimes(1);
    expect(clearBookshelfSpy).toHaveBeenCalledTimes(1);
  });

  it('unsubscribes cleanly when initializeAuth cleanup function is called', () => {
    const mockUnsubscribe = vi.fn();
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    mockOnAuthStateChange.mockReturnValueOnce({
      data: { subscription: { unsubscribe: mockUnsubscribe } },
    });

    const cleanup = useAuthStore.getState().initializeAuth();
    cleanup();
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('returns error when updateProfile is called while logged out', async () => {
    useAuthStore.setState({ user: null, profile: null });
    const res = await useAuthStore.getState().updateProfile({ display_name: 'New Name' });
    expect(res.error?.message).toBe('User not logged in');
  });

  it('updates profile display name in Supabase and local store when logged in', async () => {
    useAuthStore.setState({
      user: { id: 'user-123' } as any,
      profile: { id: 'user-123', display_name: 'Old Name' } as any,
    });
    mockFrom.mockReturnValueOnce({
      update: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: null }),
      }),
    });

    const res = await useAuthStore.getState().updateProfile({ display_name: 'Updated Name' });
    expect(res.error).toBeNull();
    expect(useAuthStore.getState().profile?.display_name).toBe('Updated Name');
  });

  it('handles updateProfile database failure and records error', async () => {
    useAuthStore.setState({
      user: { id: 'user-123' } as any,
      profile: { id: 'user-123', display_name: 'Old Name' } as any,
    });
    mockFrom.mockReturnValueOnce({
      update: vi.fn().mockReturnValueOnce({
        eq: vi.fn().mockResolvedValueOnce({ error: { message: 'Database error' } }),
      }),
    });

    const res = await useAuthStore.getState().updateProfile({ display_name: 'Failed Name' });
    expect(res.error?.message).toBe('Database error');
    expect(useAuthStore.getState().error).toBe('Database error');
  });

  it('handles resetPasswordForEmail success and failure with PKCE callback redirect', async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce({ error: null });
    const res1 = await useAuthStore.getState().resetPasswordForEmail('user@bookarium.test');
    expect(res1.error).toBeNull();
    expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
      'user@bookarium.test',
      expect.objectContaining({
        redirectTo: expect.stringContaining(
          '/auth/callback?next=%2Faccount%3Ftab%3Dsecurity%26recovery%3Dtrue'
        ),
      })
    );

    mockResetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'User not found' } });
    const res2 = await useAuthStore.getState().resetPasswordForEmail('unknown@bookarium.test');
    expect(res2.error?.message).toBe('User not found');
    expect(useAuthStore.getState().error).toBe('User not found');
  });

  it('handles updatePassword in recovery mode and with currentPassword re-authentication', async () => {
    // 1. Recovery mode (no currentPassword provided)
    useAuthStore.setState({ isPasswordRecovery: true });
    mockUpdateUser.mockResolvedValueOnce({ error: null });
    const res1 = await useAuthStore.getState().updatePassword('newPassword123');
    expect(res1.error).toBeNull();
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'newPassword123' });
    expect(useAuthStore.getState().isPasswordRecovery).toBe(false);

    mockUpdateUser.mockResolvedValueOnce({ error: { message: 'Password too weak' } });
    const res2 = await useAuthStore.getState().updatePassword('123');
    expect(res2.error?.message).toBe('Password too weak');
    expect(useAuthStore.getState().error).toBe('Password too weak');

    // 2. Re-authentication mode: no active user email
    useAuthStore.setState({ user: null });
    const resNoUser = await useAuthStore.getState().updatePassword('newPass123', 'oldPass123');
    expect(resNoUser.error?.message).toBe('No active user session found');

    // 3. Re-authentication mode: identical password rejection
    useAuthStore.setState({
      user: { id: 'u1', email: 'scholar@bookarium.test' } as any,
    });
    mockUpdateUser.mockClear();
    mockSignInWithPassword.mockClear();
    const resSame = await useAuthStore.getState().updatePassword('samePass123', 'samePass123');
    expect(resSame.error?.message).toBe(
      'New password must be different from your current password.'
    );
    expect(mockSignInWithPassword).not.toHaveBeenCalled();
    expect(mockUpdateUser).not.toHaveBeenCalled();

    // 4. Re-authentication mode: incorrect current password rejection
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });
    const resWrongCurrent = await useAuthStore
      .getState()
      .updatePassword('newPass456', 'wrongCurrentPass');
    expect(resWrongCurrent.error?.message).toBe('Current password is incorrect.');
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'scholar@bookarium.test',
      password: 'wrongCurrentPass',
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();

    // 5. Re-authentication mode: valid current password -> updates password
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: { id: 'u1', email: 'scholar@bookarium.test' }, session: {} },
      error: null,
    });
    mockUpdateUser.mockResolvedValueOnce({ error: null });
    const resReauthSuccess = await useAuthStore
      .getState()
      .updatePassword('newPass456', 'correctCurrentPass');
    expect(resReauthSuccess.error).toBeNull();
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'scholar@bookarium.test',
      password: 'correctCurrentPass',
    });
    expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'newPass456' });

    // 6. clearPasswordRecovery helper
    useAuthStore.setState({ isPasswordRecovery: true });
    useAuthStore.getState().clearPasswordRecovery();
    expect(useAuthStore.getState().isPasswordRecovery).toBe(false);
  });

  describe('verifyPasswordRecoverySession (JWT AMR & single-use recovery verification)', () => {
    type StoreUser = NonNullable<ReturnType<typeof useAuthStore.getState>['user']>;

    const makeMockUser = (overrides: Partial<StoreUser> = {}): StoreUser =>
      ({
        id: 'u-recovery-1',
        email: 'scholar@bookarium.test',
        app_metadata: {},
        user_metadata: {},
        aud: 'authenticated',
        created_at: '2026-01-01T00:00:00.000Z',
        ...overrides,
      }) as StoreUser;

    beforeEach(() => {
      clearConsumedRecoveryMarker();
      useAuthStore.setState({ user: null, isPasswordRecovery: false });
      mockGetAuthenticatorAssuranceLevel.mockReset().mockResolvedValue({
        data: { currentLevel: null, nextLevel: null, currentAuthenticationMethods: [] },
        error: null,
      });
      mockGetUser.mockReset().mockResolvedValue({ data: { user: null }, error: null });
    });

    afterEach(() => {
      clearConsumedRecoveryMarker();
      useAuthStore.setState({ user: null, isPasswordRecovery: false });
      mockGetAuthenticatorAssuranceLevel.mockReset().mockResolvedValue({
        data: { currentLevel: null, nextLevel: null, currentAuthenticationMethods: [] },
        error: null,
      });
      mockGetUser.mockReset();
    });

    it('returns false when no authenticated user is present', async () => {
      const verified = await useAuthStore.getState().verifyPasswordRecoverySession();
      expect(verified).toBe(false);
      expect(useAuthStore.getState().isPasswordRecovery).toBe(false);
    });

    it('verifies a fresh otp AMR entry aligned with recovery_sent_at and sets isPasswordRecovery', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const sentAt = new Date((nowSec - 120) * 1000).toISOString();
      useAuthStore.setState({
        user: makeMockUser({ recovery_sent_at: sentAt }),
      });
      mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: {
          currentLevel: 'aal1',
          nextLevel: 'aal1',
          currentAuthenticationMethods: [{ method: 'otp', timestamp: nowSec - 15 }],
        },
        error: null,
      });

      const verified = await useAuthStore.getState().verifyPasswordRecoverySession();

      expect(verified).toBe(true);
      expect(useAuthStore.getState().isPasswordRecovery).toBe(true);
    });

    it('fetches fresh user metadata via getUser() when cached user lacks recovery_sent_at', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const freshSentAt = new Date((nowSec - 90) * 1000).toISOString();
      const cachedUser = makeMockUser({ recovery_sent_at: undefined });
      const freshUser = makeMockUser({ recovery_sent_at: freshSentAt });

      useAuthStore.setState({ user: cachedUser });
      mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: {
          currentLevel: 'aal1',
          nextLevel: 'aal1',
          currentAuthenticationMethods: [{ method: 'otp', timestamp: nowSec - 10 }],
        },
        error: null,
      });
      mockGetUser.mockResolvedValueOnce({
        data: { user: freshUser },
        error: null,
      });

      const verified = await useAuthStore.getState().verifyPasswordRecoverySession();

      expect(mockGetUser).toHaveBeenCalledTimes(1);
      expect(verified).toBe(true);
      expect(useAuthStore.getState().isPasswordRecovery).toBe(true);
      expect(useAuthStore.getState().user?.recovery_sent_at).toBe(freshSentAt);
    });

    it('rejects sessions authenticated only via password/oauth or stale otp issued before recovery_sent_at', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const sentAt = new Date((nowSec - 30) * 1000).toISOString();
      useAuthStore.setState({
        user: makeMockUser({ recovery_sent_at: sentAt }),
        isPasswordRecovery: true,
      });

      mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: {
          currentLevel: 'aal1',
          nextLevel: 'aal1',
          currentAuthenticationMethods: [
            { method: 'password', timestamp: nowSec - 10 },
            { method: 'oauth', timestamp: nowSec - 5 },
            { method: 'otp', timestamp: nowSec - 600 },
          ],
        },
        error: null,
      });

      const verified = await useAuthStore.getState().verifyPasswordRecoverySession();

      expect(verified).toBe(false);
      expect(useAuthStore.getState().isPasswordRecovery).toBe(false);
    });

    it('marks recovery consumed on updatePassword and clears consumed marker after resetPasswordForEmail', async () => {
      const nowSec = Math.floor(Date.now() / 1000);
      const sentAt = new Date((nowSec - 60) * 1000).toISOString();
      useAuthStore.setState({
        user: makeMockUser({ id: 'u-consumed-1', recovery_sent_at: sentAt }),
        isPasswordRecovery: true,
      });
      mockUpdateUser.mockResolvedValueOnce({
        data: { user: makeMockUser({ id: 'u-consumed-1', recovery_sent_at: sentAt }) },
        error: null,
      });

      const updateRes = await useAuthStore.getState().updatePassword('StrongPass!99');
      expect(updateRes.error).toBeNull();
      expect(useAuthStore.getState().isPasswordRecovery).toBe(false);
      expect(readConsumedRecoverySentAt('u-consumed-1')).toBe(sentAt);

      mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
        data: {
          currentLevel: 'aal1',
          nextLevel: 'aal1',
          currentAuthenticationMethods: [{ method: 'otp', timestamp: nowSec - 5 }],
        },
        error: null,
      });

      const reuseVerified = await useAuthStore.getState().verifyPasswordRecoverySession();
      expect(reuseVerified).toBe(false);

      mockResetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null });
      const resetRes = await useAuthStore.getState().resetPasswordForEmail('scholar@bookarium.test');
      expect(resetRes.error).toBeNull();
      expect(readConsumedRecoverySentAt('u-consumed-1')).toBeNull();
    });
  });

  it('handles requestAccountDeletion success and failure with PKCE callback redirect', async () => {
    // Logged out
    useAuthStore.setState({ user: null });
    const res1 = await useAuthStore.getState().requestAccountDeletion();
    expect(res1.error?.message).toBe('No active user session found');

    // Logged in success (stamps server-side deletion challenge RPC prior to OTP dispatch)
    useAuthStore.setState({ user: { id: 'u1', email: 'delete@bookarium.test' } as any });
    mockRpc.mockResolvedValueOnce({ data: '2026-12-03T00:00:00Z', error: null });
    mockSignInWithOtp.mockResolvedValueOnce({ error: null });

    const res2 = await useAuthStore.getState().requestAccountDeletion();
    expect(res2.error).toBeNull();
    expect(mockRpc).toHaveBeenCalledWith('request_account_deletion_challenge');
    expect(mockSignInWithOtp).toHaveBeenCalledWith({
      email: 'delete@bookarium.test',
      options: {
        emailRedirectTo: expect.stringContaining(
          '/auth/callback?next=%2Fauth%2Fconfirm-deletion'
        ),
      },
    });

    // Fails closed if server challenge RPC rejects
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Challenge denied' } });
    const resChallengeFail = await useAuthStore.getState().requestAccountDeletion();
    expect(resChallengeFail.error?.message).toBe('Challenge denied');

    // Logged in OTP failure
    mockRpc.mockResolvedValueOnce({ data: '2026-12-03T00:00:00Z', error: null });
    mockSignInWithOtp.mockResolvedValueOnce({ error: { message: 'Auth rate limit' } });
    const res3 = await useAuthStore.getState().requestAccountDeletion();
    expect(res3.error?.message).toBe('Auth rate limit');
    expect(useAuthStore.getState().error).toBe('Auth rate limit');
  });

  it('handles deleteAccount success, 11-table database purge, IndexedDB offline purge, and local state reset', async () => {
    // Logged out
    useAuthStore.setState({ user: null });
    const res1 = await useAuthStore.getState().deleteAccount();
    expect(res1.error?.message).toBe('No active user session');

    // Logged in success
    sessionStorage.setItem('bookarium_auto_heal_attempted', '1');
    sessionStorage.setItem('bookarium-chunk-reload-path', '/read/1342');
    localStorage.setItem(
      'bookarium-consumed-recovery',
      JSON.stringify({ 'other-user': { sentAt: '2026-01-01T00:00:00Z', expiresAt: Date.now() + 60_000 } })
    );
    useAuthStore.setState({ user: { id: 'user-delete' } as any, profile: { id: 'user-delete' } as any });
    const mockEq = vi.fn().mockResolvedValue({ error: null });
    const mockOr = vi.fn().mockResolvedValue({ error: null });
    const mockDelete = vi.fn().mockReturnValue({
      eq: mockEq,
      or: mockOr,
    });
    mockFrom.mockReturnValue({
      delete: mockDelete,
    });
    mockSignOut.mockResolvedValueOnce({ error: null });

    const [
      { useBookshelfStore },
      { useAnnotationStore },
      { useHabitsStore },
      { useAccoladesStore },
      { useFellowshipStore },
      { useReaderStore },
      { usePreferencesStore },
      offlineStorage,
      { registerQueryClientClearer },
      readerCloudSync,
      fellowshipCloudSync,
      preferencesSync,
    ] = await Promise.all([
      import('@/stores/useBookshelfStore'),
      import('@/stores/useAnnotationStore'),
      import('@/stores/useHabitsStore'),
      import('@/stores/useAccoladesStore'),
      import('@/stores/useFellowshipStore'),
      import('@/stores/useReaderStore'),
      import('@/stores/usePreferencesStore'),
      import('@/lib/offline-storage'),
      import('@/stores/useAuthStore'),
      import('@/lib/reader-cloud-sync'),
      import('@/lib/fellowship-cloud-sync'),
      import('@/lib/preferences-sync'),
    ]);

    const queryClearSpy = vi.fn();
    const unregisterQueryClearer = registerQueryClientClearer(queryClearSpy);
    const clearPositionsSpy = vi.spyOn(readerCloudSync, 'clearAllPositionDebounceTimers');
    const clearSymposiumSpy = vi.spyOn(fellowshipCloudSync, 'clearAllSymposiumDebounceTimers');
    const cancelPrefsSpy = vi.spyOn(preferencesSync, 'cancelPendingPreferencesCloudSync');

    const clearBookshelfSpy = vi.spyOn(useBookshelfStore.getState(), 'clearBookshelf');
    const clearAllAnnotationsSpy = vi.spyOn(useAnnotationStore.getState(), 'clearAllAnnotations');
    const resetHabitsSpy = vi.spyOn(useHabitsStore.getState(), 'resetHabits');
    const resetAccoladesSpy = vi.spyOn(useAccoladesStore.getState(), 'resetAccolades');
    const clearFellowshipStateSpy = vi.spyOn(useFellowshipStore.getState(), 'clearFellowshipState');
    const clearAllVolumesSpy = vi.spyOn(useReaderStore.getState(), 'clearAllVolumes').mockResolvedValue(undefined);
    const resetAllPreferencesSpy = vi.spyOn(usePreferencesStore.getState(), 'resetAllPreferencesStore');
    const clearOfflineSpy = vi.spyOn(offlineStorage, 'clearAllOfflineBooks').mockResolvedValue(undefined);

    useReaderStore.setState({
      fontSize: 28,
      brightness: 60,
      theme: 'dark',
      readingMode: 'scroll',
      columnWidth: 'narrow',
      pageTransition: 'off',
      isPageTransitionCustomized: true,
    });
    usePreferencesStore.setState({
      stickyScrollEnabled: false,
      exitBookmarkReminderEnabled: false,
      speechRate: 1.5,
      customDefaults: {
        theme: 'sepia',
        stickyScrollEnabled: false,
        fontFamily: 'mono',
        fontSize: 22,
        lineHeight: 2.0,
        brightness: 80,
        readingMode: 'scroll',
        columnWidth: 'narrow',
        spoilerShieldEnabled: false,
        speechRate: 1.25,
        speechAutoPageAdvance: false,
        speechHighlightEnabled: false,
        bookshelfViewMode: 'grid',
        catalogViewMode: 'shelf',
        catalogPageSize: 24,
        compendiumBrowseMode: 'load_more',
        compendiumPageSize: 48,
      },
      preferencesUpdatedAt: '2026-10-31T18:00:00.000Z',
    });
    useAnnotationStore.setState({ spoilerShieldEnabled: false });

    const res2 = await useAuthStore.getState().deleteAccount();
    expect(res2.error).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().profile).toBeNull();

    // Verify atomic single-transaction RPC erasure ran first without partial pre-RPC client deletes
    expect(mockRpc).toHaveBeenCalledWith('delete_current_user');
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'global' });

    // Verify all local persistent stores, IndexedDB books, reader/theme/preferences settings, and session flags were wiped
    expect(clearBookshelfSpy).toHaveBeenCalled();
    expect(clearAllAnnotationsSpy).toHaveBeenCalled();
    expect(resetHabitsSpy).toHaveBeenCalled();
    expect(resetAccoladesSpy).toHaveBeenCalled();
    expect(clearFellowshipStateSpy).toHaveBeenCalled();
    expect(clearAllVolumesSpy).toHaveBeenCalled();
    expect(resetAllPreferencesSpy).toHaveBeenCalled();
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(true);
    expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(true);
    expect(usePreferencesStore.getState().speechRate).toBe(1.0);
    expect(useReaderStore.getState().fontSize).toBe(18);
    expect(useReaderStore.getState().brightness).toBe(100);
    expect(useReaderStore.getState().theme).toBe('light');
    expect(useReaderStore.getState().readingMode).toBe('paginated');
    expect(useReaderStore.getState().columnWidth).toBe('wide');
    expect(useReaderStore.getState().pageTransition).toBe('3d');
    expect(useReaderStore.getState().isPageTransitionCustomized).toBe(false);
    expect(usePreferencesStore.getState().customDefaults).toBeNull();
    expect(usePreferencesStore.getState().preferencesUpdatedAt).toBeNull();
    expect(useAnnotationStore.getState().spoilerShieldEnabled).toBe(true);
    expect(clearOfflineSpy).toHaveBeenCalled();
    expect(queryClearSpy).toHaveBeenCalled();
    expect(clearPositionsSpy).toHaveBeenCalled();
    expect(clearSymposiumSpy).toHaveBeenCalled();
    expect(cancelPrefsSpy).toHaveBeenCalled();
    expect(localStorage.getItem('bookarium-consumed-recovery')).toBeNull();
    expect(sessionStorage.getItem('bookarium_auto_heal_attempted')).toBeNull();
    expect(sessionStorage.getItem('bookarium-chunk-reload-path')).toBeNull();
    expect(localStorage.getItem('bookarium-extracted-passages-v1')).toBeNull();
    expect(localStorage.getItem('bookarium-quote-enriched-books-v1')).toBeNull();
    unregisterQueryClearer();
  });

  it('deleteAccount fails closed and preserves local state when delete_current_user RPC returns a server error', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'reader@bookarium.test' } as any,
      profile: { id: 'u1', display_name: 'Reader' } as any,
    });

    mockFrom.mockImplementation(() => ({
      delete: vi.fn().mockReturnValue({
        or: vi.fn().mockResolvedValue({ error: null }),
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    }));
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'delete_current_user permission failure' },
    });

    const result = await useAuthStore.getState().deleteAccount();
    expect(result.error?.message).toBe('delete_current_user permission failure');
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.id).toBe('u1');
  });

  it('deleteAccount fails closed immediately when delete_current_user RPC is unavailable (PGRST202) without wiping partial rows', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'reader@bookarium.test' } as any,
      profile: { id: 'u1', display_name: 'Reader' } as any,
    });

    mockRpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.delete_current_user' },
    });

    const result = await useAuthStore.getState().deleteAccount();
    expect(result.error?.message).toBe('Could not find the function public.delete_current_user');
    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(useAuthStore.getState().user?.id).toBe('u1');
  });

  it('verifyDeletionSession authorizes only fresh otp/magiclink amr sessions and sanitizePersistedAuthUser strips sensitive fields', async () => {
    const { sanitizePersistedAuthUser } = await import('@/stores/useAuthStore');
    const nowSec = Math.floor(Date.now() / 1000);

    mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
      data: { currentAuthenticationMethods: [{ method: 'otp', timestamp: nowSec - 60 }] },
      error: null,
    });
    expect(await useAuthStore.getState().verifyDeletionSession()).toBe(true);

    mockGetAuthenticatorAssuranceLevel.mockResolvedValueOnce({
      data: { currentAuthenticationMethods: [{ method: 'password', timestamp: nowSec - 60 }] },
      error: null,
    });
    expect(await useAuthStore.getState().verifyDeletionSession()).toBe(false);

    const sanitized = sanitizePersistedAuthUser({
      id: 'u-min',
      email: 'scholar@bookarium.test',
      email_confirmed_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      phone: '+15551234567',
      recovery_sent_at: '2026-11-30T10:00:00Z',
      identities: [{ id: 'google-sub-secret', identity_data: { sub: '123' } }],
      app_metadata: { provider: 'google', providers: ['google', 'email'], extra_claim: 'secret' },
      user_metadata: { display_name: 'Jane', avatar_url: 'https://lh3.example/photo.jpg', sub: '123' },
      aud: 'authenticated',
    } as any);
    expect(sanitized?.id).toBe('u-min');
    expect(sanitized?.email).toBe('scholar@bookarium.test');
    expect(sanitized?.user_metadata).toEqual({ display_name: 'Jane' });
    expect(sanitized?.app_metadata).toEqual({ provider: 'google', providers: ['google', 'email'] });
    expect((sanitized as unknown as Record<string, unknown>).identities).toBeUndefined();
    expect((sanitized as unknown as Record<string, unknown>).phone).toBeUndefined();
    expect((sanitized as unknown as Record<string, unknown>).recovery_sent_at).toBeUndefined();
  });

  it('deleteAccount finishes local teardown cleanly even if global signOut rejects after RPC cascade', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'reader@bookarium.test' } as any,
      profile: { id: 'u1', display_name: 'Reader' } as any,
    });
    localStorage.setItem('bookarium-extracted-passages-v1', JSON.stringify({ '1342': { updatedAt: 1, quotes: [] } }));
    localStorage.setItem('bookarium-quote-enriched-books-v1', JSON.stringify({ updatedAt: 1, books: [] }));

    mockFrom.mockImplementation(() => ({
      delete: vi.fn().mockReturnValue({
        or: vi.fn().mockResolvedValue({ error: null }),
        eq: vi.fn().mockResolvedValue({ error: null }),
      }),
    }));
    mockRpc.mockResolvedValue({ data: null, error: null });
    mockSignOut.mockRejectedValueOnce(new Error('User from sub claim in JWT does not exist'));

    const result = await useAuthStore.getState().deleteAccount();
    expect(result.error).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(localStorage.getItem('bookarium-extracted-passages-v1')).toBeNull();
    expect(localStorage.getItem('bookarium-quote-enriched-books-v1')).toBeNull();
  });

  it('requestAccountDeletion and deleteAccount fail cleanly when offline', async () => {
    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    try {
      useAuthStore.setState({
        user: { id: 'u1', email: 'reader@bookarium.test' } as any,
      });

      const reqResult = await useAuthStore.getState().requestAccountDeletion();
      expect(reqResult.error?.message).toMatch(/offline/i);
      expect(mockSignInWithOtp).not.toHaveBeenCalled();

      const delResult = await useAuthStore.getState().deleteAccount();
      expect(delResult.error?.message).toMatch(/offline/i);
      expect(mockRpc).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
    }
  });

  it('clearGuestDeviceData wipes local stores, IndexedDB books, and quote caches without Supabase calls', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const { useThemeStore } = await import('@/stores/useThemeStore');
    const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
    const { useReaderStore } = await import('@/stores/useReaderStore');
    const clearOfflineSpy = vi.spyOn(offlineStorage, 'clearAllOfflineBooks').mockResolvedValue(undefined);
    localStorage.setItem('bookarium-extracted-passages-v1', JSON.stringify({ '1342': { updatedAt: 1, quotes: [] } }));
    localStorage.setItem('bookarium-quote-enriched-books-v1', JSON.stringify({ updatedAt: 1, books: [] }));
    useThemeStore.setState({ theme: 'dark' });
    usePreferencesStore.setState({ stickyScrollEnabled: false, speechRate: 1.5 });
    useReaderStore.setState({ fontSize: 24, brightness: 75 });
    useAuthStore.setState({ user: null, profile: null });

    await useAuthStore.getState().clearGuestDeviceData();

    expect(mockFrom).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(clearOfflineSpy).toHaveBeenCalled();
    expect(useThemeStore.getState().theme).toBe('light');
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(true);
    expect(useReaderStore.getState().fontSize).toBe(18);
    expect(localStorage.getItem('bookarium-extracted-passages-v1')).toBeNull();
    expect(localStorage.getItem('bookarium-quote-enriched-books-v1')).toBeNull();
  });

  describe('validateUsername', () => {
    it('rejects empty or whitespace-only username', () => {
      expect(validateUsername('').isValid).toBe(false);
      expect(validateUsername('   ').isValid).toBe(false);
      expect(validateUsername('').error).toContain('cannot be empty');
    });

    it('rejects username shorter than 3 characters', () => {
      expect(validateUsername('ab').isValid).toBe(false);
      expect(validateUsername('a').isValid).toBe(false);
      expect(validateUsername('ab').error).toContain('at least 3 characters');
    });

    it('rejects username longer than 30 characters', () => {
      const longUsername = 'a'.repeat(31);
      expect(validateUsername(longUsername).isValid).toBe(false);
      expect(validateUsername(longUsername).error).toContain('cannot exceed 30');
    });

    it('rejects invalid characters like spaces or special symbols', () => {
      expect(validateUsername('john doe').isValid).toBe(false);
      expect(validateUsername('scholar@book').isValid).toBe(false);
      expect(validateUsername('user!name').isValid).toBe(false);
    });

    it('accepts valid alphanumeric handles with underscores and hyphens', () => {
      expect(validateUsername('jane_austen').isValid).toBe(true);
      expect(validateUsername('book-lover-42').isValid).toBe(true);
      expect(validateUsername('Scholar123').isValid).toBe(true);
      expect(validateUsername('jane_austen').error).toBeNull();
    });
  });

  describe('updateProfile with public scholar settings', () => {
    it('rejects update when username is invalid', async () => {
      useAuthStore.setState({ user: { id: 'u1' } as any });
      const res = await useAuthStore.getState().updateProfile({ username: 'ab' });
      expect(res.error).toBeDefined();
      expect(res.error?.message).toContain('at least 3 characters');
    });

    it('normalizes username to lowercase and updates public profile preferences', async () => {
      useAuthStore.setState({
        user: { id: 'user-scholar' } as any,
        profile: { id: 'user-scholar', display_name: 'Scholar One' } as any,
      });

      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValue({
        update: mockUpdate,
      });

      mockRpc.mockResolvedValueOnce({
        data: [{ status: 'updated', username: 'jane_austen' }],
        error: null,
      });
      const res = await useAuthStore.getState().updateProfile({
        username: '  Jane_Austen  ',
        bio: 'Passionate reader of 19th-century classics.',
        is_public: true,
        show_streak: true,
        show_challenge: false,
        show_bookshelves: true,
      });

      expect(res.error).toBeNull();
      expect(mockRpc).toHaveBeenCalledWith('update_scholar_username', {
        new_username: 'jane_austen',
      });
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          bio: 'Passionate reader of 19th-century classics.',
          is_public: true,
          show_streak: true,
          show_challenge: false,
          show_bookshelves: true,
        })
      );
      expect(mockUpdate.mock.calls[0]?.[0]).not.toHaveProperty('username');

      const state = useAuthStore.getState();
      expect(state.profile?.username).toBe('jane_austen');
      expect(state.profile?.bio).toBe('Passionate reader of 19th-century classics.');
      expect(state.profile?.is_public).toBe(true);
      expect(state.profile?.show_challenge).toBe(false);
    });

    it('normalizes empty string username to null', async () => {
      useAuthStore.setState({
        user: { id: 'user-scholar' } as any,
        profile: { id: 'user-scholar', username: 'old_handle' } as any,
      });

      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockReturnValue({
        update: mockUpdate,
      });

      mockRpc.mockResolvedValueOnce({
        data: [{ status: 'cleared', username: null }],
        error: null,
      });
      const res = await useAuthStore.getState().updateProfile({
        username: '',
      });

      expect(res.error).toBeNull();
      expect(mockRpc).toHaveBeenCalledWith('update_scholar_username', {
        new_username: null,
      });
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(useAuthStore.getState().profile?.username).toBeNull();
    });
  });

  describe('signOut', () => {
    it('signs out from Supabase, clears user profile, flushes outboxes, and resets all 6 local user stores', async () => {
      const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
      const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
      const { useHabitsStore } = await import('@/stores/useHabitsStore');
      const { useAccoladesStore } = await import('@/stores/useAccoladesStore');
      const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
      const { useReaderStore } = await import('@/stores/useReaderStore');
      const flushOutboxSpy = vi.spyOn(useBookshelfStore.getState(), 'flushOutbox').mockResolvedValue(undefined);
      const flushAnnotationOutboxSpy = vi.spyOn(useAnnotationStore.getState(), 'flushOutbox').mockResolvedValue(undefined);
      const clearBookshelfSpy = vi.spyOn(useBookshelfStore.getState(), 'clearBookshelf');
      const clearAnnotationsSpy = vi.spyOn(useAnnotationStore.getState(), 'clearAllAnnotations');
      const resetHabitsSpy = vi.spyOn(useHabitsStore.getState(), 'resetHabits');
      const resetAccoladesSpy = vi.spyOn(useAccoladesStore.getState(), 'resetAccolades');
      const clearFellowshipStateSpy = vi.spyOn(useFellowshipStore.getState(), 'clearFellowshipState');
      const resetReaderSessionSpy = vi.spyOn(useReaderStore.getState(), 'resetReaderSession');

      useAuthStore.setState({
        user: { id: 'user-to-logout' } as any,
        profile: { id: 'user-to-logout', display_name: 'Logged Out User' } as any,
      });

      await useAuthStore.getState().signOut();

      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(flushOutboxSpy).toHaveBeenCalledWith('user-to-logout');
      expect(flushAnnotationOutboxSpy).toHaveBeenCalledWith('user-to-logout');
      expect(clearBookshelfSpy).toHaveBeenCalled();
      expect(clearAnnotationsSpy).toHaveBeenCalled();
      expect(resetHabitsSpy).toHaveBeenCalled();
      expect(resetAccoladesSpy).toHaveBeenCalled();
      expect(clearFellowshipStateSpy).toHaveBeenCalled();
      expect(resetReaderSessionSpy).toHaveBeenCalled();
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().profile).toBeNull();
    });

    it('supports explicit global signOut, signOutOtherDevices, listActiveSessions, and revokeSession', async () => {
      mockSignOut.mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'user-sessions-1', email: 'reader@bookarium.test' } as any,
        profile: { id: 'user-sessions-1', display_name: 'Reader One' } as any,
      });

      // 1. signOutOtherDevices keeps current user intact and uses scope: 'others'
      const othersRes = await useAuthStore.getState().signOutOtherDevices();
      expect(othersRes.error).toBeNull();
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'others' });
      expect(useAuthStore.getState().user?.id).toBe('user-sessions-1');

      mockSignOut.mockResolvedValueOnce({ error: { message: 'Others failed' } });
      const othersErrRes = await useAuthStore.getState().signOutOtherDevices();
      expect(othersErrRes.error?.message).toBe('Others failed');

      // 2. listActiveSessions maps returned rows cleanly including masked ipAddress
      mockRpc.mockResolvedValueOnce({
        data: [
          {
            id: 'sess-current',
            user_agent: 'Mozilla/5.0 Chrome/130',
            ip_address: '203.0.113.x',
            created_at: '2026-11-14T10:00:00Z',
            updated_at: '2026-11-14T10:30:00Z',
            refreshed_at: '2026-11-14T10:45:00Z',
            not_after: null,
            is_current: true,
          },
        ],
        error: null,
      });
      const listRes = await useAuthStore.getState().listActiveSessions();
      expect(mockRpc).toHaveBeenCalledWith('get_active_sessions');
      expect(listRes.error).toBeNull();
      expect(listRes.sessions).toEqual([
        {
          id: 'sess-current',
          userAgent: 'Mozilla/5.0 Chrome/130',
          ipAddress: '203.0.113.x',
          createdAt: '2026-11-14T10:00:00Z',
          updatedAt: '2026-11-14T10:30:00Z',
          refreshedAt: '2026-11-14T10:45:00Z',
          notAfter: null,
          isCurrent: true,
        },
      ]);

      // PGRST202 unavailable RPC degrades gracefully without surfacing fatal error
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST202', message: 'Could not find the function public.get_active_sessions' },
      });
      const rpcMissingRes = await useAuthStore.getState().listActiveSessions();
      expect(rpcMissingRes).toEqual({
        sessions: [],
        error: null,
        isRpcUnavailable: true,
      });

      // Unexpected RPC error surfaces error cleanly
      mockRpc.mockResolvedValueOnce({
        data: null,
        error: { code: '50000', message: 'Database unavailable' },
      });
      const rpcErrRes = await useAuthStore.getState().listActiveSessions();
      expect(rpcErrRes.sessions).toEqual([]);
      expect(rpcErrRes.error?.message).toBe('Database unavailable');

      // 3. revokeSession invokes public.revoke_user_session RPC
      mockRpc.mockResolvedValueOnce({ data: true, error: null });
      const revokeRes = await useAuthStore.getState().revokeSession('sess-other');
      expect(mockRpc).toHaveBeenCalledWith('revoke_user_session', {
        target_session_id: 'sess-other',
      });
      expect(revokeRes.error).toBeNull();

      mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'Revoke failed' } });
      const revokeErrRes = await useAuthStore.getState().revokeSession('sess-other');
      expect(revokeErrRes.error?.message).toBe('Revoke failed');

      // 4. Explicit global signOut clears user and invokes scope: 'global'
      await useAuthStore.getState().signOut('global');
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'global' });
      expect(useAuthStore.getState().user).toBeNull();
    });
  });

  describe('offline-first auth & profile sync', () => {
    it('preserves persisted user and profile when initializeAuth runs offline', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
      useAuthStore.setState({
        user: { id: 'offline-user', email: 'offline@bookarium.test' } as any,
        profile: { id: 'offline-user', display_name: 'Offline Scholar' } as any,
        isLoading: true,
      });
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Network error' } });
      mockOnAuthStateChange.mockImplementationOnce((cb: any) => {
        cb('INITIAL_SESSION', null);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      try {
        useAuthStore.getState().initializeAuth();
        await Promise.resolve();

        expect(useAuthStore.getState().user?.id).toBe('offline-user');
        expect(useAuthStore.getState().profile?.display_name).toBe('Offline Scholar');
        expect(useAuthStore.getState().isLoading).toBe(false);
      } finally {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      }
    });

    it('preserves session user on transient network/reload errors while online and clears only on definitive 401/session_not_found errors', async () => {
      expect(isDefinitiveAuthInvalidError(null)).toBe(false);
      expect(isDefinitiveAuthInvalidError({ message: 'Failed to fetch', status: 0 })).toBe(false);
      expect(isDefinitiveAuthInvalidError({ status: 401 })).toBe(true);
      expect(isDefinitiveAuthInvalidError({ code: 'session_not_found' })).toBe(true);
      expect(isDefinitiveAuthInvalidError({ name: 'AuthSessionMissingError' })).toBe(true);

      const clientModule = await import('@/lib/supabase/client');
      const mockGetSession = vi.fn().mockResolvedValue({
        data: { session: { user: { id: 'oauth-user', email: 'oauth@bookarium.test' } } },
        error: null,
      });

      const createClientSpy = vi.spyOn(clientModule, 'createClient').mockImplementation(
        () =>
          ({
            auth: {
              getSession: mockGetSession,
              getUser: mockGetUser,
              onAuthStateChange: mockOnAuthStateChange,
            },
            from: mockFrom,
            rpc: mockRpc,
          }) as unknown as ReturnType<typeof clientModule.createClient>
      );

      let authCallback: ((event: string, session: unknown) => void) | undefined;
      mockOnAuthStateChange.mockImplementation((cb: (event: string, session: unknown) => void) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      try {
        // 1. Transient error (e.g. aborted fetch during deployment reload) + INITIAL_SESSION null race
        useAuthStore.setState({
          user: { id: 'oauth-user', email: 'oauth@bookarium.test' } as never,
          profile: { id: 'oauth-user', display_name: 'OAuth Scholar' } as never,
          isLoading: true,
        });
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 },
        });
        mockFrom.mockReturnValueOnce({
          select: vi.fn().mockReturnValueOnce({
            eq: vi.fn().mockReturnValueOnce({
              single: vi.fn().mockResolvedValueOnce({
                data: { id: 'oauth-user', display_name: 'OAuth Scholar' },
                error: null,
              }),
            }),
          }),
        });

        useAuthStore.getState().initializeAuth();
        authCallback?.('INITIAL_SESSION', null);

        await vi.waitFor(() => {
          expect(useAuthStore.getState().isLoading).toBe(false);
        });
        expect(useAuthStore.getState().user?.id).toBe('oauth-user');
        expect(useAuthStore.getState().profile?.display_name).toBe('OAuth Scholar');

        // 2. Definitive 401 session_not_found error clears the invalid session
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { status: 401, code: 'session_not_found', message: 'Session not found' },
        });

        useAuthStore.getState().initializeAuth();
        await vi.waitFor(() => {
          expect(useAuthStore.getState().user).toBeNull();
        });
        expect(useAuthStore.getState().profile).toBeNull();
      } finally {
        createClientSpy.mockRestore();
      }
    });

    it('updates profile optimistically offline and flushes pendingProfileUpdates on syncWithCloud when online', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
      useAuthStore.setState({
        user: { id: 'offline-user', email: 'offline@bookarium.test' } as any,
        profile: { id: 'offline-user', display_name: 'Before Offline Edit', is_public: false } as any,
        pendingProfileUpdates: null,
      });

      const res = await useAuthStore.getState().updateProfile({
        display_name: 'Edited Offline',
        bio: 'Offline biography note',
        bio_book_id: 1342,
        bio_book_title: 'Pride and Prejudice',
        bio_book_author: 'Jane Austen',
        is_public: true,
      });

      expect(res.error).toBeNull();
      expect(useAuthStore.getState().profile?.display_name).toBe('Edited Offline');
      expect(useAuthStore.getState().profile?.bio).toBe('Offline biography note');
      expect(useAuthStore.getState().profile?.bio_book_id).toBe(1342);
      expect(useAuthStore.getState().pendingProfileUpdates).toEqual({
        userId: 'offline-user',
        patch: expect.objectContaining({
          display_name: 'Edited Offline',
          bio: 'Offline biography note',
          bio_book_id: 1342,
          bio_book_title: 'Pride and Prejudice',
          bio_book_author: 'Jane Austen',
          is_public: true,
        }),
      });

      // Reconnect and syncWithCloud
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq });
      const mockSelectSingle = vi.fn().mockResolvedValue({
        data: {
          id: 'offline-user',
          display_name: 'Edited Offline',
          bio: 'Offline biography note',
          is_public: true,
        },
        error: null,
      });
      mockFrom.mockImplementation(() => ({
        update: mockUpdate,
        select: () => ({ eq: () => ({ single: mockSelectSingle }) }),
      }));

      await useAuthStore.getState().syncWithCloud('offline-user');

      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          display_name: 'Edited Offline',
          bio: 'Offline biography note',
          is_public: true,
        })
      );
      expect(useAuthStore.getState().pendingProfileUpdates).toBeNull();
    });

    it('honors opt-in minSyncIntervalMs cooldown on clean syncWithCloud while bypassing on pending updates or omitted options', async () => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
      useAuthStore.setState({
        user: { id: 'auth-cooldown-user', email: 'cooldown@bookarium.test' } as any,
        profile: null,
        pendingProfileUpdates: null,
      });

      const mockSingle = vi.fn().mockResolvedValue({
        data: { id: 'auth-cooldown-user', display_name: 'Cooldown Scholar', is_public: false },
        error: null,
      });
      const mockUpdateEq = vi.fn().mockResolvedValue({ error: null });
      mockFrom.mockImplementation(() => ({
        select: () => ({ eq: () => ({ single: mockSingle }) }),
        update: () => ({ eq: mockUpdateEq }),
      }));

      try {
        await useAuthStore.getState().fetchProfile();
        expect(mockSingle).toHaveBeenCalledTimes(1);

        // Immediate passive syncWithCloud respects minSyncIntervalMs cooldown
        await useAuthStore.getState().syncWithCloud('auth-cooldown-user', { minSyncIntervalMs: 15_000 });
        expect(mockSingle).toHaveBeenCalledTimes(1);

        // Direct unthrottled syncWithCloud without options bypasses cooldown
        await useAuthStore.getState().syncWithCloud('auth-cooldown-user');
        expect(mockSingle).toHaveBeenCalledTimes(2);

        // Pending offline updates bypass minSyncIntervalMs cooldown cleanly
        useAuthStore.setState({
          pendingProfileUpdates: {
            userId: 'auth-cooldown-user',
            patch: { bio: 'Pending flush' },
          },
        });
        await useAuthStore.getState().syncWithCloud('auth-cooldown-user', { minSyncIntervalMs: 15_000 });
        expect(mockUpdateEq).toHaveBeenCalledTimes(1);
        expect(mockSingle).toHaveBeenCalledTimes(3);
      } finally {
        useAuthStore.setState({ pendingProfileUpdates: null });
      }
    });

    it('forwards optional Cloudflare Turnstile captchaToken across auth actions', async () => {
      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: { id: 'u-cap', email: 'cap@bookarium.test' } },
        error: null,
      });
      await useAuthStore
        .getState()
        .signInWithPassword('cap@bookarium.test', 'secret123', 'cf-token-signin');
      expect(mockSignInWithPassword).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'cap@bookarium.test',
          password: 'secret123',
          options: { captchaToken: 'cf-token-signin' },
        })
      );

      mockSignUp.mockResolvedValueOnce({
        data: { user: { id: 'u-cap' }, session: null },
        error: null,
      });
      await useAuthStore
        .getState()
        .signUpWithPassword('cap@bookarium.test', 'secret123', 'Jane', 'cf-token-signup');
      expect(mockSignUp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'cap@bookarium.test',
          options: expect.objectContaining({ captchaToken: 'cf-token-signup' }),
        })
      );

      mockResend.mockResolvedValueOnce({ error: null });
      await useAuthStore
        .getState()
        .resendVerificationEmail('cap@bookarium.test', 'cf-token-resend');
      expect(mockResend).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'cap@bookarium.test',
          options: expect.objectContaining({ captchaToken: 'cf-token-resend' }),
        })
      );

      mockSignInWithOtp.mockResolvedValueOnce({ error: null });
      await useAuthStore.getState().signInWithOtp('cap@bookarium.test', 'cf-token-otp');
      expect(mockSignInWithOtp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'cap@bookarium.test',
          options: expect.objectContaining({ captchaToken: 'cf-token-otp' }),
        })
      );

      mockResetPasswordForEmail.mockResolvedValueOnce({ error: null });
      await useAuthStore
        .getState()
        .resetPasswordForEmail('cap@bookarium.test', 'cf-token-reset');
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
        'cap@bookarium.test',
        expect.objectContaining({ captchaToken: 'cf-token-reset' })
      );
    });
  });

  describe('Auth & sync coalescing guarantees', () => {
    it('coalesces overlapping Strict-Mode initializeAuth calls onto one getUser request and resets on settle', async () => {
      let resolveUser!: (val: { data: { user: { id: string; email: string } | null }; error: null }) => void;
      const pendingGetUser = new Promise<{
        data: { user: { id: string; email: string } | null };
        error: null;
      }>((resolve) => {
        resolveUser = resolve;
      });

      mockGetUser
        .mockReturnValueOnce(pendingGetUser)
        .mockResolvedValueOnce({ data: { user: null }, error: null });
      mockOnAuthStateChange.mockImplementation(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      }));
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({
              data: { id: 'strict-user', display_name: 'Strict Scholar' },
              error: null,
            }),
          }),
        }),
      });

      const unsub1 = useAuthStore.getState().initializeAuth();
      unsub1();
      useAuthStore.getState().initializeAuth();

      expect(mockGetUser).toHaveBeenCalledTimes(1);

      resolveUser({
        data: { user: { id: 'strict-user', email: 'strict@bookarium.test' } },
        error: null,
      });

      await vi.waitFor(() => {
        expect(useAuthStore.getState().isLoading).toBe(false);
        expect(useAuthStore.getState().user?.id).toBe('strict-user');
      });

      // After settlement, a subsequent sequential initializeAuth call runs normally
      useAuthStore.getState().initializeAuth();
      await vi.waitFor(() => {
        expect(mockGetUser).toHaveBeenCalledTimes(2);
      });
    });

    it('skips duplicate INITIAL_SESSION profile fetch while checkInitialUser is still pending', async () => {
      let resolveUser!: (val: { data: { user: { id: string; email: string } }; error: null }) => void;
      const pendingUser = new Promise<{
        data: { user: { id: string; email: string } };
        error: null;
      }>((resolve) => {
        resolveUser = resolve;
      });

      const profileSingleMock = vi.fn().mockResolvedValue({
        data: { id: 'init-user', display_name: 'Init Scholar' },
        error: null,
      });
      mockFrom.mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: profileSingleMock,
          }),
        }),
      });

      let capturedCallback: ((event: string, session: unknown) => void) | undefined;
      mockOnAuthStateChange.mockImplementation((cb) => {
        capturedCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      mockGetUser.mockReturnValueOnce(pendingUser);

      useAuthStore.getState().initializeAuth();

      // Concurrent INITIAL_SESSION with truthy session while checkInitialUser is pending is suppressed
      capturedCallback?.('INITIAL_SESSION', {
        user: { id: 'init-user', email: 'init@bookarium.test' },
      });
      expect(profileSingleMock).not.toHaveBeenCalled();

      resolveUser({
        data: { user: { id: 'init-user', email: 'init@bookarium.test' } },
        error: null,
      });

      await vi.waitFor(() => {
        expect(profileSingleMock).toHaveBeenCalledTimes(1);
        expect(useAuthStore.getState().profile?.display_name).toBe('Init Scholar');
      });
    });

    it('coalesces concurrent fetchProfile calls per user without suppressing subsequent sequential fetches', async () => {
      let resolveRpc!: (val: { data: { id: string; display_name: string }[]; error: null }) => void;
      mockRpc
        .mockReturnValueOnce(
          new Promise<{ data: { id: string; display_name: string }[]; error: null }>((resolve) => {
            resolveRpc = resolve;
          })
        )
        .mockResolvedValueOnce({
          data: [{ id: 'prof-user', display_name: 'Fresh Refetch' }],
          error: null,
        });

      useAuthStore.setState({
        user: { id: 'prof-user', email: 'prof@bookarium.test' } as unknown as NonNullable<
          ReturnType<typeof useAuthStore.getState>['user']
        >,
      });

      const p1 = useAuthStore.getState().fetchProfile();
      const p2 = useAuthStore.getState().fetchProfile();
      expect(p1).toBe(p2);
      expect(mockRpc).toHaveBeenCalledTimes(1);
      expect(mockRpc).toHaveBeenCalledWith('get_own_profile');

      resolveRpc({ data: [{ id: 'prof-user', display_name: 'Initial Fetch' }], error: null });
      await p1;
      expect(useAuthStore.getState().profile?.display_name).toBe('Initial Fetch');

      // Sequential follow-up executes immediately without TTL suppression
      await useAuthStore.getState().fetchProfile();
      expect(mockRpc).toHaveBeenCalledTimes(2);
      expect(useAuthStore.getState().profile?.display_name).toBe('Fresh Refetch');
    });

    it('falls back to the explicit 15-column public.profiles projection (never select *) when get_own_profile returns empty', async () => {
      mockRpc.mockResolvedValueOnce({ data: [], error: null });
      const selectSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({
            data: { id: 'prof-fallback', display_name: 'Explicit Projection' },
            error: null,
          }),
        }),
      });
      mockFrom.mockReturnValueOnce({ select: selectSpy });

      useAuthStore.setState({
        user: { id: 'prof-fallback', email: 'fallback@bookarium.test' } as unknown as NonNullable<
          ReturnType<typeof useAuthStore.getState>['user']
        >,
      });

      await useAuthStore.getState().fetchProfile();
      expect(selectSpy).toHaveBeenCalledTimes(1);
      const selectedCols = String(selectSpy.mock.calls[0]?.[0] || '');
      expect(selectedCols).not.toBe('*');
      expect(selectedCols).not.toContain('preferences');
      expect(selectedCols).toContain('display_name');
      expect(selectedCols).toContain('show_custom_shelves');
      expect(useAuthStore.getState().profile?.display_name).toBe('Explicit Projection');
    });

    it('coalesceInFlightByUser collapses passive callers and executes one trailing pass when marked dirty', async () => {
      const inFlight = new Map<string, Promise<void>>();
      const dirtyUsers = new Set<string>();
      let calls = 0;
      let releaseFirst!: () => void;

      const runFirst = coalesceInFlightByUser(
        inFlight,
        'u-helper',
        async () => {
          calls += 1;
          if (calls === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          }
        },
        dirtyUsers
      );
      const runPassiveJoin = coalesceInFlightByUser(
        inFlight,
        'u-helper',
        async () => {
          calls += 1;
        },
        dirtyUsers
      );

      expect(runPassiveJoin).toBe(runFirst);
      expect(calls).toBe(1);

      // Simulate a local write arriving mid-flight
      dirtyUsers.add('u-helper');
      releaseFirst();
      await runFirst;

      expect(calls).toBe(2);
      expect(inFlight.size).toBe(0);
      expect(dirtyUsers.size).toBe(0);
    });
  });

  describe('Active Device Session Hardening (verifyActiveSessionValidity & reconcileClientSessionOrigin)', () => {
    it('enforces 5m cooldown, preserves transient errors offline/5xx, and tears down local state on 403 session_not_found', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-14T12:00:00Z'));
      const originalOnline = navigator.onLine;
      mockGetUser.mockReset();
      mockSignOut.mockReset();

      try {
        useAuthStore.setState({
          user: { id: 'u-verify-1', email: 'reader@bookarium.test' } as never,
          profile: { id: 'u-verify-1', display_name: 'Reader' } as never,
        });

        // 1. Offline skips network verification and preserves signed-in state
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ force: true })).toBe(true);
        expect(mockGetUser).not.toHaveBeenCalled();

        // 2. Online forced check with valid user triggers getUser and updates cooldown
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        mockGetUser.mockResolvedValueOnce({
          data: { user: { id: 'u-verify-1', email: 'reader@bookarium.test' } },
          error: null,
        });
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ force: true })).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        // 3. Immediate unforced call within 5m cooldown is skipped
        expect(SESSION_VALIDITY_CHECK_COOLDOWN_MS).toBe(300_000);
        expect(await useAuthStore.getState().verifyActiveSessionValidity()).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        // 4. Advancing > 5m allows unforced check; transient 500 error preserves signed-in state
        vi.advanceTimersByTime(SESSION_VALIDITY_CHECK_COOLDOWN_MS + 500);
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { status: 500, message: 'Upstream timeout' },
        });
        expect(await useAuthStore.getState().verifyActiveSessionValidity()).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(2);
        expect(useAuthStore.getState().user?.id).toBe('u-verify-1');

        // 5. Definitive 403 session_not_found tears down user/profile and calls local signOut
        mockSignOut.mockResolvedValueOnce({ error: null });
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { status: 403, code: 'session_not_found', message: 'Session not found' },
        });
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ force: true })).toBe(false);
        expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
        expect(useAuthStore.getState().user).toBeNull();
        expect(useAuthStore.getState().profile).toBeNull();
      } finally {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
        vi.useRealTimers();
      }
    });

    it('reconciles browser IP/UA via bookarium-client-ip-sync cookie while skipping offline or recovery flows', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-14T13:00:00Z'));
      const originalOnline = navigator.onLine;
      const originalHref = window.location.href;
      mockRefreshSession.mockReset();

      try {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        useAuthStore.setState({
          user: { id: 'u-ip-1', email: 'ip@bookarium.test' } as never,
          isPasswordRecovery: false,
        });

        // Skips refresh when recovery mode is active, while clearing the sync cookie
        useAuthStore.setState({ isPasswordRecovery: true });
        document.cookie = 'bookarium-client-ip-sync=1; path=/';
        await useAuthStore.getState().reconcileClientSessionOrigin();
        expect(mockRefreshSession).not.toHaveBeenCalled();
        expect(document.cookie).not.toContain('bookarium-client-ip-sync=1');

        // Normal authenticated hydration clears cookie and invokes non-blocking refreshSession
        useAuthStore.setState({ isPasswordRecovery: false });
        vi.advanceTimersByTime(11_000);
        document.cookie = 'bookarium-client-ip-sync=1; path=/';
        mockRefreshSession.mockResolvedValueOnce({ data: { session: {} }, error: null });
        await useAuthStore.getState().reconcileClientSessionOrigin();
        expect(mockRefreshSession).toHaveBeenCalledTimes(1);
        expect(document.cookie).not.toContain('bookarium-client-ip-sync=1');

        // Also skips when offline even if cookie is present
        vi.advanceTimersByTime(11_000);
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
        document.cookie = 'bookarium-client-ip-sync=1; path=/';
        await useAuthStore.getState().reconcileClientSessionOrigin();
        expect(mockRefreshSession).toHaveBeenCalledTimes(1);
      } finally {
        document.cookie = 'bookarium-client-ip-sync=; max-age=0; path=/';
        window.history.replaceState({}, '', originalHref);
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
        vi.useRealTimers();
      }
    });

    it('rejects revokeSession when RPC returns false and triggers dead-session checks on listActiveSessions / signOutOtherDevices', async () => {
      const originalOnline = navigator.onLine;
      mockRpc.mockReset();
      mockGetUser.mockReset();
      mockSignOut.mockReset();

      try {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        useAuthStore.setState({
          user: { id: 'u-rpc-1', email: 'rpc@bookarium.test' } as never,
        });

        // 1. revokeSession rejects explicit boolean false cleanly
        mockRpc.mockResolvedValueOnce({ data: false, error: null });
        const revokeRes = await useAuthStore.getState().revokeSession('sess-gone');
        expect(revokeRes.error?.message).toMatch(/already ended/i);

        // 2. listActiveSessions verifies active session when isCurrent is absent and clears on 403
        mockRpc.mockResolvedValueOnce({
          data: [
            {
              id: 'sess-other',
              user_agent: 'Mozilla/5.0 Chrome/130',
              ip_address: '203.0.113.x',
              created_at: '2026-11-14T10:00:00Z',
              updated_at: '2026-11-14T10:00:00Z',
              refreshed_at: null,
              not_after: null,
              is_current: false,
            },
          ],
          error: null,
        });
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { status: 403, code: 'session_not_found', message: 'Session not found' },
        });
        mockSignOut.mockResolvedValueOnce({ error: null });
        const listRes = await useAuthStore.getState().listActiveSessions();
        expect(listRes.error?.message).toMatch(/has ended/i);
        expect(useAuthStore.getState().user).toBeNull();

        // 3. signOutOtherDevices detects dead current session after scope=others
        useAuthStore.setState({
          user: { id: 'u-rpc-2', email: 'rpc2@bookarium.test' } as never,
        });
        mockSignOut.mockResolvedValueOnce({ error: null });
        mockGetUser.mockResolvedValueOnce({
          data: { user: null },
          error: { status: 403, code: 'session_not_found', message: 'Session not found' },
        });
        mockSignOut.mockResolvedValueOnce({ error: null });
        const othersRes = await useAuthStore.getState().signOutOtherDevices();
        expect(othersRes.error?.message).toMatch(/already ended/i);
        expect(useAuthStore.getState().user).toBeNull();
      } finally {
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
      }
    });

    it('completes interrupted store cleanup on reload via PENDING_STORE_CLEANUP while keeping guest and offline data untouched', async () => {
      const [
        { STORAGE_KEYS },
        { useBookshelfStore },
        { useAnnotationStore },
        { useReaderStore },
      ] = await Promise.all([
        import('@/config/site-config'),
        import('@/stores/useBookshelfStore'),
        import('@/stores/useAnnotationStore'),
        import('@/stores/useReaderStore'),
      ]);

      mockOnAuthStateChange.mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      });

      const sampleBook = {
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
      };
      const sampleAnnotation = {
        id: 'ann-reload-1',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Truth',
        color: 'amber' as const,
        note: 'Opening line',
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      };
      const samplePosition = {
        chapterIndex: 0,
        chapterPage: 2,
        globalPage: 2,
        bookmarkRow: 4,
        bookmarkText: 'universally acknowledged',
        lastReadAt: '2026-11-15T00:00:00Z',
        bookTitle: 'Pride and Prejudice',
      };

      // 1. Anonymous guest without PENDING_STORE_CLEANUP retains local stores across initializeAuth()
      useAuthStore.setState({ user: null, profile: null, isLoading: true });
      useBookshelfStore.setState({ savedBooks: [sampleBook], favoriteBookIds: [1342] });
      useAnnotationStore.setState({ annotations: [sampleAnnotation] });
      useReaderStore.setState({
        readingProgress: { 1342: 25 },
        readingPositions: { 1342: samplePosition },
      });
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

      useAuthStore.getState().initializeAuth();
      await vi.waitFor(() => {
        expect(useAuthStore.getState().isLoading).toBe(false);
      });
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().favoriteBookIds).toEqual([1342]);
      expect(useAnnotationStore.getState().annotations).toHaveLength(1);
      expect(useReaderStore.getState().readingPositions[1342]).toBeDefined();

      // 2. Stranded stores left after an interrupted reload (user already null + PENDING_STORE_CLEANUP='session')
      localStorage.setItem(STORAGE_KEYS.PENDING_STORE_CLEANUP, 'session');
      useAuthStore.setState({ user: null, profile: null, isLoading: true });
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });

      useAuthStore.getState().initializeAuth();
      await vi.waitFor(() => {
        expect(useAuthStore.getState().isLoading).toBe(false);
      });
      expect(useBookshelfStore.getState().savedBooks).toEqual([]);
      expect(useBookshelfStore.getState().favoriteBookIds).toEqual([]);
      expect(useAnnotationStore.getState().annotations).toEqual([]);
      expect(useReaderStore.getState().readingPositions).toEqual({});
      expect(useReaderStore.getState().readingProgress).toEqual({});
      expect(localStorage.getItem(STORAGE_KEYS.PENDING_STORE_CLEANUP)).toBeNull();
    });

    it('upgrades in-flight non-wipe cleanup to full device wipe across concurrent SIGNED_OUT + wipe recovery and handles getUser errors', async () => {
      const { STORAGE_KEYS } = await import('@/config/site-config');
      const { useThemeStore } = await import('@/stores/useThemeStore');
      const { useReaderStore } = await import('@/stores/useReaderStore');

      let authListener: ((event: string, session: { user: { id: string } } | null) => void) | undefined;
      mockOnAuthStateChange.mockImplementation((cb) => {
        authListener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      const onlineUser = { id: 'user-race-1', email: 'race@bookarium.test' } as never;
      useAuthStore.setState({ user: onlineUser, profile: null, isLoading: false });
      useThemeStore.getState().setTheme('dark');
      useReaderStore.setState({ readingProgress: { 1342: 55 } });

      mockGetUser.mockRejectedValueOnce(new Error('Transient network failure'));
      const cleanup = useAuthStore.getState().initializeAuth();

      await vi.waitFor(() => {
        expect(useAuthStore.getState().isLoading).toBe(false);
      });
      // Cached online/offline user survives transient getUser exception
      expect(useAuthStore.getState().user).toBeTruthy();

      // Trigger TOKEN_REFRESHED custom event & concurrent SIGNED_OUT -> wipe upgrade
      const tokenSpy = vi.fn();
      window.addEventListener('bookarium:auth-token-refreshed', tokenSpy);
      authListener?.('TOKEN_REFRESHED', { user: { id: 'user-race-1' } });
      expect(tokenSpy).toHaveBeenCalledTimes(1);
      window.removeEventListener('bookarium:auth-token-refreshed', tokenSpy);

      // Simultaneous SIGNED_OUT (non-wipe) + pending 'wipe' boot recovery upgrades in-flight cleanup
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
      authListener?.('SIGNED_OUT', null);
      localStorage.setItem(STORAGE_KEYS.PENDING_STORE_CLEANUP, 'wipe');
      const cleanup2 = useAuthStore.getState().initializeAuth();

      await vi.waitFor(() => {
        expect(localStorage.getItem(STORAGE_KEYS.PENDING_STORE_CLEANUP)).toBeNull();
      });
      expect(useThemeStore.getState().theme).toBe('light');
      expect(useReaderStore.getState().readingProgress).toEqual({});

      cleanup();
      cleanup2();
    });
  });

  describe('session validity, recovery, and profile sync guards', () => {
    it('coalesces verifyActiveSessionValidity, catches definitive thrown invalidation, and skips reconcile on ?recovery', async () => {
      const signedInUser = { id: 'user-val-1', email: 'val@bookarium.test' } as never;
      useAuthStore.setState({ user: signedInUser, isPasswordRecovery: false });
      mockSignOut.mockResolvedValue({ error: null });

      let rejectGetUser: ((err: Error) => void) | undefined;
      mockGetUser.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectGetUser = reject;
          })
      );

      const firstPromise = useAuthStore.getState().verifyActiveSessionValidity({ force: true });
      const secondPromise = useAuthStore.getState().verifyActiveSessionValidity({ force: true });
      expect(mockGetUser).toHaveBeenCalledTimes(1);

      rejectGetUser?.(Object.assign(new Error('session_not_found'), { status: 403 }));
      const [firstResult, secondResult] = await Promise.all([firstPromise, secondPromise]);
      expect(firstResult).toBe(false);
      expect(secondResult).toBe(false);
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(useAuthStore.getState().user).toBeNull();

      // Transient error keeps user signed in
      useAuthStore.setState({ user: signedInUser });
      mockGetUser.mockRejectedValueOnce(new Error('ETIMEDOUT'));
      expect(await useAuthStore.getState().verifyActiveSessionValidity({ force: true })).toBe(true);
      expect(useAuthStore.getState().user).toBeTruthy();

      // reconcileClientSessionOrigin skips cleanly on ?recovery=true
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...originalLocation, search: '?recovery=true' },
      });
      try {
        document.cookie = 'bookarium-client-ip-sync=1; path=/';
        await useAuthStore.getState().reconcileClientSessionOrigin();
        expect(mockRefreshSession).not.toHaveBeenCalled();
      } finally {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation,
        });
      }
    });

    it('handles signed-out guards, rpc exceptions, verifyPasswordRecoverySession fallback, and fetchProfile/syncWithCloud outbox flushing', async () => {
      // Signed-out short-circuits
      useAuthStore.setState({ user: null, profile: null, pendingProfileUpdates: null });
      expect((await useAuthStore.getState().signOutOtherDevices()).error?.message).toBe('Not signed in.');
      expect(await useAuthStore.getState().listActiveSessions()).toEqual({ sessions: [], error: null });
      expect((await useAuthStore.getState().revokeSession('sess-1')).error?.message).toBe('Not signed in.');
      await useAuthStore.getState().fetchProfile();
      await useAuthStore.getState().syncWithCloud();

      // Signed-in guard & error resilience paths
      const user = { id: 'user-sync-9', email: 'sync9@bookarium.test' } as never;
      useAuthStore.setState({
        user,
        pendingProfileUpdates: { bio: 'Queued offline bio' } as never,
      });

      expect((await useAuthStore.getState().revokeSession('')).error?.message).toBe(
        'Invalid session identifier.'
      );

      mockSignOut.mockRejectedValueOnce('string-signout-error');
      expect((await useAuthStore.getState().signOutOtherDevices()).error?.message).toBe(
        'string-signout-error'
      );

      mockRpc.mockRejectedValueOnce(new Error('RPC transport dropped'));
      const listedErr = await useAuthStore.getState().listActiveSessions();
      expect(listedErr.sessions).toEqual([]);
      expect(listedErr.error?.message).toBe('RPC transport dropped');

      mockRpc.mockRejectedValueOnce(new Error('Revoke dropped'));
      expect((await useAuthStore.getState().revokeSession('sess-2')).error?.message).toBe(
        'Revoke dropped'
      );

      // verifyPasswordRecoverySession outer catch clears active recovery flag
      useAuthStore.setState({ isPasswordRecovery: true });
      mockGetAuthenticatorAssuranceLevel.mockRejectedValueOnce(new Error('AAL failure'));
      expect(await useAuthStore.getState().verifyPasswordRecoverySession()).toBe(false);
      expect(useAuthStore.getState().isPasswordRecovery).toBe(false);

      // syncWithCloud discards mismatched-user pending updates instead of leaking Account A's patch into Account B
      const eqMock = vi.fn().mockResolvedValue({ error: null });
      const updateMock = vi.fn().mockReturnValue({ eq: eqMock });
      const singleMock = vi.fn().mockResolvedValue({
        data: { id: 'user-sync-9', bio: 'Queued offline bio' },
        error: null,
      });
      const selectEqMock = vi.fn().mockReturnValue({ single: singleMock });
      const selectMock = vi.fn().mockReturnValue({ eq: selectEqMock });
      mockFrom.mockReturnValue({ update: updateMock, select: selectMock });

      await useAuthStore.getState().syncWithCloud('other-target-id');
      expect(updateMock).not.toHaveBeenCalled();
      expect(useAuthStore.getState().pendingProfileUpdates).toBeNull();

      // Strips retired preferred_theme/font_size columns from same-user persisted offline outbox before flushing
      updateMock.mockClear();
      useAuthStore.setState({
        user,
        pendingProfileUpdates: {
          userId: 'user-sync-9',
          patch: {
            preferred_theme: 'dark',
            font_size: 20,
            bio: 'Sanitized offline bio',
            updated_at: '2026-11-28T10:00:00.000Z',
          } as never,
        },
      });
      await useAuthStore.getState().syncWithCloud('user-sync-9');
      expect(updateMock).toHaveBeenCalledWith({
        bio: 'Sanitized offline bio',
        updated_at: '2026-11-28T10:00:00.000Z',
      });
      expect(useAuthStore.getState().pendingProfileUpdates).toBeNull();

      // Clears retired-only offline pendingProfileUpdates without issuing an empty Supabase update
      updateMock.mockClear();
      useAuthStore.setState({
        user,
        pendingProfileUpdates: {
          preferred_theme: 'sepia',
          font_size: 22,
          updated_at: '2026-11-28T10:01:00.000Z',
        } as never,
      });
      await useAuthStore.getState().syncWithCloud('user-sync-9');
      expect(updateMock).not.toHaveBeenCalled();
      expect(useAuthStore.getState().pendingProfileUpdates).toBeNull();
    });

    it('syncAuthCookieHint appends Secure only on https origins', async () => {
      const { syncAuthCookieHint } = await import('./useAuthStore');
      const cookieSetter = vi.spyOn(document, 'cookie', 'set');
      const locationSpy = vi.spyOn(window, 'location', 'get');

      locationSpy.mockReturnValue({ ...window.location, protocol: 'https:' } as Location);
      syncAuthCookieHint(true);
      expect(cookieSetter).toHaveBeenLastCalledWith(
        expect.stringContaining('; SameSite=Lax; Secure')
      );

      locationSpy.mockReturnValue({ ...window.location, protocol: 'http:' } as Location);
      syncAuthCookieHint(false);
      expect(cookieSetter.mock.calls.at(-1)?.[0]).not.toContain('; Secure');

      locationSpy.mockRestore();
      cookieSetter.mockRestore();
    });

    it('clears local auth state and preferencesUpdatedAt on signOut even if Supabase signOut throws, and evicts SW Cache Storage', async () => {
      const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
      usePreferencesStore.getState().setPreferencesUpdatedAt('2026-11-30T10:00:00.000Z');
      useAuthStore.setState({
        user: { id: 'user-shared-1', email: 'a@example.com' } as any,
        profile: { id: 'user-shared-1', username: 'user_a' } as any,
      });

      const deletedUrls: string[] = [];
      const fakeCache = {
        keys: vi.fn().mockResolvedValue([
          new Request('https://bookarium.vercel.app/account'),
          new Request('https://bookarium.vercel.app/?_rsc=abc'),
          new Request('https://bookarium.vercel.app/'),
        ]),
        delete: vi.fn(async (req: Request) => {
          deletedUrls.push(req.url);
          return true;
        }),
      };
      const originalCaches = (globalThis as Record<string, unknown>).caches;
      const deleteCacheMock = vi.fn().mockResolvedValue(true);
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: {
          keys: vi.fn().mockResolvedValue(['bookarium-app-shell-v8', 'other-cache']),
          open: vi.fn().mockResolvedValue(fakeCache),
          delete: deleteCacheMock,
        },
      });

      mockSignOut.mockRejectedValueOnce(new Error('Offline network failure'));
      await expect(useAuthStore.getState().signOut()).rejects.toThrow('Offline network failure');

      // Local auth state and shared-device LWW preferences timestamp were still wiped via try/finally
      expect(useAuthStore.getState().user).toBeNull();
      expect(usePreferencesStore.getState().preferencesUpdatedAt).toBeNull();
      expect(deletedUrls).toContain('https://bookarium.vercel.app/account');
      expect(deletedUrls).toContain('https://bookarium.vercel.app/?_rsc=abc');
      expect(deletedUrls).not.toContain('https://bookarium.vercel.app/');

      // Full device wipe clears entire bookarium-app-shell-* Cache Storage
      await useAuthStore.getState().clearGuestDeviceData();
      expect(deleteCacheMock).toHaveBeenCalledWith('bookarium-app-shell-v8');
      expect(deleteCacheMock).not.toHaveBeenCalledWith('other-cache');

      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: originalCaches,
      });
    });

    it('guards initializeAuth transitions with monotonic authTransitionSeq and normalizes thrown requestAccountDeletion rejections', async () => {
      const userOld = { id: 'user-seq-old', email: 'old@example.com' } as any;
      const userNew = { id: 'user-seq-new', email: 'new@example.com' } as any;
      useAuthStore.setState({ user: userOld, isLoading: false });
      mockGetUser.mockResolvedValueOnce({ data: { user: userOld }, error: null });

      let capturedCallback!: (event: string, session: { user: unknown } | null) => void;
      mockOnAuthStateChange.mockImplementationOnce((cb) => {
        capturedCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });

      let releaseCleanup!: (keys: string[]) => void;
      const originalCaches = (globalThis as Record<string, unknown>).caches;
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: {
          keys: vi.fn(
            () =>
              new Promise<string[]>((resolve) => {
                releaseCleanup = resolve;
              })
          ),
          open: vi.fn(),
          delete: vi.fn(),
        },
      });

      const unsubscribe = useAuthStore.getState().initializeAuth();
      try {
        await vi.waitFor(() => expect(typeof capturedCallback).toBe('function'));
        capturedCallback('SIGNED_OUT', null);
        capturedCallback('SIGNED_IN', { user: userNew });

        releaseCleanup([]);
        await vi.waitFor(() => expect(useAuthStore.getState().user?.id).toBe('user-seq-new'));
      } finally {
        unsubscribe();
        Object.defineProperty(globalThis, 'caches', {
          configurable: true,
          value: originalCaches,
        });
      }

      // Thrown RPC rejection in requestAccountDeletion normalizes to { error }
      useAuthStore.setState({ user: userNew });
      mockRpc.mockRejectedValueOnce(new Error('Challenge RPC crashed'));
      const delRes = await useAuthStore.getState().requestAccountDeletion();
      expect(delRes.error?.message).toBe('Challenge RPC crashed');
      expect(useAuthStore.getState().error).toBe('Challenge RPC crashed');
    });

    it('clears customDefaults, speechVoiceURI, and auth theme on sign-out while syncing sibling device-wipe broadcasts', async () => {
      const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
      const { useThemeStore } = await import('@/stores/useThemeStore');
      useThemeStore.getState().setTheme('dark');
      usePreferencesStore.getState().setSpeechVoiceURI('Microsoft Zira');
      usePreferencesStore.getState().setCustomDefaults({
        theme: 'dark',
        stickyScrollEnabled: true,
        fontFamily: 'serif',
        fontSize: 18,
        lineHeight: 1.75,
        brightness: 100,
        readingMode: 'paginated',
        columnWidth: 'wide',
        spoilerShieldEnabled: true,
        speechRate: 1.0,
        speechAutoPageAdvance: true,
        speechHighlightEnabled: true,
        bookshelfViewMode: 'shelf',
        catalogViewMode: 'grid',
        catalogPageSize: 12,
        compendiumBrowseMode: 'pagination',
        compendiumPageSize: 24,
      });
      useAuthStore.setState({
        user: { id: 'user-pref-clear', email: 'pref@example.com' } as any,
      });

      mockSignOut.mockResolvedValueOnce({ error: null });
      await useAuthStore.getState().signOut();
      expect(usePreferencesStore.getState().customDefaults).toBeNull();
      expect(usePreferencesStore.getState().speechVoiceURI).toBeNull();
      expect(useThemeStore.getState().theme).toBe('light');

      // Sibling-tab device-wipe broadcast wipes local state via initializeAuth BroadcastChannel listener
      const originalBroadcast = globalThis.BroadcastChannel;
      const listeners: Array<(event: MessageEvent) => void> = [];
      class MockBroadcastChannel {
        addEventListener(_type: string, fn: (event: MessageEvent) => void) {
          listeners.push(fn);
        }
        removeEventListener(_type: string, fn: (event: MessageEvent) => void) {
          const idx = listeners.indexOf(fn);
          if (idx !== -1) listeners.splice(idx, 1);
        }
        postMessage() {}
        close() {}
      }
      globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;
      mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: null });
      const unsubscribe = useAuthStore.getState().initializeAuth();
      try {
        useThemeStore.getState().setTheme('sepia');
        listeners.forEach((fn) =>
          fn({ data: { type: 'device-wipe', userId: 'sibling-user', senderId: 'other-tab' } } as MessageEvent)
        );
        await vi.waitFor(() => expect(useThemeStore.getState().theme).toBe('light'));
      } finally {
        unsubscribe();
        globalThis.BroadcastChannel = originalBroadcast;
      }
    });

    it('hasVerifiedCloudSyncSession returns true when unverified and delegates to verifyActiveCloudSession when mocked', async () => {
      // Unmocked / null client skips verification cleanly
      expect(await hasVerifiedCloudSyncSession(null, 'user-1')).toBe(true);

      const getSessionValid = vi.fn().mockResolvedValue({
        data: { session: { access_token: 'tok', user: { id: 'user-1' } } },
        error: null,
      });
      expect(
        await hasVerifiedCloudSyncSession({ auth: { getSession: getSessionValid } }, 'user-1')
      ).toBe(true);
      expect(
        await hasVerifiedCloudSyncSession({ auth: { getSession: getSessionValid } }, 'other-user')
      ).toBe(false);
    });

    it('rejects PKCE code-verifier cookies in hasSupabaseAuthCookie and skips unchanged syncAuthCookieHint writes', () => {
      const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'cookie');
      let cookieStore = '';
      let writeCount = 0;
      Object.defineProperty(document, 'cookie', {
        configurable: true,
        get: () => cookieStore,
        set: (val: string) => {
          writeCount += 1;
          const [pair] = val.split(';');
          const eq = pair.indexOf('=');
          const name = eq === -1 ? pair.trim() : pair.slice(0, eq).trim();
          const value = eq === -1 ? '' : pair.slice(eq + 1).trim();
          const entries = cookieStore
            .split(';')
            .map((p) => p.trim())
            .filter(Boolean)
            .filter((p) => !p.startsWith(`${name}=`));
          if (value && !val.includes('max-age=0')) {
            entries.push(`${name}=${value}`);
          }
          cookieStore = entries.join('; ');
        },
      });
      try {
        cookieStore = 'sb-proj-auth-token-code-verifier=verifier123; bookarium-geo-country=US';
        expect(hasSupabaseAuthCookie()).toBe(false);

        cookieStore = 'sb-proj-auth-token=jwt123';
        expect(hasSupabaseAuthCookie()).toBe(true);

        cookieStore = 'sb-proj-auth-token.0=chunk0; sb-proj-auth-token.1=chunk1';
        expect(hasSupabaseAuthCookie()).toBe(true);

        cookieStore = 'bookarium-auth-hint=authenticated';
        writeCount = 0;
        syncAuthCookieHint(true);
        expect(writeCount).toBe(0);

        syncAuthCookieHint(false);
        expect(writeCount).toBe(1);
        expect(cookieStore).toContain('bookarium-auth-hint=guest');

        syncAuthCookieHint(false);
        expect(writeCount).toBe(1);
      } finally {
        if (originalDescriptor) {
          Object.defineProperty(document, 'cookie', originalDescriptor);
        }
      }
    });

    it('seeds lastSessionCheckAtMs on clean checkInitialUser and honors minCooldownMs on verifyActiveSessionValidity', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
      const originalOnline = navigator.onLine;
      const originalBroadcast = globalThis.BroadcastChannel;
      const postedMessages: unknown[] = [];
      class MockBroadcastChannel {
        addEventListener() {}
        removeEventListener() {}
        postMessage(msg: unknown) {
          postedMessages.push(msg);
        }
        close() {}
      }
      globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      mockGetUser.mockReset();
      mockGetUser.mockResolvedValue({
        data: { user: { id: 'u-seed-1', email: 'seed@bookarium.test' } },
        error: null,
      });

      const unsubscribe = useAuthStore.getState().initializeAuth();
      try {
        await vi.waitFor(() => expect(useAuthStore.getState().user?.id).toBe('u-seed-1'));
        expect(mockGetUser).toHaveBeenCalledTimes(1);
        expect(
          postedMessages.some(
            (m) =>
              typeof m === 'object' &&
              m !== null &&
              (m as { type?: unknown }).type === 'session-verified' &&
              (m as { userId?: unknown }).userId === 'u-seed-1'
          )
        ).toBe(true);

        // Immediate unforced check reuses seeded timestamp without calling getUser again
        expect(await useAuthStore.getState().verifyActiveSessionValidity()).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        // Custom minCooldownMs (15s) skips within 15s and runs after >15s
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ minCooldownMs: 15_000 })).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(15_500);
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ minCooldownMs: 15_000 })).toBe(true);
        expect(mockGetUser).toHaveBeenCalledTimes(2);
      } finally {
        unsubscribe();
        globalThis.BroadcastChannel = originalBroadcast;
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
        vi.useRealTimers();
      }
    });

    it('prepareStoreForAuthenticatedUser wipes User A local stores before hydrating User B and coalesces concurrent cleanups', async () => {
      const { useThemeStore } = await import('@/stores/useThemeStore');
      const { prepareStoreForAuthenticatedUser, waitForActiveLocalStoreCleanup } = await import(
        './useAuthStore'
      );

      useAuthStore.setState({
        user: { id: 'user-alpha', email: 'alpha@bookarium.test' } as never,
        profile: { id: 'user-alpha', display_name: 'Alpha' } as never,
      });
      useThemeStore.getState().setTheme('sepia');

      // Fire two concurrent cross-account switches (User A -> User B)
      await Promise.all([
        prepareStoreForAuthenticatedUser('user-beta'),
        prepareStoreForAuthenticatedUser('user-beta'),
        waitForActiveLocalStoreCleanup(),
      ]);

      expect(useAuthStore.getState().profile).toBeNull();
      expect(useThemeStore.getState().theme).toBe('light');
    });

    it('purges HTML and RSC Cache Storage entries on signOut while preserving static bundles and anonymous root shell', async () => {
      const deletedUrls: string[] = [];
      const cacheEntries = [
        {
          req: new Request('https://bookarium.app/_next/static/chunks/app.js'),
          res: new Response('console.log(1)', { headers: { 'content-type': 'application/javascript' } }),
        },
        {
          req: new Request('https://bookarium.app/'),
          res: new Response('<html>home</html>', { headers: { 'content-type': 'text/html' } }),
        },
        {
          req: new Request('https://bookarium.app/account'),
          res: new Response('<html>acct</html>', { headers: { 'content-type': 'text/html' } }),
        },
        {
          req: new Request('https://bookarium.app/read/1342'),
          res: new Response('<html>reader</html>', { headers: { 'content-type': 'text/html' } }),
        },
        {
          req: new Request('https://bookarium.app/catalog?_rsc=abc'),
          res: new Response('0:rsc', { headers: { 'content-type': 'text/x-component' } }),
        },
        {
          req: new Request('https://bookarium.app/bookshelf'),
          res: new Response('0:rsc-flight', { headers: { 'content-type': 'text/x-component' } }),
        },
      ];
      const fakeCache = {
        keys: vi.fn(async () => cacheEntries.map((e) => e.req)),
        match: vi.fn(async (req: Request) => cacheEntries.find((e) => e.req.url === req.url)?.res ?? null),
        delete: vi.fn(async (req: Request) => {
          deletedUrls.push(req.url);
          return true;
        }),
      };
      const originalCaches = (globalThis as { caches?: CacheStorage }).caches;
      Object.defineProperty(globalThis, 'caches', {
        configurable: true,
        value: {
          keys: vi.fn(async () => ['bookarium-app-shell-v12']),
          open: vi.fn(async () => fakeCache),
          delete: vi.fn(async () => true),
        },
      });

      try {
        useAuthStore.setState({
          user: { id: 'u-cache-clean', email: 'clean@bookarium.test' } as never,
          profile: { id: 'u-cache-clean', display_name: 'Clean' } as never,
        });
        await Promise.all([
          useAuthStore.getState().signOut(),
          useAuthStore.getState().signOut(),
        ]);

        expect(deletedUrls).toContain('https://bookarium.app/account');
        expect(deletedUrls).toContain('https://bookarium.app/read/1342');
        expect(deletedUrls).toContain('https://bookarium.app/catalog?_rsc=abc');
        expect(deletedUrls).toContain('https://bookarium.app/bookshelf');
        expect(deletedUrls).not.toContain('https://bookarium.app/_next/static/chunks/app.js');
        expect(deletedUrls).not.toContain('https://bookarium.app/');
      } finally {
        if (originalCaches === undefined) {
          delete (globalThis as { caches?: CacheStorage }).caches;
        } else {
          Object.defineProperty(globalThis, 'caches', { configurable: true, value: originalCaches });
        }
      }
    });

    it('handles SESSION_VERIFIED BroadcastChannel updates and ignores malformed or self-originated broadcasts', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
      const originalOnline = navigator.onLine;
      const originalBroadcast = globalThis.BroadcastChannel;
      const listeners: Array<(e: MessageEvent) => void> = [];
      class MockBroadcastChannel {
        addEventListener(_type: string, fn: (e: MessageEvent) => void) {
          listeners.push(fn);
        }
        removeEventListener() {}
        postMessage() {}
        close() {}
      }
      globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      mockGetUser.mockReset();
      mockGetUser.mockResolvedValue({
        data: { user: { id: 'u-bc-1', email: 'bc@bookarium.test' } },
        error: null,
      });

      const unsubscribe = useAuthStore.getState().initializeAuth();
      try {
        await vi.waitFor(() => expect(useAuthStore.getState().user?.id).toBe('u-bc-1'));
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        // Advance past default cooldown, then receive sibling-tab session-verified stamp
        vi.advanceTimersByTime(6 * 60 * 1000);
        const siblingVerifiedAt = Date.now() - 1000;
        listeners.forEach((fn) =>
          fn({
            data: {
              type: 'session-verified',
              userId: 'u-bc-1',
              senderId: 'other-tab-id',
              verifiedAtMs: siblingVerifiedAt,
            },
          } as MessageEvent)
        );
        // Should reuse sibling timestamp and avoid network getUser
        expect(await useAuthStore.getState().verifyActiveSessionValidity({ minCooldownMs: 10_000 })).toBe(
          true
        );
        expect(mockGetUser).toHaveBeenCalledTimes(1);

        // Non-matching userId and non-finite timestamp are safely ignored
        listeners.forEach((fn) => {
          fn({ data: { type: 'session-verified', userId: 'other-user', senderId: 'x', verifiedAtMs: Date.now() } } as MessageEvent);
          fn({ data: { type: 'session-verified', userId: 'u-bc-1', senderId: 'x', verifiedAtMs: Number.NaN } } as MessageEvent);
          fn({ data: { type: 'unknown-type', senderId: 'x' } } as MessageEvent);
        });
      } finally {
        unsubscribe();
        globalThis.BroadcastChannel = originalBroadcast;
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnline });
        vi.useRealTimers();
      }
    });

    it('Batch A (SEC-2, SEC-11, SEC-12): falls back to local signOut when global signOut returns an error or throws, clears customDefaultsUpdatedAt, and clears sessionsCache', async () => {
      const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
      const sessionsMod = await import('@/hooks/useAccountSessionsManager');
      const clearSessionsSpy = vi.spyOn(sessionsMod, 'clearAccountSessionsCache');

      try {
        // 1. signOut('global') resolving { error } triggers fallback { scope: 'local' }, throws, and clears shared-device state
        useAuthStore.setState({
          user: { id: 'u-sec2-err', email: 'sec2@bookarium.test' } as never,
          profile: { id: 'u-sec2-err', display_name: 'Sec2' } as never,
        });
        usePreferencesStore.getState().setPreferencesUpdatedAt('2026-12-26T10:00:00.000Z');
        usePreferencesStore.getState().setCustomDefaults({
          theme: 'sepia',
          stickyScrollEnabled: false,
          fontFamily: 'serif',
          fontSize: 18,
          lineHeight: 1.75,
          brightness: 100,
          readingMode: 'paginated',
          columnWidth: 'wide',
          spoilerShieldEnabled: true,
          speechRate: 1,
          speechAutoPageAdvance: true,
          speechHighlightEnabled: true,
          bookshelfViewMode: 'shelf',
          catalogViewMode: 'grid',
          catalogPageSize: 12,
          compendiumBrowseMode: 'pagination',
          compendiumPageSize: 24,
        });
        usePreferencesStore.getState().setCustomDefaultsUpdatedAt('2026-12-26T10:05:00.000Z');

        mockSignOut.mockClear();
        mockSignOut
          .mockResolvedValueOnce({ error: { message: '503 Service Unavailable' } })
          .mockResolvedValueOnce({ error: null });

        await expect(useAuthStore.getState().signOut('global')).rejects.toThrow(
          'Signed out on this browser, but failed to revoke sessions on other devices: 503 Service Unavailable'
        );
        expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
        expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
        expect(useAuthStore.getState().user).toBeNull();
        expect(usePreferencesStore.getState().preferencesUpdatedAt).toBeNull();
        expect(usePreferencesStore.getState().customDefaults).toBeNull();
        expect(usePreferencesStore.getState().customDefaultsUpdatedAt).toBeNull();
        expect(clearSessionsSpy).toHaveBeenCalled();

        // 2. signOut('global') throwing triggers fallback { scope: 'local' } and clears local state
        useAuthStore.setState({
          user: { id: 'u-sec2-throw', email: 'sec2@bookarium.test' } as never,
        });
        mockSignOut.mockClear();
        mockSignOut
          .mockRejectedValueOnce(new Error('Network down'))
          .mockResolvedValueOnce({ error: null });

        await expect(useAuthStore.getState().signOut('global')).rejects.toThrow(
          'Signed out on this browser, but failed to revoke sessions on other devices: Network down'
        );
        expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
        expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
        expect(useAuthStore.getState().user).toBeNull();

        // 3. signOut('local') clears customDefaultsUpdatedAt and sessionsCache
        useAuthStore.setState({
          user: { id: 'u-sec11', email: 'sec11@bookarium.test' } as never,
        });
        usePreferencesStore.getState().setCustomDefaultsUpdatedAt('2026-12-26T11:00:00.000Z');
        clearSessionsSpy.mockClear();
        mockSignOut.mockClear();
        mockSignOut.mockResolvedValueOnce({ error: null });

        await useAuthStore.getState().signOut('local');
        expect(mockSignOut).toHaveBeenCalledTimes(1);
        expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
        expect(usePreferencesStore.getState().customDefaultsUpdatedAt).toBeNull();
        expect(clearSessionsSpy).toHaveBeenCalledTimes(1);

        // 4. deleteAccount() falls back to { scope: 'local' } when { scope: 'global' } resolves { error }
        useAuthStore.setState({
          user: { id: 'u-del-err', email: 'del@bookarium.test' } as never,
        });
        mockRpc.mockResolvedValueOnce({ data: null, error: null });
        mockSignOut.mockClear();
        mockSignOut
          .mockResolvedValueOnce({ error: { message: '429 Too Many Requests' } })
          .mockResolvedValueOnce({ error: null });

        const delErrRes = await useAuthStore.getState().deleteAccount();
        expect(delErrRes.error).toBeNull();
        expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
        expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
        expect(useAuthStore.getState().user).toBeNull();

        // 5. deleteAccount() falls back to { scope: 'local' } when { scope: 'global' } throws
        useAuthStore.setState({
          user: { id: 'u-del-throw', email: 'del@bookarium.test' } as never,
        });
        mockRpc.mockResolvedValueOnce({ data: null, error: null });
        mockSignOut.mockClear();
        mockSignOut
          .mockRejectedValueOnce(new Error('Global logout failed'))
          .mockResolvedValueOnce({ error: null });

        const delThrowRes = await useAuthStore.getState().deleteAccount();
        expect(delThrowRes.error).toBeNull();
        expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: 'global' });
        expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
        expect(useAuthStore.getState().user).toBeNull();
      } finally {
        clearSessionsSpy.mockRestore();
      }
    });

    it('Batch C (SEC-L4, SEC-L8, SEC-I3): clears sessionStorage recovery keys & LRU caches on signOut, deletes legacy bookarium-covers-v1 on wipe, and strips deletion_requested_at from persisted profile', async () => {
      const readerAnnotator = await import('@/lib/reader-annotator');
      const bookHydrator = await import('@/lib/catalog/book-hydrator');
      const coverPalette = await import('@/lib/cover-palette');
      const clearCanonicalSpy = vi.spyOn(readerAnnotator, 'clearCanonicalIndexMapCache');
      const clearHydrationSpy = vi.spyOn(bookHydrator, 'clearClientCatalogHydrationCache');
      const clearPaletteSpy = vi.spyOn(coverPalette, 'clearCoverPaletteCache');

      const deletedCaches: string[] = [];
      const origCaches = (globalThis as { caches?: unknown }).caches;
      (globalThis as { caches?: unknown }).caches = {
        keys: vi.fn().mockResolvedValue(['bookarium-app-shell-v12', 'bookarium-covers-v1']),
        open: vi.fn().mockResolvedValue({
          keys: vi.fn().mockResolvedValue([]),
          delete: vi.fn().mockResolvedValue(true),
          match: vi.fn().mockResolvedValue(null),
        }),
        delete: vi.fn(async (key: string) => {
          deletedCaches.push(key);
          return true;
        }),
      };

      try {
        sessionStorage.setItem('bookarium_auto_heal_attempted', '1');
        sessionStorage.setItem('bookarium-chunk-reload-path', '/read/1342');
        useAuthStore.setState({
          user: { id: 'u-batch-c', email: 'c@bookarium.test' } as never,
          profile: {
            id: 'u-batch-c',
            display_name: 'Reader C',
            username: 'readerc',
            bio: null,
            bio_book_id: null,
            bio_book_title: null,
            bio_book_author: null,
            is_public: false,
            show_streak: false,
            show_challenge: false,
            show_bookshelves: false,
            show_saved_books: false,
            show_custom_shelves: false,
            preferences: null,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
            deletion_requested_at: '2026-05-01T00:00:00Z',
          },
        });

        const persistedRaw = localStorage.getItem('bookarium-auth-profile');
        expect(persistedRaw).not.toBeNull();
        expect(JSON.parse(persistedRaw!).state.profile.deletion_requested_at).toBeNull();

        mockSignOut.mockResolvedValueOnce({ error: null });
        await useAuthStore.getState().signOut('local');

        expect(sessionStorage.getItem('bookarium_auto_heal_attempted')).toBeNull();
        expect(sessionStorage.getItem('bookarium-chunk-reload-path')).toBeNull();
        expect(clearCanonicalSpy).toHaveBeenCalled();
        expect(clearHydrationSpy).toHaveBeenCalled();
        expect(clearPaletteSpy).toHaveBeenCalled();
        expect(deletedCaches).not.toContain('bookarium-covers-v1');

        await useAuthStore.getState().clearGuestDeviceData();
        expect(deletedCaches).toContain('bookarium-covers-v1');
      } finally {
        clearCanonicalSpy.mockRestore();
        clearHydrationSpy.mockRestore();
        clearPaletteSpy.mockRestore();
        if (origCaches === undefined) {
          delete (globalThis as { caches?: unknown }).caches;
        } else {
          (globalThis as { caches?: unknown }).caches = origCaches;
        }
      }
    });

    it('covers deleteAccount local signOut fallback on global error, reconcileClientSessionOrigin guards, and onRehydrateStorage recovery', async () => {
      // 1. deleteAccount falls back to local signOut when global signOut returns an error
      useAuthStore.setState({
        user: { id: 'u-del-fb', email: 'del@bookarium.test' } as never,
        profile: null,
      });
      mockRpc.mockResolvedValueOnce({ data: null, error: null });
      mockSignOut
        .mockResolvedValueOnce({ error: { message: 'Global revoke failed' } })
        .mockResolvedValueOnce({ error: null });
      const delRes = await useAuthStore.getState().deleteAccount();
      expect(delRes.error).toBeNull();
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'global' });
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });

      // 2. deleteAccount catches RPC thrown exception and fails closed
      useAuthStore.setState({
        user: { id: 'u-del-throw', email: 'del2@bookarium.test' } as never,
      });
      mockRpc.mockRejectedValueOnce(new Error('RPC network down'));
      const throwRes = await useAuthStore.getState().deleteAccount();
      expect(throwRes.error?.message).toBe('RPC network down');
      expect(useAuthStore.getState().user?.id).toBe('u-del-throw');

      // 3. onRehydrateStorage syncs auth cookie hint & strips foreign pendingProfileUpdates
      const rehydrateCb = useAuthStore.persist.getOptions().onRehydrateStorage?.({} as never);
      const mockRehydrated = {
        user: { id: 'u-reh', email: 'r@bookarium.test' },
        profile: { id: 'u-reh', deletion_requested_at: '2026-01-01T00:00:00Z' },
        pendingProfileUpdates: { _userId: 'other-user', display_name: 'Spoofed' },
      } as unknown as ReturnType<typeof useAuthStore.getState>;
      rehydrateCb?.(mockRehydrated, undefined);
      expect(mockRehydrated.profile?.deletion_requested_at).toBeNull();
      expect(mockRehydrated.pendingProfileUpdates).toBeNull();

      // 4. reconcileClientSessionOrigin clears cookie and returns cleanly when offline
      document.cookie = 'bookarium-client-ip-sync=1; path=/';
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      useAuthStore.setState({
        user: { id: 'u-ip-sync', email: 'ip@bookarium.test' } as never,
        isPasswordRecovery: false,
      });
      await useAuthStore.getState().reconcileClientSessionOrigin();
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      useAuthStore.setState({ user: null });
    });
  });
});