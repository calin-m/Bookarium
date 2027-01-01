/**
 * @module src/lib/auth-payload-utils
 * @scope Pure auth payload sanitization, username validation, Supabase error classification, and persisted session-slice projection helpers for `useAuthStore`.
 * @invariant Strip sensitive identity/provider metadata (`identities`, `phone`, `factors`, `recovery_sent_at`, raw OAuth metadata) via `sanitizePersistedAuthUser` and strip server-only `deletion_requested_at` / unknown columns via `sanitizePersistedAuthProfile` before writing to `localStorage`, enforce the explicit 15-column `WRITABLE_PROFILE_COLUMNS` allowlist (`sanitizeProfileUpdatePayload`, rejecting arrays/non-objects and dropping immutable, retired, or unknown columns), and enforce user-scoped `pendingProfileUpdates` entries (`{ userId, patch }`) via `extractPendingProfileEntry`.
 * @invariant Classify Supabase Auth HTTP `400`/`401`/`403` and `DEFINITIVE_AUTH_ERROR_CODES` strictly via `isDefinitiveAuthInvalidError` so transient offline aborts never trigger false client sign-outs.
 * @rationale Keeping pure serialization and error-classification helpers free of Supabase SDK side effects allows exhaustive unit testing and clean module composition inside `useAuthStore`, `auth-profile-sync`, and `auth-credentials-actions`.
 * @adr ADR-005, ADR-072, ADR-080, ADR-086, ADR-087
 */

import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/types/database.types';

/**
 * Projects a Supabase `User` object down to the minimal fields needed for offline UI rendering
 * in `localStorage` (`bookarium-auth-profile`), stripping `identities`, `phone`, `factors`,
 * `recovery_sent_at`, and raw OAuth provider metadata.
 */
export function sanitizePersistedAuthUser(user: User | null): User | null {
  if (!user || typeof user.id !== 'string' || !user.id) return null;
  const provider =
    typeof user.app_metadata?.provider === 'string' ? user.app_metadata.provider : undefined;
  const providers = Array.isArray(user.app_metadata?.providers)
    ? user.app_metadata.providers.filter((p): p is string => typeof p === 'string')
    : undefined;
  const displayName =
    typeof user.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name
      : undefined;

  return {
    id: user.id,
    email: user.email,
    email_confirmed_at: user.email_confirmed_at,
    created_at: user.created_at,
    app_metadata: {
      ...(provider ? { provider } : {}),
      ...(providers ? { providers } : {}),
    },
    user_metadata: displayName !== undefined ? { display_name: displayName } : {},
    aud: 'authenticated',
  } as User;
}

/**
 * Projects a `Profile` row down to safe offline UI fields for `localStorage` (`bookarium-auth-profile`),
 * stripping `deletion_requested_at` and any unknown server-only columns.
 */
export function sanitizePersistedAuthProfile(profile: Profile | null): Profile | null {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return null;
  if (typeof profile.id !== 'string' || !profile.id) return null;
  return {
    id: profile.id,
    display_name: profile.display_name ?? null,
    username: profile.username ?? null,
    bio: profile.bio ?? null,
    bio_book_id: profile.bio_book_id ?? null,
    bio_book_title: profile.bio_book_title ?? null,
    bio_book_author: profile.bio_book_author ?? null,
    is_public: Boolean(profile.is_public),
    show_in_directory: Boolean(profile.show_in_directory),
    show_streak: Boolean(profile.show_streak),
    show_challenge: Boolean(profile.show_challenge),
    show_bookshelves: Boolean(profile.show_bookshelves),
    show_saved_books: Boolean(profile.show_saved_books),
    show_custom_shelves: Boolean(profile.show_custom_shelves),
    preferences: profile.preferences ?? null,
    created_at: profile.created_at,
    updated_at: profile.updated_at,
    deletion_requested_at: null,
  };
}

export function extractSupabaseError(
  result: unknown
): { code?: string; message?: string } | null {
  if (!result || typeof result !== 'object' || !('error' in result)) {
    return null;
  }
  const err = (result as { error?: unknown }).error;
  if (!err || typeof err !== 'object') {
    return null;
  }
  const candidate = err as { code?: unknown; message?: unknown };
  return {
    code: typeof candidate.code === 'string' ? candidate.code : undefined,
    message: typeof candidate.message === 'string' ? candidate.message : undefined,
  };
}

