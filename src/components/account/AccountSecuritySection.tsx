'use client';

import React from 'react';
import { AlertTriangle, Lock, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import type { ActiveUserSession } from '@/lib/session-device-parser';
import { AccountPasswordFormCard } from '@/components/account/AccountPasswordFormCard';
import { AccountConnectedAccountsCard } from '@/components/account/AccountConnectedAccountsCard';
import {
  AccountActiveSessionsCard,
  type RevokeSessionRequest,
} from '@/components/account/AccountActiveSessionsCard';

type PendingSecurityConfirmAction =
  | { type: 'unlink-google' }
  | ({ type: 'revoke-session' } & RevokeSessionRequest)
  | { type: 'sign-out-local' }
  | { type: 'sign-out-others' }
  | { type: 'sign-out-all' };

interface SecurityConfirmModalConfig {
  title: string;
  heading: string;
  description: string;
  confirmLabel: string;
  modalTestId: string;
  dialogTestId: string;
  cancelTestId: string;
  confirmTestId: string;
  preview?: React.ReactNode;
}

function buildSecurityConfirmConfig(
  action: PendingSecurityConfirmAction,
  options: {
    linkedGoogleEmail?: string;
    otherSessionsCount: number;
    isUnlinkingGoogle: boolean;
    isSigningOutScope: 'local' | 'others' | 'global' | null;
  }
): SecurityConfirmModalConfig {
  switch (action.type) {
    case 'unlink-google':
      return {
        title: 'Disconnect Google Sign-In',
        heading: 'Disconnect your Google account?',
        description:
          'You will no longer be able to sign in with Google unless you reconnect it later. You can still access your account with your email and password.',
        confirmLabel: options.isUnlinkingGoogle ? 'Disconnecting...' : 'Disconnect Google',
        modalTestId: 'disconnect-google-modal',
        dialogTestId: 'disconnect-google-dialog',
        cancelTestId: 'cancel-disconnect-google-button',
        confirmTestId: 'confirm-disconnect-google-button',
        preview: options.linkedGoogleEmail ? (
          <div className="mt-2 p-2.5 rounded-lg bg-muted/40 border border-border text-xs font-mono text-foreground truncate">
            Connected Google account: {options.linkedGoogleEmail}
          </div>
        ) : undefined,
      };
    case 'revoke-session':
      return {
        title: 'Revoke Device Session',
        heading: `Revoke access on ${action.deviceLabel}?`,
        description:
          'This device session credential will be revoked immediately. Any open tab on that device will sign out automatically on its next focus, refresh, or periodic check (every 10 minutes).',
        confirmLabel: 'Revoke Session',
        modalTestId: 'revoke-session-modal',
        dialogTestId: 'revoke-session-dialog',
        cancelTestId: 'cancel-revoke-session-button',
        confirmTestId: 'confirm-revoke-session-button',
        preview: (
          <div className="mt-2 p-2.5 rounded-lg bg-muted/40 border border-border text-[11px] font-mono text-muted-foreground space-y-0.5">
            <p className="text-foreground font-semibold">{action.deviceLabel}</p>
            <p>
              {action.maskedIp ? `IP: ${action.maskedIp} · ` : ''}
              Last active: {action.lastActive}
            </p>
          </div>
        ),
      };
    case 'sign-out-local':
      return {
        title: 'Sign Out This Browser',
        heading: 'Sign out from this browser?',
        description:
          'Only your current browser session will end and local account data will be cleared from this device. Your synced books, notes, and other signed-in devices remain safe.',
        confirmLabel:
          options.isSigningOutScope === 'local' ? 'Signing out...' : 'Sign Out This Browser',
        modalTestId: 'sign-out-local-modal',
        dialogTestId: 'sign-out-local-dialog',
        cancelTestId: 'cancel-sign-out-local-button',
        confirmTestId: 'confirm-sign-out-local-button',
      };
    case 'sign-out-others':
      return {
        title: 'Sign Out Other Devices',
        heading: 'Sign out from all other devices?',
        description:
          options.otherSessionsCount > 0
            ? `Every other active session (${options.otherSessionsCount} remote ${options.otherSessionsCount === 1 ? 'session' : 'sessions'}) will be revoked while this browser stays signed in. Open tabs on those devices sign out automatically on next focus, reload, or periodic check (every 10 minutes).`
            : 'Every other browser and device currently signed into your account will have its session revoked while this browser stays signed in.',
        confirmLabel:
          options.isSigningOutScope === 'others'
            ? 'Signing out others...'
            : 'Sign Out Other Devices',
        modalTestId: 'sign-out-others-modal',
        dialogTestId: 'sign-out-others-dialog',
        cancelTestId: 'cancel-sign-out-others-button',
        confirmTestId: 'confirm-sign-out-others-button',
      };
    case 'sign-out-all':
      return {
        title: 'Sign Out All Devices',
        heading: 'End sessions across every browser and device?',
        description:
          'You will be signed out from this browser as well as every other phone, tablet, or desktop currently signed into your account. Any synced cloud data stays safe.',
        confirmLabel:
          options.isSigningOutScope === 'global'
            ? 'Signing out all devices...'
            : 'Sign Out All Devices',
        modalTestId: 'sign-out-all-modal',
        dialogTestId: 'sign-out-all-dialog',
        cancelTestId: 'cancel-sign-out-all-button',
        confirmTestId: 'confirm-sign-out-all-button',
      };
  }
}

export interface AccountSecuritySectionProps {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
  showPassword: boolean;
  copiedPassword: boolean;
  isUpdatingPassword: boolean;
  passwordSuccess: boolean;
  passwordError: string | null;
  needsReauthNonce?: boolean;
  reauthNonce?: string;
  isSendingReauthCode?: boolean;
  onReauthNonceChange?: (val: string) => void;
  onRequestPasswordReauthentication?: () => void | Promise<void>;
  strength: { score: number; label: string; color: string };
  isRecoveryMode?: boolean;
  isSendingResetEmail?: boolean;
  resetEmailSent?: boolean;
  resetEmailError?: string | null;
  resetCooldown?: number;
  onCurrentPasswordChange?: (val: string) => void;
  onNewPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onToggleShowPassword: () => void;
  onGeneratePassword: () => void;
  onUpdatePassword: (e: React.FormEvent, captchaToken?: string) => void | Promise<void>;
  onRequestPasswordReset?: (captchaToken?: string) => void | Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenDeleteModal: () => void;
  userEmail?: string;
  hasGoogleIdentity?: boolean;
  hasPasswordIdentity?: boolean;
  canUnlinkGoogle?: boolean;
  googleIdentityEmail?: string;
  isLinkingGoogle?: boolean;
  isUnlinkingGoogle?: boolean;
  identitySuccess?: string | null;
  identityError?: string | null;
  onLinkGoogle?: () => void;
  onUnlinkGoogle?: () => void;
  sessions?: ActiveUserSession[];
  isLoadingSessions?: boolean;
  hasLoadedSessions?: boolean;
  isSessionsRpcUnavailable?: boolean;
  sessionsError?: string | null;
  sessionsSuccess?: string | null;
  revokingSessionId?: string | null;
  isSigningOutScope?: 'local' | 'others' | 'global' | null;
  isSignOutAllModalOpen?: boolean;
  onOpenSignOutAllModal?: () => void;
  onCloseSignOutAllModal?: () => void;
  onRefreshSessions?: () => Promise<void> | void;
  onRevokeSession?: (session: ActiveUserSession) => Promise<void> | void;
  onSignOutOtherDevices?: () => Promise<void> | void;
  onSignOutAllDevices?: () => Promise<void> | void;
}

export const AccountSecuritySection: React.FC<AccountSecuritySectionProps> = ({
  currentPassword = '',
  newPassword,
  confirmPassword,
  showPassword,
  copiedPassword,
  isUpdatingPassword,
  passwordSuccess,
  passwordError,
  needsReauthNonce = false,
  reauthNonce = '',
  isSendingReauthCode = false,
  onReauthNonceChange,
  onRequestPasswordReauthentication,
  strength,
  isRecoveryMode = false,
  isSendingResetEmail = false,
  resetEmailSent = false,
  resetEmailError = null,
  resetCooldown = 0,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onToggleShowPassword,
  onGeneratePassword,
  onUpdatePassword,
  onRequestPasswordReset,
  onSignOut,
  onOpenDeleteModal,
  userEmail,
  hasGoogleIdentity = false,
  hasPasswordIdentity = true,
  canUnlinkGoogle = false,
  googleIdentityEmail,
  isLinkingGoogle = false,
  isUnlinkingGoogle = false,
  identitySuccess = null,
  identityError = null,
  onLinkGoogle,
  onUnlinkGoogle,
  sessions = [],
  isLoadingSessions = false,
  hasLoadedSessions = false,
  isSessionsRpcUnavailable = false,
  sessionsError = null,
  sessionsSuccess = null,
  revokingSessionId = null,
  isSigningOutScope = null,
  isSignOutAllModalOpen,
  onOpenSignOutAllModal,
  onCloseSignOutAllModal,
  onRefreshSessions,
  onRevokeSession,
  onSignOutOtherDevices,
  onSignOutAllDevices,
}) => {
  const { isOffline } = useNetworkStatus();
  const [pendingConfirmAction, setPendingConfirmAction] =
    React.useState<PendingSecurityConfirmAction | null>(null);

  const otherSessionsCount = sessions.filter((session) => !session.isCurrent).length;
  const activeConfirmAction: PendingSecurityConfirmAction | null =
    isSignOutAllModalOpen && onSignOutAllDevices
      ? { type: 'sign-out-all' }
      : pendingConfirmAction;

  const openSignOutAllModal = () => {
    if (onOpenSignOutAllModal && isSignOutAllModalOpen !== undefined) {
      onOpenSignOutAllModal();
      return;
    }
    setPendingConfirmAction({ type: 'sign-out-all' });
    onOpenSignOutAllModal?.();
  };

  const closeConfirmModal = () => {
    if (activeConfirmAction?.type === 'sign-out-all') {
      onCloseSignOutAllModal?.();
    }
    setPendingConfirmAction(null);
  };

  const executeConfirmAction = () => {
    if (!activeConfirmAction) return;
    const action = activeConfirmAction;
    closeConfirmModal();

    switch (action.type) {
      case 'unlink-google':
        if (!isOffline && canUnlinkGoogle && !isUnlinkingGoogle) {
          onUnlinkGoogle?.();
        }
        break;
      case 'revoke-session':
        if (!isOffline && !isSigningOutScope && revokingSessionId !== action.session.id) {
          void onRevokeSession?.(action.session);
        }
        break;
      case 'sign-out-local':
        if (!isSigningOutScope) {
          void onSignOut();
        }
        break;
      case 'sign-out-others':
        if (!isOffline && !isSigningOutScope) {
          void onSignOutOtherDevices?.();
        }
        break;
      case 'sign-out-all':
        if (!isOffline && !isSigningOutScope) {
          void onSignOutAllDevices?.();
        }
        break;
    }
  };

  const confirmModalConfig = activeConfirmAction
    ? buildSecurityConfirmConfig(activeConfirmAction, {
        linkedGoogleEmail: googleIdentityEmail || userEmail,
        otherSessionsCount,
        isUnlinkingGoogle,
        isSigningOutScope,
      })
    : null;

  const disableSignOutOthers =
    isOffline ||
    Boolean(isSigningOutScope) ||
    (hasLoadedSessions && !isSessionsRpcUnavailable && otherSessionsCount === 0);

  return (
    <div className="bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-6">
      {/* Master Card Header */}
      <div className="flex items-center gap-3 border-b border-border pb-4">
        <div className="p-2 rounded-xl bg-primary/10 text-primary border border-border shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-mono uppercase tracking-wider text-muted-foreground font-bold">
            Security & Password
          </h2>
          <p className="text-xs text-muted-foreground font-sans">
            Update your account password credentials, manage active browser sessions, and review account actions.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column (7 cols): Password Form */}
        <AccountPasswordFormCard
          currentPassword={currentPassword}
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          showPassword={showPassword}
          copiedPassword={copiedPassword}
          isUpdatingPassword={isUpdatingPassword}
          passwordSuccess={passwordSuccess}
          passwordError={passwordError}
          needsReauthNonce={needsReauthNonce}
          reauthNonce={reauthNonce}
          isSendingReauthCode={isSendingReauthCode}
          onReauthNonceChange={onReauthNonceChange}
          onRequestPasswordReauthentication={onRequestPasswordReauthentication}
          strength={strength}
          isRecoveryMode={isRecoveryMode}
          hasPasswordIdentity={hasPasswordIdentity}
          isSendingResetEmail={isSendingResetEmail}
          resetEmailSent={resetEmailSent}
          resetEmailError={resetEmailError}
          resetCooldown={resetCooldown}
          userEmail={userEmail}
          isOffline={isOffline}
          onCurrentPasswordChange={onCurrentPasswordChange}
          onNewPasswordChange={onNewPasswordChange}
          onConfirmPasswordChange={onConfirmPasswordChange}
          onToggleShowPassword={onToggleShowPassword}
          onGeneratePassword={onGeneratePassword}
          onUpdatePassword={onUpdatePassword}
          onRequestPasswordReset={onRequestPasswordReset}
        />

        {/* Right Column (5 cols): Connected Accounts, Active Device Session & Quarantined Danger Zone */}
        <div className="lg:col-span-5 space-y-6 lg:border-l lg:border-border lg:pl-8">
          <AccountConnectedAccountsCard
            userEmail={userEmail}
            hasGoogleIdentity={hasGoogleIdentity}
            canUnlinkGoogle={canUnlinkGoogle}
            googleIdentityEmail={googleIdentityEmail}
            isLinkingGoogle={isLinkingGoogle}
            isUnlinkingGoogle={isUnlinkingGoogle}
            identitySuccess={identitySuccess}
            identityError={identityError}
            isOffline={isOffline}
            onLinkGoogle={onLinkGoogle}
            onRequestDisconnect={() => setPendingConfirmAction({ type: 'unlink-google' })}
          />

          <AccountActiveSessionsCard
            userEmail={userEmail}
            sessions={sessions}
            isLoadingSessions={isLoadingSessions}
            hasLoadedSessions={hasLoadedSessions}
            isSessionsRpcUnavailable={isSessionsRpcUnavailable}
            sessionsError={sessionsError}
            sessionsSuccess={sessionsSuccess}
            revokingSessionId={revokingSessionId}
            isSigningOutScope={isSigningOutScope}
            isOffline={isOffline}
            disableSignOutOthers={disableSignOutOthers}
            hasRevokeHandler={Boolean(onRevokeSession)}
            hasSignOutOtherDevicesHandler={Boolean(onSignOutOtherDevices)}
            hasSignOutAllDevicesHandler={Boolean(onSignOutAllDevices)}
            onRefreshSessions={onRefreshSessions}
            onRequestRevokeSession={(request) =>
              setPendingConfirmAction({ type: 'revoke-session', ...request })
            }
            onRequestSignOutLocal={() => setPendingConfirmAction({ type: 'sign-out-local' })}
            onRequestSignOutOthers={() => setPendingConfirmAction({ type: 'sign-out-others' })}
            onRequestSignOutAll={openSignOutAllModal}
          />

          {confirmModalConfig && (
            <ConfirmActionModal
              isOpen={true}
              onClose={closeConfirmModal}
              onConfirm={executeConfirmAction}
              title={confirmModalConfig.title}
              heading={confirmModalConfig.heading}
              description={confirmModalConfig.description}
              confirmLabel={confirmModalConfig.confirmLabel}
              modalTestId={confirmModalConfig.modalTestId}
              dialogTestId={confirmModalConfig.dialogTestId}
              confirmTestId={confirmModalConfig.confirmTestId}
              cancelTestId={confirmModalConfig.cancelTestId}
            >
              {confirmModalConfig.preview}
            </ConfirmActionModal>
          )}

          {/* Section 3: Danger Zone (Framed Inset Callout) */}
          <div id="security-danger-card" className="rounded-xl border border-destructive/40 dark:border-destructive/50 sepia:border-destructive/50 bg-destructive/5 p-5 space-y-3">
            <div className="flex items-center gap-2 text-destructive font-mono text-xs font-bold uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Danger Zone: Delete Account</span>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">Permanent Account Deletion</p>
              <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                Deleting your account permanently purges your profile, custom bookshelves, favorites, reading progress, annotations, reading streaks, accolades, and Reader Circle &amp; Symposium connections. Requires email link verification.
              </p>
            </div>

            <div className="pt-1">
              <Button
                variant="outline"
                size="chip"
                onClick={onOpenDeleteModal}
                disabled={isOffline}
                className="w-full justify-center border-destructive/50 dark:border-destructive/60 sepia:border-destructive/60 text-destructive hover:bg-destructive/10 font-mono text-xs cursor-pointer"
                aria-label="Delete Account"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
