'use client';

/**
 * @module src/components/account/AccountConnectedAccountsCard
 * @scope Account Security Google OAuth identity linking and unlink-lockout protection card (`AccountConnectedAccountsCard`).
 * @invariant Disable both Google linking and disconnection when `isOffline` is true, enforce `!canUnlinkGoogle` lockout protection with `google-unlink-lockout-hint` so OAuth-only users cannot unlink their sole authentication method without setting a password first, and route disconnects through `onRequestDisconnect`.
 * @rationale Enforcing identity-lockout guardrails directly in the UI alongside Supabase identity checks prevents users from stranding themselves outside their accounts.
 * @adr ADR-005, ADR-072, ADR-086
 */

import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { GoogleBrandIcon } from '@/components/auth/GoogleBrandIcon';

export interface AccountConnectedAccountsCardProps {
  userEmail?: string;
  hasGoogleIdentity?: boolean;
  canUnlinkGoogle?: boolean;
  googleIdentityEmail?: string;
  isLinkingGoogle?: boolean;
  isUnlinkingGoogle?: boolean;
  identitySuccess?: string | null;
  identityError?: string | null;
  isOffline: boolean;
  onLinkGoogle?: () => void;
  onRequestDisconnect: () => void;
}

export const AccountConnectedAccountsCard: React.FC<AccountConnectedAccountsCardProps> = ({
  userEmail,
  hasGoogleIdentity = false,
  canUnlinkGoogle = false,
  googleIdentityEmail,
  isLinkingGoogle = false,
  isUnlinkingGoogle = false,
  identitySuccess = null,
  identityError = null,
  isOffline,
  onLinkGoogle,
  onRequestDisconnect,
}) => {
  return (
    <div
      data-testid="connected-accounts-card"
      className="p-5 rounded-xl border border-border bg-muted/20 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-mono font-bold text-foreground uppercase tracking-wider">
          Connected Accounts
        </p>
        <span
          className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border ${
            hasGoogleIdentity
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              : 'bg-muted text-muted-foreground border-border'
          }`}
        >
          {hasGoogleIdentity ? 'Google Connected' : 'Not Connected'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <GoogleBrandIcon />
          <div className="min-w-0">
            <p className="text-xs font-mono font-bold text-foreground">Google</p>
            <p className="text-[11px] font-sans text-muted-foreground truncate">
              {hasGoogleIdentity
                ? googleIdentityEmail || userEmail || 'Linked for 1-click sign-in'
                : 'Link your Google account for 1-click sign-in'}
            </p>
          </div>
        </div>

        {hasGoogleIdentity ? (
          <Button
            type="button"
            variant="outline"
            size="chip"
            isLoading={isUnlinkingGoogle}
            disabled={isOffline || isUnlinkingGoogle || !canUnlinkGoogle}
            onClick={onRequestDisconnect}
            data-testid="disconnect-google-button"
            className="shrink-0 font-mono text-xs cursor-pointer"
          >
            <span>Disconnect</span>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="chip"
            isLoading={isLinkingGoogle}
            disabled={isOffline || isLinkingGoogle}
            onClick={onLinkGoogle}
            data-testid="connect-google-button"
            className="shrink-0 font-mono text-xs cursor-pointer"
          >
            <span>Connect Google</span>
          </Button>
        )}
      </div>

      {hasGoogleIdentity && !canUnlinkGoogle && (
        <p
          data-testid="google-unlink-lockout-hint"
          className="text-[11px] font-mono text-muted-foreground leading-relaxed"
        >
          Set an account password first before disconnecting Google so you keep access to your account.
        </p>
      )}

      {identitySuccess && (
        <p
          role="status"
          className="text-xs font-mono text-success flex items-center gap-1.5"
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{identitySuccess}</span>
        </p>
      )}

      {identityError && (
        <p className="text-xs font-mono text-destructive flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{identityError}</span>
        </p>
      )}
    </div>
  );
};
