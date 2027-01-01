'use client';

/**
 * @module src/hooks/useAccountSecurityActions
 * @scope Headless Account Security controller managing current-password verified updates,
 *        reusable `useEmailVerificationResend`, OAuth identity linking/unlinking, and deletion requests while delegating multi-device sessions to `useAccountSessionsManager`.
 * @invariant Guard OAuth unlinking behind `canUnlinkGoogle` (`hasGoogleIdentity && hasPasswordIdentity`), enforce `MIN_PASSWORD_LENGTH` (`8` chars) plus `currentPassword` and progressive Supabase `reauthenticate()` nonce verification (`reauthNonce` when `reauthentication_needed` occurs) on password updates while surfacing `otherSessionsRevoked` feedback (`passwordSuccessMessage`), and delegate multi-device session loading, cross-tab synchronization (`BroadcastChannel('bookarium-sessions-sync')`, `bookarium:auth-token-refreshed`), and revocation cleanly to `useAccountSessionsManager`.
 * @invariant Clean up feedback-dismiss timers (`resendSuccessTimerRef`, `passwordSuccessTimerRef`, `identitySuccessTimerRef`) alongside cooldown intervals on unmount, guard post-await updates inside `useEmailVerificationResend`, password-update/reauth, and unlink-identity handlers via `isMountedRef`, and forward optional `onGlobalSignOutError` cleanly to `useAccountSessionsManager`.
 * @rationale Centralizing OWASP re-authentication, cooldowns, feedback timers, and identity invariants while isolating session orchestration in `useAccountSessionsManager` keeps security components purely presentational.
 * @adr ADR-005, ADR-072, ADR-073
 */

import { useState, useEffect, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  generateStrongPassword as generatePasswordUtil,
  evaluatePasswordStrength,
  MIN_PASSWORD_LENGTH,
} from '@/lib/password';
import { useCooldownTimer } from '@/hooks/useCooldownTimer';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import { useAccountSessionsManager } from './useAccountSessionsManager';
import type { ActiveUserSession } from '@/lib/session-device-parser';

function isReauthenticationRequiredError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  const code = typeof error.code === 'string' ? error.code.toLowerCase() : '';
  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  return code === 'reauthentication_needed' || msg.includes('reauthentication');
}

export interface UseAccountSecurityActionsParams {
  user: User | null;
  isRecoveryMode: boolean;
  onClearRecoveryParam: () => void;
  clearPasswordRecovery?: () => void;
  updatePassword: (
    newPassword: string,
    currentPassword?: string,
    captchaToken?: string,
    reauthNonce?: string
  ) => Promise<{ error: Error | null; otherSessionsRevoked?: boolean }>;
  requestPasswordReauthentication?: () => Promise<{ error: Error | null }>;
  resetPasswordForEmail: (email: string, captchaToken?: string) => Promise<{ error: Error | null }>;
  requestAccountDeletion: (captchaToken?: string) => Promise<{ error: Error | null }>;
  resendVerificationEmail: (email: string, captchaToken?: string) => Promise<{ error: Error | null }>;
  linkOAuthIdentity?: (provider: 'google' | 'github') => Promise<{ error: Error | null }>;
  unlinkOAuthIdentity?: (provider: 'google' | 'github') => Promise<{ error: Error | null }>;
  activeTab?: string;
  isOffline?: boolean;
  isPreviewMode?: boolean;
  signOut?: (scope?: 'local' | 'global') => Promise<void>;
  signOutOtherDevices?: () => Promise<{ error: Error | null }>;
  listActiveSessions?: () => Promise<{
    sessions: ActiveUserSession[];
    error: Error | null;
    isRpcUnavailable?: boolean;
  }>;
  revokeSession?: (sessionId: string) => Promise<{ error: Error | null }>;
  onAfterSignOut?: () => void;
  onGlobalSignOutError?: (message: string) => void;
}

export interface UseEmailVerificationResendParams {
  userEmail?: string | null;
  resendVerificationEmail: (email: string, captchaToken?: string) => Promise<{ error: Error | null }>;
}

/**
 * Reusable email verification resend state machine with 60s cooldown,
 * unmount safety (`isMountedRef`), and automatic feedback dismissal timer cleanup.
 */
