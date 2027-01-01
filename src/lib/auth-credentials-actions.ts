/**
 * @module src/lib/auth-credentials-actions
 * @scope Credential sign-in/sign-up, OTP, OAuth sign-in & identity linking, password reset/update, device listing, other-device sign-out, session revocation RPC (`revokeSession`), recovery/deletion `amr` verification (`verifyPasswordRecoverySession`, `verifyDeletionSession`), and deletion challenge initiation (`requestAccountDeletion`) actions for `useAuthStore`.
 * @invariant Enforce safe redirect URL building via `buildAuthRedirectUrl` and `sanitizeRedirectPath`, await cross-account cleanup barriers (`prepareStoreForAuthenticatedUser`) before mutating active user state in `signInWithPassword` and `signUpWithPassword`, record `tos_accepted_version: SITE_CONFIG.TOS_VERSION` in Supabase Auth `options.data` during `signUpWithPassword`, support progressive Supabase nonce re-authentication (`requestPasswordReauthentication` + optional `reauthNonce` in `updatePassword`), invoke best-effort `supabase.auth.signOut({ scope: 'others' })` after `updatePassword` commits (clearing `accountSessionsCache`, broadcasting `'sessions-changed'`, and returning `otherSessionsRevoked` without failing the password change), stamp server-side deletion challenges via `request_account_deletion_challenge` before OTP dispatch in `requestAccountDeletion`, wrap every Supabase Auth/RPC credential, OAuth, password, and session action in fail-safe `toAuthError` `try/catch` handlers, prevent last-auth-method lockout in `unlinkOAuthIdentity` with provider-specific guidance, consume password recovery markers via `markRecoveryConsumed`, and verify current session validity after global-other sign-outs or empty active-session responses.
 * @rationale Separating stateless credential, identity, and non-erasure session/challenge flows from `useAuthStore` keeps Rule-9 account deletion (`deleteAccount`), guest device wiping (`clearGuestDeviceData`), and store teardown isolated and auditable in `useAuthStore.ts`.
 * @adr ADR-005, ADR-072, ADR-080, ADR-086
 */

