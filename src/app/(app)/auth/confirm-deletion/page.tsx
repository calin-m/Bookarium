'use client';

/**
 * @module src/app/(app)/auth/confirm-deletion/page
 * @scope Email-verified GDPR account deletion confirmation route enforcing fresh OTP JWT `amr` re-authentication ahead of irreversible erasure.
 * @invariant Require `verifyDeletionSession()` (fresh `<= 30 min` `'otp'`/`'magiclink'` JWT `amr` re-authentication) before unlocking `deleteAccount()`, offer a one-click re-request flow (`requestAccountDeletion`) when expired or unauthenticated, clear `profiles.deletion_requested_at` best-effort via `cancel_account_deletion_challenge()` when clicking `"Cancel & Keep Account"`, enumerate every erased cloud, telemetry, offline IndexedDB, and local browser cache category in confirmation and success disclosures, and never invoke partial client wipes if server erasure fails (`Rule 9`).
 * @rationale Enforcing out-of-band email link re-authentication protects accounts against session hijacking and accidental permanent data erasure.
 * @adr ADR-005, ADR-072, ADR-080
 */

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Trash2, ArrowLeft, ShieldAlert, CheckCircle2, Mail } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/stores/useAuthStore';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { Button, buttonVariants } from '@/components/ui/Button';
import {
  getTurnstileSiteKey,
  type TurnstileWidgetHandle,
} from '@/components/auth/TurnstileWidget';
import { TurnstileChallengePanel } from '@/components/auth/TurnstileChallengePanel';
import { ROUTES } from '@/config/routes';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';

