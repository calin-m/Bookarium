/**
 * @module src/lib/auth-recovery
 * @scope Fail-closed Supabase JWT `amr` claim verifier for password recovery (`isRecoverySessionAmrVerified`), email-verified account deletion (`isDeletionSessionAmrVerified`), and single-use recovery consumption markers (`bookarium-consumed-recovery`).
 * @invariant Authorize password-recovery reset flows ONLY when signed JWT `amr` claims prove a fresh (`<= RECOVERY_LINK_TTL_SECONDS = 3600`s) unconsumed `'recovery'` or post-request `'otp'` event matching `recoverySentAt`, and authorize account deletion ONLY when signed JWT `amr` claims prove a fresh (`<= DELETION_REAUTH_TTL_SECONDS = 1800`s) `'otp'` or `'magiclink'` event with a valid numeric timestamp.
 * @invariant Persist consumed `recoverySentAt` timestamps per user (`markRecoveryConsumed`) so `?recovery=true` URLs or back-button reloads cannot replay recovery privileges.
 * @rationale Treating client URL routes (`/auth/confirm-deletion`, `?recovery=true`) as untrusted hints closes password-reset and unattended-browser account-deletion hijacking.
 * @adr ADR-005, ADR-080
 */

export const RECOVERY_LINK_TTL_SECONDS = 3600;
export const DELETION_REAUTH_TTL_SECONDS = 1800;
export const DEFAULT_RECOVERY_CLOCK_SKEW_SECONDS = 10;
export const CONSUMED_RECOVERY_STORAGE_KEY = 'bookarium-consumed-recovery';

export interface AmrMethodEntry {
  method?: string;
  timestamp?: number;
}

export type AmrMethodInput = AmrMethodEntry | string;

export interface RecoveryAmrVerificationParams {
  authMethods?: readonly AmrMethodInput[] | null;
  recoverySentAt?: string | null;
  consumedRecoverySentAt?: string | null;
  nowMs?: number;
  clockSkewSeconds?: number;
}

const memoryConsumedRecoveryMap = new Map<string, string>();

/**
 * Verifies whether the current Supabase session's signed JWT `amr` claim
 * reflects a genuine, unconsumed password recovery verification rather than
 * a password login, OAuth sign-in, or stale Magic Link session.
 */