import type { AuthError, UserIdentity } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { buildAuthRedirectUrl, sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
import {
  clearConsumedRecoveryMarker,
  isDeletionSessionAmrVerified,
  isRecoverySessionAmrVerified,
  markRecoveryConsumed,
  readConsumedRecoverySentAt,
} from '@/lib/auth-recovery';
import type { ActiveUserSession } from '@/lib/session-device-parser';
import {
  extractPendingProfileEntry,
  extractSupabaseError,
  isInvalidPasswordCredentialsError,
  isRpcUnavailableError,
} from '@/lib/auth-payload-utils';
import type { AuthState } from '@/stores/useAuthStore';

type AuthStoreSet = (
  partial: AuthState | Partial<AuthState> | ((state: AuthState) => AuthState | Partial<AuthState>)
) => void;
type AuthStoreGet = () => AuthState;

export type AuthCredentialsActions = Pick<
  AuthState,
  | 'signInWithPassword'
  | 'signUpWithPassword'
  | 'resendVerificationEmail'
  | 'signInWithOtp'
  | 'signInWithOAuth'
  | 'linkOAuthIdentity'
  | 'unlinkOAuthIdentity'
  | 'signOutOtherDevices'
  | 'listActiveSessions'
  | 'resetPasswordForEmail'
  | 'requestPasswordReauthentication'
  | 'updatePassword'
  | 'verifyPasswordRecoverySession'
  | 'verifyDeletionSession'
  | 'revokeSession'
  | 'requestAccountDeletion'
>;

export interface AuthCredentialsDependencies {
  prepareStoreForAuthenticatedUser?: (nextUserId: string | null | undefined) => Promise<void>;
}

function toAuthError(err: unknown, fallbackMessage: string): AuthError {
  if (
    typeof err === 'object' &&
    err !== null &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string' &&
    (err as { message: string }).message.trim().length > 0
  ) {
    return err as AuthError;
  }
  return { message: fallbackMessage } as AuthError;
}

/**
 * Creates standard credential, OAuth, password, and session-listing actions
 * for composition inside `useAuthStore`.
 */
export function createAuthCredentialsActions(
  set: AuthStoreSet,
  get: AuthStoreGet,
  deps?: AuthCredentialsDependencies
): AuthCredentialsActions {
  const prepareStoreForUser = deps?.prepareStoreForAuthenticatedUser;
  return {
    signInWithPassword: async (email, password, captchaToken) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
          ...(captchaToken ? { options: { captchaToken } } : {}),
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        await prepareStoreForUser?.(data.user?.id ?? null);
        set((state) => ({
          user: data.user,
          isAuthModalOpen: false,
          statusMessage: null,
          pendingProfileUpdates: extractPendingProfileEntry(
            state.pendingProfileUpdates,
            data.user?.id ?? null
          ),
        }));
        get().fetchProfile();
        return { error: null, user: data.user };
      } catch (err: unknown) {
        const authError = toAuthError(err, 'Unable to sign in right now. Please try again.');
        set({ error: authError.message });
        return { error: authError };
      }
    },

    signUpWithPassword: async (email, password, fullName, captchaToken) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const redirectTo = buildAuthRedirectUrl('/auth/callback');
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName || '',
              display_name: fullName || '',
              tos_accepted_version: SITE_CONFIG.TOS_VERSION,
            },
            emailRedirectTo: redirectTo,
            ...(captchaToken ? { captchaToken } : {}),
          },
        });
        if (error) {
          set({ error: error.message });
          return { user: null, session: null, needsEmailConfirmation: false, error };
        }

        const hasSession = !!data.session;
        if (hasSession) {
          await prepareStoreForUser?.(data.user?.id ?? null);
          set((state) => ({
            user: data.user,
            isAuthModalOpen: false,
            statusMessage: null,
            pendingProfileUpdates: extractPendingProfileEntry(
              state.pendingProfileUpdates,
              data.user?.id ?? null
            ),
          }));
          get().fetchProfile();
        }
        return {
          user: data.user,
          session: data.session,
          needsEmailConfirmation: !hasSession,
          error: null,
        };
      } catch (err: unknown) {
        const authError = toAuthError(
          err,
          'Unable to create your account right now. Please try again.'
        );
        set({ error: authError.message });
        return { user: null, session: null, needsEmailConfirmation: false, error: authError };
      }
    },

    resendVerificationEmail: async (email: string, captchaToken?: string) => {
      set({ error: null });
      try {
        const supabase = createClient();
        const redirectTo = buildAuthRedirectUrl('/auth/callback');
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email,
          options: {
            emailRedirectTo: redirectTo,
            ...(captchaToken ? { captchaToken } : {}),
          },
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const authError = toAuthError(
          err,
          'Unable to resend verification email. Please try again.'
        );
        set({ error: authError.message });
        return { error: authError };
      }
    },

    signInWithOtp: async (email, captchaToken) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const redirectTo = buildAuthRedirectUrl('/auth/callback');
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: redirectTo,
            ...(captchaToken ? { captchaToken } : {}),
          },
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const authError = toAuthError(
          err,
          'Unable to send magic link right now. Please try again.'
        );
        set({ error: authError.message });
        return { error: authError };
      }
    },

    signInWithOAuth: async (provider) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const currentPath =
          typeof window !== 'undefined'
            ? sanitizeRedirectPath(`${window.location.pathname}${window.location.search}`)
            : '/';
        const callbackPath =
          currentPath !== '/'
            ? `/auth/callback?next=${encodeURIComponent(currentPath)}`
            : '/auth/callback';
        const redirectTo = buildAuthRedirectUrl(callbackPath);
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo,
          },
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const providerLabel = provider === 'github' ? 'GitHub' : 'Google';
        const authError = toAuthError(err, `Unable to start ${providerLabel} sign-in.`);
        set({ error: authError.message });
        return { error: authError };
      }
    },

    linkOAuthIdentity: async (provider) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const redirectTo = buildAuthRedirectUrl(
          `/auth/callback?next=${encodeURIComponent(`${ROUTES.ACCOUNT}?tab=security`)}`
        );
        const { error } = await supabase.auth.linkIdentity({
          provider,
          options: {
            redirectTo,
          },
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const providerLabel = provider === 'github' ? 'GitHub' : 'Google';
        const authError = toAuthError(err, `Unable to link ${providerLabel} account.`);
        set({ error: authError.message });
        return { error: authError };
      }
    },

    unlinkOAuthIdentity: async (provider) => {
      set({ error: null, statusMessage: null });
      const providerLabel = provider === 'github' ? 'GitHub' : 'Google';
      try {
        const supabase = createClient();
        const currentUser = get().user;
        if (!currentUser) {
          const noUserError = { message: 'No active user session found' } as AuthError;
          set({ error: noUserError.message });
          return { error: noUserError };
        }

        let identities: UserIdentity[] = currentUser.identities ?? [];
        if (identities.length === 0 && typeof supabase.auth.getUserIdentities === 'function') {
          const { data: identitiesData } = await supabase.auth.getUserIdentities();
          identities = identitiesData?.identities ?? [];
        }

        const providers = Array.isArray(currentUser.app_metadata?.providers)
          ? (currentUser.app_metadata.providers as string[])
          : [];
        const totalAuthMethods = Math.max(identities.length, providers.length);
        if (totalAuthMethods < 2) {
          const lockoutError = {
            message: `Set an account password first before disconnecting ${providerLabel} so you do not lose access to your account.`,
          } as AuthError;
          set({ error: lockoutError.message });
          return { error: lockoutError };
        }

        const targetIdentity = identities.find((id) => id.provider === provider);
        if (!targetIdentity) {
          const missingError = {
            message: `No linked ${provider} account found.`,
          } as AuthError;
          set({ error: missingError.message });
          return { error: missingError };
        }

        const { error } = await supabase.auth.unlinkIdentity(targetIdentity);
        if (error) {
          set({ error: error.message });
          return { error };
        }

        const remainingIdentities = identities.filter((id) => id.provider !== provider);
        const remainingProviders = providers.filter((p) => p !== provider);
        set((state) => ({
          user: state.user
            ? {
                ...state.user,
                identities: remainingIdentities,
                app_metadata: {
                  ...state.user.app_metadata,
                  providers: remainingProviders,
                },
              }
            : null,
        }));

        if (typeof supabase.auth.getUser === 'function') {
          try {
            const { data } = await supabase.auth.getUser();
            if (data?.user) {
              set({ user: data.user });
            }
          } catch {
            // Non-blocking refresh
          }
        }

        return { error: null };
      } catch (err: unknown) {
        const authError = toAuthError(err, `Unable to disconnect ${providerLabel} right now.`);
        set({ error: authError.message });
        return { error: authError };
      }
    },

    signOutOtherDevices: async () => {
      const currentUser = get().user;
      if (!currentUser) {
        return { error: new Error('Not signed in.') };
      }

      try {
        const supabase = createClient();
        const { error } = await supabase.auth.signOut({ scope: 'others' });
        if (error) {
          return { error };
        }
        const isStillValid = await get().verifyActiveSessionValidity({ force: true });
        if (!isStillValid) {
          return {
            error: new Error('Your session on this device has already ended. Please sign in again.'),
          };
        }
        return { error: null };
      } catch (err: unknown) {
        return { error: err instanceof Error ? err : new Error(String(err)) };
      }
    },

    listActiveSessions: async () => {
      const currentUser = get().user;
      if (!currentUser) {
        return { sessions: [], error: null };
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('get_active_sessions');
        if (error) {
          if (isRpcUnavailableError(error, 'get_active_sessions')) {
            return { sessions: [], error: null, isRpcUnavailable: true };
          }
          return {
            sessions: [],
            error: new Error(error.message || 'Unable to load active device sessions.'),
          };
        }

        const sessions: ActiveUserSession[] = Array.isArray(data)
          ? data.map((row) => ({
              id: String(row.id),
              userAgent: typeof row.user_agent === 'string' ? row.user_agent : null,
              ipAddress: typeof row.ip_address === 'string' ? row.ip_address : null,
              createdAt: typeof row.created_at === 'string' ? row.created_at : null,
              updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
              refreshedAt: typeof row.refreshed_at === 'string' ? row.refreshed_at : null,
              notAfter: typeof row.not_after === 'string' ? row.not_after : null,
              isCurrent: Boolean(row.is_current),
            }))
          : [];

        if (sessions.length === 0 || !sessions.some((s) => s.isCurrent)) {
          const isStillValid = await get().verifyActiveSessionValidity({ force: true });
          if (!isStillValid) {
            return {
              sessions: [],
              error: new Error('Your session on this device has ended. Please sign in again.'),
            };
          }
        }

        return { sessions, error: null };
      } catch (err: unknown) {
        return {
          sessions: [],
          error: err instanceof Error ? err : new Error(String(err)),
        };
      }
    },

    resetPasswordForEmail: async (email, captchaToken) => {
      set({ error: null, statusMessage: null });
      try {
        const supabase = createClient();
        const redirectTo = buildAuthRedirectUrl(
          `/auth/callback?next=${encodeURIComponent(`${ROUTES.ACCOUNT}?tab=security&recovery=true`)}`
        );
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo,
          ...(captchaToken ? { captchaToken } : {}),
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        clearConsumedRecoveryMarker(get().user?.id);
        return { error: null };
      } catch (err: unknown) {
        const authError = toAuthError(err, 'Unable to send password reset email right now.');
        set({ error: authError.message });
        return { error: authError };
      }
    },

    requestPasswordReauthentication: async () => {
      set({ error: null });
      try {
        const supabase = createClient();
        const reauthFn = supabase.auth.reauthenticate;
        if (typeof reauthFn !== 'function') {
          const unavailableError = {
            message: 'Security verification code delivery is unavailable right now.',
          } as AuthError;
          set({ error: unavailableError.message });
          return { error: unavailableError };
        }
        const { error } = await reauthFn.call(supabase.auth);
        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const authError = toAuthError(
          err,
          'Unable to send a security verification code right now.'
        );
        set({ error: authError.message });
        return { error: authError };
      }
    },

    updatePassword: async (newPassword, currentPassword, captchaToken, reauthNonce) => {
      set({ error: null });
      try {
        const supabase = createClient();
        const wasPasswordRecovery = get().isPasswordRecovery;
        const cleanNonce = reauthNonce?.trim() || undefined;

        if (currentPassword !== undefined) {
          const email = get().user?.email;
          if (!email) {
            const noUserError = { message: 'No active user session found' } as AuthError;
            set({ error: noUserError.message });
            return { error: noUserError };
          }
          if (currentPassword === newPassword) {
            const samePwdError = {
              message: 'New password must be different from your current password.',
            } as AuthError;
            set({ error: samePwdError.message });
            return { error: samePwdError };
          }
          const { error: verifyError } = await supabase.auth.signInWithPassword({
            email,
            password: currentPassword,
            ...(captchaToken ? { options: { captchaToken } } : {}),
          });
          if (verifyError) {
            const resolvedError = isInvalidPasswordCredentialsError(verifyError)
              ? ({
                  ...verifyError,
                  message: 'Current password is incorrect.',
                } as AuthError)
              : verifyError;
            set({ error: resolvedError.message });
            return { error: resolvedError };
          }
        }

        const { data, error } = await supabase.auth.updateUser({
          password: newPassword,
          ...(cleanNonce ? { nonce: cleanNonce } : {}),
        });
        if (error) {
          set({ error: error.message });
          return { error };
        }
        if (currentPassword === undefined && wasPasswordRecovery) {
          const targetUser = data?.user ?? get().user;
          markRecoveryConsumed(targetUser?.id, targetUser?.recovery_sent_at);
        }
        set((state) => {
          const baseUser = data?.user ?? state.user;
          if (!baseUser) {
            return { isPasswordRecovery: false };
          }
          const existingProviders = Array.isArray(baseUser.app_metadata?.providers)
            ? (baseUser.app_metadata.providers as string[])
            : [];
          const updatedProviders = existingProviders.includes('email')
            ? existingProviders
            : [...existingProviders, 'email'];
          return {
            isPasswordRecovery: false,
            user: {
              ...baseUser,
              app_metadata: {
                ...baseUser.app_metadata,
                providers: updatedProviders,
              },
            },
          };
        });
        let otherSessionsRevoked = false;
        try {
          const signOutOthersResult = await supabase.auth.signOut({ scope: 'others' });
          if (!extractSupabaseError(signOutOthersResult)) {
            otherSessionsRevoked = true;
          }
        } catch {
          otherSessionsRevoked = false;
        }
        if (otherSessionsRevoked) {
          try {
            const { clearAccountSessionsCache } = await import(
              '@/hooks/useAccountSessionsManager'
            );
            clearAccountSessionsCache();
          } catch {
            // Non-blocking cache invalidation
          }
          if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
            try {
              const channel = new BroadcastChannel('bookarium-sessions-sync');
              channel.postMessage({ type: 'sessions-changed' });
              channel.close();
            } catch {
              // Non-blocking cross-tab notification
            }
          }
        }
        return { error: null, otherSessionsRevoked };
      } catch (err: unknown) {
        const authError = toAuthError(err, 'Unable to update password right now.');
        set({ error: authError.message });
        return { error: authError };
      }
    },

    verifyPasswordRecoverySession: async () => {
      try {
        const supabase = createClient();
        const aalApi = supabase.auth.mfa?.getAuthenticatorAssuranceLevel;
        const aalResult =
          typeof aalApi === 'function' ? await aalApi() : null;
        const authMethods = aalResult?.data?.currentAuthenticationMethods;

        let resolvedUser = get().user;
        if (!resolvedUser?.recovery_sent_at && typeof supabase.auth.getUser === 'function') {
          const { data } = await supabase.auth.getUser();
          if (data?.user) {
            resolvedUser = data.user;
            set({ user: data.user });
          }
        }

        if (!resolvedUser) {
          if (get().isPasswordRecovery) {
            set({ isPasswordRecovery: false });
          }
          return false;
        }

        const consumedSentAt = readConsumedRecoverySentAt(resolvedUser.id);
        const isVerified = isRecoverySessionAmrVerified({
          authMethods,
          recoverySentAt: resolvedUser.recovery_sent_at,
          consumedRecoverySentAt: consumedSentAt,
        });

        if (isVerified) {
          set({ isPasswordRecovery: true });
          return true;
        }

        if (get().isPasswordRecovery) {
          set({ isPasswordRecovery: false });
        }
        return false;
      } catch {
        if (get().isPasswordRecovery) {
          set({ isPasswordRecovery: false });
        }
        return false;
      }
    },

    verifyDeletionSession: async () => {
      try {
        const supabase = createClient();
        const aalApi = supabase.auth.mfa?.getAuthenticatorAssuranceLevel;
        const aalResult = typeof aalApi === 'function' ? await aalApi() : null;
        const authMethods = aalResult?.data?.currentAuthenticationMethods;
        return isDeletionSessionAmrVerified({ authMethods });
      } catch {
        return false;
      }
    },

    revokeSession: async (sessionId: string) => {
      const currentUser = get().user;
      if (!currentUser) {
        return { error: new Error('Not signed in.') };
      }
      if (!sessionId) {
        return { error: new Error('Invalid session identifier.') };
      }

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc('revoke_user_session', {
          target_session_id: sessionId,
        });
        if (error) {
          return { error: new Error(error.message || 'Failed to revoke device session.') };
        }
        if (data === false) {
          return {
            error: new Error('This device session had already ended. Refreshing your device list.'),
          };
        }
        return { error: null };
      } catch (err: unknown) {
        return { error: err instanceof Error ? err : new Error(String(err)) };
      }
    },

    requestAccountDeletion: async (captchaToken) => {
      const { user } = get();
      if (!user?.email) return { error: { message: 'No active user session found' } as AuthError };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const offlineMsg =
          'You appear to be offline. Connect to the internet to send an account deletion confirmation email.';
        set({ error: offlineMsg });
        return { error: { message: offlineMsg } as AuthError };
      }

      set({ error: null });
      try {
        const supabase = createClient();

        // Stamp server-side deletion challenge timestamp so routine Magic Link logins cannot satisfy delete_current_user()
        if (typeof supabase.rpc === 'function') {
          const challengeRes = await supabase.rpc('request_account_deletion_challenge');
          const challengeErr = extractSupabaseError(challengeRes);
          if (challengeErr) {
            const isMissingChallengeRpc =
              challengeErr.code === 'PGRST202' ||
              challengeErr.code === '42883' ||
              String(challengeErr.message || '').toLowerCase().includes('request_account_deletion_challenge');
            if (!isMissingChallengeRpc) {
              const msg = challengeErr.message || 'Unable to initiate account deletion verification.';
              set({ error: msg });
              return { error: { message: msg } as AuthError };
            }
          }
        }

        const redirectTo = buildAuthRedirectUrl(
          `/auth/callback?next=${encodeURIComponent('/auth/confirm-deletion')}`
        );
        const { error } = await supabase.auth.signInWithOtp({
          email: user.email,
          options: {
            emailRedirectTo: redirectTo,
            ...(captchaToken ? { captchaToken } : {}),
          },
        });

        if (error) {
          set({ error: error.message });
          return { error };
        }
        return { error: null };
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : typeof err === 'object' &&
                err !== null &&
                'message' in err &&
                typeof (err as { message?: unknown }).message === 'string'
              ? (err as { message: string }).message
              : 'Unable to send account deletion confirmation email.';
        set({ error: message });
        return { error: { message } as AuthError };
      }
    },
  };
}
