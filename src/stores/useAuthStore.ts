/**
 * @module src/stores/useAuthStore
 * @scope Authentication lifecycle, Cloudflare Turnstile & honeypot bot guards, active session verification, session revocation RPCs, fresh `amr` account-deletion re-auth, atomic fail-closed GDPR account deletion, minimized offline auth persistence, guest device wipe, and 4-layer Rule 9 parity.
 * @invariant Non-wipe `resetClientAuthState` teardown must clear all user collections BEFORE setting `user: null` while preserving IndexedDB `offline_books` and pruning HTML/RSC (`/`, `/account*`, `/u/*`, `_rsc`, `RSC: 1`) entries from `bookarium-app-shell-*` Cache Storage; `deleteAccount` must invoke atomic `supabase.rpc('delete_current_user')` first and fail closed on any server error before invoking `resetClientAuthState({ wipeDeviceStorage: true })` (shared directly with zero server calls by guest `clearGuestDeviceData`), resetting auth session/profile state alongside all 8 user/preference Zustand stores (`useJurisdictionStore` preserved), localStorage keys/quote caches, cookies, `bookarium-app-shell-*` Cache Storage (`clearServiceWorkerAppShellCaches`), and IndexedDB in lockstep (`Rule 9`).
 * @invariant Persist `STORAGE_KEYS.PENDING_STORE_CLEANUP` synchronously across teardowns so interrupted reloads finish cleanup in `initializeAuth()` without affecting offline signed-in sessions or guest users, scope `pendingProfileUpdates` to `{ userId, patch }` so account switches never flush another user's offline edits, and sanitize persisted `bookarium-auth-profile` user payloads via `sanitizePersistedAuthUser` (stripping `identities`, `phone`, `factors`, `recovery_sent_at`, and raw OAuth metadata).
 * @invariant Verify `verifyActiveCloudSession` strictly read-only/coalesced across tabs, hydrate owner profiles via `get_own_profile()` RPC (including private `preferences`), stamp server-side `request_account_deletion_challenge()` prior to deletion OTP dispatch, validate account deletion links via `verifyDeletionSession()` (`isDeletionSessionAmrVerified`), forward optional Turnstile `captchaToken` on password re-auth and account deletion, honor optional `minSyncIntervalMs` cooldown in `syncWithCloud`, and strip retired/server-managed keys (`preferred_theme`, `font_size`, `deletion_requested_at`) via `sanitizeProfileUpdatePayload` on persistence rehydration and prior to every `profiles.update` flush.
 * @rationale Ordering atomic `delete_current_user()` ahead of teardown eliminates partial-data wipes, minimizing `localStorage` user payloads reduces PII exposure, and hydrating own preferences through `get_own_profile()` pairs with PostgreSQL column-level `profiles.preferences` locking.
 * @adr ADR-005, ADR-072, ADR-080, ADR-086, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { User, UserIdentity, Session, AuthError } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import type { Profile, Json } from '@/types/database.types';
import { ROUTES } from '@/config/routes';
import { STORAGE_KEYS } from '@/config/site-config';
import { resolveClientCookieSecureAttribute, safeLocalStorage } from '@/lib/safe-storage';
import { buildAuthRedirectUrl, sanitizeRedirectPath } from '@/lib/redirect-sanitizer';
import {
  isRecoverySessionAmrVerified,
  isDeletionSessionAmrVerified,
  readConsumedRecoverySentAt,
  markRecoveryConsumed,
  clearConsumedRecoveryMarker,
} from '@/lib/auth-recovery';
import type { ActiveUserSession } from '@/lib/session-device-parser';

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

function extractSupabaseError(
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

function isRpcUnavailableError(
  error: { code?: string; message?: string } | null | undefined,
  rpcName: 'get_active_sessions' | 'delete_current_user' = 'get_active_sessions'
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

export function syncAuthCookieHint(isAuthenticated: boolean): void {
  if (typeof document === 'undefined') return;
  try {
    const value = isAuthenticated ? 'authenticated' : 'guest';
    document.cookie = `${STORAGE_KEYS.AUTH_HINT}=${value}; path=/; max-age=2592000; SameSite=Lax${resolveClientCookieSecureAttribute()}`;
  } catch {
    // Non-blocking
  }
}

export function hasSupabaseAuthCookie(): boolean {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') {
    return false;
  }
  return /\bsb-[^=;]+-auth-token/.test(document.cookie);
}

function hasClientIpSyncCookie(): boolean {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') {
    return false;
  }
  return document.cookie
    .split(';')
    .some((part) => part.trim() === `${STORAGE_KEYS.CLIENT_IP_SYNC}=1`);
}

function clearClientIpSyncCookie(): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${STORAGE_KEYS.CLIENT_IP_SYNC}=; path=/; max-age=0; SameSite=Lax${resolveClientCookieSecureAttribute()}`;
  } catch {
    // Non-blocking
  }
}

type PendingCleanupMode = 'session' | 'wipe';

function readPendingUserStoreCleanup(): PendingCleanupMode | null {
  try {
    const raw = safeLocalStorage.getItem(STORAGE_KEYS.PENDING_STORE_CLEANUP);
    return raw === 'wipe' || raw === 'session' ? raw : null;
  } catch {
    return null;
  }
}

function markPendingUserStoreCleanup(wipeDeviceStorage: boolean): void {
  try {
    const existing = readPendingUserStoreCleanup();
    const nextMode: PendingCleanupMode =
      wipeDeviceStorage || existing === 'wipe' ? 'wipe' : 'session';
    safeLocalStorage.setItem(STORAGE_KEYS.PENDING_STORE_CLEANUP, nextMode);
  } catch {
    // Non-blocking fallback
  }
}

function clearPendingUserStoreCleanup(expectedMode?: PendingCleanupMode): void {
  try {
    if (expectedMode === 'session' && readPendingUserStoreCleanup() === 'wipe') {
      return;
    }
    safeLocalStorage.removeItem(STORAGE_KEYS.PENDING_STORE_CLEANUP);
  } catch {
    // Non-blocking fallback
  }
}

export interface SessionVerifiableClient {
  auth?: {
    getSession?: () => Promise<{
      data?: {
        session?: {
          access_token?: string;
          user?: { id?: string } | null;
        } | null;
      } | null;
      error?: unknown;
    }>;
  };
}

export function shouldVerifyCloudSession(
  supabase: SessionVerifiableClient | null | undefined
): boolean {
  const getSessionFn = supabase?.auth?.getSession;
  if (typeof getSessionFn !== 'function') {
    return false;
  }
  if (process.env.NODE_ENV === 'test' && !('mock' in getSessionFn)) {
    return false;
  }
  return true;
}

/**
 * Verifies that the browser Supabase client has an active, non-expired JWT session
 * matching `userId` before executing cloud store SELECT/UPSERT queries.
 * Prevents unauthenticated requests (`auth.uid() = NULL`) from returning false `data: []`
 * responses or triggering PostgreSQL `42501` RLS errors after browser cookie clearance.
 */