export function useEmailVerificationResend({
  userEmail,
  resendVerificationEmail,
}: UseEmailVerificationResendParams) {
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const { secondsLeft: resendCooldown, startCooldown: startResendCooldown } = useCooldownTimer();
  const isMountedRef = useRef(true);
  const resendSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (resendSuccessTimerRef.current !== null) {
        clearTimeout(resendSuccessTimerRef.current);
        resendSuccessTimerRef.current = null;
      }
    };
  }, []);

  const handleResendVerification = async (captchaToken?: string) => {
    if (!userEmail || isResendingVerification || resendCooldown > 0) return;
    setIsResendingVerification(true);
    setResendError(null);
    setResendSuccess(false);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const { error } = validToken
        ? await resendVerificationEmail(userEmail, validToken)
        : await resendVerificationEmail(userEmail);
      if (!isMountedRef.current) return;
      if (error) {
        setResendError(error.message);
      } else {
        setResendSuccess(true);
        startResendCooldown(60);
        if (resendSuccessTimerRef.current !== null) {
          clearTimeout(resendSuccessTimerRef.current);
        }
        resendSuccessTimerRef.current = setTimeout(() => {
          resendSuccessTimerRef.current = null;
          if (isMountedRef.current) {
            setResendSuccess(false);
          }
        }, 5000);
      }
    } catch {
      if (isMountedRef.current) {
        setResendError('Failed to resend verification email. Please try again later.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsResendingVerification(false);
      }
    }
  };

  return {
    isResendingVerification,
    resendSuccess,
    resendError,
    resendCooldown,
    handleResendVerification,
  };
}

