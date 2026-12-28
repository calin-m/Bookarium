/**
 * @module
 * @scope OAuth PKCE code exchange (`GET /auth/callback`) and Login-CSRF-protected email OTP verification callback route (`GET` -> `/auth/verify` interstitial + `POST /auth/callback`).
 * @invariant Enforce `authCallbackRateLimiter` (`429 no-store`) and bounded auth token lengths (`MAX_AUTH_TOKEN_LENGTH = 512`) ahead of Supabase Auth exchanges; validate origins via `resolveCanonicalAuthOrigin`, constrain `?next=` targets via `sanitizeRedirectPath`, strip recovery query routes on non-recovery flows (`stripRecoveryFromRedirectPath`), and allowlist strictly known `VALID_OTP_TYPES`.
 * @invariant Redirect bare `GET` `token_hash` links (`307 no-store`) to `ROUTES.AUTH_VERIFY` without mutating auth state so email scanners and cross-site `<img src>`/`<a>` probes cannot consume single-use OTPs; require same-origin `Origin`/`Sec-Fetch-Site` validation on `POST /auth/callback` ahead of `verifyOtp` (treating privacy-forced `Origin: null` as absent only when `Sec-Fetch-Site === 'same-origin'` and matching forwarded reverse-proxy `x-forwarded-host`/`host` + `x-forwarded-proto` origins alongside `targetOrigin` and `requestOrigin`); wrap every redirect with `applyAuthRedirectHeaders` (`Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy: same-origin`), propagate protocol-aware `secure: secureCookie` to `createClient()`, catch transient `createClient()`/`exchangeCodeForSession`/`verifyOtp` exceptions cleanly into `/?auth_error=verification_failed` redirects, map cross-device PKCE verifier failures cleanly, and stamp `AUTH_HINT` + conditional `CLIENT_IP_SYNC` cookies (omitting `CLIENT_IP_SYNC` on recovery and `/auth/confirm-deletion` flows).
 * @rationale Prevents Login CSRF, email-scanner single-use token burning, open redirects, brute-force/DoS amplification against Supabase Auth, accidental recovery-mode entry via normal logins, and confusing error screens on secondary mobile mail clients.
 * @adr ADR-005, ADR-022, ADR-072, ADR-080
 */

import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { STORAGE_KEYS } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { authCallbackRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  getRateLimitClientKey,
  createNoStoreErrorResponse,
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

export const maxDuration = 15;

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

function applyAuthRedirectHeaders(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  for (const [key, value] of Object.entries(buildApiSecurityHeaders('same-origin'))) {
    response.headers.set(key, value);
  }
  return response;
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

function createAuthenticatedRedirectResponse(options: {
  destination: string;
  targetOrigin: string;
  status?: number;
  isRecoveryFlow: boolean;
  secureCookie: boolean;
}): NextResponse {
  const { destination, targetOrigin, status, isRecoveryFlow, secureCookie } = options;
  const safeOrigin = resolveCanonicalAuthOrigin(targetOrigin);
  const safeDestination = sanitizeRedirectPath(destination);
  const response = applyAuthRedirectHeaders(
    status !== undefined
      ? NextResponse.redirect(new URL(safeDestination, safeOrigin), status)
      : NextResponse.redirect(new URL(safeDestination, safeOrigin))
  );
  response.cookies.set(STORAGE_KEYS.AUTH_HINT, 'authenticated', {
    path: '/',
    maxAge: 2592000,
    sameSite: 'lax',
    secure: secureCookie,
  });
  applyClientIpSyncCookie(
    response,
    !isRecoveryFlow &&
      !isRecoveryRedirectPath(safeDestination) &&
      !isConfirmDeletionRedirectPath(safeDestination),
    secureCookie
  );
  return response;
}

export async function GET(request: Request) {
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

  // Exempt stateless error & email-OTP interstitial 307 redirects from rate limiting so
  // corporate email security scanners (SafeLinks/Proofpoint/Mimecast) cannot exhaust user quotas.
  if (upstreamError) {
    const isOtpError =
      upstreamErrorCode.startsWith('otp_') ||
      Boolean(tokenHash) ||
      Boolean(otpType);
    if (isOtpError) {
      return applyAuthRedirectHeaders(
        NextResponse.redirect(new URL('/?auth_error=verification_failed', targetOrigin))
      );
    }
    return applyAuthRedirectHeaders(
      NextResponse.redirect(new URL('/?auth_error=oauth_failed', targetOrigin))
    );
  }

  if (tokenHash && isValidEmailOtpType(otpType)) {
    const verifyParams = new URLSearchParams({
      token_hash: tokenHash,
      type: otpType,
    });
    if (next && next !== ROUTES.HOME) {
      verifyParams.set('next', next);
    }
    const verifyDestination = sanitizeRedirectPath(
      `${ROUTES.AUTH_VERIFY}?${verifyParams.toString()}`
    );
    return applyAuthRedirectHeaders(
      NextResponse.redirect(new URL(verifyDestination, targetOrigin), 307)
    );
  }

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = authCallbackRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many authentication attempts. Please wait a moment and try again.'
    );
  }

  if (code) {
    try {
      const supabase = await createClient({ userAgent: forwardedUserAgent, secure: secureCookie });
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
        return createAuthenticatedRedirectResponse({
          destination,
          targetOrigin,
          isRecoveryFlow,
          secureCookie,
        });
      }

      // When a user initiates verification, password reset, or account deletion on one browser
      // and clicks the link on another, Supabase's PKCE exchange rejects the missing verifier.
      // Route reset and deletion links back with browser-match notices; confirm regular email signups.
      if (isCrossDevicePkceVerifierError(error)) {
        if (isRecoveryRedirectPath(next)) {
          return applyAuthRedirectHeaders(
            NextResponse.redirect(new URL('/?auth_notice=recovery_cross_device', targetOrigin))
          );
        }
        if (isConfirmDeletionRedirectPath(next)) {
          return applyAuthRedirectHeaders(
            NextResponse.redirect(new URL('/?auth_notice=deletion_cross_device', targetOrigin))
          );
        }
        return applyAuthRedirectHeaders(
          NextResponse.redirect(new URL('/?auth_notice=email_verified', targetOrigin))
        );
      }
    } catch {
      // Fall through cleanly to verification_failed redirect instead of exposing a raw HTTP 500
    }
  }

  // Return the user to the home page with an explicit verification error parameter
  return applyAuthRedirectHeaders(
    NextResponse.redirect(new URL('/?auth_error=verification_failed', targetOrigin))
  );
}

