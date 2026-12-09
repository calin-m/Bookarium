'use client';

/**
 * @module src/hooks/useNetworkStatus
 * @scope Hydration-safe shared React connectivity hook (`useNetworkStatus`) tracking browser `online` and `offline` events through one module-level listener `Set`.
 * @invariant Use `useSyncExternalStore` with a constant `true` server snapshot (`getServerNetworkSnapshot`) and frozen referentially stable return objects (`ONLINE_STATUS` / `OFFLINE_STATUS`) while managing at most one pair of `window` `online`/`offline` listeners across all mounted callers (`0 -> 1` attach, `1 -> 0` detach).
 * @rationale Prevents React hydration mismatch warnings and eliminates N× global `window` listener churn across catalog/shelf cards while keeping connectivity indicators synchronized cleanly.
 * @adr ADR-069
 */

import { useSyncExternalStore } from 'react';

export interface NetworkStatus {
  isOnline: boolean;
  isOffline: boolean;
}

const ONLINE_STATUS: NetworkStatus = Object.freeze({
  isOnline: true,
  isOffline: false,
});

const OFFLINE_STATUS: NetworkStatus = Object.freeze({
  isOnline: false,
  isOffline: true,
});

const networkSubscribers = new Set<() => void>();

function notifyNetworkSubscribers(): void {
  for (const listener of Array.from(networkSubscribers)) {
    listener();
  }
}

function subscribeNetworkStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  networkSubscribers.add(callback);
  if (networkSubscribers.size === 1) {
    window.addEventListener('online', notifyNetworkSubscribers);
    window.addEventListener('offline', notifyNetworkSubscribers);
  }
  return () => {
    networkSubscribers.delete(callback);
    if (networkSubscribers.size === 0) {
      window.removeEventListener('online', notifyNetworkSubscribers);
      window.removeEventListener('offline', notifyNetworkSubscribers);
    }
  };
}

function getNetworkSnapshot(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

function getServerNetworkSnapshot(): boolean {
  return true;
}

/**
 * Reactive, SSR-safe hook tracking browser online/offline connectivity state.
 */
export function useNetworkStatus(): NetworkStatus {
  const isOnline = useSyncExternalStore(
    subscribeNetworkStatus,
    getNetworkSnapshot,
    getServerNetworkSnapshot
  );

  return isOnline ? ONLINE_STATUS : OFFLINE_STATUS;
}
