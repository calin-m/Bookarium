/**
 * @module src/stores/useAuthStore
 * @scope Authentication lifecycle, Cloudflare Turnstile forwarding, delegated profile/credential/session-challenge actions (`auth-profile-sync.ts`, `auth-credentials-actions.ts`), best-effort pre-sign-out write flush (`flushAllPendingWritesBeforeSignOut`), active session verification (`hasVerifiedCloudSyncSession`, `shouldVerifyCloudSession`, `verifyActiveCloudSession`), atomic fail-closed GDPR account deletion, minimized offline auth persistence, guest device wipe, and 4-layer Rule 9 parity.
 * @invariant Non-wipe `resetClientAuthState` teardown must clear all user collections (`customDefaults`, `customDefaultsUpdatedAt`, `speechVoiceURI`, `preferencesUpdatedAt`, plus `useThemeStore`/`useReaderStore` light baseline when `hadAuthenticatedUser` is true while leaving unauthenticated guest themes untouched), transient `sessionStorage` recovery keys (`bookarium_auto_heal_attempted`, `bookarium-chunk-reload-path`), and in-memory reader/catalog/palette LRU caches (`clearCanonicalIndexMapCache`, `clearClientCatalogHydrationCache`, `clearCoverPaletteCache`) BEFORE setting `user: null` while preserving IndexedDB `offline_books` and anonymous root `'/'` HTML (non-`_rsc` / non-`RSC: 1`) inside `bookarium-app-shell-*` Cache Storage, resetting reader and route shell warmups (`resetReaderShellWarmup`, `resetWarmedRouteShells`), clearing in-memory active session caches (`clearAccountSessionsCache`), and pruning sensitive/dynamic HTML/RSC (`/account*`, `/u/*`, `_rsc`, `RSC: 1`) entries; voluntary `signOut()` invokes best-effort `flushAllPendingWritesBeforeSignOut(user.id)` prior to auth session termination, inspects `{ error }` on `supabase.auth.signOut({ scope })`, and always falls back to `supabase.auth.signOut({ scope: 'local' })` when `{ scope: 'global' }` fails or throws so local `sb-*-auth-token` cookies are purged before `resetClientAuthState` runs in `finally` (and rethrows a descriptive error explaining whether local sign-out succeeded while remote revocation failed), whereas `deleteAccount()` invokes atomic `supabase.rpc('delete_current_user')` first without flushing writes and fails closed on any server error before canceling pending cloud debounce timers (`cancelAllPendingCloudDebounceTimers`), executing best-effort global revocation with a `{ scope: 'local' }` cookie-clearing fallback on failure, and invoking `resetClientAuthState({ wipeDeviceStorage: true })` (shared directly with zero server calls by guest `clearGuestDeviceData`, and broadcast to sibling open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'device-wipe'`), resetting auth session/profile state alongside all 8 user/preference Zustand stores (`useJurisdictionStore` preserved), all consumed-recovery markers (`clearConsumedRecoveryMarker(null)`), registered TanStack Query caches (`registerQueryClientClearer`), localStorage keys/quote caches, cookies, `bookarium-app-shell-*` and legacy `'bookarium-covers-v1'` Cache Storage (`clearServiceWorkerAppShellCaches`), shell warmups (`resetReaderShellWarmup`, `resetWarmedRouteShells`), and IndexedDB in lockstep (`Rule 9`).
 * @invariant Persist `STORAGE_KEYS.PENDING_STORE_CLEANUP` synchronously across teardowns so interrupted reloads finish cleanup in `initializeAuth()` without affecting offline signed-in sessions or guest users, scope `pendingProfileUpdates` to `{ userId, patch }` so account switches never flush another user's offline edits, sanitize persisted `bookarium-auth-profile` user and profile payloads via `sanitizePersistedAuthUser` and `sanitizePersistedAuthProfile` (`auth-payload-utils.ts`, stripping `deletion_requested_at`), and await module-scoped `waitForActiveLocalStoreCleanup()` / `prepareStoreForAuthenticatedUser()` barriers across interactive sign-in, sign-up, `onAuthStateChange`, and cloud sync transitions so rapid account switches never overwrite fresh sessions or overlap stores.
 * @invariant Delegate profile sync (`get_own_profile()`, `profileSyncController = createUserSyncController()`, write-only `flushPendingProfileUpdates`, `sanitizeProfileUpdatePayload`) via `createAuthProfileActions` and credential/OTP/session/reauthentication actions (`requestPasswordReauthentication()`, progressive `nonce` forwarding in `updatePassword()`, `request_account_deletion_challenge()`, `verifyDeletionSession()`, Turnstile forwarding, `try/catch` error normalization in `requestAccountDeletion`) via `createAuthCredentialsActions`, sequence `onAuthStateChange` store cleanups with monotonic `authTransitionSeq` guards alongside active module cleanup awaits so stale sign-outs never clobber rapid sign-ins, skip redundant `fetchProfile()` on `TOKEN_REFRESHED` when `profile.id === user.id` and throttle other auth-event profile syncs via `AUTH_EVENT_PROFILE_COOLDOWN_MS` (`15_000ms`), seed `lastSessionCheckAtMs` and broadcast `'session-verified'` on clean `checkInitialUser()` resolution, coordinate live session validity checks (supporting optional `minCooldownMs`) across open tabs via `BroadcastChannel('bookarium-sessions-sync')` `'session-verified'` timestamps (`SESSION_VALIDITY_CHECK_COOLDOWN_MS = 300_000`), match auth cookies strictly against `SUPABASE_AUTH_COOKIE_PATTERN` (excluding PKCE `*-code-verifier` cookies), skip redundant `document.cookie` writes inside `syncAuthCookieHint`, and verify `verifyActiveCloudSession` strictly read-only/coalesced via `coalesceInFlight`.
 * @rationale Ordering atomic `delete_current_user()` ahead of teardown eliminates partial-data wipes, pre-sign-out best-effort flushing preserves offline edits during clean logouts, minimizing `localStorage` payloads reduces PII exposure, and hydrating own preferences through `get_own_profile()` pairs with PostgreSQL column-level `profiles.preferences` locking.
 * @adr ADR-005, ADR-072, ADR-080, ADR-086, ADR-087
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { User, Session, AuthError } from '@supabase/supabase-js';
import { createClient, SUPABASE_AUTH_COOKIE_PATTERN } from '@/lib/supabase/client';
import type { Profile, Json } from '@/types/database.types';
import { STORAGE_KEYS } from '@/config/site-config';
import { resolveClientCookieSecureAttribute, safeLocalStorage } from '@/lib/safe-storage';
import { clearConsumedRecoveryMarker } from '@/lib/auth-recovery';
import type { ActiveUserSession } from '@/lib/session-device-parser';
import { coalesceInFlight } from '@/lib/bounded-lru';
import {
  coalesceInFlightByUser,
  createUserSyncController,
} from '@/lib/sync-primitives';
import {
  extractPendingProfileEntry,
  extractSupabaseError,
  isDefinitiveAuthInvalidError,
  sanitizePersistedAuthProfile,
  sanitizePersistedAuthUser,
  validateUsername,
  type AuthModalView,
  type PendingProfileUpdateEntry,
  type UsernameValidationResult,
} from '@/lib/auth-payload-utils';
import { createAuthProfileActions } from '@/lib/auth-profile-sync';
import { createAuthCredentialsActions } from '@/lib/auth-credentials-actions';

export { coalesceInFlightByUser };
export {
  sanitizePersistedAuthProfile,
  sanitizePersistedAuthUser,
  isDefinitiveAuthInvalidError,
  validateUsername,
  type AuthModalView,
  type PendingProfileUpdateEntry,
  type UsernameValidationResult,
};

export function syncAuthCookieHint(isAuthenticated: boolean): void {
  if (typeof document === 'undefined') return;
  try {
    const value = isAuthenticated ? 'authenticated' : 'guest';
    const existing =
      typeof document.cookie === 'string' &&
      document.cookie
        .split(';')
        .some((part) => part.trim() === `${STORAGE_KEYS.AUTH_HINT}=${value}`);
    if (existing) return;
    document.cookie = `${STORAGE_KEYS.AUTH_HINT}=${value}; path=/; max-age=2592000; SameSite=Lax${resolveClientCookieSecureAttribute()}`;
  } catch {
    // Non-blocking
  }
}

export function hasSupabaseAuthCookie(): boolean {
  if (typeof document === 'undefined' || typeof document.cookie !== 'string') {
    return false;
  }
  return document.cookie.split(';').some((part) => {
    const eqIndex = part.indexOf('=');
    const name = (eqIndex === -1 ? part : part.slice(0, eqIndex)).trim();
    return SUPABASE_AUTH_COOKIE_PATTERN.test(name);
  });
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
 * Shared pre-flight guard returning `true` when session verification is skipped
 * (e.g. unmocked test clients) or when `verifyActiveCloudSession` succeeds.
 */
