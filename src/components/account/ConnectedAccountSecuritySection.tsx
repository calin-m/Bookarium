'use client';

/**
 * @module src/components/account/ConnectedAccountSecuritySection
 * @scope Store-connected Account Security adapter invoking `useAccountSecurityActions` over `useAuthStore` (`useShallow`), rendering both presentational `<AccountSecuritySection />` and `<AccountDeleteModal />`, exposing imperative `refreshSessions()` via `forwardRef`/`useImperativeHandle`, and bridging modal-open and session-refreshing state back to `account/page.tsx`.
 * @invariant Keep `AccountSecuritySection` purely presentational without altering its 54-prop contract, isolate all security store selectors, `onGlobalSignOutError` forwarding, and `AccountDeleteModal` mounting inside this connector, and notify `onModalOpenChange` and `onRefreshingSessionsChange` strictly via `useEffect`.
 * @rationale Mirrors `ConnectedAccountPreferencesSection` to eliminate 54-prop drilling in `account/page.tsx` while keeping `AccountSecuritySection.test.tsx` 100% untouched.
 * @adr ADR-005, ADR-072, ADR-086
 */

import React, { useEffect, useImperativeHandle } from 'react';
import type { User } from '@supabase/supabase-js';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/stores/useAuthStore';
import { useAccountSecurityActions } from '@/hooks/useAccountSecurityActions';
import { AccountSecuritySection } from '@/components/account/AccountSecuritySection';
import { AccountDeleteModal } from '@/components/account/AccountDeleteModal';

export interface ConnectedAccountSecuritySectionHandle {
  refreshSessions: () => Promise<void>;
}

export interface ConnectedAccountSecuritySectionProps {
  user: User;
  isRecoveryMode: boolean;
  onClearRecoveryParam: () => void;
  activeTab: string;
  isOffline: boolean;
  isPreviewMode: boolean;
  onAfterSignOut: () => void;
  onGlobalSignOutError?: (message: string) => void;
  onModalOpenChange?: (isOpen: boolean) => void;
  onRefreshingSessionsChange?: (isLoading: boolean) => void;
}

export const ConnectedAccountSecuritySection = React.forwardRef<
  ConnectedAccountSecuritySectionHandle,
  ConnectedAccountSecuritySectionProps
