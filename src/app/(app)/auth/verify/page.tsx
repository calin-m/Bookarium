/**
 * @module src/app/(app)/auth/verify/page
 * @scope Login-CSRF-safe 1-click email link confirmation interstitial submitting a same-origin `POST /auth/callback` form with zero inline scripts.
 * @invariant Validate `token_hash` length (`<= 512`), allowlist strictly known email OTP types (`signup`, `email`, `recovery`, `magiclink`, `invite`, `email_change`), sanitize `next` via `sanitizeRedirectPath`, warn already-signed-in users (`SUPABASE_AUTH_COOKIE_PATTERN`) unconditionally before consuming `magiclink`/`email`/`signup`/`invite`/`recovery` links regardless of `?next=`, and never auto-consume tokens on `GET`.
 * @rationale Requiring explicit user form submission blocks Login CSRF and stops corporate email link-scanners from burning single-use OTP links before the scholar opens them.
 * @adr ADR-005, ADR-022
 */

import React from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { ShieldCheck, ShieldAlert, ArrowRight, AlertTriangle } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { SUPABASE_AUTH_COOKIE_PATTERN } from '@/lib/supabase/client';
import {
  sanitizeRedirectPath,
  isConfirmDeletionRedirectPath,
  isRecoveryRedirectPath,
} from '@/lib/redirect-sanitizer';

const MAX_AUTH_TOKEN_LENGTH = 512;
const VALID_OTP_TYPES = new Set([
  'signup',
  'email',
  'recovery',
  'magiclink',
  'invite',
  'email_change',
]);
const SESSION_REPLACE_WARNING_OTP_TYPES = new Set([
  'magiclink',
  'email',
  'signup',
  'invite',
  'recovery',
]);

interface VerifyPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function readSingleParam(value: string | string[] | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0].trim();
  return '';
}

function resolveInterstitialCopy(otpType: string, nextPath: string): {
  badge: string;
  heading: string;
  description: string;
  buttonLabel: string;
} {
  if (isConfirmDeletionRedirectPath(nextPath)) {
    return {
      badge: 'Account Deletion Verification',
      heading: 'Confirm Deletion Link',
      description:
        'Click continue to verify your email link and proceed to the final account deletion confirmation portal.',
      buttonLabel: 'Continue to Deletion Portal',
    };
  }
  if (otpType === 'recovery' || isRecoveryRedirectPath(nextPath)) {
    return {
      badge: 'Password Recovery',
      heading: 'Continue Password Reset',
      description:
        'Click continue to verify your one-time recovery link and choose a new password for your Bookarium account.',
      buttonLabel: 'Continue to Reset Password',
    };
  }
  if (otpType === 'signup') {
    return {
      badge: 'Email Verification',
      heading: 'Confirm Your Email Address',
      description:
        'Click continue to complete email verification and unlock cloud sync across your Bookarium sanctuary.',
      buttonLabel: 'Verify Email & Continue',
    };
  }
  if (otpType === 'email_change') {
    return {
      badge: 'Email Update',
      heading: 'Confirm Email Address Change',
      description:
        'Click continue to finalize the updated email address on your Bookarium account.',
      buttonLabel: 'Confirm Email Change',
    };
  }
  return {
    badge: 'Secure Sign-In',
    heading: 'Complete Email Sign-In',
    description:
      'Click continue to verify your one-time link and enter your Bookarium reading sanctuary.',
    buttonLabel: 'Continue to Bookarium',
  };
}

export default async function AuthVerifyPage({ searchParams }: VerifyPageProps) {
  const params = await searchParams;
  const rawTokenHash = readSingleParam(params.token_hash);
  const rawType = readSingleParam(params.type);
  const rawNext = readSingleParam(params.next);

  const tokenHash =
    rawTokenHash && rawTokenHash.length <= MAX_AUTH_TOKEN_LENGTH ? rawTokenHash : '';
  const otpType = VALID_OTP_TYPES.has(rawType) ? rawType : '';
  const safeNext = sanitizeRedirectPath(rawNext || ROUTES.HOME);
  const isValid = Boolean(tokenHash && otpType);
  const copy = resolveInterstitialCopy(otpType, safeNext);

  let hasActiveSession = false;
  if (isValid && SESSION_REPLACE_WARNING_OTP_TYPES.has(otpType)) {
    try {
      const cookieStore = await cookies();
      hasActiveSession = cookieStore
        .getAll()
        .some((c) => SUPABASE_AUTH_COOKIE_PATTERN.test(c.name));
    } catch {
      hasActiveSession = false;
    }
  }
  const showActiveSessionWarning = hasActiveSession;

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background text-foreground px-4 py-12">
      <main className="w-full max-w-md">
        {!isValid ? (
          <div className="bg-card border border-border rounded-2xl p-8 text-center space-y-5 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-serif font-bold text-foreground">
                Invalid or Expired Link
              </h1>
              <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                This verification link is incomplete or no longer valid. Please request a fresh link from Bookarium.
              </p>
            </div>
            <div className="pt-2">
              <Link
                href={ROUTES.HOME} prefetch={false}
                className="inline-flex items-center justify-center rounded-xl bg-primary text-primary-foreground px-4 py-2.5 text-xs font-mono font-semibold uppercase tracking-wide hover:opacity-90 transition-opacity"
              >
                Return Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-card border border-border rounded-2xl p-8 space-y-6 shadow-lg">
            <div className="space-y-3 text-center">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mx-auto">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold uppercase tracking-wider bg-muted text-muted-foreground">
                {copy.badge}
              </div>
              <h1 className="text-2xl font-serif font-bold text-foreground">
                {copy.heading}
              </h1>
              <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                {copy.description}
              </p>
            </div>

            {showActiveSessionWarning && (
              <div
                role="note"
                data-testid="active-session-warning"
                className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-sans text-foreground flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 sepia:text-amber-300 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  You are already signed in on this browser. Continuing will replace your active
                  session if this email link belongs to a different account.
                </p>
              </div>
            )}

            <form method="POST" action={ROUTES.AUTH_CALLBACK} className="space-y-3">
              <input type="hidden" name="token_hash" value={tokenHash} />
              <input type="hidden" name="type" value={otpType} />
              <input type="hidden" name="next" value={safeNext} />
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-4 py-3 text-xs font-mono font-bold uppercase tracking-wide hover:opacity-90 transition-opacity cursor-pointer"
              >
                <span>{copy.buttonLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="text-center">
              <Link
                href={ROUTES.HOME} prefetch={false}
                className="text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel and return home
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
