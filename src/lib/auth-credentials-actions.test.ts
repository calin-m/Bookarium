import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { User, UserIdentity } from '@supabase/supabase-js';
import { createAuthCredentialsActions } from './auth-credentials-actions';
import { SITE_CONFIG } from '@/config/site-config';
import type { AuthState } from '@/stores/useAuthStore';
import {
  clearConsumedRecoveryMarker,
  readConsumedRecoverySentAt,
} from '@/lib/auth-recovery';

const {
  mockSignInWithPassword,
  mockSignUp,
  mockResend,
  mockSignInWithOtp,
  mockSignInWithOAuth,
  mockLinkIdentity,
  mockUnlinkIdentity,
  mockGetUserIdentities,
  mockSignOut,
  mockGetUser,
  mockResetPasswordForEmail,
  mockReauthenticate,
  mockUpdateUser,
  mockRpc,
} = vi.hoisted(() => ({
  mockSignInWithPassword: vi.fn(),
  mockSignUp: vi.fn(),
  mockResend: vi.fn(),
  mockSignInWithOtp: vi.fn(),
  mockSignInWithOAuth: vi.fn(),
  mockLinkIdentity: vi.fn(),
  mockUnlinkIdentity: vi.fn(),
  mockGetUserIdentities: vi.fn(),
  mockSignOut: vi.fn(),
  mockGetUser: vi.fn(),
  mockResetPasswordForEmail: vi.fn(),
  mockReauthenticate: vi.fn(),
  mockUpdateUser: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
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
      resetPasswordForEmail: mockResetPasswordForEmail,
      reauthenticate: mockReauthenticate,
      updateUser: mockUpdateUser,
    },
    rpc: mockRpc,
  }),
}));