export async function hasVerifiedCloudSyncSession(
  supabase: SessionVerifiableClient | null | undefined,
  userId: string
): Promise<boolean> {
  if (!shouldVerifyCloudSession(supabase)) {
    return true;
  }
  return verifyActiveCloudSession(supabase, userId);
}

const inFlightCloudSessionChecks = new WeakMap<object, Map<string, Promise<boolean>>>();

/**
 * Verifies that the browser Supabase client has an active, non-expired JWT session
 * matching `userId` before executing cloud store SELECT/UPSERT queries.
 * Coalesces concurrent checks per `(getSessionFn, userId)` in-flight so multi-store
 * `syncAllStoresWithCloud` waves share a single `getSession()` call.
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
  let clientChecks = inFlightCloudSessionChecks.get(getSessionFn);
  if (!clientChecks) {
    clientChecks = new Map<string, Promise<boolean>>();
    inFlightCloudSessionChecks.set(getSessionFn, clientChecks);
  }
  return coalesceInFlight(clientChecks, userId, async () => {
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
  });
}

export const SESSION_VALIDITY_CHECK_COOLDOWN_MS = 300_000;
const AUTH_EVENT_PROFILE_COOLDOWN_MS = 15_000;
const CLIENT_IP_SYNC_COOLDOWN_MS = 10_000;

let inFlightInitialUserCheck: Promise<void> | null = null;
let inFlightSessionCheck: Promise<boolean> | null = null;
let lastSessionCheckAtMs = 0;
let inFlightClientIpSync: Promise<void> | null = null;
let lastClientIpSyncAtMs = 0;
const profileSyncController = createUserSyncController();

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
  verifyActiveSessionValidity: (options?: { force?: boolean; minCooldownMs?: number }) => Promise<boolean>;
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
  flushPendingProfileUpdates: (userId: string) => Promise<void>;
  updateProfile: (updates: {
    display_name?: string;
    preferences?: Json;
    username?: string | null;
    bio?: string | null;
    bio_book_id?: number | null;
    bio_book_title?: string | null;
    bio_book_author?: string | null;
    is_public?: boolean;
    show_in_directory?: boolean;
    show_streak?: boolean;
    show_challenge?: boolean;
    show_bookshelves?: boolean;
    show_saved_books?: boolean;
    show_custom_shelves?: boolean;
  }) => Promise<{ error: Error | null }>;
  resetPasswordForEmail: (email: string, captchaToken?: string) => Promise<{ error: AuthError | null }>;
  requestPasswordReauthentication: () => Promise<{ error: AuthError | null }>;
  updatePassword: (
    newPassword: string,
    currentPassword?: string,
    captchaToken?: string,
    reauthNonce?: string
  ) => Promise<{ error: AuthError | null; otherSessionsRevoked?: boolean }>;
  requestAccountDeletion: (captchaToken?: string) => Promise<{ error: AuthError | null }>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  clearGuestDeviceData: () => Promise<void>;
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

const SESSIONS_BROADCAST_CHANNEL = 'bookarium-sessions-sync';
const DEVICE_WIPE_BROADCAST_TYPE = 'device-wipe';
const SESSION_VERIFIED_BROADCAST_TYPE = 'session-verified';
const authTabSenderId =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;

let moduleLastKnownUserId: string | null = null;
let activeCrossAccountCleanupPromise: Promise<void> | null = null;
let activeSessionResetToken: object | null = null;
let activeSessionResetPromise: Promise<void> | null = null;
let activeLocalCleanupState: {
  promise: Promise<void>;
  includesWipe: boolean;
  upgradeToWipe: boolean;
  hadAuthenticatedUser: boolean;
} | null = null;

function broadcastDeviceWipe(userId: string | null): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(SESSIONS_BROADCAST_CHANNEL);
    channel.postMessage({
      type: DEVICE_WIPE_BROADCAST_TYPE,
      userId,
      senderId: authTabSenderId,
    });
    channel.close();
  } catch {
    // Non-blocking fallback when BroadcastChannel is restricted
  }
}

function broadcastSessionVerified(userId: string, verifiedAtMs: number): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  try {
    const channel = new BroadcastChannel(SESSIONS_BROADCAST_CHANNEL);
    channel.postMessage({
      type: SESSION_VERIFIED_BROADCAST_TYPE,
      userId,
      verifiedAtMs,
      senderId: authTabSenderId,
    });
    channel.close();
  } catch {
    // Non-blocking fallback when BroadcastChannel is restricted
  }
}

export function hasActiveLocalStoreCleanup(): boolean {
  return Boolean(
    activeLocalCleanupState || activeSessionResetPromise || activeCrossAccountCleanupPromise
  );
}

export async function waitForActiveLocalStoreCleanup(): Promise<void> {
  while (
    activeLocalCleanupState ||
    activeSessionResetPromise ||
    activeCrossAccountCleanupPromise
  ) {
    const pending: Array<Promise<void>> = [];
    if (activeLocalCleanupState) pending.push(activeLocalCleanupState.promise);
    if (activeSessionResetPromise) pending.push(activeSessionResetPromise);
    if (activeCrossAccountCleanupPromise) pending.push(activeCrossAccountCleanupPromise);
    await Promise.allSettled(pending);
  }
}

export async function prepareStoreForAuthenticatedUser(
  nextUserId: string | null | undefined
): Promise<void> {
  const currentUserId = useAuthStore.getState().user?.id ?? moduleLastKnownUserId;
  if (currentUserId && nextUserId && currentUserId !== nextUserId) {
    profileSyncController.invalidateCooldown(currentUserId);
    moduleLastKnownUserId = nextUserId;
    if (!activeCrossAccountCleanupPromise) {
      activeCrossAccountCleanupPromise = clearLocalUserStores({
        wipeDeviceStorage: false,
        hadAuthenticatedUser: true,
      }).finally(() => {
        activeCrossAccountCleanupPromise = null;
      });
    }
    await activeCrossAccountCleanupPromise;
    useAuthStore.setState({ profile: null });
    return;
  }
  if (nextUserId) {
    moduleLastKnownUserId = nextUserId;
  }
  await waitForActiveLocalStoreCleanup();
}

const queryClientClearers = new Set<() => void>();

/**
 * Registers a client-side React Query cache reset callback executed during local session/device teardowns.
 */
