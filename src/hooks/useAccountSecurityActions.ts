'use client';

/**
 * @module
 * @scope Headless Account Security controller managing current-password verified updates,
 *        email verification resends, OAuth identity linking/unlinking, and deletion requests while delegating multi-device sessions to `useAccountSessionsManager`.
 * @invariant Guard OAuth unlinking behind `canUnlinkGoogle` (`hasGoogleIdentity && hasPasswordIdentity`), require `currentPassword` validation on password updates, and delegate multi-device session loading, cross-tab synchronization (`BroadcastChannel('bookarium-sessions-sync')`, `bookarium:auth-token-refreshed`), and revocation cleanly to `useAccountSessionsManager`.
 * @invariant Clean up feedback-dismiss timers (`resendSuccessTimerRef`, `passwordSuccessTimerRef`, `identitySuccessTimerRef`) alongside cooldown intervals on unmount and avoid updating unmounted state via `isMountedRef`.
 * @rationale Centralizing OWASP re-authentication, cooldowns, feedback timers, and identity invariants while isolating session orchestration in `useAccountSessionsManager` keeps security components purely presentational.
 * @adr ADR-005, ADR-072, ADR-073
 */

import { useState, useEffect, useRef } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  generateStrongPassword as generatePasswordUtil,
  evaluatePasswordStrength,
} from '@/lib/password';
import { useCooldownTimer } from '@/hooks/useCooldownTimer';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import { useAccountSessionsManager } from './useAccountSessionsManager';
import type { ActiveUserSession } from '@/lib/session-device-parser';

export interface UseAccountSecurityActionsParams {
  user: User | null;
  isRecoveryMode: boolean;
  onClearRecoveryParam: () => void;
  clearPasswordRecovery?: () => void;
  updatePassword: (
    newPassword: string,
    currentPassword?: string,
    captchaToken?: string
  ) => Promise<{ error: Error | null }>;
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
}

export function useAccountSecurityActions({
  user,
  isRecoveryMode,
  onClearRecoveryParam,
  clearPasswordRecovery,
  updatePassword,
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

  // Email verification state
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const { secondsLeft: resendCooldown, startCooldown: startResendCooldown } = useCooldownTimer();
  const isMountedRef = useRef(true);
  const resendSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passwordSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const identitySuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (resendSuccessTimerRef.current !== null) {
        clearTimeout(resendSuccessTimerRef.current);
        resendSuccessTimerRef.current = null;
      }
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

  const handleResendVerification = async (captchaToken?: string) => {
    if (!user?.email || isResendingVerification || resendCooldown > 0) return;
    setIsResendingVerification(true);
    setResendError(null);
    setResendSuccess(false);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const { error } = validToken
        ? await resendVerificationEmail(user.email, validToken)
        : await resendVerificationEmail(user.email);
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

  // Security & Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const { copiedKey: copiedPasswordKey, copyWithFeedback } = useCopyFeedback<'password'>(2500);
  const copiedPassword = copiedPasswordKey === 'password';
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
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

    if (newPassword.length < 6) {
      setPasswordError('Password must be at least 6 characters long.');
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

    setIsUpdatingPassword(true);
    setPasswordError(null);
    setPasswordSuccess(false);

    try {
      const validToken =
        typeof captchaToken === 'string' && captchaToken.length > 0 ? captchaToken : undefined;
      const { error } =
        isRecoveryMode || !hasPasswordIdentity
          ? await updatePassword(newPassword)
          : validToken
            ? await updatePassword(newPassword, currentPassword, validToken)
            : await updatePassword(newPassword, currentPassword);

      if (!isMountedRef.current) return;
      if (error) {
        setPasswordError(error.message);
      } else {
        setPasswordSuccess(true);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        onClearRecoveryParam();
        clearPasswordRecovery?.();
        if (passwordSuccessTimerRef.current !== null) {
          clearTimeout(passwordSuccessTimerRef.current);
        }
        passwordSuccessTimerRef.current = setTimeout(() => {
          passwordSuccessTimerRef.current = null;
          if (isMountedRef.current) {
            setPasswordSuccess(false);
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
    passwordError,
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
