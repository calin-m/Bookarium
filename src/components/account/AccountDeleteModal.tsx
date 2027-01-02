'use client';

/**
 * @module src/components/account/AccountDeleteModal
 * @scope Email-verified self-service account deletion request modal (`AccountDeleteModal`) displaying itemized server/device erasure scope and optional Turnstile verification.
 * @invariant Gate `onRequestDeletion(captchaToken)` behind `TurnstileChallengePanel` whenever `getTurnstileSiteKey()` is configured, prevent modal dismissal during active email dispatch (`isSendingDeletionEmail`), and itemize permanent erasure including `deletion challenge & invite throttle telemetry` and same-browser offline downloads across both pre-send and post-send views.
 * @rationale Requiring Turnstile verification and identical pre/post-send erasure disclosures upholds Rule-9 deletion parity and protects passwordless deletion OTP endpoints from automated abuse.
 * @adr ADR-072, ADR-073, ADR-086
 */

import React from 'react';
import { Mail, AlertTriangle } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import {
  getTurnstileSiteKey,
  type TurnstileWidgetHandle,
} from '@/components/auth/TurnstileWidget';
import { TurnstileChallengePanel } from '@/components/auth/TurnstileChallengePanel';

export interface AccountDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  userEmail: string;
  isSendingDeletionEmail: boolean;
  deletionEmailSent: boolean;
  deleteError: string | null;
  onRequestDeletion: (captchaToken?: string) => Promise<void>;
}

export const AccountDeleteModal: React.FC<AccountDeleteModalProps> = ({
  isOpen,
  onClose,
  userEmail,
  isSendingDeletionEmail,
  deletionEmailSent,
  deleteError,
  onRequestDeletion,
}) => {
  const turnstileSiteKey = getTurnstileSiteKey();
  const [captchaToken, setCaptchaToken] = React.useState<string | null>(null);
  const [turnstileError, setTurnstileError] = React.useState<string | null>(null);
  const turnstileRef = React.useRef<TurnstileWidgetHandle>(null);

  const handleClose = () => {
    if (isSendingDeletionEmail) return;
    setCaptchaToken(null);
    setTurnstileError(null);
    onClose();
  };

  const handleConfirmClick = async () => {
    if (turnstileSiteKey && !captchaToken) {
      setTurnstileError('Please complete the security verification check first.');
      return;
    }
    setTurnstileError(null);
    try {
      if (captchaToken) {
        await onRequestDeletion(captchaToken);
      } else {
        await onRequestDeletion();
      }
    } finally {
      setCaptchaToken(null);
      turnstileRef.current?.reset();
    }
  };
  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={deletionEmailSent ? 'Check Your Email' : 'Request Account Deletion'}
      maxWidth="md"
      showCloseButton={!isSendingDeletionEmail}
    >
      <div className="p-6 space-y-5" data-testid="delete-account-dialog">
        {deletionEmailSent ? (
          <div className="space-y-4 text-center py-2">
            <div className="w-12 h-12 rounded-full bg-destructive/10 border border-border text-destructive flex items-center justify-center mx-auto">
              <Mail className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif font-bold text-base text-foreground">
                Verification Link Sent
              </h3>
              <p className="text-xs text-muted-foreground font-mono leading-relaxed">
                We sent a secure deletion confirmation link to <strong className="text-foreground">{userEmail}</strong>.
              </p>
              <p className="text-xs text-muted-foreground font-sans leading-relaxed pt-1">
                Please open the email in <strong className="text-foreground">this same browser</strong> and click the link to finalize permanent deletion of:
              </p>
              <ul className="text-left text-xs text-muted-foreground font-sans leading-relaxed list-disc pl-5 space-y-1">
                <li>Your account login, deletion challenge &amp; invite throttle telemetry</li>
                <li>Synced bookshelves, favorites, ratings, reading progress &amp; bookmarks, highlights &amp; notes</li>
                <li>Reading habits, accolades, public profile, Reader Circle &amp; Symposium links</li>
                <li>Local offline downloads, cached covers, app-shell &amp; quote caches, and local preferences/cookies on this device</li>
              </ul>
            </div>
            <div className="pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleClose}
                className="font-mono text-xs uppercase"
              >
                Close
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-destructive/10 text-destructive shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <p className="font-semibold text-foreground text-sm sm:text-base">
                  Security Verification Required
                </p>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  For your security, deleting your account requires email confirmation. Clicking below will send a one-time verification link to <strong className="text-foreground">{userEmail}</strong>. Open that link in <strong className="text-foreground">this same browser</strong> to continue — your account will <strong className="text-foreground">remain active</strong> until you confirm on the next screen.
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed pt-0.5">
                  Confirming deletion permanently erases:
                </p>
                <ul className="text-xs text-muted-foreground leading-relaxed list-disc pl-4 space-y-1">
                  <li>Your account credentials, deletion challenge &amp; invite throttle telemetry</li>
                  <li>Synced bookshelves, favorites, ratings, reading progress &amp; bookmarks, highlights &amp; notes</li>
                  <li>Reading habits &amp; streaks, accolades, public profile, Reader Circle &amp; Symposium links</li>
                  <li>Local offline downloads, cached covers, app-shell &amp; quote caches, and local preferences/cookies on this device</li>
                </ul>
              </div>
            </div>

            <TurnstileChallengePanel
              siteKey={turnstileSiteKey}
              panelTestId="delete-account-turnstile-panel"
              widgetTestId="delete-account-turnstile-widget"
              variant="gated"
              promptText="Complete security check to email your deletion link"
              promptCentered={true}
              errorMessage={turnstileError}
              widgetActive={isOpen && !deletionEmailSent}
              widgetRef={turnstileRef}
              onToken={(token) => {
                setCaptchaToken(token);
                if (token) setTurnstileError(null);
              }}
              onError={setTurnstileError}
            />

            {deleteError && (
              <p role="alert" className="text-xs font-mono text-destructive flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{deleteError}</span>
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={isSendingDeletionEmail}
                className="text-xs font-mono uppercase"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                isLoading={isSendingDeletionEmail}
                disabled={Boolean(turnstileSiteKey && !captchaToken)}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground border-transparent text-xs font-mono uppercase gap-1.5"
                onClick={() => void handleConfirmClick()}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Deletion Link</span>
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