export async function verifyActiveCloudSession(
  supabase: SessionVerifiableClient | null | undefined,
  userId: string
): Promise<boolean> {
  if (!userId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (!shouldVerifyCloudSession(supabase)) {
    return true;
  }
  const getSessionFn = supabase!.auth!.getSession!;
  try {
    const { data, error } = await getSessionFn.call(supabase?.auth);
    if (error) {
      return false;
    }
    const session = data?.session;
    if (!session?.access_token || session.user?.id !== userId) {
      if (
        !session &&
        !hasSupabaseAuthCookie() &&
        useAuthStore.getState().user?.id === userId
      ) {
        await resetClientAuthState(useAuthStore.setState, {
          userId,
          wipeDeviceStorage: false,
        });
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Coalesces concurrent async operations keyed by `userId` into a single active promise.
 * When `dirtyRerunUsers` contains `userId` (set when a local mutation arrives mid-flight),
 * executes one trailing pass after the active run settles instead of dropping the write.
 */
export function coalesceInFlightByUser(
  inFlightMap: Map<string, Promise<void>>,
  userId: string,
  task: () => Promise<void>,
  dirtyRerunUsers?: Set<string>
): Promise<void> {
  const existing = inFlightMap.get(userId);
  if (existing) {
    return existing;
  }

  const run = (async () => {
    try {
      do {
        dirtyRerunUsers?.delete(userId);
        await task();
      } while (dirtyRerunUsers?.has(userId));
    } finally {
      inFlightMap.delete(userId);
      dirtyRerunUsers?.delete(userId);
    }
  })();

  inFlightMap.set(userId, run);
  return run;
}

const SESSION_VALIDITY_CHECK_COOLDOWN_MS = 10_000;
const CLIENT_IP_SYNC_COOLDOWN_MS = 10_000;

let inFlightInitialUserCheck: Promise<void> | null = null;
let inFlightSessionCheck: Promise<boolean> | null = null;
let lastSessionCheckAtMs = 0;
let inFlightClientIpSync: Promise<void> | null = null;
let lastClientIpSyncAtMs = 0;
const inFlightProfileFetchByUser = new Map<string, Promise<void>>();
const dirtyProfileSyncUsers = new Set<string>();
const lastProfileSyncByUser = new Map<string, number>();

const DEFINITIVE_AUTH_ERROR_CODES = new Set([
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

export interface AuthState {
  user: User | null;
  profile: Profile | null;
  pendingProfileUpdates: PendingProfileUpdateEntry | null;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalView: AuthModalView;
  isPasswordRecovery: boolean;
  error: string | null;
  statusMessage: string | null;

  // Actions
  initializeAuth: () => () => void;
  verifyActiveSessionValidity: (options?: { force?: boolean }) => Promise<boolean>;
  reconcileClientSessionOrigin: () => Promise<void>;
  openAuthModal: (view?: AuthModalView) => void;
  closeAuthModal: () => void;
  setAuthModalView: (view: AuthModalView) => void;
  clearPasswordRecovery: () => void;
  verifyPasswordRecoverySession: () => Promise<boolean>;
  verifyDeletionSession: () => Promise<boolean>;
  setError: (error: string | null) => void;
  setStatusMessage: (statusMessage: string | null) => void;
  signInWithPassword: (email: string, password: string, captchaToken?: string) => Promise<{ user?: User | null; error: AuthError | null }>;
  signUpWithPassword: (email: string, password: string, fullName?: string, captchaToken?: string) => Promise<{
    user?: User | null;
    session?: Session | null;
    needsEmailConfirmation?: boolean;
    error: AuthError | null;
  }>;
  resendVerificationEmail: (email: string, captchaToken?: string) => Promise<{ error: AuthError | null }>;
  signInWithOtp: (email: string, captchaToken?: string) => Promise<{ error: AuthError | null }>;
  signInWithOAuth: (provider: 'google' | 'github') => Promise<{ error: AuthError | null }>;
  linkOAuthIdentity: (provider: 'google' | 'github') => Promise<{ error: AuthError | null }>;
  unlinkOAuthIdentity: (provider: 'google' | 'github') => Promise<{ error: AuthError | null }>;
  signOut: (scope?: 'local' | 'global') => Promise<void>;
  signOutOtherDevices: () => Promise<{ error: AuthError | Error | null }>;
  listActiveSessions: () => Promise<{
    sessions: ActiveUserSession[];
    error: Error | null;
    isRpcUnavailable?: boolean;
  }>;
  revokeSession: (sessionId: string) => Promise<{ error: Error | null }>;
  fetchProfile: () => Promise<void>;
  syncWithCloud: (userId?: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  updateProfile: (updates: {
    display_name?: string;
    preferences?: Json;
    username?: string | null;
    bio?: string | null;
    bio_book_id?: number | null;
    bio_book_title?: string | null;
    bio_book_author?: string | null;
    is_public?: boolean;
    show_streak?: boolean;
    show_challenge?: boolean;
    show_bookshelves?: boolean;
    show_saved_books?: boolean;
    show_custom_shelves?: boolean;
  }) => Promise<{ error: Error | null }>;
  resetPasswordForEmail: (email: string, captchaToken?: string) => Promise<{ error: AuthError | null }>;
  updatePassword: (
    newPassword: string,
    currentPassword?: string,
    captchaToken?: string
  ) => Promise<{ error: AuthError | null }>;
  requestAccountDeletion: (captchaToken?: string) => Promise<{ error: AuthError | null }>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  clearGuestDeviceData: () => Promise<void>;
}

const NON_WRITABLE_PROFILE_COLUMNS = new Set([
  'preferred_theme',
  'font_size',
  'deletion_requested_at',
]);

function sanitizeProfileUpdatePayload(
  raw: Record<string, unknown> | null | undefined
): Partial<Profile> | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!NON_WRITABLE_PROFILE_COLUMNS.has(key) && value !== undefined) {
      cleaned[key] = value;
    }
  }
  const meaningfulKeys = Object.keys(cleaned).filter((k) => k !== 'updated_at');
  if (meaningfulKeys.length === 0) {
    return null;
  }
  return cleaned as Partial<Profile>;
}

function extractPendingProfileEntry(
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

function isInvalidPasswordCredentialsError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toLowerCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials') ||
    msg.includes('invalid credentials')
  );
}

const SIGNED_OUT_AUTH_STATE = {
  user: null,
  profile: null,
  pendingProfileUpdates: null,
  isAuthModalOpen: false,
  isPasswordRecovery: false,
  error: null,
  statusMessage: null,
} as const;

let activeSessionResetToken: object | null = null;
let activeSessionResetPromise: Promise<void> | null = null;
let activeLocalCleanupState: {
  promise: Promise<void>;
  includesWipe: boolean;
  upgradeToWipe: boolean;
} | null = null;

async function resetClientAuthState(
  set: (partial: Partial<AuthState>) => void,
  options: { userId?: string | null; wipeDeviceStorage: boolean }
): Promise<void> {
  lastSessionCheckAtMs = 0;
  lastClientIpSyncAtMs = 0;
  if (options.userId) {
    lastProfileSyncByUser.delete(options.userId);
  } else {
    lastProfileSyncByUser.clear();
  }
  clearConsumedRecoveryMarker(options.userId ?? undefined);
  markPendingUserStoreCleanup(options.wipeDeviceStorage);
  syncAuthCookieHint(false);
  clearClientIpSyncCookie();

  if (options.wipeDeviceStorage) {
    set({ ...SIGNED_OUT_AUTH_STATE, isLoading: false });
    await clearLocalUserStores({ wipeDeviceStorage: true });
    return;
  }

  if (activeSessionResetPromise) {
    return activeSessionResetPromise;
  }

  const resetToken = {};
  activeSessionResetToken = resetToken;
  activeSessionResetPromise = (async () => {
    try {
      await clearLocalUserStores({ wipeDeviceStorage: false });
      set({ ...SIGNED_OUT_AUTH_STATE, isLoading: false });
    } finally {
      if (activeSessionResetToken === resetToken) {
        activeSessionResetToken = null;
        activeSessionResetPromise = null;
      }
    }
  })();

  return activeSessionResetPromise;
}

async function clearServiceWorkerAppShellCaches(wipeAll: boolean): Promise<void> {
  if (typeof caches === 'undefined' || typeof caches.keys !== 'function') {
    return;
  }
  try {
    const cacheKeys = await caches.keys();
    const appShellKeys = cacheKeys.filter((key) => key.startsWith('bookarium-app-shell-'));
    await Promise.allSettled(
      appShellKeys.map(async (cacheKey) => {
        if (wipeAll) {
          await caches.delete(cacheKey);
          return;
        }
        const cache = await caches.open(cacheKey);
        const requests = await cache.keys();
        await Promise.allSettled(
          requests.map(async (req) => {
            try {
              const parsed = new URL(req.url);
              const isStaticBundle =
                parsed.pathname.startsWith('/_next/static/') ||
                parsed.pathname.startsWith('/icons/') ||
                parsed.pathname === '/favicon.ico' ||
                parsed.pathname === '/icon.svg' ||
                parsed.pathname === '/manifest.webmanifest';
              if (isStaticBundle) {
                return;
              }
              const isSensitiveRoute =
                parsed.pathname === '/account' ||
                parsed.pathname.startsWith('/account/') ||
                parsed.pathname.startsWith('/u/') ||
                parsed.searchParams.has('_rsc') ||
                req.headers?.get?.('RSC') === '1';
              if (isSensitiveRoute) {
                await cache.delete(req);
                return;
              }
              const matched = typeof cache.match === 'function' ? await cache.match(req) : null;
              const contentType = (matched?.headers?.get?.('content-type') || '').toLowerCase();
              if (
                contentType.includes('text/html') ||
                contentType.includes('text/x-component')
              ) {
                await cache.delete(req);
              }
            } catch {
              // Ignore malformed cache keys
            }
          })
        );
      })
    );
  } catch {
    // Non-blocking fallback when Cache Storage is unavailable
  }
}

async function runSingleLocalStoreCleanupPass(wipeDeviceStorage: boolean): Promise<void> {
  const localCleanupTasks: Array<() => Promise<unknown>> = [
    async () => {
      const { cancelPendingPreferencesCloudSync } = await import('@/lib/preferences-sync');
      cancelPendingPreferencesCloudSync();
    },
    async () => {
      const { useBookshelfStore } = await import('@/stores/useBookshelfStore');
      useBookshelfStore.getState().clearBookshelf();
    },
    async () => {
      const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
      useAnnotationStore.getState().clearAllAnnotations();
      if (wipeDeviceStorage) {
        useAnnotationStore.getState().setSpoilerShieldEnabled(true);
      }
    },
    async () => {
      const { useHabitsStore } = await import('@/stores/useHabitsStore');
      useHabitsStore.getState().resetHabits();
    },
    async () => {
      const { useAccoladesStore } = await import('@/stores/useAccoladesStore');
      useAccoladesStore.getState().resetAccolades();
    },
    async () => {
      const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
      useFellowshipStore.getState().clearFellowshipState();
    },
    async () => {
      const { useReaderStore } = await import('@/stores/useReaderStore');
      const { resolveDefaultReaderFontSize } = await import('@/config/reader-config');
      if (wipeDeviceStorage) {
        await useReaderStore.getState().clearAllVolumes();
        useReaderStore.setState({
          fontSize: resolveDefaultReaderFontSize(),
          isFontSizeCustomized: false,
          lineHeight: 1.75,
          fontFamily: 'serif',
          theme: 'light',
          brightness: 100,
          readingMode: 'paginated',
          columnWidth: 'wide',
          pageTransition: '3d',
          isPageTransitionCustomized: false,
        });
      } else {
        useReaderStore.getState().resetReaderSession();
      }
    },
  ];

  if (wipeDeviceStorage) {
    localCleanupTasks.push(
      async () => {
        const { clearAllOfflineBooks } = await import('@/lib/offline-storage');
        await clearAllOfflineBooks();
      },
      async () => {
        const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
        usePreferencesStore.getState().resetAllPreferencesStore();
      },
      async () => {
        const { useThemeStore } = await import('@/stores/useThemeStore');
        useThemeStore.getState().setTheme('light');
      },
      async () => {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem('bookarium_auto_heal_attempted');
        }
      },
      async () => {
        const { clearCachedBookPassages } = await import('@/hooks/useBookPassageShuffle');
        clearCachedBookPassages();
      },
      async () => {
        const { clearCachedQuotePool } = await import('@/hooks/queries/useBooks');
        clearCachedQuotePool();
      },
      async () => {
        await clearServiceWorkerAppShellCaches(true);
      }
    );
  } else {
    localCleanupTasks.push(
      async () => {
        // Clear LWW sync timestamp on sign-out so a subsequent account signing in on the same
        // shared browser never has its cloud profile preferences overwritten by the previous user.
        const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
        usePreferencesStore.getState().setPreferencesUpdatedAt(null);
      },
      async () => {
        await clearServiceWorkerAppShellCaches(false);
      }
    );
  }

  const results = await Promise.allSettled(localCleanupTasks.map((task) => task()));
  if (
    results.every((res) => res.status === 'fulfilled') &&
    !activeLocalCleanupState?.upgradeToWipe
  ) {
    clearPendingUserStoreCleanup(wipeDeviceStorage ? 'wipe' : 'session');
  }
}

async function clearLocalUserStores(options: { wipeDeviceStorage: boolean }): Promise<void> {
  markPendingUserStoreCleanup(options.wipeDeviceStorage);

  if (activeLocalCleanupState) {
    if (options.wipeDeviceStorage && !activeLocalCleanupState.includesWipe) {
      activeLocalCleanupState.upgradeToWipe = true;
    }
    await activeLocalCleanupState.promise;
    return;
  }

  const state = {
    promise: Promise.resolve(),
    includesWipe: options.wipeDeviceStorage,
    upgradeToWipe: false,
  };
  activeLocalCleanupState = state;

  state.promise = (async () => {
    try {
      await runSingleLocalStoreCleanupPass(options.wipeDeviceStorage);
      while (state.upgradeToWipe) {
        state.upgradeToWipe = false;
        state.includesWipe = true;
        await runSingleLocalStoreCleanupPass(true);
      }
    } finally {
      if (activeLocalCleanupState === state) {
        activeLocalCleanupState = null;
      }
    }
  })();

  return state.promise;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      profile: null,
      pendingProfileUpdates: null,
      isLoading: true,
      isAuthModalOpen: false,
      authModalView: 'sign_in',
      isPasswordRecovery: false,
      error: null,
      statusMessage: null,

  initializeAuth: () => {
    const supabase = createClient();

    if (typeof navigator !== 'undefined' && navigator.onLine === false && get().user) {
      set({ isLoading: false });
    }

    let lastKnownUserId: string | null = get().user?.id ?? null;
    let activeCleanupPromise: Promise<void> | null = null;

    const cleanPreviousUserStoresIfSwitched = async (nextUser: User | null): Promise<void> => {
      const nextUserId = nextUser?.id ?? null;
      const currentCachedId = get().user?.id ?? lastKnownUserId;
      if (currentCachedId && currentCachedId !== nextUserId) {
        lastProfileSyncByUser.delete(currentCachedId);
        lastKnownUserId = nextUserId;
        if (!activeCleanupPromise) {
          activeCleanupPromise = clearLocalUserStores({ wipeDeviceStorage: false }).finally(() => {
            activeCleanupPromise = null;
          });
        }
        await activeCleanupPromise;
      } else {
        lastKnownUserId = nextUserId;
        if (activeCleanupPromise) {
          await activeCleanupPromise;
        }
      }
    };

    // Check active session on initialization (short-circuiting network getUser when anonymous)
    if (!inFlightInitialUserCheck) {
      let checkSettled = false;
      const checkPromiseRef: { current: Promise<void> | null } = { current: null };
      const checkInitialUser = async () => {
        try {
          const pendingCleanupMode = readPendingUserStoreCleanup();
          if (pendingCleanupMode !== null) {
            await clearLocalUserStores({
              wipeDeviceStorage: pendingCleanupMode === 'wipe',
            });
            if (pendingCleanupMode === 'wipe') {
              set({ ...SIGNED_OUT_AUTH_STATE, isLoading: false });
              lastKnownUserId = null;
            } else if (!get().user) {
              lastKnownUserId = null;
            }
          }
          let sessionUser: User | null = null;
          if (typeof supabase.auth.getSession === 'function') {
            const { data: sessionData } = await supabase.auth.getSession();
            sessionUser = sessionData?.session?.user ?? null;
            const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (!sessionUser && (!get().user || !isOffline)) {
              await cleanPreviousUserStoresIfSwitched(null);
              syncAuthCookieHint(false);
              set({ user: null, profile: null, pendingProfileUpdates: null, isLoading: false });
              return;
            }
          }
          const {
            data: { user },
            error,
          } = await supabase.auth.getUser();
          if (
            (error || !user) &&
            typeof navigator !== 'undefined' &&
            navigator.onLine === false &&
            get().user
          ) {
            set({ isLoading: false });
            return;
          }
          const resolvedUser =
            user ??
            (error && !isDefinitiveAuthInvalidError(error)
              ? (sessionUser ?? get().user)
              : null);
          await cleanPreviousUserStoresIfSwitched(resolvedUser);
          set((state) => ({
            user: resolvedUser,
            profile: resolvedUser
              ? state.profile?.id === resolvedUser.id
                ? state.profile
                : null
              : null,
            pendingProfileUpdates: resolvedUser
              ? extractPendingProfileEntry(state.pendingProfileUpdates, resolvedUser.id)
              : null,
            isLoading: false,
          }));
          syncAuthCookieHint(Boolean(resolvedUser));
          if (resolvedUser) {
            get().fetchProfile();
          }
        } catch {
          if (get().user) {
            set({ isLoading: false });
          } else {
            set({ user: null, profile: null, isLoading: false });
          }
        } finally {
          checkSettled = true;
          if (inFlightInitialUserCheck === checkPromiseRef.current) {
            inFlightInitialUserCheck = null;
          }
        }
      };
      checkPromiseRef.current = checkInitialUser();
      if (!checkSettled) {
        inFlightInitialUserCheck = checkPromiseRef.current;
      }
    }
    void inFlightInitialUserCheck;

    // Subscribe to auth state transitions
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event !== 'SIGNED_OUT' &&
        !session &&
        typeof navigator !== 'undefined' &&
        navigator.onLine === false &&
        get().user
      ) {
        set({ isLoading: false });
        return;
      }
      // Let checkInitialUser() authoritatively resolve the initial session state when online;
      // GoTrueClient._emitInitialSession can emit ('INITIAL_SESSION', null) on transient
      // network/reload aborts or duplicate ('INITIAL_SESSION', session) while bootstrap is in flight.
      if (event === 'INITIAL_SESSION' && (!session || inFlightInitialUserCheck !== null)) {
        return;
      }
      const user = session?.user ?? null;
      const currentCachedId = get().user?.id ?? lastKnownUserId;
      const needsStoreCleanup = Boolean(currentCachedId && currentCachedId !== (user?.id ?? null));

      if (event === 'SIGNED_OUT') {
        clearConsumedRecoveryMarker(currentCachedId);
      }

      syncAuthCookieHint(Boolean(user));

      if (needsStoreCleanup) {
        markPendingUserStoreCleanup(false);
        set((state) => ({
          user: null,
          profile: null,
          pendingProfileUpdates: null,
          isLoading: Boolean(user),
          isPasswordRecovery:
            event === 'PASSWORD_RECOVERY'
              ? true
              : event === 'SIGNED_OUT'
                ? false
                : state.isPasswordRecovery,
        }));
        void cleanPreviousUserStoresIfSwitched(user).then(() => {
          set({ user, isLoading: false });
          if (user) {
            get().fetchProfile();
          }
        });
        return;
      }

      lastKnownUserId = user?.id ?? null;
      set((state) => ({
        user,
        isLoading: false,
        isPasswordRecovery:
          event === 'PASSWORD_RECOVERY'
            ? true
            : event === 'SIGNED_OUT'
              ? false
              : state.isPasswordRecovery,
      }));
      if (user) {
        get().fetchProfile();
        if (
          event === 'TOKEN_REFRESHED' &&
          typeof window !== 'undefined' &&
          typeof window.dispatchEvent === 'function'
        ) {
          window.dispatchEvent(
            new CustomEvent('bookarium:auth-token-refreshed', { detail: { userId: user.id } })
          );
        }
      } else {
        set({ profile: null, pendingProfileUpdates: null });
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  },

  verifyActiveSessionValidity: async (options) => {
    const currentUser = get().user;
    if (!currentUser?.id) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return true;
    }

    const supabase = createClient();
    const getUserFn = supabase.auth?.getUser;
    if (
      typeof getUserFn !== 'function' ||
      (process.env.NODE_ENV === 'test' && !('mock' in getUserFn))
    ) {
      return true;
    }

    const now = Date.now();
    if (
      !options?.force &&
      !inFlightSessionCheck &&
      lastSessionCheckAtMs > 0 &&
      now - lastSessionCheckAtMs < SESSION_VALIDITY_CHECK_COOLDOWN_MS
    ) {
      return true;
    }

    if (inFlightSessionCheck) {
      return inFlightSessionCheck;
    }

    lastSessionCheckAtMs = now;
    inFlightSessionCheck = (async () => {
      try {
        const result = await getUserFn.call(supabase.auth);
        const error = result?.error;
        if (error && isDefinitiveAuthInvalidError(error)) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          await resetClientAuthState(set, {
            userId: currentUser.id,
            wipeDeviceStorage: false,
          });
          return false;
        }
        return true;
      } catch (err: unknown) {
        if (isDefinitiveAuthInvalidError(err)) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          await resetClientAuthState(set, {
            userId: currentUser.id,
            wipeDeviceStorage: false,
          });
          return false;
        }
        return true;
      } finally {
        inFlightSessionCheck = null;
      }
    })();

    return inFlightSessionCheck;
  },

  reconcileClientSessionOrigin: async () => {
    if (!hasClientIpSyncCookie()) return;
    clearClientIpSyncCookie();

    const state = get();
    if (!state.user?.id || state.isPasswordRecovery) return;
    if (
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).has('recovery')
    ) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const supabase = createClient();
    const refreshFn = supabase.auth?.refreshSession;
    if (
      typeof refreshFn !== 'function' ||
      (process.env.NODE_ENV === 'test' && !('mock' in refreshFn))
    ) {
      return;
    }

    const now = Date.now();
    if (
      !inFlightClientIpSync &&
      lastClientIpSyncAtMs > 0 &&
      now - lastClientIpSyncAtMs < CLIENT_IP_SYNC_COOLDOWN_MS
    ) {
      return;
    }
    if (inFlightClientIpSync) {
      await inFlightClientIpSync;
      return;
    }

    lastClientIpSyncAtMs = now;
    inFlightClientIpSync = (async () => {
      try {
        await refreshFn.call(supabase.auth);
      } catch {
        // Best-effort browser IP/User-Agent reconciliation; never disrupt an active login
      } finally {
        inFlightClientIpSync = null;
      }
    })();

    await inFlightClientIpSync;
  },

  openAuthModal: (view = 'sign_in') => {
    set({ isAuthModalOpen: true, authModalView: view, error: null, statusMessage: null });
  },

  closeAuthModal: () => {
    set({ isAuthModalOpen: false, error: null, statusMessage: null });
  },

  setAuthModalView: (view) => {
    set({ authModalView: view, error: null, statusMessage: null });
  },

  clearPasswordRecovery: () => {
    set({ isPasswordRecovery: false });
  },

  verifyPasswordRecoverySession: async () => {
    try {
      const supabase = createClient();
      const aalApi = supabase.auth.mfa?.getAuthenticatorAssuranceLevel;
      const aalResult =
        typeof aalApi === 'function' ? await aalApi() : null;
      const authMethods = aalResult?.data?.currentAuthenticationMethods;

      let resolvedUser = get().user;
      if (!resolvedUser?.recovery_sent_at && typeof supabase.auth.getUser === 'function') {
        const { data } = await supabase.auth.getUser();
        if (data?.user) {
          resolvedUser = data.user;
          set({ user: data.user });
        }
      }

      if (!resolvedUser) {
        if (get().isPasswordRecovery) {
          set({ isPasswordRecovery: false });
        }
        return false;
      }

      const consumedSentAt = readConsumedRecoverySentAt(resolvedUser.id);
      const isVerified = isRecoverySessionAmrVerified({
        authMethods,
        recoverySentAt: resolvedUser.recovery_sent_at,
        consumedRecoverySentAt: consumedSentAt,
      });

      if (isVerified) {
        set({ isPasswordRecovery: true });
        return true;
      }

      if (get().isPasswordRecovery) {
        set({ isPasswordRecovery: false });
      }
      return false;
    } catch {
      if (get().isPasswordRecovery) {
        set({ isPasswordRecovery: false });
      }
      return false;
    }
  },

  verifyDeletionSession: async () => {
    try {
      const supabase = createClient();
      const aalApi = supabase.auth.mfa?.getAuthenticatorAssuranceLevel;
      const aalResult = typeof aalApi === 'function' ? await aalApi() : null;
      const authMethods = aalResult?.data?.currentAuthenticationMethods;
      return isDeletionSessionAmrVerified({ authMethods });
    } catch {
      return false;
    }
  },

  setError: (error) => {
    set({ error });
  },

  setStatusMessage: (statusMessage) => {
    set({ statusMessage });
  },

  signInWithPassword: async (email, password, captchaToken) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    set((state) => ({
      user: data.user,
      isAuthModalOpen: false,
      statusMessage: null,
      pendingProfileUpdates: extractPendingProfileEntry(
        state.pendingProfileUpdates,
        data.user?.id ?? null
      ),
    }));
    get().fetchProfile();
    return { error: null, user: data.user };
  },

  signUpWithPassword: async (email, password, fullName, captchaToken) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const redirectTo = buildAuthRedirectUrl('/auth/callback');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName || '',
          display_name: fullName || '',
        },
        emailRedirectTo: redirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) {
      set({ error: error.message });
      return { user: null, session: null, needsEmailConfirmation: false, error };
    }

    const hasSession = !!data.session;
    if (hasSession) {
      set((state) => ({
        user: data.user,
        isAuthModalOpen: false,
        statusMessage: null,
        pendingProfileUpdates: extractPendingProfileEntry(
          state.pendingProfileUpdates,
          data.user?.id ?? null
        ),
      }));
      get().fetchProfile();
    }
    return {
      user: data.user,
      session: data.session,
      needsEmailConfirmation: !hasSession,
      error: null,
    };
  },

  resendVerificationEmail: async (email: string, captchaToken?: string) => {
    set({ error: null });
    const supabase = createClient();
    const redirectTo = buildAuthRedirectUrl('/auth/callback');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: redirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    return { error: null };
  },

  signInWithOtp: async (email, captchaToken) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const redirectTo = buildAuthRedirectUrl('/auth/callback');
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    return { error: null };
  },

  signInWithOAuth: async (provider) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const currentPath =
      typeof window !== 'undefined'
        ? sanitizeRedirectPath(`${window.location.pathname}${window.location.search}`)
        : '/';
    const callbackPath =
      currentPath !== '/'
        ? `/auth/callback?next=${encodeURIComponent(currentPath)}`
        : '/auth/callback';
    const redirectTo = buildAuthRedirectUrl(callbackPath);
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
      },
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    return { error: null };
  },

  linkOAuthIdentity: async (provider) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const redirectTo = buildAuthRedirectUrl(
      `/auth/callback?next=${encodeURIComponent(`${ROUTES.ACCOUNT}?tab=security`)}`
    );
    const { error } = await supabase.auth.linkIdentity({
      provider,
      options: {
        redirectTo,
      },
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    return { error: null };
  },

  unlinkOAuthIdentity: async (provider) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const currentUser = get().user;
    if (!currentUser) {
      const noUserError = { message: 'No active user session found' } as AuthError;
      set({ error: noUserError.message });
      return { error: noUserError };
    }

    let identities: UserIdentity[] = currentUser.identities ?? [];
    if (identities.length === 0 && typeof supabase.auth.getUserIdentities === 'function') {
      const { data: identitiesData } = await supabase.auth.getUserIdentities();
      identities = identitiesData?.identities ?? [];
    }

    const providers = Array.isArray(currentUser.app_metadata?.providers)
      ? (currentUser.app_metadata.providers as string[])
      : [];
    const totalAuthMethods = Math.max(identities.length, providers.length);
    if (totalAuthMethods < 2) {
      const lockoutError = {
        message:
          'Set an account password first before disconnecting Google so you do not lose access to your account.',
      } as AuthError;
      set({ error: lockoutError.message });
      return { error: lockoutError };
    }

    const targetIdentity = identities.find((id) => id.provider === provider);
    if (!targetIdentity) {
      const missingError = {
        message: `No linked ${provider} account found.`,
      } as AuthError;
      set({ error: missingError.message });
      return { error: missingError };
    }

    const { error } = await supabase.auth.unlinkIdentity(targetIdentity);
    if (error) {
      set({ error: error.message });
      return { error };
    }

    const remainingIdentities = identities.filter((id) => id.provider !== provider);
    const remainingProviders = providers.filter((p) => p !== provider);
    set((state) => ({
      user: state.user
        ? {
            ...state.user,
            identities: remainingIdentities,
            app_metadata: {
              ...state.user.app_metadata,
              providers: remainingProviders,
            },
          }
        : null,
    }));

    if (typeof supabase.auth.getUser === 'function') {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user) {
          set({ user: data.user });
        }
      } catch {
        // Non-blocking refresh
      }
    }

    return { error: null };
  },

  signOut: async (scope = 'local') => {
    const { user } = get();
    if (user?.id) {
      try {
        const [{ useBookshelfStore }, { useAnnotationStore }] = await Promise.all([
          import('@/stores/useBookshelfStore'),
          import('@/stores/useAnnotationStore'),
        ]);
        await Promise.all([
          useBookshelfStore.getState().flushOutbox(user.id),
          useAnnotationStore.getState().flushOutbox(user.id),
        ]);
      } catch {
        // Non-blocking fallback
      }
    }

    try {
      const supabase = createClient();
      await supabase.auth.signOut({ scope });
    } finally {
      await resetClientAuthState(set, {
        userId: user?.id,
        wipeDeviceStorage: false,
      });
    }
  },

  signOutOtherDevices: async () => {
    const currentUser = get().user;
    if (!currentUser) {
      return { error: new Error('Not signed in.') };
    }

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) {
        return { error };
      }
      const isStillValid = await get().verifyActiveSessionValidity({ force: true });
      if (!isStillValid) {
        return {
          error: new Error('Your session on this device has already ended. Please sign in again.'),
        };
      }
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  listActiveSessions: async () => {
    const currentUser = get().user;
    if (!currentUser) {
      return { sessions: [], error: null };
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('get_active_sessions');
      if (error) {
        if (isRpcUnavailableError(error, 'get_active_sessions')) {
          return { sessions: [], error: null, isRpcUnavailable: true };
        }
        return {
          sessions: [],
          error: new Error(error.message || 'Unable to load active device sessions.'),
        };
      }

      const sessions: ActiveUserSession[] = Array.isArray(data)
        ? data.map((row) => ({
            id: String(row.id),
            userAgent: typeof row.user_agent === 'string' ? row.user_agent : null,
            ipAddress: typeof row.ip_address === 'string' ? row.ip_address : null,
            createdAt: typeof row.created_at === 'string' ? row.created_at : null,
            updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
            refreshedAt: typeof row.refreshed_at === 'string' ? row.refreshed_at : null,
            notAfter: typeof row.not_after === 'string' ? row.not_after : null,
            isCurrent: Boolean(row.is_current),
          }))
        : [];

      if (sessions.length === 0 || !sessions.some((s) => s.isCurrent)) {
        const isStillValid = await get().verifyActiveSessionValidity({ force: true });
        if (!isStillValid) {
          return {
            sessions: [],
            error: new Error('Your session on this device has ended. Please sign in again.'),
          };
        }
      }

      return { sessions, error: null };
    } catch (err: unknown) {
      return {
        sessions: [],
        error: err instanceof Error ? err : new Error(String(err)),
      };
    }
  },

  revokeSession: async (sessionId: string) => {
    const currentUser = get().user;
    if (!currentUser) {
      return { error: new Error('Not signed in.') };
    }
    if (!sessionId) {
      return { error: new Error('Invalid session identifier.') };
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('revoke_user_session', {
        target_session_id: sessionId,
      });
      if (error) {
        return { error: new Error(error.message || 'Failed to revoke device session.') };
      }
      if (data === false) {
        return {
          error: new Error('This device session had already ended. Refreshing your device list.'),
        };
      }
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  fetchProfile: () => {
    const currentUser = get().user;
    if (!currentUser) return Promise.resolve();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve();

    const targetUserId = currentUser.id;
    const pendingBeforeJoin = extractPendingProfileEntry(get().pendingProfileUpdates, targetUserId);
    if (inFlightProfileFetchByUser.has(targetUserId) && pendingBeforeJoin) {
      dirtyProfileSyncUsers.add(targetUserId);
    }

    return coalesceInFlightByUser(
      inFlightProfileFetchByUser,
      targetUserId,
      async () => {
        const { user, pendingProfileUpdates } = get();
        if (!user || user.id !== targetUserId) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

        try {
          const supabase = createClient();

          if (pendingProfileUpdates) {
            const validEntry = extractPendingProfileEntry(pendingProfileUpdates, user.id);
            if (!validEntry) {
              // Discard untagged legacy or cross-account pending profile updates immediately
              set((s) =>
                s.pendingProfileUpdates === pendingProfileUpdates
                  ? { pendingProfileUpdates: null }
                  : {}
              );
            } else {
              const { error: flushErr } = await supabase
                .from('profiles')
                .update(validEntry.patch)
                .eq('id', user.id);
              if (!flushErr) {
                set((s) =>
                  s.pendingProfileUpdates === pendingProfileUpdates
                    ? { pendingProfileUpdates: null }
                    : {}
                );
              }
            }
          }

          let profileData: Profile | null = null;
          let profileFetchError: unknown = null;

          if (typeof supabase.rpc === 'function') {
            try {
              const rpcRes = await supabase.rpc('get_own_profile');
              const rpcErr = extractSupabaseError(rpcRes);
              if (!rpcErr && rpcRes && 'data' in rpcRes) {
                const rawRow = Array.isArray(rpcRes.data) ? rpcRes.data[0] : rpcRes.data;
                if (rawRow && typeof rawRow === 'object') {
                  profileData = rawRow as Profile;
                }
              } else if (rpcErr) {
                profileFetchError = rpcErr;
              }
            } catch {
              // Fall back to direct profiles query when RPC is unavailable in mocks/legacy setups
            }
          }

          if (!profileData) {
            const { data, error } = await supabase
              .from('profiles')
              .select(
                'id, username, display_name, bio, bio_book_id, bio_book_title, bio_book_author, is_public, show_streak, show_challenge, show_bookshelves, show_saved_books, show_custom_shelves, created_at, updated_at'
              )
              .eq('id', user.id)
              .single();
            if (!error && data) {
              profileData = data as Profile;
              profileFetchError = null;
            } else {
              profileFetchError = error;
            }
          }

          if (!profileFetchError && profileData) {
            lastProfileSyncByUser.set(user.id, Date.now());
            set({ profile: profileData });
            try {
              const { reconcileCloudPreferencesWithLocal } = await import('@/lib/preferences-sync');
              reconcileCloudPreferencesWithLocal(profileData);
            } catch {
              // Non-blocking fallback
            }
          }
        } catch {
          // Non-blocking fallback
        }
      },
      dirtyProfileSyncUsers
    );
  },

  syncWithCloud: async (userId?: string, options?: { minSyncIntervalMs?: number }) => {
    const targetUserId = userId || get().user?.id;
    if (!targetUserId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    try {
      const pending = get().pendingProfileUpdates;
      const validPending = extractPendingProfileEntry(pending, targetUserId);
      const hasPending = Boolean(validPending);
      const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;

      if (pending && !validPending) {
        set((s) => (s.pendingProfileUpdates === pending ? { pendingProfileUpdates: null } : {}));
      }

      if (minSyncIntervalMs > 0 && !hasPending && !dirtyProfileSyncUsers.has(targetUserId)) {
        const lastSyncAt = lastProfileSyncByUser.get(targetUserId);
        if (lastSyncAt !== undefined && Date.now() - lastSyncAt < minSyncIntervalMs) {
          return;
        }
      }

      if (validPending && targetUserId !== get().user?.id) {
        lastProfileSyncByUser.delete(targetUserId);
        const supabase = createClient();
        const { error } = await supabase
          .from('profiles')
          .update(validPending.patch)
          .eq('id', targetUserId);
        if (!error) {
          set((s) =>
            s.pendingProfileUpdates === pending ? { pendingProfileUpdates: null } : {}
          );
        }
      }
      if (hasPending) {
        lastProfileSyncByUser.delete(targetUserId);
      }
      await get().fetchProfile();
    } catch {
      // Non-blocking fallback
    }
  },

  updateProfile: async (updates) => {
    const { user } = get();
    if (!user) return { error: new Error('User not logged in') };

    let normalizedUsername = updates.username;
    if (updates.username !== undefined) {
      if (updates.username === null || updates.username.trim() === '') {
        normalizedUsername = null;
      } else {
        const trimmed = updates.username.trim().toLowerCase();
        const validation = validateUsername(trimmed);
        if (!validation.isValid) {
          return { error: new Error(validation.error || 'Invalid username') };
        }
        normalizedUsername = trimmed;
      }
    }

    const rawPayload = {
      ...updates,
      ...(updates.username !== undefined ? { username: normalizedUsername } : {}),
      updated_at: new Date().toISOString(),
    };
    const payload =
      sanitizeProfileUpdatePayload(rawPayload as Record<string, unknown>) || {
        updated_at: rawPayload.updated_at,
      };

    const mergeProfile = (current: Profile | null): Profile =>
      ({ ...(current || { id: user.id }), ...payload }) as Profile;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set((state) => {
        const existingPatch =
          state.pendingProfileUpdates?.userId === user.id
            ? state.pendingProfileUpdates.patch
            : {};
        return {
          profile: mergeProfile(state.profile),
          pendingProfileUpdates: {
            userId: user.id,
            patch: {
              ...existingPatch,
              ...payload,
            },
          },
          error: null,
        };
      });
      lastProfileSyncByUser.delete(user.id);
      if (inFlightProfileFetchByUser.has(user.id)) {
        dirtyProfileSyncUsers.add(user.id);
      }
      return { error: null };
    }

    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('profiles')
        .update(payload)
        .eq('id', user.id);

      if (error) {
        set({ error: error.message });
        return { error: new Error(error.message) };
      }

      lastProfileSyncByUser.delete(user.id);
      set((state) => ({
        profile: mergeProfile(state.profile),
      }));

      if (updates.username !== undefined || updates.display_name !== undefined) {
        try {
          const { useFellowshipStore } = await import('./useFellowshipStore');
          await useFellowshipStore.getState().fetchFellowshipData(user.id);
          const { useAnnotationStore } = await import('./useAnnotationStore');
          useAnnotationStore.getState().enrichFellowAnnotations();
        } catch {
          // Non-blocking sync
        }
      }

      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  resetPasswordForEmail: async (email, captchaToken) => {
    set({ error: null, statusMessage: null });
    const supabase = createClient();
    const redirectTo = buildAuthRedirectUrl(
      `/auth/callback?next=${encodeURIComponent(`${ROUTES.ACCOUNT}?tab=security&recovery=true`)}`
    );
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
      ...(captchaToken ? { captchaToken } : {}),
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    clearConsumedRecoveryMarker(get().user?.id);
    return { error: null };
  },

  updatePassword: async (newPassword, currentPassword, captchaToken) => {
    set({ error: null });
    const supabase = createClient();
    const wasPasswordRecovery = get().isPasswordRecovery;

    if (currentPassword !== undefined) {
      const email = get().user?.email;
      if (!email) {
        const noUserError = { message: 'No active user session found' } as AuthError;
        set({ error: noUserError.message });
        return { error: noUserError };
      }
      if (currentPassword === newPassword) {
        const samePwdError = {
          message: 'New password must be different from your current password.',
        } as AuthError;
        set({ error: samePwdError.message });
        return { error: samePwdError };
      }
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
        ...(captchaToken ? { options: { captchaToken } } : {}),
      });
      if (verifyError) {
        const resolvedError = isInvalidPasswordCredentialsError(verifyError)
          ? ({
              ...verifyError,
              message: 'Current password is incorrect.',
            } as AuthError)
          : verifyError;
        set({ error: resolvedError.message });
        return { error: resolvedError };
      }
    }

    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      set({ error: error.message });
      return { error };
    }
    if (currentPassword === undefined && wasPasswordRecovery) {
      const targetUser = data?.user ?? get().user;
      markRecoveryConsumed(targetUser?.id, targetUser?.recovery_sent_at);
    }
    set((state) => {
      const baseUser = data?.user ?? state.user;
      if (!baseUser) {
        return { isPasswordRecovery: false };
      }
      const existingProviders = Array.isArray(baseUser.app_metadata?.providers)
        ? (baseUser.app_metadata.providers as string[])
        : [];
      const updatedProviders = existingProviders.includes('email')
        ? existingProviders
        : [...existingProviders, 'email'];
      return {
        isPasswordRecovery: false,
        user: {
          ...baseUser,
          app_metadata: {
            ...baseUser.app_metadata,
            providers: updatedProviders,
          },
        },
      };
    });
    return { error: null };
  },

  requestAccountDeletion: async (captchaToken) => {
    const { user } = get();
    if (!user?.email) return { error: { message: 'No active user session found' } as AuthError };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineMsg =
        'You appear to be offline. Connect to the internet to send an account deletion confirmation email.';
      set({ error: offlineMsg });
      return { error: { message: offlineMsg } as AuthError };
    }

    set({ error: null });
    const supabase = createClient();

    // Stamp server-side deletion challenge timestamp so routine Magic Link logins cannot satisfy delete_current_user()
    if (typeof supabase.rpc === 'function') {
      const challengeRes = await supabase.rpc('request_account_deletion_challenge');
      const challengeErr = extractSupabaseError(challengeRes);
      if (challengeErr) {
        const isMissingChallengeRpc =
          challengeErr.code === 'PGRST202' ||
          challengeErr.code === '42883' ||
          String(challengeErr.message || '').toLowerCase().includes('request_account_deletion_challenge');
        if (!isMissingChallengeRpc) {
          const msg = challengeErr.message || 'Unable to initiate account deletion verification.';
          set({ error: msg });
          return { error: { message: msg } as AuthError };
        }
      }
    }

    const redirectTo = buildAuthRedirectUrl(
      `/auth/callback?next=${encodeURIComponent('/auth/confirm-deletion')}`
    );
    const { error } = await supabase.auth.signInWithOtp({
      email: user.email,
      options: {
        emailRedirectTo: redirectTo,
        ...(captchaToken ? { captchaToken } : {}),
      },
    });

    if (error) {
      set({ error: error.message });
      return { error };
    }
    return { error: null };
  },

  deleteAccount: async () => {
    const { user } = get();
    if (!user) return { error: new Error('No active user session') };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        error: new Error(
          'You appear to be offline. Connect to the internet to permanently delete your account.'
        ),
      };
    }

    try {
      const supabase = createClient();

      // 1. Execute atomic single-transaction server-side erasure FIRST (purges all 11 user tables,
      // storage.objects, and auth.users atomically while enforcing fresh email OTP re-auth) and
      // fail closed on any RPC error so partial client-side wipes never occur.
      let rpcError: { code?: string; message?: string } | null = null;
      try {
        const rpcResult = await supabase.rpc('delete_current_user');
        rpcError = extractSupabaseError(rpcResult);
      } catch (rpcException: unknown) {
        const message =
          rpcException instanceof Error ? rpcException.message : String(rpcException);
        return { error: new Error(message || 'Account deletion failed. Please try again.') };
      }

      if (rpcError) {
        return {
          error: new Error(rpcError.message || 'Account deletion failed. Please try again.'),
        };
      }

      // 2. Best-effort global session revocation (delete_current_user() already cascades auth.users),
      // then wipe all local persisted user stores, IndexedDB books/covers, and browser caches
      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch {
        // Non-blocking if auth.users cascade already invalidated the JWT on GoTrue
      }
      await resetClientAuthState(set, {
        userId: user.id,
        wipeDeviceStorage: true,
      });
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  },

  clearGuestDeviceData: async () => {
    await resetClientAuthState(set, {
      userId: null,
      wipeDeviceStorage: true,
    });
  },
}),
    {
      name: 'bookarium-auth-profile',
      storage: createJSONStorage(() => safeLocalStorage),
      onRehydrateStorage: () => (state) => {
        if (state?.user) {
          syncAuthCookieHint(true);
        }
        if (state?.pendingProfileUpdates) {
          state.pendingProfileUpdates = extractPendingProfileEntry(
            state.pendingProfileUpdates,
            state.user?.id ?? null
          );
        }
      },
      partialize: (state) => ({
        user: sanitizePersistedAuthUser(state.user),
        profile: state.profile,
        pendingProfileUpdates: state.pendingProfileUpdates,
      }),
    }
  )
);