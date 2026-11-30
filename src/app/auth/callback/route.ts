/**
 * @module
 * @scope OAuth PKCE code exchange and email OTP verification callback route (`GET /auth/callback`).
 * @invariant Enforce `authCallbackRateLimiter` (`429 no-store`) and bounded auth token lengths (`MAX_AUTH_TOKEN_LENGTH = 512`) ahead of Supabase Auth exchanges; validate origins via `resolveCanonicalAuthOrigin`, constrain `?next=` targets via `sanitizeRedirectPath`, strip recovery query routes on non-recovery flows (`stripRecoveryFromRedirectPath`), and allowlist strictly known `VALID_OTP_TYPES`.
 * @invariant Map cross-device PKCE verifier failures cleanly to `?auth_notice=recovery_cross_device`, `?auth_notice=deletion_cross_device`, or `?auth_notice=email_verified`, and stamp `AUTH_HINT` + conditional `CLIENT_IP_SYNC` cookies with `sameSite: 'lax'` and `secure: isHttpsRequest(request)` on successful authentication.
 * @rationale Prevents open redirects, brute-force/DoS amplification against Supabase Auth, accidental recovery-mode entry via normal logins, and confusing error screens when users confirm signup links on a secondary mobile mail client.
 * @adr ADR-005, ADR-022, ADR-034, ADR-072, ADR-080
 */

import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { STORAGE_KEYS } from '@/config/site-config';
import { authCallbackRateLimiter } from '@/lib/rate-limiter';
import {
  getClientIp,
  createRateLimitErrorResponse,
  isHttpsRequest,
} from '@/lib/api-utils';
import {
  sanitizeRedirectPath,
  resolveCanonicalAuthOrigin,
  isRecoveryRedirectPath,
  isConfirmDeletionRedirectPath,
  stripRecoveryFromRedirectPath,
} from '@/lib/redirect-sanitizer';

const MAX_AUTH_TOKEN_LENGTH = 512;

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  'signup',
  'email',
  'recovery',
  'magiclink',
  'invite',
  'email_change',
]);

function isValidEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && VALID_OTP_TYPES.has(value as EmailOtpType);
}

function isCrossDevicePkceVerifierError(
  error: { name?: string; message?: string; code?: string } | null
): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const name = (error.name || '').toLowerCase();
  const code = (error.code || '').toLowerCase();
  return (
    name.includes('pkce') ||
    msg.includes('code verifier') ||
    msg.includes('code_verifier') ||
    msg.includes('flow_state') ||
    code === 'flow_state_not_found'
  );
}

function applyClientIpSyncCookie(
  response: NextResponse,
  shouldSync: boolean,
  secure: boolean
): void {
  if (!shouldSync) return;
  response.cookies.set(STORAGE_KEYS.CLIENT_IP_SYNC, '1', {
    path: '/',
    maxAge: 120,
    sameSite: 'lax',
    httpOnly: false,
    secure,
  });
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rateLimit = authCallbackRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many authentication attempts. Please wait a moment and try again.'
    );
  }

  const { searchParams, origin } = new URL(request.url);
  const targetOrigin = resolveCanonicalAuthOrigin(origin);
  const secureCookie = isHttpsRequest(request);
  const forwardedUserAgent = request.headers.get('user-agent');
  const rawCode = searchParams.get('code');
  const code = rawCode && rawCode.length <= MAX_AUTH_TOKEN_LENGTH ? rawCode : null;
  const rawTokenHash = searchParams.get('token_hash');
  const tokenHash =
    rawTokenHash && rawTokenHash.length <= MAX_AUTH_TOKEN_LENGTH ? rawTokenHash : null;
  const otpType = searchParams.get('type');
  const upstreamError = searchParams.get('error');
  const upstreamErrorCode = (searchParams.get('error_code') || '').toLowerCase();
  const next = sanitizeRedirectPath(searchParams.get('next'));

  if (upstreamError) {
    const isOtpError =
      upstreamErrorCode.startsWith('otp_') ||
      Boolean(tokenHash) ||
      Boolean(otpType);
    if (isOtpError) {
      return NextResponse.redirect(
        new URL('/?auth_error=verification_failed', targetOrigin)
      );
    }
    return NextResponse.redirect(
      new URL('/?auth_error=oauth_failed', targetOrigin)
    );
  }

  if (tokenHash && isValidEmailOtpType(otpType)) {
    const supabase = await createClient({ userAgent: forwardedUserAgent });
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (!error) {
      const isRecoveryFlow = otpType === 'recovery';
      const destination = sanitizeRedirectPath(
        isRecoveryFlow ? next : stripRecoveryFromRedirectPath(next)
      );
      const response = NextResponse.redirect(new URL(destination, targetOrigin));
      response.cookies.set(STORAGE_KEYS.AUTH_HINT, 'authenticated', {
        path: '/',
        maxAge: 2592000,
        sameSite: 'lax',
        secure: secureCookie,
      });
      applyClientIpSyncCookie(
        response,
        !isRecoveryFlow && !isRecoveryRedirectPath(destination),
        secureCookie
      );
      return response;
    }
  }

  if (code) {
    const supabase = await createClient({ userAgent: forwardedUserAgent });
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const redirectType =
        data && typeof data === 'object' && 'redirectType' in data
          ? (data as { redirectType?: string | null }).redirectType
          : undefined;
      const isRecoveryFlow = redirectType === 'recovery';
      const destination = sanitizeRedirectPath(
        isRecoveryFlow ? next : stripRecoveryFromRedirectPath(next)
      );
      const response = NextResponse.redirect(new URL(destination, targetOrigin));
      response.cookies.set(STORAGE_KEYS.AUTH_HINT, 'authenticated', {
        path: '/',
        maxAge: 2592000,
        sameSite: 'lax',
        secure: secureCookie,
      });
      applyClientIpSyncCookie(
        response,
        !isRecoveryFlow && !isRecoveryRedirectPath(destination),
        secureCookie
      );
      return response;
    }

    // When a user initiates verification, password reset, or account deletion on one browser
    // and clicks the link on another, Supabase's PKCE exchange rejects the missing verifier.
    // Route reset and deletion links back with browser-match notices; confirm regular email signups.
    if (isCrossDevicePkceVerifierError(error)) {
      if (isRecoveryRedirectPath(next)) {
        return NextResponse.redirect(
          new URL('/?auth_notice=recovery_cross_device', targetOrigin)
        );
      }
      if (isConfirmDeletionRedirectPath(next)) {
        return NextResponse.redirect(
          new URL('/?auth_notice=deletion_cross_device', targetOrigin)
        );
      }
      return NextResponse.redirect(
        new URL('/?auth_notice=email_verified', targetOrigin)
      );
    }
  }

  // Return the user to the home page with an explicit verification error parameter
  return NextResponse.redirect(
    new URL('/?auth_error=verification_failed', targetOrigin)
  );
}