export function isRecoverySessionAmrVerified({
  authMethods,
  recoverySentAt,
  consumedRecoverySentAt,
  nowMs = Date.now(),
  clockSkewSeconds = DEFAULT_RECOVERY_CLOCK_SKEW_SECONDS,
}: RecoveryAmrVerificationParams): boolean {
  if (!Array.isArray(authMethods) || authMethods.length === 0) {
    return false;
  }

  if (recoverySentAt && consumedRecoverySentAt && recoverySentAt === consumedRecoverySentAt) {
    return false;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const parsedSentMs = recoverySentAt ? Date.parse(recoverySentAt) : Number.NaN;
  const hasValidSentTimestamp = Number.isFinite(parsedSentMs);
  const recoverySentSec = hasValidSentTimestamp ? Math.floor(parsedSentMs / 1000) : null;

  for (const rawEntry of authMethods) {
    if (typeof rawEntry === 'string') {
      if (
        rawEntry === 'recovery' &&
        recoverySentSec !== null &&
        nowSec >= recoverySentSec - clockSkewSeconds &&
        nowSec - recoverySentSec <= RECOVERY_LINK_TTL_SECONDS
      ) {
        return true;
      }
      continue;
    }

    if (!rawEntry || typeof rawEntry !== 'object') {
      continue;
    }

    const { method, timestamp } = rawEntry;
    if (method === 'recovery') {
      if (typeof timestamp === 'number') {
        if (timestamp > nowSec + clockSkewSeconds || nowSec - timestamp > RECOVERY_LINK_TTL_SECONDS) {
          continue;
        }
        if (recoverySentSec !== null && timestamp < recoverySentSec - clockSkewSeconds) {
          continue;
        }
        return true;
      }
      if (recoverySentSec !== null && nowSec - recoverySentSec <= RECOVERY_LINK_TTL_SECONDS) {
        return true;
      }
      continue;
    }

    if (method === 'otp') {
      if (recoverySentSec === null || typeof timestamp !== 'number') {
        continue;
      }
      const isAfterRecoveryRequest = timestamp >= recoverySentSec - clockSkewSeconds;
      const isSentWithinWindow =
        nowSec >= recoverySentSec - clockSkewSeconds &&
        nowSec - recoverySentSec <= RECOVERY_LINK_TTL_SECONDS;
      const isAuthWithinWindow =
        timestamp <= nowSec + clockSkewSeconds &&
        nowSec - timestamp <= RECOVERY_LINK_TTL_SECONDS;
      if (isAfterRecoveryRequest && isSentWithinWindow && isAuthWithinWindow) {
        return true;
      }
    }
  }

  return false;
}

export interface DeletionAmrVerificationParams {
  authMethods?: readonly AmrMethodInput[] | null;
  nowMs?: number;
  clockSkewSeconds?: number;
  ttlSeconds?: number;
}

/**
 * Verifies whether the current Supabase session's signed JWT `amr` claim reflects
 * a fresh email OTP / magic-link verification (within `DELETION_REAUTH_TTL_SECONDS`)
 * rather than an ordinary ambient browser session.
 */
export function isDeletionSessionAmrVerified({
  authMethods,
  nowMs = Date.now(),
  clockSkewSeconds = DEFAULT_RECOVERY_CLOCK_SKEW_SECONDS,
  ttlSeconds = DELETION_REAUTH_TTL_SECONDS,
}: DeletionAmrVerificationParams): boolean {
  if (!Array.isArray(authMethods) || authMethods.length === 0) {
    return false;
  }

  const nowSec = Math.floor(nowMs / 1000);
  for (const rawEntry of authMethods) {
    if (!rawEntry || typeof rawEntry !== 'object') {
      continue;
    }
    const { method, timestamp } = rawEntry;
    if (
      (method === 'otp' || method === 'magiclink') &&
      typeof timestamp === 'number' &&
      Number.isFinite(timestamp)
    ) {
      if (
        timestamp <= nowSec + clockSkewSeconds &&
        nowSec - timestamp <= ttlSeconds
      ) {
        return true;
      }
    }
  }

  return false;
}

function readStorageRecord(): Record<string, string> {
  if (typeof window === 'undefined' || !window.sessionStorage) {
    return {};
  }
  try {
    const raw = window.sessionStorage.getItem(CONSUMED_RECOVERY_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function readConsumedRecoverySentAt(userId?: string | null): string | null {
  if (!userId) return null;
  const memValue = memoryConsumedRecoveryMap.get(userId);
  if (memValue) return memValue;
  const stored = readStorageRecord()[userId];
  if (stored) {
    memoryConsumedRecoveryMap.set(userId, stored);
    return stored;
  }
  return null;
}

export function markRecoveryConsumed(userId?: string | null, recoverySentAt?: string | null): void {
  if (!userId || !recoverySentAt) return;
  memoryConsumedRecoveryMap.set(userId, recoverySentAt);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const current = readStorageRecord();
      current[userId] = recoverySentAt;
      window.sessionStorage.setItem(CONSUMED_RECOVERY_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage failures in private browsing modes
    }
  }
}

export function clearConsumedRecoveryMarker(userId?: string | null): void {
  if (!userId) {
    memoryConsumedRecoveryMap.clear();
    if (typeof window !== 'undefined' && window.sessionStorage) {
      try {
        window.sessionStorage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
      } catch {
        // Ignore storage failures
      }
    }
    return;
  }

  memoryConsumedRecoveryMap.delete(userId);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const current = readStorageRecord();
      delete current[userId];
      if (Object.keys(current).length === 0) {
        window.sessionStorage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(CONSUMED_RECOVERY_STORAGE_KEY, JSON.stringify(current));
      }
    } catch {
      // Ignore storage failures
    }
  }
}