>(function ConnectedAccountSecuritySection(
  {
    user,
    isRecoveryMode,
    onClearRecoveryParam,
    activeTab,
    isOffline,
    isPreviewMode,
    onAfterSignOut,
    onGlobalSignOutError,
    onModalOpenChange,
    onRefreshingSessionsChange,
  },
  ref
) {
  const {
    updatePassword,
    requestPasswordReauthentication,
    resetPasswordForEmail,
    clearPasswordRecovery,
    requestAccountDeletion,
    signOut,
    signOutOtherDevices,
    listActiveSessions,
    revokeSession,
    resendVerificationEmail,
    linkOAuthIdentity,
    unlinkOAuthIdentity,
  } = useAuthStore(
    useShallow((s) => ({
      updatePassword: s.updatePassword,
      requestPasswordReauthentication: s.requestPasswordReauthentication,
      resetPasswordForEmail: s.resetPasswordForEmail,
      clearPasswordRecovery: s.clearPasswordRecovery,
      requestAccountDeletion: s.requestAccountDeletion,
      signOut: s.signOut,
      signOutOtherDevices: s.signOutOtherDevices,
      listActiveSessions: s.listActiveSessions,
      revokeSession: s.revokeSession,
      resendVerificationEmail: s.resendVerificationEmail,
      linkOAuthIdentity: s.linkOAuthIdentity,
      unlinkOAuthIdentity: s.unlinkOAuthIdentity,
    }))
  );

  const actions = useAccountSecurityActions({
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

  const { refreshActiveSessions } = actions;
  useImperativeHandle(
    ref,
    () => ({
      refreshSessions: () => refreshActiveSessions(),
    }),
    [refreshActiveSessions]
  );

  const isAnyModalOpen = actions.isDeleteModalOpen || actions.isSignOutAllModalOpen;

  useEffect(() => {
    onModalOpenChange?.(isAnyModalOpen);
  }, [isAnyModalOpen, onModalOpenChange]);

  useEffect(() => {
    onRefreshingSessionsChange?.(actions.isLoadingSessions);
  }, [actions.isLoadingSessions, onRefreshingSessionsChange]);

  return (
    <>
      <AccountSecuritySection
        currentPassword={actions.currentPassword}
        newPassword={actions.newPassword}
        confirmPassword={actions.confirmPassword}
        showPassword={actions.showPassword}
        copiedPassword={actions.copiedPassword}
        isUpdatingPassword={actions.isUpdatingPassword}
        passwordSuccess={actions.passwordSuccess}
        passwordError={actions.passwordError}
        needsReauthNonce={actions.needsReauthNonce}
        reauthNonce={actions.reauthNonce}
        isSendingReauthCode={actions.isSendingReauthCode}
        onReauthNonceChange={actions.setReauthNonce}
        onRequestPasswordReauthentication={actions.handleRequestPasswordReauthentication}
        strength={actions.strength}
        isRecoveryMode={isRecoveryMode}
        isSendingResetEmail={actions.isSendingResetEmail}
        resetEmailSent={actions.resetEmailSent}
        resetEmailError={actions.resetEmailError}
        resetCooldown={actions.resetCooldown}
        onCurrentPasswordChange={actions.setCurrentPassword}
        onNewPasswordChange={actions.setNewPassword}
        onConfirmPasswordChange={actions.setConfirmPassword}
        onToggleShowPassword={() => actions.setShowPassword(!actions.showPassword)}
        onGeneratePassword={actions.generateStrongPassword}
        onUpdatePassword={actions.handleUpdatePassword}
        onRequestPasswordReset={actions.handleRequestPasswordReset}
        onSignOut={actions.handleSignOutThisBrowser}
        onOpenDeleteModal={() => actions.setIsDeleteModalOpen(true)}
        userEmail={user.email ?? ''}
        hasGoogleIdentity={actions.hasGoogleIdentity}
        hasPasswordIdentity={actions.hasPasswordIdentity}
        canUnlinkGoogle={actions.canUnlinkGoogle}
        googleIdentityEmail={actions.googleIdentityEmail}
        isLinkingGoogle={actions.isLinkingGoogle}
        isUnlinkingGoogle={actions.isUnlinkingGoogle}
        identitySuccess={actions.identitySuccess}
        identityError={actions.identityError}
        onLinkGoogle={actions.handleLinkGoogle}
        onUnlinkGoogle={actions.handleUnlinkGoogle}
        sessions={actions.sessions}
        isLoadingSessions={actions.isLoadingSessions}
        hasLoadedSessions={actions.hasLoadedSessions}
        isSessionsRpcUnavailable={actions.isSessionsRpcUnavailable}
        sessionsError={actions.sessionsError}
        sessionsSuccess={actions.sessionsSuccess}
        revokingSessionId={actions.revokingSessionId}
        isSigningOutScope={actions.isSigningOutScope}
        isSignOutAllModalOpen={actions.isSignOutAllModalOpen}
        onOpenSignOutAllModal={() => actions.setIsSignOutAllModalOpen(true)}
        onCloseSignOutAllModal={() => actions.setIsSignOutAllModalOpen(false)}
        onRefreshSessions={actions.refreshActiveSessions}
        onRevokeSession={actions.handleRevokeSession}
        onSignOutOtherDevices={actions.handleSignOutOtherDevices}
        onSignOutAllDevices={actions.handleSignOutAllDevices}
      />

      <AccountDeleteModal
        isOpen={actions.isDeleteModalOpen}
        onClose={actions.closeDeleteModal}
        userEmail={user.email ?? ''}
        isSendingDeletionEmail={actions.isSendingDeletionEmail}
        deletionEmailSent={actions.deletionEmailSent}
        deleteError={actions.deleteError}
        onRequestDeletion={actions.handleRequestDeletion}
      />
    </>
  );
});