describe('auth-credentials-actions', () => {
  let state: AuthState;
  const mockFetchProfile = vi.fn().mockResolvedValue(undefined);
  const mockVerifyActiveSessionValidity = vi.fn().mockResolvedValue(true);

  const get = () => state;
  const set = (
    partial: AuthState | Partial<AuthState> | ((prev: AuthState) => AuthState | Partial<AuthState>)
  ) => {
    const patch = typeof partial === 'function' ? partial(state) : partial;
    state = { ...state, ...patch };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearConsumedRecoveryMarker('u-cred-1');
    mockVerifyActiveSessionValidity.mockResolvedValue(true);
    const actions = createAuthCredentialsActions(set, get);
    state = {
      user: {
        id: 'u-cred-1',
        email: 'reader@bookarium.org',
        recovery_sent_at: '2026-02-01T00:00:00Z',
        app_metadata: { providers: ['email', 'google'] },
        identities: [
          { id: 'id-email', provider: 'email' } as UserIdentity,
          { id: 'id-google', provider: 'google' } as UserIdentity,
        ],
      } as unknown as User,
      profile: null,
      pendingProfileUpdates: null,
      isLoading: false,
      isAuthModalOpen: true,
      authModalView: 'sign_in',
      isPasswordRecovery: false,
      error: null,
      statusMessage: null,
      fetchProfile: mockFetchProfile,
      verifyActiveSessionValidity: mockVerifyActiveSessionValidity,
      ...actions,
    } as unknown as AuthState;
  });

  it('signs in and signs up with captcha token forwarding and profile hydration', async () => {
    const loggedUser = { id: 'u-cred-1', email: 'reader@bookarium.org' } as User;
    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: loggedUser }, error: null });
    state.pendingProfileUpdates = { userId: 'stale-user', patch: { display_name: 'Old' } };

    const res = await state.signInWithPassword('reader@bookarium.org', 'secret123', 'tok-cf');
    expect(res.error).toBeNull();
    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: 'reader@bookarium.org',
      password: 'secret123',
      options: { captchaToken: 'tok-cf' },
    });
    expect(state.pendingProfileUpdates).toBeNull();
    expect(state.isAuthModalOpen).toBe(false);
    expect(mockFetchProfile).toHaveBeenCalled();

    mockSignUp.mockResolvedValueOnce({
      data: { user: loggedUser, session: null },
      error: null,
    });
    const signUpRes = await state.signUpWithPassword('new@bookarium.org', 'secret123', 'Ada');
    expect(signUpRes.needsEmailConfirmation).toBe(true);
    expect(signUpRes.error).toBeNull();
    expect(mockSignUp).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          data: {
            full_name: 'Ada',
            display_name: 'Ada',
            tos_accepted_version: SITE_CONFIG.TOS_VERSION,
          },
        }),
      })
    );
  });

  it('dispatches verification resends, OTP magic links, and OAuth link/unlink with anti-lockout guard', async () => {
    mockResend.mockResolvedValueOnce({ error: null });
    expect((await state.resendVerificationEmail('reader@bookarium.org', 'cap-1')).error).toBeNull();

    mockSignInWithOtp.mockResolvedValueOnce({ error: null });
    expect((await state.signInWithOtp('reader@bookarium.org')).error).toBeNull();

    mockSignInWithOAuth.mockResolvedValueOnce({ error: null });
    expect((await state.signInWithOAuth('google')).error).toBeNull();

    mockLinkIdentity.mockResolvedValueOnce({ error: null });
    expect((await state.linkOAuthIdentity('github')).error).toBeNull();

    // Anti-lockout prevents unlinking sole provider
    state.user = {
      id: 'u-cred-1',
      app_metadata: { providers: ['google'] },
      identities: [{ id: 'id-google', provider: 'google' } as UserIdentity],
    } as unknown as User;
    const lockedRes = await state.unlinkOAuthIdentity('google');
    expect(lockedRes.error?.message).toContain('Set an account password first');
    expect(mockUnlinkIdentity).not.toHaveBeenCalled();

    // Unlink succeeds when multiple providers exist
    state.user = {
      id: 'u-cred-1',
      app_metadata: { providers: ['email', 'google'] },
      identities: [
        { id: 'id-email', provider: 'email' } as UserIdentity,
        { id: 'id-google', provider: 'google' } as UserIdentity,
      ],
    } as unknown as User;
    mockUnlinkIdentity.mockResolvedValueOnce({ error: null });
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const unlinkedRes = await state.unlinkOAuthIdentity('google');
    expect(unlinkedRes.error).toBeNull();
    expect(state.user?.app_metadata?.providers).toEqual(['email']);
  });

  it('lists active device sessions, handles unavailable RPCs, and checks session validity on signOutOtherDevices', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find function' },
    });
    const unavailableRes = await state.listActiveSessions();
    expect(unavailableRes).toEqual({ sessions: [], error: null, isRpcUnavailable: true });

    mockRpc.mockResolvedValueOnce({
      data: [{ id: 'sess-1', user_agent: 'Mozilla/5.0', is_current: false }],
      error: null,
    });
    mockVerifyActiveSessionValidity.mockResolvedValueOnce(false);
    const revokedListRes = await state.listActiveSessions();
    expect(revokedListRes.error?.message).toContain('session on this device has ended');

    mockSignOut.mockResolvedValueOnce({ error: null });
    const othersRes = await state.signOutOtherDevices();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'others' });
    expect(othersRes.error).toBeNull();
  });

  it('resets passwords, enforces current-password re-auth, and marks recovery tokens consumed', async () => {
    mockResetPasswordForEmail.mockResolvedValueOnce({ error: null });
    expect((await state.resetPasswordForEmail('reader@bookarium.org')).error).toBeNull();

    const sameErr = await state.updatePassword('same-pass', 'same-pass');
    expect(sameErr.error?.message).toContain('must be different');

    mockSignInWithPassword.mockResolvedValueOnce({
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    });
    const badCurrent = await state.updatePassword('new-pass-2', 'wrong-pass');
    expect(badCurrent.error?.message).toBe('Current password is incorrect.');

    // Recovery mode password update marks recovery marker consumed & revokes other sessions non-blockingly
    state.isPasswordRecovery = true;
    mockUpdateUser.mockResolvedValueOnce({
      data: {
        user: {
          id: 'u-cred-1',
          recovery_sent_at: '2026-02-01T00:00:00Z',
          app_metadata: { providers: ['google'] },
        },
      },
      error: null,
    });
    mockSignOut.mockResolvedValueOnce({ error: null });
    const recRes = await state.updatePassword('fresh-strong-pass-1');
    expect(recRes).toEqual({ error: null, otherSessionsRevoked: true });
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'others' });
    expect(state.isPasswordRecovery).toBe(false);
    expect(state.user?.app_metadata?.providers).toEqual(['google', 'email']);
    expect(readConsumedRecoverySentAt('u-cred-1')).toBe('2026-02-01T00:00:00Z');

    // Peer revocation error never fails the already-committed password update
    mockUpdateUser.mockResolvedValueOnce({
      data: { user: state.user },
      error: null,
    });
    mockSignOut.mockResolvedValueOnce({ error: { message: 'Revoke timeout' } });
    const partialRes = await state.updatePassword('another-strong-pass-2');
    expect(partialRes).toEqual({ error: null, otherSessionsRevoked: false });
  });

  it('normalizes thrown rejections in credential/identity actions and formats GitHub lockout errors', async () => {
    mockSignInWithPassword.mockRejectedValueOnce(new Error('Connection reset'));
    const signInErr = await state.signInWithPassword('reader@bookarium.org', 'secret');
    expect(signInErr.error?.message).toBe('Connection reset');
    expect(state.error).toBe('Connection reset');

    // Lockout guard uses friendly GitHub casing
    state.user = {
      id: 'u-cred-1',
      app_metadata: { providers: ['github'] },
      identities: [{ id: 'id-gh', provider: 'github' } as UserIdentity],
    } as unknown as User;
    const ghLocked = await state.unlinkOAuthIdentity('github');
    expect(ghLocked.error?.message).toContain('disconnecting GitHub');

    // Thrown rejection in unlinkOAuthIdentity and updatePassword normalizes cleanly to { error }
    state.user = {
      id: 'u-cred-1',
      email: 'reader@bookarium.org',
      app_metadata: { providers: ['email', 'github'] },
      identities: [
        { id: 'id-email', provider: 'email' } as UserIdentity,
        { id: 'id-gh', provider: 'github' } as UserIdentity,
      ],
    } as unknown as User;
    mockUnlinkIdentity.mockRejectedValueOnce('unexpected crash');
    const unlinkThrow = await state.unlinkOAuthIdentity('github');
    expect(unlinkThrow.error?.message).toBe('Unable to disconnect GitHub right now.');

    mockUnlinkIdentity.mockRejectedValueOnce({ message: '   ' });
    const unlinkBlankErr = await state.unlinkOAuthIdentity('github');
    expect(unlinkBlankErr.error?.message).toBe('Unable to disconnect GitHub right now.');

    mockUpdateUser.mockRejectedValueOnce(new Error('Timeout during update'));
    const updThrow = await state.updatePassword('new-strong-password-99');
    expect(updThrow.error?.message).toBe('Timeout during update');
  });

  it('supports requestPasswordReauthentication, reauthNonce forwarding, and prepareStoreForAuthenticatedUser barriers', async () => {
    mockReauthenticate.mockResolvedValueOnce({ error: null });
    expect(await state.requestPasswordReauthentication()).toEqual({ error: null });
    expect(mockReauthenticate).toHaveBeenCalledTimes(1);

    mockUpdateUser.mockResolvedValueOnce({ data: { user: state.user }, error: null });
    await state.updatePassword('NewStrongPass123!', undefined, undefined, ' 482910 ');
    expect(mockUpdateUser).toHaveBeenCalledWith({
      password: 'NewStrongPass123!',
      nonce: '482910',
    });

    const prepareSpy = vi.fn().mockResolvedValue(undefined);
    const wrappedActions = createAuthCredentialsActions(set, get, {
      prepareStoreForAuthenticatedUser: prepareSpy,
    });
    const nextUser = { id: 'u-next-2', email: 'next@bookarium.org' } as User;
    mockSignInWithPassword.mockResolvedValueOnce({ data: { user: nextUser }, error: null });
    await wrappedActions.signInWithPassword('next@bookarium.org', 'ValidPass123!');
    expect(prepareSpy).toHaveBeenCalledWith('u-next-2');

    mockSignUp.mockResolvedValueOnce({
      data: { user: nextUser, session: { access_token: 'tok' } },
      error: null,
    });
    await wrappedActions.signUpWithPassword('next@bookarium.org', 'ValidPass123!');
    expect(prepareSpy).toHaveBeenCalledTimes(2);
  });

  it('normalizes thrown rejections across signUp, resend, OTP, OAuth, password reset, and requestPasswordReauthentication edge states', async () => {
    mockSignUp.mockRejectedValueOnce('sign up boom');
    expect((await state.signUpWithPassword('a@bookarium.org', 'Secret123!')).error?.message).toBe(
      'Unable to create your account right now. Please try again.'
    );

    mockResend.mockRejectedValueOnce(new Error('Resend exploded'));
    expect((await state.resendVerificationEmail('a@bookarium.org')).error?.message).toBe(
      'Resend exploded'
    );

    mockSignInWithOtp.mockRejectedValueOnce('otp failed');
    expect((await state.signInWithOtp('a@bookarium.org')).error?.message).toBe(
      'Unable to send magic link right now. Please try again.'
    );

    mockSignInWithOAuth.mockRejectedValueOnce('oauth failed');
    expect((await state.signInWithOAuth('google')).error?.message).toBe(
      'Unable to start Google sign-in.'
    );

    mockLinkIdentity.mockRejectedValueOnce('link failed');
    expect((await state.linkOAuthIdentity('github')).error?.message).toBe(
      'Unable to link GitHub account.'
    );

    mockResetPasswordForEmail.mockRejectedValueOnce('reset failed');
    expect((await state.resetPasswordForEmail('a@bookarium.org')).error?.message).toBe(
      'Unable to send password reset email right now.'
    );

    mockReauthenticate.mockResolvedValueOnce({ error: { message: 'Cooldown active' } });
    expect((await state.requestPasswordReauthentication()).error?.message).toBe('Cooldown active');

    mockReauthenticate.mockRejectedValueOnce('reauth crash');
    expect((await state.requestPasswordReauthentication()).error?.message).toBe(
      'Unable to send a security verification code right now.'
    );

    // Covers unavailable reauthenticate method cleanly
    const supabaseMod = await import('@/lib/supabase/client');
    const clientSpy = vi.spyOn(supabaseMod, 'createClient').mockReturnValueOnce({
      auth: { reauthenticate: undefined },
    } as never);
    try {
      expect((await state.requestPasswordReauthentication()).error?.message).toContain(
        'unavailable right now'
      );
    } finally {
      clientSpy.mockRestore();
    }
  });

  it('handles moved verifyPasswordRecoverySession, verifyDeletionSession, revokeSession, and requestAccountDeletion actions', async () => {
    const supabaseMod = await import('@/lib/supabase/client');
    const getAal = vi.fn().mockResolvedValue({
      data: {
        currentAuthenticationMethods: [
          { method: 'otp', timestamp: Math.floor(Date.now() / 1000) },
        ],
      },
    });
    mockRpc.mockResolvedValue({ data: true, error: null });
    mockSignInWithOtp.mockResolvedValue({ error: null });
    const clientSpy = vi.spyOn(supabaseMod, 'createClient').mockReturnValue({
      auth: {
        mfa: { getAuthenticatorAssuranceLevel: getAal },
        getUser: mockGetUser,
        signInWithOtp: mockSignInWithOtp,
      },
      rpc: mockRpc,
    } as never);

    try {
      expect(await state.verifyDeletionSession()).toBe(true);

      state.user = null;
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      expect(await state.verifyPasswordRecoverySession()).toBe(false);

      expect((await state.revokeSession('sess-1')).error?.message).toBe('Not signed in.');

      state.user = {
        id: 'u-1',
        email: 'reader@bookarium.org',
      } as User;
      expect((await state.revokeSession('sess-1')).error).toBeNull();
      expect(mockRpc).toHaveBeenCalledWith('revoke_user_session', {
        target_session_id: 'sess-1',
      });

      expect((await state.requestAccountDeletion('tok-1')).error).toBeNull();
      expect(mockRpc).toHaveBeenCalledWith('request_account_deletion_challenge');
      expect(mockSignInWithOtp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: 'reader@bookarium.org',
          options: expect.objectContaining({ captchaToken: 'tok-1' }),
        })
      );
    } finally {
      clientSpy.mockRestore();
    }
  });
});
