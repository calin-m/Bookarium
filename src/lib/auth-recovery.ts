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
export const CONSUMED_RECOVERY_TTL_MS = 2 * 60 * 60 * 1000;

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

interface StoredConsumedRecoveryEntry {
  sentAt: string;
  expiresAt: number;
}

const memoryConsumedRecoveryMap = new Map<string, StoredConsumedRecoveryEntry>();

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

function getPersistentRecoveryStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    if (window.localStorage) return window.localStorage;
  } catch {
    // Fall back to sessionStorage when localStorage is unavailable
  }
  try {
    if (window.sessionStorage) return window.sessionStorage;
  } catch {
    return null;
  }
  return null;
}

function readStorageRecord(nowMs: number = Date.now()): Record<string, StoredConsumedRecoveryEntry> {
  const storage = getPersistentRecoveryStorage();
  if (!storage) {
    return {};
  }
  try {
    const raw = storage.getItem(CONSUMED_RECOVERY_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, StoredConsumedRecoveryEntry> = {};
    let pruned = false;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && v.length > 0) {
        clean[k] = { sentAt: v, expiresAt: nowMs + CONSUMED_RECOVERY_TTL_MS };
        pruned = true;
      } else if (
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        typeof (v as { sentAt?: unknown }).sentAt === 'string' &&
        (v as { sentAt: string }).sentAt.length > 0 &&
        typeof (v as { expiresAt?: unknown }).expiresAt === 'number' &&
        Number.isFinite((v as { expiresAt: number }).expiresAt)
      ) {
        const entry = v as StoredConsumedRecoveryEntry;
        if (entry.expiresAt > nowMs) {
          clean[k] = entry;
        } else {
          pruned = true;
        }
      } else {
        pruned = true;
      }
    }
    if (pruned) {
      if (Object.keys(clean).length === 0) {
        storage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
      } else {
        storage.setItem(CONSUMED_RECOVERY_STORAGE_KEY, JSON.stringify(clean));
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function readConsumedRecoverySentAt(
  userId?: string | null,
  nowMs: number = Date.now()
): string | null {
  if (!userId) return null;
  const memEntry = memoryConsumedRecoveryMap.get(userId);
  if (memEntry) {
    if (memEntry.expiresAt > nowMs) {
      return memEntry.sentAt;
    }
    memoryConsumedRecoveryMap.delete(userId);
  }
  const stored = readStorageRecord(nowMs)[userId];
  if (stored && stored.expiresAt > nowMs) {
    memoryConsumedRecoveryMap.set(userId, stored);
    return stored.sentAt;
  }
  return null;
}

export function markRecoveryConsumed(
  userId?: string | null,
  recoverySentAt?: string | null,
  nowMs: number = Date.now()
): void {
  if (!userId || !recoverySentAt) return;
  const entry: StoredConsumedRecoveryEntry = {
    sentAt: recoverySentAt,
    expiresAt: nowMs + CONSUMED_RECOVERY_TTL_MS,
  };
  memoryConsumedRecoveryMap.set(userId, entry);
  const storage = getPersistentRecoveryStorage();
  if (storage) {
    try {
      const current = readStorageRecord(nowMs);
      current[userId] = entry;
      storage.setItem(CONSUMED_RECOVERY_STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage failures in private browsing modes
    }
  }
}

export function clearConsumedRecoveryMarker(userId?: string | null): void {
  const clearFrom = (storage: Storage | null | undefined) => {
    if (!storage) return;
    try {
      if (!userId) {
        storage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
        return;
      }
      const raw = storage.getItem(CONSUMED_RECOVERY_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        storage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
        return;
      }
      const next = { ...(parsed as Record<string, unknown>) };
      delete next[userId];
      if (Object.keys(next).length === 0) {
        storage.removeItem(CONSUMED_RECOVERY_STORAGE_KEY);
      } else {
        storage.setItem(CONSUMED_RECOVERY_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // Ignore storage failures
    }
  };

  if (!userId) {
    memoryConsumedRecoveryMap.clear();
  } else {
    memoryConsumedRecoveryMap.delete(userId);
  }

  if (typeof window !== 'undefined') {
    clearFrom(window.localStorage);
    clearFrom(window.sessionStorage);
  }
}
