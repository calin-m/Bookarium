'use client';

/**
 * @module src/components/auth/TurnstileChallengePanel
 * @scope Shared Cloudflare Turnstile bot-protection wrapper (`TurnstileChallengePanel`) composing `TurnstileWidget` across auto-submit and gated verification flows in `AccountPasswordFormCard`, `AccountIdentityCard`, `AccountDeleteModal`, and `/auth/confirm-deletion`.
 * @invariant Preserve consistent `panelTestId`/`widgetTestId` test contracts, forward `onToken`/`onError`/`onCancel` cleanly, and suppress widget rendering when `resolvedSiteKey` (`siteKey !== undefined ? (siteKey || '').trim() : getTurnstileSiteKey()`) is empty in unconfigured local/test environments.
 * @rationale Centralizing Turnstile framing, prompt copy, and error banners prevents UI/accessibility divergence across sign-in, password update, email resend, and GDPR deletion challenges.
 * @adr ADR-005, ADR-072, ADR-086
 */

import React from 'react';
import { cn } from '@/lib/utils';
import {
  TurnstileWidget,
  getTurnstileSiteKey,
  type TurnstileWidgetHandle,
} from '@/components/auth/TurnstileWidget';

export interface TurnstileChallengePanelProps {
  siteKey?: string | null;
  panelTestId: string;
  widgetTestId: string;
  variant: 'auto-submit' | 'gated';
  promptText: string;
  errorMessage?: string | null;
  widgetActive?: boolean;
  mountKey?: string | number;
  widgetRef?: React.RefObject<TurnstileWidgetHandle | null>;
  onToken: (token: string | null) => void;
  onError?: (message: string) => void;
  onCancel?: () => void;
  containerClassName?: string;
  promptCentered?: boolean;
  theme?: 'light' | 'dark' | 'auto';
}

/**
 * Shared bordered Turnstile challenge panel unifying the 5 account, security,
 * and deletion verification containers while preserving per-site test IDs and copy.
 */
export const TurnstileChallengePanel: React.FC<TurnstileChallengePanelProps> = ({
  siteKey,
  panelTestId,
  widgetTestId,
  variant,
  promptText,
  errorMessage = null,
  widgetActive = true,
  mountKey,
  widgetRef,
  onToken,
  onError,
  onCancel,
  containerClassName,
  promptCentered = false,
  theme = 'auto',
}) => {
  const resolvedSiteKey = siteKey !== undefined ? (siteKey || '').trim() : getTurnstileSiteKey();
  if (!resolvedSiteKey) {
    return null;
  }

  return (
    <div
      data-testid={panelTestId}
      className={cn(
        'rounded-xl border border-border bg-muted/40 p-3 space-y-2',
        containerClassName
      )}
    >
      {variant === 'auto-submit' ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono text-muted-foreground">{promptText}</span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-[11px] font-mono text-muted-foreground hover:text-foreground underline cursor-pointer shrink-0"
            >
              Cancel
            </button>
          )}
        </div>
      ) : (
        <p
          className={cn(
            'text-[11px] font-mono text-muted-foreground',
            promptCentered && 'text-center'
          )}
        >
          {promptText}
        </p>
      )}

      <TurnstileWidget
        ref={widgetRef}
        active={widgetActive}
        mountKey={mountKey}
        theme={theme}
        testId={widgetTestId}
        onTokenChange={onToken}
        onLoadError={onError}
        className="flex justify-center"
      />

      {errorMessage && (
        <p role="alert" className="text-[11px] font-mono text-destructive text-center">
          {errorMessage}
        </p>
      )}
    </div>
  );
};