export function useAccountSecurityActions({
  user,
  isRecoveryMode,
  onClearRecoveryParam,
  clearPasswordRecovery,
  updatePassword,
  requestPasswordReauthentication,
  resetPasswordForEmail,
  requestAccountDeletion,
  resendVerificationEmail,
  linkOAuthIdentity,
  unlinkOAuthIdentity,
  activeTab = 'profile',
  isOffline = false,
  isPreviewMode = false,
  signOut,
  signOutOtherDevices,
  listActiveSessions,
  revokeSession,
  onAfterSignOut,
  onGlobalSignOutError,
}: UseAccountSecurityActionsParams) {
  const identities = user?.identities ?? [];
  const providers = Array.isArray(user?.app_metadata?.providers)
    ? (user.app_metadata.providers as string[])
    : [];
  const primaryProvider =
    typeof user?.app_metadata?.provider === 'string' ? user.app_metadata.provider : undefined;

  const hasGoogleIdentity =
    identities.some((id) => id.provider === 'google') ||
    providers.includes('google') ||
    primaryProvider === 'google';

  const hasPasswordIdentity =
    identities.length > 0 || providers.length > 0 || primaryProvider !== undefined
      ? identities.some((id) => id.provider === 'email') ||
        providers.includes('email') ||
        (primaryProvider === 'email' && !hasGoogleIdentity) ||
        (!hasGoogleIdentity && identities.length === 0 && providers.length === 0)
      : true;

  const canUnlinkGoogle = hasGoogleIdentity && hasPasswordIdentity;

  const googleIdentityRecord = identities.find((id) => id.provider === 'google');
  const googleIdentityEmail =
    (googleIdentityRecord?.identity_data as { email?: string } | undefined)?.email ||
    (hasGoogleIdentity ? user?.email : undefined);

  // Email verification state (reusable standalone hook)
  const {
    isResendingVerification,
    resendSuccess,
    resendError,
    resendCooldown,
    handleResendVerification,
  } = useEmailVerificationResend({
    userEmail: user?.email,
    resendVerificationEmail,
  });
  const isMountedRef = useRef(true);
  const passwordSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const identitySuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (passwordSuccessTimerRef.current !== null) {
        clearTimeout(passwordSuccessTimerRef.current);
        passwordSuccessTimerRef.current = null;
      }
      if (identitySuccessTimerRef.current !== null) {
        clearTimeout(identitySuccessTimerRef.current);
        identitySuccessTimerRef.current = null;
      }
    };
  }, []);

  // Security & Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { copiedKey: copiedPasswordKey, copyWithFeedback } = useCopyFeedback<'password'>(2500);
  const copiedPassword = copiedPasswordKey === 'password';
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordSuccessMessage, setPasswordSuccessMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [needsReauthNonce, setNeedsReauthNonce] = useState(false);
  const [reauthNonce, setReauthNonce] = useState('');
  const [isSendingReauthCode, setIsSendingReauthCode] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [resetEmailError, setResetEmailError] = useState<string | null>(null);
  const { secondsLeft: resetCooldown, startCooldown: startResetCooldown } = useCooldownTimer();

  const handleRequestPasswordReset = async (captchaToken?: string) => {
    if (!user?.email || isSendingResetEmail || resetCooldown > 0) return;
    setIsSendingResetEmail(true);
    setResetEmailError(null);
    setResetEmailSent(false);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const { error } = validToken
        ? await resetPasswordForEmail(user.email, validToken)
        : await resetPasswordForEmail(user.email);
      if (error) {
        setResetEmailError(error.message);
      } else {
        setResetEmailSent(true);
        startResetCooldown(60);
      }
    } catch {
      setResetEmailError('Failed to send password reset link. Please try again later.');
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  // Danger Zone / Delete Account state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isSendingDeletionEmail, setIsSendingDeletionEmail] = useState(false);
  const [deletionEmailSent, setDeletionEmailSent] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const generateStrongPassword = () => {
    const generated = generatePasswordUtil();
    setNewPassword(generated);
    setConfirmPassword(generated);
    setPasswordError(null);

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      copyWithFeedback('password', generated);
    }
  };

  const strength = evaluatePasswordStrength(newPassword);

  const handleUpdatePassword = async (e: React.FormEvent, captchaToken?: string) => {
    e.preventDefault();
    if (!user) return;

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    if (!isRecoveryMode && hasPasswordIdentity && !currentPassword) {
      setPasswordError(
        'Please enter your current password, or send a reset link to your email.'
      );
      return;
    }

    if (!isRecoveryMode && hasPasswordIdentity && newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    if (needsReauthNonce && !reauthNonce.trim()) {
      setPasswordError('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setIsUpdatingPassword(true);
    setPasswordError(null);
    setPasswordSuccess(false);
    setPasswordSuccessMessage(null);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const cleanNonce = needsReauthNonce && reauthNonce.trim() ? reauthNonce.trim() : undefined;
      const { error, otherSessionsRevoked } = cleanNonce
        ? isRecoveryMode || !hasPasswordIdentity
          ? await updatePassword(newPassword, undefined, undefined, cleanNonce)
          : await updatePassword(newPassword, currentPassword, validToken, cleanNonce)
        : isRecoveryMode || !hasPasswordIdentity
          ? await updatePassword(newPassword)
          : validToken
            ? await updatePassword(newPassword, currentPassword, validToken)
            : await updatePassword(newPassword, currentPassword);

      if (!isMountedRef.current) return;
      if (error) {
        if (isReauthenticationRequiredError(error as { code?: string; message?: string })) {
          setNeedsReauthNonce(true);
          if (requestPasswordReauthentication) {
            setIsSendingReauthCode(true);
            try {
              const reauthRes = await requestPasswordReauthentication();
              if (!isMountedRef.current) return;
              if (reauthRes?.error) {
                setPasswordError(reauthRes.error.message);
              } else {
                setPasswordError(
                  'Security verification required. Enter the 6-digit verification code sent to your email and submit again.'
                );
              }
            } catch {
              if (isMountedRef.current) {
                setPasswordError(
                  'Unable to send security verification code right now. Please try again.'
                );
              }
            } finally {
              if (isMountedRef.current) {
                setIsSendingReauthCode(false);
              }
            }
          } else {
            setPasswordError(error.message);
          }
        } else {
          setPasswordError(error.message);
        }
      } else {
        setPasswordSuccess(true);
        setPasswordSuccessMessage(
          otherSessionsRevoked === false
            ? 'Password updated successfully, but we could not sign out your other devices. Use "Sign Out All Other Devices" below to revoke them.'
            : 'Password updated successfully. Other active sessions have been signed out.'
        );
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setNeedsReauthNonce(false);
        setReauthNonce('');
        onClearRecoveryParam();
        clearPasswordRecovery?.();
        if (passwordSuccessTimerRef.current !== null) {
          clearTimeout(passwordSuccessTimerRef.current);
        }
        passwordSuccessTimerRef.current = setTimeout(() => {
          passwordSuccessTimerRef.current = null;
          if (isMountedRef.current) {
            setPasswordSuccess(false);
            setPasswordSuccessMessage(null);
          }
        }, 3000);
      }
    } catch {
      if (isMountedRef.current) {
        setPasswordError('An unexpected error occurred while updating your password.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsUpdatingPassword(false);
      }
    }
  };

  const handleRequestPasswordReauthentication = async () => {
    if (!user || !requestPasswordReauthentication || isSendingReauthCode) return;
    setIsSendingReauthCode(true);
    setPasswordError(null);
    try {
      const { error } = await requestPasswordReauthentication();
      if (!isMountedRef.current) return;
      if (error) {
        setPasswordError(error.message);
      } else {
        setNeedsReauthNonce(true);
        setPasswordError(
          'A fresh 6-digit verification code has been sent to your email.'
        );
      }
    } catch {
      if (isMountedRef.current) {
        setPasswordError('Unable to resend security verification code right now.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsSendingReauthCode(false);
      }
    }
  };

  const handleRequestDeletion = async (captchaToken?: string) => {
    if (!user) return;

    setIsSendingDeletionEmail(true);
    setDeleteError(null);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const { error } = validToken
        ? await requestAccountDeletion(validToken)
        : await requestAccountDeletion();

      if (error) {
        setDeleteError(error.message);
      } else {
        setDeletionEmailSent(true);
      }
    } catch {
      setDeleteError('An unexpected error occurred while requesting account deletion.');
    } finally {
      setIsSendingDeletionEmail(false);
    }
  };

  // Connected OAuth Identities state
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);
  const [isUnlinkingGoogle, setIsUnlinkingGoogle] = useState(false);
  const [identitySuccess, setIdentitySuccess] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);

  const handleLinkGoogle = async () => {
    if (!user || !linkOAuthIdentity || isLinkingGoogle) return;
    setIsLinkingGoogle(true);
    setIdentityError(null);
    setIdentitySuccess(null);

    try {
      const { error } = await linkOAuthIdentity('google');
      if (error) {
        setIdentityError(error.message);
      }
    } catch {
      setIdentityError('Failed to initiate Google account connection. Please try again.');
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const handleUnlinkGoogle = async () => {
    if (!user || !unlinkOAuthIdentity || isUnlinkingGoogle) return;
    if (!canUnlinkGoogle) {
      setIdentityError(
        'Set an account password first before disconnecting Google so you do not lose access to your account.'
      );
      return;
    }
    setIsUnlinkingGoogle(true);
    setIdentityError(null);
    setIdentitySuccess(null);

    try {
      const { error } = await unlinkOAuthIdentity('google');
      if (!isMountedRef.current) return;
      if (error) {
        setIdentityError(error.message);
      } else {
        setIdentitySuccess('Google account disconnected.');
        if (identitySuccessTimerRef.current !== null) {
          clearTimeout(identitySuccessTimerRef.current);
        }
        identitySuccessTimerRef.current = setTimeout(() => {
          identitySuccessTimerRef.current = null;
          if (isMountedRef.current) {
            setIdentitySuccess(null);
          }
        }, 4000);
      }
    } catch {
      if (isMountedRef.current) {
        setIdentityError('Failed to disconnect Google account. Please try again.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsUnlinkingGoogle(false);
      }
    }
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeletionEmailSent(false);
    setDeleteError(null);
  };

  // Active Device Sessions manager
  const sessionsManager = useAccountSessionsManager({
    userId: user?.id ?? null,
    activeTab,
    isOffline,
    isPreviewMode,
    signOut,
    signOutOtherDevices,
    listActiveSessions,
    revokeSession,
    onAfterSignOut,
    onGlobalSignOutError,
  });

  return {
    isResendingVerification,
    resendSuccess,
    resendError,
    resendCooldown,
    handleResendVerification,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    copiedPassword,
    isUpdatingPassword,
    passwordSuccess,
    passwordSuccessMessage,
    passwordError,
    needsReauthNonce,
    reauthNonce,
    setReauthNonce,
    isSendingReauthCode,
    handleRequestPasswordReauthentication,
    strength,
    generateStrongPassword,
    handleUpdatePassword,
    isSendingResetEmail,
    resetEmailSent,
    resetEmailError,
    resetCooldown,
    handleRequestPasswordReset,
    hasGoogleIdentity,
    hasPasswordIdentity,
    canUnlinkGoogle,
    googleIdentityEmail,
    isLinkingGoogle,
    isUnlinkingGoogle,
    identitySuccess,
    identityError,
    handleLinkGoogle,
    handleUnlinkGoogle,
    isDeleteModalOpen,
    setIsDeleteModalOpen,
    closeDeleteModal,
    isSendingDeletionEmail,
    deletionEmailSent,
    deleteError,
    handleRequestDeletion,
    ...sessionsManager,
  };
}
