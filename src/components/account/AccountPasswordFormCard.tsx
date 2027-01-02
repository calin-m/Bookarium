'use client';

/**
 * @module src/components/account/AccountPasswordFormCard
 * @scope Account Security password update, initial password setup (OAuth accounts), high-entropy password generator, and Turnstile-gated reset email card.
 * @invariant Enforce `MIN_PASSWORD_LENGTH` (`8` chars) hints, render progressive Supabase reauthentication nonce verification inputs when `needsReauthNonce` is active, require single-use Cloudflare Turnstile token verification (`requiresPasswordTurnstile = Boolean(turnstileSiteKey && !isRecoveryMode && hasPasswordIdentity)`) before submitting password updates, reset Turnstile widgets cleanly in `finally` blocks on both reset requests and password submissions, and keep offline hints/disabled states enforced when `isOffline` is true.
 * @rationale Isolating Turnstile token lifecycle and password confirmation state from `AccountSecuritySection` prevents bot-protection regressions during security UI refactors.
 * @adr ADR-005, ADR-072, ADR-086
 */

import React from 'react';
import { AlertTriangle, Check, Eye, EyeOff, KeyRound, Mail } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { PasswordStrengthMeter } from '@/components/ui/PasswordStrengthMeter';
import {
  getTurnstileSiteKey,
  type TurnstileWidgetHandle,
} from '@/components/auth/TurnstileWidget';
import { TurnstileChallengePanel } from '@/components/auth/TurnstileChallengePanel';
import { MIN_PASSWORD_LENGTH, type PasswordStrength } from '@/lib/password';

export interface AccountPasswordFormCardProps {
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
  hasPasswordIdentity?: boolean;
  isSendingResetEmail?: boolean;
  resetEmailSent?: boolean;
  resetEmailError?: string | null;
  resetCooldown?: number;
  userEmail?: string;
  isOffline: boolean;
  onCurrentPasswordChange?: (val: string) => void;
  onNewPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onToggleShowPassword: () => void;
  onGeneratePassword: () => void;
  onUpdatePassword: (e: React.FormEvent, captchaToken?: string) => void | Promise<void>;
  onRequestPasswordReset?: (captchaToken?: string) => void | Promise<void>;
}

