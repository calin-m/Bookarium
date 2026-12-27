'use client';

/**
 * @module src/app/providers
 * @scope Client runtime provider orchestrating TanStack Query defaults, global Framer Motion `MotionConfig` accessibility, per-request `CspNonceContext` propagation, synchronous jurisdiction/theme initialization, auth notice consumption, online/focus/interval session validity polling, automation-filtered `@vercel/analytics/next` telemetry, and multi-store cloud sync triggers.
 * @invariant Hydrate `initializeJurisdiction` and `initializeTheme` synchronously during initial state setup, expose the per-request SSR CSP nonce strictly in memory via `CspNonceContext` (`useCspNonce`), register `queryClient.clear()` with `registerQueryClientClearer` so auth teardowns purge cached React Query entries cleanly without circular imports, subscribe to read-only cross-tab preference sync via `subscribeCrossTabPreferencesSync()`, wrap rendered client overlays inside `<MotionConfig reducedMotion="user">` while latching `hasOpenedAuthModal` so lazy-loaded `AuthModal` completes exit animations, configure `QueryClient` with `refetchOnWindowFocus: false` and `refetchOnReconnect: false`, honor passive visibility sync cooldown (`VISIBILITY_SYNC_COOLDOWN_MS = 300_000ms` forwarded as `{ minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS }` on `lastSyncTimeRef`), sequence `online` reconnects through `verifyActiveSessionValidity({ minCooldownMs: ONLINE_SESSION_CHECK_COOLDOWN_MS })` (`15_000ms`) before invoking `syncAllStoresWithCloud`, gate `bookarium:auth-token-refreshed` syncs behind visible-tab and `VISIBILITY_SYNC_COOLDOWN_MS`, trigger `verifyActiveSessionValidity` on `visibilitychange` (`visible`) and visible-tab `SESSION_HEARTBEAT_INTERVAL_MS` (`600_000ms`) intervals while gating `syncAllStoresWithCloud` behind `hasActiveLocalStoreCleanup()` / `waitForActiveLocalStoreCleanup()` (passing `{ authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS }` on bootstrap mount vs. `{ minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS, authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS }` on `bookarium:auth-token-refreshed`), filter out headless `navigator.webdriver` sessions inside `@vercel/analytics/next` and `@vercel/speed-insights/next` (`sampleRate={0.1}`) `beforeSend`, and consume one-time `auth_notice` / `auth_error` / `account_deleted=true` URL params via `window.history.replaceState` without stacking `AuthModal` sign-in prompts over already signed-in sessions (surfacing a dismissible `account-deleted-notice` confirmation banner for unauthenticated redirects from `/auth/confirm-deletion`).
 * @rationale Consolidating session lifecycle listeners, token-refresh events (`bookarium:auth-token-refreshed`), CSP nonce distribution, and reconnect outbox synchronization in a single client boundary keeps Zustand stores decoupled from DOM/window listeners.
 * @adr ADR-005, ADR-022, ADR-069, ADR-072, ADR-080, ADR-086
 */

import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { MotionConfig } from 'framer-motion';
import { CheckCircle2, X } from 'lucide-react';
import {
  useAuthStore,
  hasActiveLocalStoreCleanup,
  waitForActiveLocalStoreCleanup,
  registerQueryClientClearer,
} from '@/stores/useAuthStore';
import { initializeJurisdiction } from '@/stores/useJurisdictionStore';
import { initializeTheme, type AppTheme } from '@/stores/useThemeStore';
import { syncAllStoresWithCloud, PASSIVE_SYNC_COOLDOWN_MS } from '@/lib/sync-utils';
import { subscribeCrossTabPreferencesSync } from '@/lib/preferences-cross-tab';
import { ServiceWorkerRegister } from '@/components/pwa/ServiceWorkerRegister';
import { GlobalTitleTooltip } from '@/components/ui/CursorTooltip';

const AuthModal = dynamic(
  () => import('@/components/auth/AuthModal').then((mod) => mod.AuthModal),
  { ssr: false }
);

export const AuthHintContext = React.createContext<boolean>(false);
export const CspNonceContext = React.createContext<string | undefined>(undefined);
export const VISIBILITY_SYNC_COOLDOWN_MS = 300_000;
export const ONLINE_SESSION_CHECK_COOLDOWN_MS = 15_000;
export const SESSION_HEARTBEAT_INTERVAL_MS = 600_000;