export default function ConfirmDeletionPage() {
  const router = useRouter();
  const { user, isLoading, deleteAccount, verifyDeletionSession, requestAccountDeletion } =
    useAuthStore(
      useShallow((s) => ({
        user: s.user,
        isLoading: s.isLoading,
        deleteAccount: s.deleteAccount,
        verifyDeletionSession: s.verifyDeletionSession,
        requestAccountDeletion: s.requestAccountDeletion,
      }))
    );
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [reauthState, setReauthState] = useState<{ userId: string | null; verified: boolean }>({
    userId: null,
    verified: false,
  });
  const [isSendingLink, setIsSendingLink] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const turnstileSiteKey = getTurnstileSiteKey();
  const [resendCaptchaToken, setResendCaptchaToken] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const currentUserId = user?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    if (isLoading || !currentUserId) return;

    verifyDeletionSession()
      .then((verified) => {
        if (!cancelled) {
          setReauthState({ userId: currentUserId, verified });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setReauthState({ userId: currentUserId, verified: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isLoading, currentUserId, verifyDeletionSession]);

  const isVerifyingReauth = Boolean(currentUserId) && reauthState.userId !== currentUserId;
  const isReauthVerified = Boolean(currentUserId) && reauthState.userId === currentUserId && reauthState.verified;

  const handleCancelDeletion = async () => {
    if (isCanceling || isDeleting) return;
    setIsCanceling(true);
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (isOnline && isSupabaseConfigured()) {
        const supabase = createClient();
        if (typeof supabase.rpc === 'function') {
          const timeoutPromise = new Promise<void>((resolve) => {
            timeoutId = setTimeout(() => {
              timeoutId = null;
              resolve();
            }, 4_000);
          });
          await Promise.race([
            Promise.resolve(supabase.rpc('cancel_account_deletion_challenge')).then(
              () => undefined,
              () => undefined
            ),
            timeoutPromise,
          ]);
        }
      }
    } catch {
      // Non-blocking best-effort cleanup when offline or RPC is unavailable
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      if (isMountedRef.current) {
        setIsCanceling(false);
        router.push(ROUTES.ACCOUNT);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (isDeleting || isCanceling) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const { error } = await deleteAccount();
      if (error) {
        setDeleteError(error.message);
      } else {
        setIsSuccess(true);
        setTimeout(() => {
          router.push('/?account_deleted=true');
        }, 1500);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSendFreshLink = async () => {
    if (turnstileSiteKey && !resendCaptchaToken) {
      setTurnstileError('Please complete the security verification check first.');
      return;
    }
    setIsSendingLink(true);
    setResendMessage(null);
    setDeleteError(null);
    setTurnstileError(null);
    try {
      const { error } = resendCaptchaToken
        ? await requestAccountDeletion(resendCaptchaToken)
        : await requestAccountDeletion();
      if (error) {
        setDeleteError(error.message);
      } else {
        setResendMessage(
          `A fresh deletion verification link has been sent to ${user?.email || 'your email'}. Open that link within 30 minutes to confirm deletion.`
        );
      }
    } finally {
      setIsSendingLink(false);
      setResendCaptchaToken(null);
      turnstileRef.current?.reset();
    }
  };

  const showLoading = isLoading || (Boolean(user) && isVerifyingReauth);

  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
      <Navbar
        onViewChange={(view) => {
          router.push(ROUTES.VIEW(view));
        }}
      />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-xl mx-auto py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center focus:outline-hidden"
      >
        {/* Loading State */}
        {showLoading && (
          <div role="status" className="text-center space-y-3 py-12 animate-pulse motion-reduce:animate-none">
            <div className="w-12 h-12 rounded-full bg-muted mx-auto" />
            <p className="text-xs font-mono text-muted-foreground">Verifying secure deletion link...</p>
          </div>
        )}

        {/* Success State */}
        {!showLoading && isSuccess && (
          <div className="bg-card border border-border rounded-2xl p-8 text-center space-y-4 shadow-sm w-full">
            <div className="w-14 h-14 rounded-2xl bg-success/10 border border-success/30 text-success flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-serif font-bold text-foreground">Account Permanently Deleted</h1>
              <p className="text-xs text-muted-foreground font-sans">
                Your profile, bookshelves, favorites, reading progress, annotations, reading habits, accolades, and Reader Circle &amp; Symposium records have been permanently purged alongside deletion-challenge &amp; invite-throttle telemetry, offline downloads, cached covers, and local browser/app-shell caches. Redirecting you home...
              </p>
            </div>
          </div>
        )}

        {/* Unauthenticated / Expired Link */}
        {!showLoading && !isSuccess && !user && (
          <div className="bg-card border border-border rounded-2xl p-8 text-center space-y-5 shadow-sm w-full">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-serif font-bold text-foreground">Link Expired or Invalid</h1>
              <p className="text-xs text-muted-foreground font-sans max-w-sm mx-auto leading-relaxed">
                This deletion verification link is no longer valid or has already expired. To delete your account, please request a new verification link from your profile settings.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <Link
                href={ROUTES.ACCOUNT}
                prefetch={false}
                className={buttonVariants({
                  variant: 'primary',
                  size: 'md',
                  isLink: true,
                  className: 'font-mono text-xs uppercase',
                })}
              >
                Go to Account
              </Link>
              <Link
                href={ROUTES.HOME}
                prefetch={false}
                className={buttonVariants({
                  variant: 'outline',
                  size: 'md',
                  isLink: true,
                  className: 'font-mono text-xs uppercase',
                })}
              >
                Return Home
              </Link>
            </div>
          </div>
        )}

        {/* Signed-in Session Missing Fresh Email OTP Re-Authentication */}
        {!showLoading && !isSuccess && user && !isReauthVerified && (
          <div className="bg-card border border-amber-500/30 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-sm w-full">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-serif font-bold text-foreground">
                Email Re-Verification Required
              </h1>
              <p className="text-xs text-muted-foreground font-sans max-w-md mx-auto leading-relaxed">
                For your security, permanent account deletion requires opening a fresh verification link sent to{' '}
                <strong className="text-foreground">{user.email}</strong> within the last 30 minutes.
              </p>
            </div>

            {resendMessage && (
              <p role="status" aria-live="polite" className="text-xs font-mono text-success bg-success/10 border border-success/30 rounded-xl px-3.5 py-2.5">
                {resendMessage}
              </p>
            )}

            {deleteError && (
              <p role="alert" className="text-xs font-mono text-destructive flex items-center justify-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{deleteError}</span>
              </p>
            )}

            <TurnstileChallengePanel
              siteKey={turnstileSiteKey}
              panelTestId="confirm-deletion-turnstile-panel"
              widgetTestId="confirm-deletion-turnstile-widget"
              variant="gated"
              promptText="Complete security check to send a fresh verification email"
              promptCentered={true}
              errorMessage={turnstileError}
              widgetActive={!showLoading && !isSuccess && Boolean(user) && !isReauthVerified}
              widgetRef={turnstileRef}
              onToken={(token) => {
                setResendCaptchaToken(token);
                if (token) setTurnstileError(null);
              }}
              onError={setTurnstileError}
            />

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Button
                variant="primary"
                size="md"
                isLoading={isSendingLink}
                disabled={Boolean(turnstileSiteKey && !resendCaptchaToken)}
                onClick={handleSendFreshLink}
                className="w-full sm:w-auto font-mono text-xs uppercase gap-1.5"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Send Verification Email</span>
              </Button>
              <Link
                href={ROUTES.ACCOUNT}
                prefetch={false}
                className={buttonVariants({
                  variant: 'outline',
                  size: 'md',
                  isLink: true,
                  className: 'w-full sm:w-auto font-mono text-xs uppercase',
                })}
              >
                Return to Account
              </Link>
            </div>
          </div>
        )}

        {/* Authenticated & Fresh Email-Verified Confirmation Portal */}
        {!showLoading && !isSuccess && user && isReauthVerified && (
          <div className="bg-card border border-destructive/30 rounded-2xl p-6 sm:p-8 space-y-6 shadow-lg w-full">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-5">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-destructive/10 text-destructive border border-destructive/30">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Security Deletion Portal</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-serif font-bold text-foreground">
                  Confirm Account Deletion
                </h1>
                <p className="text-xs text-muted-foreground font-sans">
                  Identity verified via email link sent to <strong className="text-foreground">{user.email}</strong>.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/30 space-y-2">
              <div className="flex items-center gap-2 text-destructive font-mono text-xs font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Final Warning: Permanent Data Loss</span>
              </div>
              <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                Executing deletion will permanently erase your account profile, custom bookshelves, favorites, ratings, reading progress, scholarly annotations, reading streaks, accolades, and Reader Circle &amp; Symposium connections across cloud and local storage — alongside deletion-challenge &amp; invite-throttle telemetry, downloaded offline books/archives, cached covers, and local browser/app-shell/quote caches on this device. This action is irreversible.
              </p>
            </div>

            {deleteError && (
              <p className="text-xs font-mono text-destructive flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{deleteError}</span>
              </p>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                size="md"
                isLoading={isCanceling}
                disabled={isDeleting || isCanceling}
                onClick={handleCancelDeletion}
                className="w-full sm:w-auto font-mono text-xs uppercase"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                <span>Cancel & Keep Account</span>
              </Button>
              <Button
                variant="primary"
                size="md"
                isLoading={isDeleting}
                disabled={isDeleting || isCanceling}
                onClick={handleConfirmDelete}
                className="w-full sm:w-auto bg-destructive hover:bg-destructive/90 text-destructive-foreground border-transparent font-mono text-xs uppercase gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Permanently Delete Account</span>
              </Button>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

