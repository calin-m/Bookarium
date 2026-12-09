/**
 * @module src/hooks/usePerformanceTier
 * @scope Client hardware-capability and shared reduced-motion detection hooks (`usePerformanceTier`, `usePrefersReducedMotion`) powering adaptive animation complexity and prefetching budgets.
 * @invariant Return referentially stable frozen `PerformanceInfo` snapshots (`defaultServerInfo` during SSR, `snapshotCache` on client) classifying `tier: 'low'` strictly on hardware capability (`cores <= 2 || memory <= 2`), while `prefers-reduced-motion: reduce` disables `allowHeavyMotion` without downgrading hardware `tier` or `enablePrefetching`, and share one reference-counted `window.matchMedia` listener across all subscribers (`0 -> 1` attach, `1 -> 0` teardown) guarded against throwing `matchMedia` implementations.
 * @rationale Keeping SSR and client snapshots referentially stable satisfies `useSyncExternalStore` without hydration loops, while consolidating reduced-motion subscriptions eliminates duplicate `MediaQueryList` listeners across presentation and reader surfaces.
 * @adr ADR-080
 */

import { useSyncExternalStore } from 'react';

export type PerformanceTier = 'high' | 'medium' | 'low';

export interface PerformanceInfo {
  tier: PerformanceTier;
  allowHeavyMotion: boolean;
  enablePrefetching: boolean;
  cores: number;
}

export const defaultServerInfo: PerformanceInfo = Object.freeze({
  tier: 'high',
  allowHeavyMotion: true,
  enablePrefetching: true,
  cores: 8,
});

// Cache frozen instances by composite key for referential stability without mutable globals
const snapshotCache = new Map<string, PerformanceInfo>();

const reducedMotionSubscribers = new Set<() => void>();
let activeReducedMotionCleanup: (() => void) | null = null;

function notifyReducedMotionSubscribers(): void {
  for (const listener of Array.from(reducedMotionSubscribers)) {
    listener();
  }
}

export function getPrefersReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

function subscribePrefersReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  reducedMotionSubscribers.add(callback);
  if (reducedMotionSubscribers.size === 1) {
    try {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      if (media && typeof media.addEventListener === 'function') {
        media.addEventListener('change', notifyReducedMotionSubscribers);
        activeReducedMotionCleanup = () => {
          try {
            media.removeEventListener('change', notifyReducedMotionSubscribers);
          } catch {}
        };
      } else if (media && typeof media.addListener === 'function') {
        media.addListener(notifyReducedMotionSubscribers);
        activeReducedMotionCleanup = () => {
          try {
            media.removeListener(notifyReducedMotionSubscribers);
          } catch {}
        };
      }
    } catch {
      activeReducedMotionCleanup = null;
    }
  }
  return () => {
    reducedMotionSubscribers.delete(callback);
    if (reducedMotionSubscribers.size === 0) {
      activeReducedMotionCleanup?.();
      activeReducedMotionCleanup = null;
    }
  };
}

interface NavigatorWithDeviceMemory extends Navigator {
  deviceMemory?: number;
}

export function getClientSnapshot(): PerformanceInfo {
  if (typeof window === 'undefined') return defaultServerInfo;

  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as NavigatorWithDeviceMemory).deviceMemory || 8;
  const prefersReducedMotion = getPrefersReducedMotionSnapshot();

  let tier: PerformanceTier = 'high';
  if (cores <= 2 || memory <= 2) {
    tier = 'low';
  } else if (cores <= 4 || memory <= 4) {
    tier = 'medium';
  }

  const allowHeavyMotion = !prefersReducedMotion && tier !== 'low';
  const enablePrefetching = tier === 'high';

  const cacheKey = `${tier}:${allowHeavyMotion}:${enablePrefetching}:${cores}`;
  let snapshot = snapshotCache.get(cacheKey);
  if (!snapshot) {
    snapshot = Object.freeze({
      tier,
      allowHeavyMotion,
      enablePrefetching,
      cores,
    });
    snapshotCache.set(cacheKey, snapshot);
  }

  return snapshot;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribePrefersReducedMotion,
    getPrefersReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

export function usePerformanceTier(): PerformanceInfo {
  return useSyncExternalStore(
    subscribePrefersReducedMotion,
    getClientSnapshot,
    () => defaultServerInfo
  );
}