export const AccountPasswordFormCard: React.FC<AccountPasswordFormCardProps> = ({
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
  hasPasswordIdentity = true,
  isSendingResetEmail = false,
  resetEmailSent = false,
  resetEmailError = null,
  resetCooldown = 0,
  userEmail,
  isOffline,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onToggleShowPassword,
  onGeneratePassword,
  onUpdatePassword,
  onRequestPasswordReset,
}) => {
  const turnstileSiteKey = getTurnstileSiteKey();
  const [isResetCaptchaOpen, setIsResetCaptchaOpen] = React.useState(false);
  const [turnstileError, setTurnstileError] = React.useState<string | null>(null);
  const [passwordCaptchaToken, setPasswordCaptchaToken] = React.useState<string | null>(null);
  const [passwordTurnstileError, setPasswordTurnstileError] = React.useState<string | null>(null);
  const turnstileRef = React.useRef<TurnstileWidgetHandle>(null);
  const passwordTurnstileRef = React.useRef<TurnstileWidgetHandle>(null);
  const isSubmittingResetRef = React.useRef(false);
  const requiresPasswordTurnstile = Boolean(
    turnstileSiteKey && !isRecoveryMode && hasPasswordIdentity
  );

  const handleResetButtonClick = () => {
    if (!onRequestPasswordReset) return;
    if (!turnstileSiteKey) {
      void onRequestPasswordReset();
      return;
    }
    setTurnstileError(null);
    isSubmittingResetRef.current = false;
    setIsResetCaptchaOpen((prev) => !prev);
  };

  const handleResetCaptchaToken = async (token: string | null) => {
    if (!token || !onRequestPasswordReset || isSubmittingResetRef.current) return;
    isSubmittingResetRef.current = true;
    setTurnstileError(null);
    try {
      await onRequestPasswordReset(token);
      setIsResetCaptchaOpen(false);
    } finally {
      isSubmittingResetRef.current = false;
      turnstileRef.current?.reset();
    }
  };

  const handlePasswordFormSubmit = async (e: React.FormEvent) => {
    if (!requiresPasswordTurnstile) {
      await onUpdatePassword(e);
      return;
    }
    e.preventDefault();
    if (!passwordCaptchaToken) {
      setPasswordTurnstileError('Please complete the security verification check first.');
      return;
    }
    setPasswordTurnstileError(null);
    const token = passwordCaptchaToken;
    try {
      await onUpdatePassword(e, token);
    } finally {
      setPasswordCaptchaToken(null);
      passwordTurnstileRef.current?.reset();
    }
  };

  return (
    <div id="security-password-card" className="lg:col-span-7 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-mono uppercase tracking-wider text-foreground font-bold">
          {hasPasswordIdentity ? 'Update Account Password' : 'Set Account Password'}
        </h3>
        <span className="text-[11px] font-mono text-muted-foreground whitespace-nowrap">
          Minimum {MIN_PASSWORD_LENGTH} characters
        </span>
      </div>

      <form onSubmit={(e) => void handlePasswordFormSubmit(e)} className="space-y-4">
        {isRecoveryMode ? (
          <Alert
            variant="info"
            data-testid="password-recovery-banner"
            icon={<Check className="w-3.5 h-3.5 shrink-0" />}
            className="rounded-xl gap-2 animate-in fade-in duration-150"
          >
            Email recovery link verified — enter and confirm your new password below.
          </Alert>
        ) : !hasPasswordIdentity ? (
          <Alert
            variant="info"
            data-testid="oauth-set-password-banner"
            icon={<KeyRound className="w-3.5 h-3.5 shrink-0" />}
            className="rounded-xl gap-2 animate-in fade-in duration-150"
          >
            You signed in with Google. Set a password below if you also want to sign in with email and password.
          </Alert>
        ) : (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 min-h-[1.5rem]">
              <label
                htmlFor="current-password"
                className="text-xs font-mono text-foreground font-bold whitespace-nowrap"
              >
                Current Password
              </label>
              {onRequestPasswordReset && (
                <button
                  type="button"
                  onClick={handleResetButtonClick}
                  disabled={isOffline || isSendingResetEmail || resetCooldown > 0}
                  className="text-[11px] font-mono text-primary hover:underline disabled:opacity-50 disabled:no-underline flex items-center gap-1 whitespace-nowrap cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary rounded"
                >
                  <Mail className="w-3 h-3 shrink-0" />
                  <span>
                    {isSendingResetEmail
                      ? 'Sending Reset Link...'
                      : resetCooldown > 0
                        ? `Resend Reset Link (${resetCooldown}s)`
                        : 'Forgot current password? Send reset link'}
                  </span>
                </button>
              )}
            </div>
            <Input
              id="current-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => onCurrentPasswordChange?.(e.target.value)}
              placeholder="Enter your current password"
              className="text-base sm:text-xs font-mono"
            />
            {isResetCaptchaOpen && turnstileSiteKey && (
              <TurnstileChallengePanel
                siteKey={turnstileSiteKey}
                panelTestId="password-reset-turnstile-panel"
                widgetTestId="account-reset-turnstile-widget"
                variant="auto-submit"
                promptText="Complete security check to email your reset link"
                errorMessage={turnstileError}
                widgetActive={isResetCaptchaOpen}
                widgetRef={turnstileRef}
                onToken={(token) => {
                  void handleResetCaptchaToken(token);
                }}
                onError={setTurnstileError}
                onCancel={() => {
                  setIsResetCaptchaOpen(false);
                  setTurnstileError(null);
                }}
                containerClassName="animate-in fade-in duration-150"
              />
            )}
            {resetEmailSent && (
              <Alert
                variant="info"
                data-testid="password-reset-sent-banner"
                icon={<Mail className="w-3.5 h-3.5 shrink-0" />}
                className="p-2.5 gap-2 animate-in fade-in duration-150"
              >
                Password reset link sent{userEmail ? ` to ${userEmail}` : ''}! Click the link in your inbox to set a new password without your current password.
              </Alert>
            )}
            {resetEmailError && (
              <p role="alert" className="text-xs font-mono text-destructive flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{resetEmailError}</span>
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 min-h-[1.5rem]">
              <label htmlFor="new-password" className="text-xs font-mono text-foreground font-bold whitespace-nowrap">
                New Password
              </label>
              <button
                type="button"
                onClick={onGeneratePassword}
                className="text-[11px] font-mono text-primary hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer select-none focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary rounded"
              >
                <KeyRound className="w-3 h-3 shrink-0" />
                <span>Suggest Strong Password</span>
              </button>
            </div>
            <div className="relative">
              <Input
                id="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => onNewPasswordChange(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                className="text-base sm:text-xs font-mono pr-9"
                required
              />
              <button
                type="button"
                onClick={onToggleShowPassword}
                aria-pressed={showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary rounded p-0.5"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between min-h-[1.5rem]">
              <label htmlFor="confirm-password" className="text-xs font-mono text-foreground font-bold">
                Confirm New Password
              </label>
            </div>
            <Input
              id="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => onConfirmPasswordChange(e.target.value)}
              placeholder="Repeat new password"
              className="text-base sm:text-xs font-mono"
              required
            />
          </div>
        </div>

        {/* Password Generator Feedback Pill */}
        {copiedPassword && (
          <div role="status" aria-live="polite" className="p-2.5 rounded-lg bg-primary/10 border border-border flex items-center gap-2 text-xs font-mono text-primary animate-in fade-in duration-150">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Generated high-entropy password auto-filled and copied to clipboard!</span>
          </div>
        )}

        {/* Live Password Strength Meter */}
        {newPassword.length > 0 && (
          <div className="pt-1">
            <PasswordStrengthMeter strength={strength as PasswordStrength} />
          </div>
        )}

        {requiresPasswordTurnstile && (
          <TurnstileChallengePanel
            siteKey={turnstileSiteKey}
            panelTestId="password-update-turnstile-panel"
            widgetTestId="account-password-turnstile-widget"
            variant="gated"
            promptText="Complete security check to verify your current password"
            errorMessage={passwordTurnstileError}
            widgetActive={requiresPasswordTurnstile}
            widgetRef={passwordTurnstileRef}
            onToken={(token) => {
              setPasswordCaptchaToken(token);
              if (token) setPasswordTurnstileError(null);
            }}
            onError={setPasswordTurnstileError}
          />
        )}

        {needsReauthNonce && (
          <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3 animate-in fade-in duration-150">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="reauth-nonce"
                className="text-xs font-mono text-foreground font-bold whitespace-nowrap"
              >
                Security Verification Code
              </label>
              {onRequestPasswordReauthentication && (
                <button
                  type="button"
                  onClick={() => void onRequestPasswordReauthentication()}
                  disabled={isOffline || isSendingReauthCode}
                  className="text-[11px] font-mono text-primary hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {isSendingReauthCode ? 'Sending code...' : 'Resend code'}
                </button>
              )}
            </div>
            <Input
              id="reauth-nonce"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={reauthNonce}
              onChange={(e) => onReauthNonceChange?.(e.target.value)}
              placeholder="Enter 6-digit email verification code"
              className="text-base sm:text-xs font-mono"
            />
          </div>
        )}

        {passwordError && (
          <p className="text-xs font-mono text-destructive flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{passwordError}</span>
          </p>
        )}

        <div className="flex items-center gap-3 pt-2">
          <Button
            type="submit"
            variant="primary"
            size="chip"
            isLoading={isUpdatingPassword}
            disabled={
              isOffline ||
              !newPassword ||
              !confirmPassword ||
              Boolean(requiresPasswordTurnstile && !passwordCaptchaToken)
            }
            aria-label={hasPasswordIdentity ? 'Update Password' : 'Set Password'}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{hasPasswordIdentity ? 'Update Password' : 'Set Password'}</span>
          </Button>
          {passwordSuccess && (
            <span className="inline-flex items-center gap-1 text-xs font-mono text-success animate-in fade-in duration-150">
              <Check className="w-3.5 h-3.5" />
              <span>Password successfully updated</span>
            </span>
          )}
        </div>
        {isOffline && (
          <p
            data-testid="security-offline-hint"
            className="text-xs font-mono text-muted-foreground"
          >
            Password updates and account deletion require an active internet connection.
          </p>
        )}
      </form>
    </div>
  );
};