export function useAuthHint(): boolean {
  return React.useContext(AuthHintContext);
}

export function useCspNonce(): string | undefined {
  return React.useContext(CspNonceContext);
}

export interface ProvidersProps {
  children: React.ReactNode;
  initialCountry?: string;
  initialTheme?: AppTheme;
  initialIsAuthenticated?: boolean;
  cspNonce?: string;
}

export function Providers({
  children,
  initialCountry,
  initialTheme,
  initialIsAuthenticated = false,
  cspNonce,
}: ProvidersProps) {
  if (initialCountry) {
    initializeJurisdiction(initialCountry);
  }
  useState(() => {
    if (initialTheme) {
      initializeTheme(initialTheme);
    }
    return true;
  });
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60 * 1000, // 5 minutes
            gcTime: 30 * 60 * 1000, // 30 minutes
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: 1,
          },
        },
      })
  );

  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const verifyActiveSessionValidity = useAuthStore((s) => s.verifyActiveSessionValidity);
  const reconcileClientSessionOrigin = useAuthStore((s) => s.reconcileClientSessionOrigin);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const setError = useAuthStore((s) => s.setError);
  const setStatusMessage = useAuthStore((s) => s.setStatusMessage);
  const user = useAuthStore((s) => s.user);
  const isLoading = useAuthStore((s) => s.isLoading);
  const isAuthModalOpen = useAuthStore((s) => s.isAuthModalOpen);
  const [hasOpenedAuthModal, setHasOpenedAuthModal] = useState(isAuthModalOpen);
  const [accountDeletedNoticeVisible, setAccountDeletedNoticeVisible] = useState(false);
  if (isAuthModalOpen && !hasOpenedAuthModal) {
    setHasOpenedAuthModal(true);
  }
  const lastSyncTimeRef = useRef<number>(0);
  const showAccountDeletedBanner = accountDeletedNoticeVisible && !user?.id;

  useEffect(() => {
    return registerQueryClientClearer(() => {
      queryClient.clear();
    });
  }, [queryClient]);

  useEffect(() => {
    const unsubscribe = initializeAuth();
    return () => {
      unsubscribe?.();
    };
  }, [initializeAuth]);

  useEffect(() => {
    return subscribeCrossTabPreferencesSync();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authNotice = params.get('auth_notice');
    const authError = params.get('auth_error');
    const accountDeleted = params.get('account_deleted');

    if (!authNotice && !authError && accountDeleted !== 'true') return;

    const hasSignedInUser = Boolean(useAuthStore.getState().user?.id);

    if (accountDeleted === 'true') {
      if (!hasSignedInUser) {
        queueMicrotask(() => {
          setAccountDeletedNoticeVisible(true);
        });
      }
      params.delete('account_deleted');
    }

    if (authNotice === 'email_verified') {
      if (!hasSignedInUser) {
        openAuthModal('sign_in');
        setStatusMessage(
          'Email verified! Please sign in to access your bookshelf on this device.'
        );
      }
      params.delete('auth_notice');
    } else if (authNotice === 'recovery_cross_device') {
      if (!hasSignedInUser) {
        openAuthModal('forgot_password');
        setError(
          'This password reset link must be opened in the same browser where you requested it. Please request a new reset link on this device.'
        );
      }
      params.delete('auth_notice');
    } else if (authNotice === 'deletion_cross_device') {
      if (!hasSignedInUser) {
        openAuthModal('sign_in');
        setError(
          'This account deletion link must be opened in the same browser where you requested it. Please sign in on this browser and submit a new deletion request from Account Security.'
        );
      }
      params.delete('auth_notice');
    } else if (authError === 'verification_failed') {
      if (!hasSignedInUser) {
        openAuthModal('sign_in');
        setError(
          'This verification link has expired or was already used. Please sign in or request a new link.'
        );
      }
      params.delete('auth_error');
    } else if (authError === 'oauth_failed') {
      if (!hasSignedInUser) {
        openAuthModal('sign_in');
        setError(
          'Google sign-in was cancelled or could not be completed. Please try again or sign in with email.'
        );
      }
      params.delete('auth_error');
    }

    const nextQuery = params.toString();
    const nextUrl = `${window.location.pathname || '/'}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash || ''}`;
    window.history.replaceState({}, '', nextUrl);
  }, [openAuthModal, setError, setStatusMessage]);

  useEffect(() => {
    if (!isLoading && user?.id) {
      if (
        typeof hasActiveLocalStoreCleanup === 'function' &&
        hasActiveLocalStoreCleanup() &&
        typeof waitForActiveLocalStoreCleanup === 'function'
      ) {
        let cancelled = false;
        void waitForActiveLocalStoreCleanup().then(() => {
          if (cancelled || useAuthStore.getState().user?.id !== user.id) return;
          lastSyncTimeRef.current = Date.now();
          void reconcileClientSessionOrigin?.();
          syncAllStoresWithCloud(user.id, { authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS });
        });
        return () => {
          cancelled = true;
        };
      }
      lastSyncTimeRef.current = Date.now();
      void reconcileClientSessionOrigin?.();
      syncAllStoresWithCloud(user.id, { authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS });
    }
  }, [isLoading, user?.id, reconcileClientSessionOrigin]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (lastSyncTimeRef.current === 0) {
      lastSyncTimeRef.current = Date.now();
    }

    const handleOnline = () => {
      if (!isLoading && user?.id) {
        const targetUserId = user.id;
        lastSyncTimeRef.current = Date.now();
        if (typeof verifyActiveSessionValidity === 'function') {
          void verifyActiveSessionValidity({
            minCooldownMs: ONLINE_SESSION_CHECK_COOLDOWN_MS,
          }).then((isValid) => {
            if (isValid && useAuthStore.getState().user?.id === targetUserId) {
              syncAllStoresWithCloud(targetUserId);
            }
          });
        } else {
          syncAllStoresWithCloud(targetUserId);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !isLoading && user?.id) {
        void verifyActiveSessionValidity?.();
        const now = Date.now();
        if (now - lastSyncTimeRef.current >= VISIBILITY_SYNC_COOLDOWN_MS) {
          lastSyncTimeRef.current = now;
          syncAllStoresWithCloud(user.id, { minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS });
        }
      }
    };

    const handleTokenRefreshed = () => {
      if (document.visibilityState !== 'visible' || isLoading || !user?.id) return;
      const now = Date.now();
      if (now - lastSyncTimeRef.current < VISIBILITY_SYNC_COOLDOWN_MS) return;
      lastSyncTimeRef.current = now;
      syncAllStoresWithCloud(user.id, {
        minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
        authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
      });
    };

    const visibilityCheckInterval =
      !isLoading && user?.id
        ? setInterval(() => {
            if (document.visibilityState === 'visible') {
              void verifyActiveSessionValidity?.();
            }
          }, SESSION_HEARTBEAT_INTERVAL_MS)
        : null;

    window.addEventListener('online', handleOnline);
    window.addEventListener('bookarium:auth-token-refreshed', handleTokenRefreshed);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      if (visibilityCheckInterval !== null) {
        clearInterval(visibilityCheckInterval);
      }
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('bookarium:auth-token-refreshed', handleTokenRefreshed);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isLoading, user?.id, verifyActiveSessionValidity]);

  return (
    <CspNonceContext.Provider value={cspNonce}>
      <AuthHintContext.Provider value={initialIsAuthenticated}>
        <QueryClientProvider client={queryClient}>
          <MotionConfig reducedMotion="user">
            <ServiceWorkerRegister />
            <GlobalTitleTooltip />
            {showAccountDeletedBanner && (
              <div
                role="status"
                data-testid="account-deleted-notice"
                className="fixed bottom-4 right-4 z-50 max-w-md bg-card border border-success/40 text-foreground rounded-2xl p-4 shadow-lg flex items-start gap-3"
              >
                <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1 text-xs font-sans">
                  <p className="font-semibold text-foreground">Account Permanently Deleted</p>
                  <p className="text-muted-foreground leading-relaxed">
                    Your cloud account data, offline volumes, and local browser caches on this device have been permanently erased.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountDeletedNoticeVisible(false)}
                  aria-label="Dismiss account deleted notice"
                  className="text-muted-foreground hover:text-foreground transition-colors p-1 -m-1 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {children}
            {hasOpenedAuthModal && <AuthModal />}
            <Analytics
              beforeSend={(event) =>
                typeof navigator !== 'undefined' && navigator.webdriver ? null : event
              }
            />
            <SpeedInsights
              sampleRate={0.1}
              beforeSend={(event) =>
                typeof navigator !== 'undefined' && navigator.webdriver ? null : event
              }
            />
          </MotionConfig>
        </QueryClientProvider>
      </AuthHintContext.Provider>
    </CspNonceContext.Provider>
  );
}