export function isRpcUnavailableError(
  error: { code?: string; message?: string } | null | undefined,
  rpcName:
    | 'get_active_sessions'
    | 'delete_current_user'
    | 'update_scholar_username' = 'get_active_sessions'
): boolean {
  if (!error) return false;
  const code = typeof error.code === 'string' ? error.code : '';
  if (code === 'PGRST202' || code === '42883') {
    return true;
  }
  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  return (
    msg.includes('could not find the function') ||
    (msg.includes(rpcName) &&
      (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export const DEFINITIVE_AUTH_ERROR_CODES = new Set([
  'session_not_found',
  'user_not_found',
  'user_banned',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_expired',
  'invalid_jwt',
  'bad_jwt',
]);

/**
 * Distinguishes definitive server-side session/token rejection errors from
 * transient network, timeout, or navigation-abort errors during page reloads.
 */
export function isDefinitiveAuthInvalidError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown; name?: unknown };
  if (
    candidate.status === 400 ||
    candidate.status === 401 ||
    candidate.status === 403
  ) {
    return true;
  }
  if (typeof candidate.code === 'string' && DEFINITIVE_AUTH_ERROR_CODES.has(candidate.code)) {
    return true;
  }
  if (candidate.name === 'AuthSessionMissingError') {
    return true;
  }
  return false;
}

export type AuthModalView = 'sign_in' | 'sign_up' | 'magic_link' | 'forgot_password';

export interface UsernameValidationResult {
  isValid: boolean;
  error: string | null;
}

export function validateUsername(username: string): UsernameValidationResult {
  const trimmed = username.trim();
  if (!trimmed) {
    return { isValid: false, error: 'Username cannot be empty.' };
  }
  if (trimmed.length < 3) {
    return { isValid: false, error: 'Username must be at least 3 characters long.' };
  }
  if (trimmed.length > 30) {
    return { isValid: false, error: 'Username cannot exceed 30 characters.' };
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return { isValid: false, error: 'Username can only contain letters, numbers, underscores, and hyphens.' };
  }
  return { isValid: true, error: null };
}

export interface PendingProfileUpdateEntry {
  userId: string;
  patch: Partial<Profile>;
}

export const WRITABLE_PROFILE_COLUMNS = new Set([
  'display_name',
  'username',
  'bio',
  'bio_book_id',
  'bio_book_title',
  'bio_book_author',
  'is_public',
  'show_in_directory',
  'show_streak',
  'show_challenge',
  'show_bookshelves',
  'show_saved_books',
  'show_custom_shelves',
  'preferences',
  'updated_at',
]);

export function sanitizeProfileUpdatePayload(
  raw: Record<string, unknown> | null | undefined
): Partial<Profile> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (WRITABLE_PROFILE_COLUMNS.has(key) && value !== undefined) {
      cleaned[key] = value;
    }
  }
  const meaningfulKeys = Object.keys(cleaned).filter((k) => k !== 'updated_at');
  if (meaningfulKeys.length === 0) {
    return null;
  }
  return cleaned as Partial<Profile>;
}

export function extractPendingProfileEntry(
  raw: unknown,
  expectedUserId?: string | null
): PendingProfileUpdateEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const candidate = raw as { userId?: unknown; patch?: unknown };
  if (
    typeof candidate.userId !== 'string' ||
    candidate.userId.trim().length === 0 ||
    !candidate.patch ||
    typeof candidate.patch !== 'object' ||
    Array.isArray(candidate.patch)
  ) {
    return null;
  }
  if (expectedUserId && candidate.userId !== expectedUserId) {
    return null;
  }
  const sanitizedPatch = sanitizeProfileUpdatePayload(candidate.patch as Record<string, unknown>);
  if (!sanitizedPatch) {
    return null;
  }
  return {
    userId: candidate.userId,
    patch: sanitizedPatch,
  };
}

export function isInvalidPasswordCredentialsError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toLowerCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials')
  );
}