export function registerQueryClientClearer(clearer: () => void): () => void {
  queryClientClearers.add(clearer);
  return () => {
    queryClientClearers.delete(clearer);
  };
}

async function cancelAllPendingCloudDebounceTimers(): Promise<void> {
  await Promise.allSettled([
    import('@/lib/preferences-sync').then((mod) => mod.cancelPendingPreferencesCloudSync()),
    import('@/lib/reader-cloud-sync').then((mod) => mod.clearAllPositionDebounceTimers()),
    import('@/lib/fellowship-cloud-sync').then((mod) => mod.clearAllSymposiumDebounceTimers()),
  ]);
}

async function resetClientAuthState(
  set: (partial: Partial<AuthState>) => void,
  options: { userId?: string | null; wipeDeviceStorage: boolean; broadcastWipe?: boolean }
): Promise<void> {
  const wasAuthenticated = Boolean(options.userId ?? moduleLastKnownUserId);
  moduleLastKnownUserId = null;
  lastSessionCheckAtMs = 0;
  lastClientIpSyncAtMs = 0;
  profileSyncController.invalidateCooldown(options.userId ?? undefined);
  clearConsumedRecoveryMarker(options.wipeDeviceStorage ? null : (options.userId ?? undefined));
  markPendingUserStoreCleanup(options.wipeDeviceStorage);
  syncAuthCookieHint(false);
  clearClientIpSyncCookie();

  if (options.wipeDeviceStorage) {
    set({ ...SIGNED_OUT_AUTH_STATE, isLoading: false });
    await clearLocalUserStores({ wipeDeviceStorage: true, hadAuthenticatedUser: wasAuthenticated });
    if (options.broadcastWipe !== false) {
      broadcastDeviceWipe(options.userId ?? null);
    }
    return;
  }

  if (activeSessionResetPromise) {
    return activeSessionResetPromise;
  }

  const resetToken = {};
  activeSessionResetToken = resetToken;
  activeSessionResetPromise = (async () => {
    try {
      await clearLocalUserStores({
        wipeDeviceStorage: false,
        hadAuthenticatedUser: wasAuthenticated,
      });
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
    const appShellKeys = cacheKeys.filter(
      (key) =>
        key.startsWith('bookarium-app-shell-') || (wipeAll && key === 'bookarium-covers-v1')
    );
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
              const isAnonymousRootShell =
                parsed.pathname === '/' &&
                !parsed.searchParams.has('_rsc') &&
                req.headers?.get?.('RSC') !== '1';
              if (isAnonymousRootShell) {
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

async function runSingleLocalStoreCleanupPass(
  wipeDeviceStorage: boolean,
  hadAuthenticatedUser = false
): Promise<void> {
  const localCleanupTasks: Array<() => Promise<unknown>> = [
    async () => {
      await cancelAllPendingCloudDebounceTimers();
    },
    async () => {
      queryClientClearers.forEach((clearer) => {
        try {
          clearer();
        } catch {
          // Non-blocking isolation across registered query caches
        }
      });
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
      const { clearPublicScholarProfileCache } = await import(
        '@/hooks/usePublicScholarProfile'
      );
      clearPublicScholarProfileCache();
    },
    async () => {
      const { clearAccountSessionsCache } = await import(
        '@/hooks/useAccountSessionsManager'
      );
      clearAccountSessionsCache();
    },
    async () => {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem('bookarium_auto_heal_attempted');
        sessionStorage.removeItem('bookarium-chunk-reload-path');
      }
    },
    async () => {
      const { clearCanonicalIndexMapCache } = await import('@/lib/reader-annotator');
      clearCanonicalIndexMapCache();
    },
    async () => {
      const { clearClientCatalogHydrationCache } = await import('@/lib/catalog/book-hydrator');
      clearClientCatalogHydrationCache();
    },
    async () => {
      const { clearCoverPaletteCache } = await import('@/lib/cover-palette');
      clearCoverPaletteCache();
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
        const { clearCachedBookPassages } = await import('@/hooks/useBookPassageShuffle');
        clearCachedBookPassages();
      },
      async () => {
        const { clearCachedQuotePool } = await import('@/hooks/queries/useBooks');
        clearCachedQuotePool();
      },
      async () => {
        await clearServiceWorkerAppShellCaches(true);
      },
      async () => {
        const { resetReaderShellWarmup } = await import('@/hooks/useOfflineBooks');
        resetReaderShellWarmup();
      },
      async () => {
        const { resetWarmedRouteShells } = await import('@/components/pwa/ServiceWorkerRegister');
        resetWarmedRouteShells();
      }
    );
  } else {
    localCleanupTasks.push(
      async () => {
        // Clear LWW sync timestamp, saved custom presets, and device narration voice on sign-out
        // so a subsequent account signing in on the same shared browser starts clean.
        const { usePreferencesStore } = await import('@/stores/usePreferencesStore');
        const preferencesStore = usePreferencesStore.getState();
        preferencesStore.setPreferencesUpdatedAt(null);
        preferencesStore.setCustomDefaults(null);
        preferencesStore.setCustomDefaultsUpdatedAt(null);
        preferencesStore.setSpeechVoiceURI(null);
      },
      async () => {
        if (hadAuthenticatedUser) {
          const { useThemeStore } = await import('@/stores/useThemeStore');
          const { useReaderStore } = await import('@/stores/useReaderStore');
          useThemeStore.getState().setTheme('light');
          useReaderStore.setState({ theme: 'light' });
        }
      },
      async () => {
        await clearServiceWorkerAppShellCaches(false);
      },
      async () => {
        const { resetReaderShellWarmup } = await import('@/hooks/useOfflineBooks');
        resetReaderShellWarmup();
      },
      async () => {
        const { resetWarmedRouteShells } = await import('@/components/pwa/ServiceWorkerRegister');
        resetWarmedRouteShells();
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

async function clearLocalUserStores(options: {
  wipeDeviceStorage: boolean;
  hadAuthenticatedUser?: boolean;
}): Promise<void> {
  markPendingUserStoreCleanup(options.wipeDeviceStorage);

  if (activeLocalCleanupState) {
    if (options.hadAuthenticatedUser) {
      activeLocalCleanupState.hadAuthenticatedUser = true;
    }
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
    hadAuthenticatedUser: Boolean(options.hadAuthenticatedUser),
  };
  activeLocalCleanupState = state;

  state.promise = (async () => {
    try {
      await runSingleLocalStoreCleanupPass(options.wipeDeviceStorage, state.hadAuthenticatedUser);
      while (state.upgradeToWipe) {
        state.upgradeToWipe = false;
        state.includesWipe = true;
        await runSingleLocalStoreCleanupPass(true, state.hadAuthenticatedUser);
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

    moduleLastKnownUserId = get().user?.id ?? null;
    let authTransitionSeq = 0;

    const cleanPreviousUserStoresIfSwitched = async (nextUser: User | null): Promise<void> => {
      const nextUserId = nextUser?.id ?? null;
      const currentCachedId = get().user?.id ?? moduleLastKnownUserId;
      if (currentCachedId && currentCachedId !== nextUserId) {
        profileSyncController.invalidateCooldown(currentCachedId);
        moduleLastKnownUserId = nextUserId;
        if (!activeCrossAccountCleanupPromise) {
          activeCrossAccountCleanupPromise = clearLocalUserStores({
            wipeDeviceStorage: false,
            hadAuthenticatedUser: true,
          }).finally(() => {
            activeCrossAccountCleanupPromise = null;
          });
        }
        await activeCrossAccountCleanupPromise;
      } else {
        moduleLastKnownUserId = nextUserId;
        await waitForActiveLocalStoreCleanup();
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
            const cleanupUserWasAuthenticated = Boolean(get().user?.id ?? moduleLastKnownUserId);
            await clearLocalUserStores({
              wipeDeviceStorage: pendingCleanupMode === 'wipe',
              hadAuthenticatedUser: cleanupUserWasAuthenticated,
            });
            if (pendingCleanupMode === 'wipe') {
              set({ ...SIGNED_OUT_AUTH_STATE, isLoading: false });
              moduleLastKnownUserId = null;
            } else if (!get().user) {
              moduleLastKnownUserId = null;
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
            if (!error && user) {
              const verifiedAtMs = Date.now();
              lastSessionCheckAtMs = Math.max(lastSessionCheckAtMs, verifiedAtMs);
              broadcastSessionVerified(user.id, verifiedAtMs);
            }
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
      const transitionSeq = ++authTransitionSeq;
      const user = session?.user ?? null;
      const currentCachedId = get().user?.id ?? moduleLastKnownUserId;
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
          if (transitionSeq !== authTransitionSeq) return;
          set({ user, isLoading: false });
          if (user) {
            get().fetchProfile();
          }
        });
        return;
      }

      if (activeCrossAccountCleanupPromise || activeLocalCleanupState) {
        moduleLastKnownUserId = user?.id ?? null;
        set((state) => ({
          user: null,
          isLoading: Boolean(user),
          isPasswordRecovery:
            event === 'PASSWORD_RECOVERY'
              ? true
              : event === 'SIGNED_OUT'
                ? false
                : state.isPasswordRecovery,
        }));
        void waitForActiveLocalStoreCleanup().then(() => {
          if (transitionSeq !== authTransitionSeq) return;
          set({ user, isLoading: false });
          if (user) {
            get().fetchProfile();
          } else {
            set({ profile: null, pendingProfileUpdates: null });
          }
        });
        return;
      }

      moduleLastKnownUserId = user?.id ?? null;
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
        if (event !== 'TOKEN_REFRESHED' || get().profile?.id !== user.id) {
          void get().syncWithCloud(user.id, {
            minSyncIntervalMs: AUTH_EVENT_PROFILE_COOLDOWN_MS,
          });
        }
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

    let deviceWipeChannel: BroadcastChannel | null = null;
    const handleAuthBroadcastMessage = (event: MessageEvent) => {
      const payload = event?.data as
        | { type?: unknown; userId?: unknown; senderId?: unknown; verifiedAtMs?: unknown }
        | undefined;
      if (!payload || payload.senderId === authTabSenderId) return;
      if (payload.type === SESSION_VERIFIED_BROADCAST_TYPE) {
        if (
          typeof payload.userId === 'string' &&
          payload.userId === get().user?.id &&
          typeof payload.verifiedAtMs === 'number' &&
          Number.isFinite(payload.verifiedAtMs)
        ) {
          const boundedMs = Math.min(payload.verifiedAtMs, Date.now());
          lastSessionCheckAtMs = Math.max(lastSessionCheckAtMs, boundedMs);
        }
        return;
      }
      if (payload.type !== DEVICE_WIPE_BROADCAST_TYPE) return;
      moduleLastKnownUserId = null;
      void resetClientAuthState(set, {
        userId: typeof payload.userId === 'string' ? payload.userId : null,
        wipeDeviceStorage: true,
        broadcastWipe: false,
      });
    };

    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        deviceWipeChannel = new BroadcastChannel(SESSIONS_BROADCAST_CHANNEL);
        deviceWipeChannel.addEventListener('message', handleAuthBroadcastMessage);
      } catch {
        deviceWipeChannel = null;
      }
    }

    return () => {
      subscription.unsubscribe();
      if (deviceWipeChannel) {
        try {
          deviceWipeChannel.removeEventListener('message', handleAuthBroadcastMessage);
          deviceWipeChannel.close();
        } catch {
          // Non-blocking cleanup
        }
      }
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
    const effectiveCooldownMs = options?.minCooldownMs ?? SESSION_VALIDITY_CHECK_COOLDOWN_MS;
    if (
      !options?.force &&
      !inFlightSessionCheck &&
      lastSessionCheckAtMs > 0 &&
      now - lastSessionCheckAtMs < effectiveCooldownMs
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
        const verifiedAtMs = Date.now();
        lastSessionCheckAtMs = Math.max(lastSessionCheckAtMs, verifiedAtMs);
        broadcastSessionVerified(currentUser.id, verifiedAtMs);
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

  setError: (error) => {
    set({ error });
  },

  setStatusMessage: (statusMessage) => {
    set({ statusMessage });
  },

  ...createAuthCredentialsActions(set, get, { prepareStoreForAuthenticatedUser }),
  ...createAuthProfileActions(set, get, profileSyncController),

  signOut: async (scope = 'local') => {
    const { user } = get();
    if (user?.id) {
      try {
        const { flushAllPendingWritesBeforeSignOut } = await import('@/lib/sync-utils');
        await flushAllPendingWritesBeforeSignOut(user.id);
      } catch {
        // Non-blocking fallback
      }
    }

    try {
      const supabase = createClient();
      let signOutError: { code?: string; message?: string } | null = null;
      let thrownError: unknown = null;
      try {
        const signOutResult = await supabase.auth.signOut({ scope });
        signOutError = extractSupabaseError(signOutResult);
      } catch (err: unknown) {
        thrownError = err;
      }

      if (thrownError !== null || signOutError !== null) {
        if (scope === 'global') {
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // Non-blocking fallback so local sb-*-auth-token cookies are purged
          }
        }
        if (thrownError !== null) {
          if (scope === 'global') {
            const detail =
              thrownError instanceof Error && thrownError.message
                ? thrownError.message.trim()
                : '';
            throw new Error(
              `Signed out on this browser, but failed to revoke sessions on other devices${detail ? `: ${detail}` : '.'}`
            );
          }
          throw thrownError;
        }
        const detail = signOutError?.message ? signOutError.message.trim() : '';
        throw new Error(
          scope === 'global'
            ? `Signed out on this browser, but failed to revoke sessions on other devices${detail ? `: ${detail}` : '.'}`
            : detail || 'Failed to sign out from this browser.'
        );
      }
    } finally {
      await resetClientAuthState(set, {
        userId: user?.id,
        wipeDeviceStorage: false,
      });
    }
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

      // 1. Execute atomic single-transaction server-side erasure FIRST (purges all 12 user tables,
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

      // 2. Cancel armed cloud sync debounce timers before revoking session & tearing down local state
      await cancelAllPendingCloudDebounceTimers();

      // 3. Best-effort global session revocation (delete_current_user() already cascades auth.users),
      // falling back to local cookie purge if global logout throws or returns an error,
      // then wipe all local persisted user stores, IndexedDB books/covers, and browser caches
      let globalSignOutFailed = false;
      try {
        const signOutResult = await supabase.auth.signOut({ scope: 'global' });
        if (extractSupabaseError(signOutResult)) {
          globalSignOutFailed = true;
        }
      } catch {
        // Non-blocking if auth.users cascade already invalidated the JWT on GoTrue
        globalSignOutFailed = true;
      }
      if (globalSignOutFailed) {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // Non-blocking local fallback so sb-*-auth-token cookies are purged
        }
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
        if (state?.profile) {
          state.profile = sanitizePersistedAuthProfile(state.profile);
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
        profile: sanitizePersistedAuthProfile(state.profile),
        pendingProfileUpdates: state.pendingProfileUpdates,
      }),
    }
  )
);