function isSameOriginPostRequest(request: Request, targetOrigin: string, requestOrigin: string): boolean {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const rawOriginHeader = (request.headers.get('origin') || '').trim();
  const normalizedOrigin =
    rawOriginHeader && rawOriginHeader.toLowerCase() !== 'null' ? rawOriginHeader : '';
  if (normalizedOrigin) {
    try {
      const parsedOrigin = new URL(normalizedOrigin).origin;
      if (parsedOrigin === targetOrigin || parsedOrigin === requestOrigin) {
        return true;
      }
      const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
      const hostHeader = forwardedHost || request.headers.get('host')?.trim();
      if (hostHeader) {
        const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
        const expectedProto =
          forwardedProto === 'http' || forwardedProto === 'https'
            ? forwardedProto
            : new URL(request.url).protocol.replace(/:$/, '');
        return parsedOrigin === `${expectedProto}://${hostHeader}`;
      }
      return false;
    } catch {
      return false;
    }
  }

  return secFetchSite === 'same-origin';
}

export async function POST(request: Request) {
  const clientIp = getRateLimitClientKey(request);
  const rateLimit = authCallbackRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many authentication attempts. Please wait a moment and try again.'
    );
  }

  const { origin } = new URL(request.url);
  const targetOrigin = resolveCanonicalAuthOrigin(origin);

  if (!isSameOriginPostRequest(request, targetOrigin, origin)) {
    return createNoStoreErrorResponse('Cross-origin authentication confirmation is forbidden.', 403);
  }

  const secureCookie = isHttpsRequest(request);
  const forwardedUserAgent = request.headers.get('user-agent');

  let rawTokenHash = '';
  let rawOtpType: string | null = null;
  let rawNext: string | null = null;

  try {
    const formData = await request.formData();
    const tokenField = formData.get('token_hash');
    const typeField = formData.get('type');
    const nextField = formData.get('next');
    rawTokenHash = typeof tokenField === 'string' ? tokenField.trim() : '';
    rawOtpType = typeof typeField === 'string' ? typeField.trim() : null;
    rawNext = typeof nextField === 'string' ? nextField.trim() : null;
  } catch {
    return applyAuthRedirectHeaders(
      NextResponse.redirect(new URL('/?auth_error=verification_failed', targetOrigin), 303)
    );
  }

  const tokenHash =
    rawTokenHash && rawTokenHash.length <= MAX_AUTH_TOKEN_LENGTH ? rawTokenHash : null;
  const next = sanitizeRedirectPath(rawNext);

  if (tokenHash && isValidEmailOtpType(rawOtpType)) {
    try {
      const supabase = await createClient({ userAgent: forwardedUserAgent, secure: secureCookie });
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: rawOtpType,
      });
      if (!error) {
        const isRecoveryFlow = rawOtpType === 'recovery';
        const destination = sanitizeRedirectPath(
          isRecoveryFlow ? next : stripRecoveryFromRedirectPath(next)
        );
        return createAuthenticatedRedirectResponse({
          destination,
          targetOrigin,
          status: 303,
          isRecoveryFlow,
          secureCookie,
        });
      }
    } catch {
      // Fall through cleanly to verification_failed redirect instead of exposing a raw HTTP 500
    }
  }

  return applyAuthRedirectHeaders(
    NextResponse.redirect(new URL('/?auth_error=verification_failed', targetOrigin), 303)
  );
}
