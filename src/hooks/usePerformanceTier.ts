/**
 * @module src/hooks/usePerformanceTier
 * @scope Client hardware-capability and reduced-motion detection hook (`usePerformanceTier`) powering adaptive animation complexity and prefetching budgets.
 * @invariant Return referentially stable frozen `PerformanceInfo` snapshots (`defaultServerInfo` during SSR, `snapshotCache` on client) classifying `tier: 'low'` strictly on hardware capability (`cores <= 2 || memory <= 2`), while `prefers-reduced-motion: reduce` disables `allowHeavyMotion` without downgrading hardware `tier` or `enablePrefetching`.
 * @rationale Keeping SSR and client snapshots referentially stable satisfies `useSyncExternalStore` without hydration loops while separating accessibility motion preferences from device CPU/RAM prefetch capabilities.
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

interface NavigatorWithDeviceMemory extends Navigator {
  deviceMemory?: number;
}

export function getClientSnapshot(): PerformanceInfo {
  if (typeof window === 'undefined') return defaultServerInfo;

  const cores = navigator.hardwareConcurrency || 4;
  const memory = (navigator as NavigatorWithDeviceMemory).deviceMemory || 8;
  const prefersReducedMotion = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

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

const subscribe = (callback: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {};
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (media.addEventListener) {
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
  }
  return () => {};
};

export function usePerformanceTier(): PerformanceInfo {
  return useSyncExternalStore(
    subscribe,
    getClientSnapshot,
    () => defaultServerInfo
  );
}
