'use client';

/**
 * @module src/hooks/useHourlyClock
 * @scope Shared reference-counted hourly clock hook (`useHourlyIndex`, `useHourlyTimestamp`) consolidating spotlight and quote rotation timers into a single module-level interval.
 * @invariant Maintain at most one `60_000ms` interval while active subscribers exist (`0 -> 1` start, `1 -> 0` teardown), notify listeners only when the integer UTC hour rolls over, and return a deterministic `0` server snapshot during SSR so Next.js prerenders never drift across hydration boundaries.
 * @rationale Sharing one reference-counted hourly ticker prevents duplicate per-component timers and SSR/client `Date.now()` hydration divergence while rotating featured books and literary quotes cleanly on hourly boundaries.
 * @adr ADR-069
 */

import { useSyncExternalStore } from 'react';

const HOUR_MS = 60 * 60 * 1000;
const TICK_INTERVAL_MS = 60 * 1000;

const subscribers = new Set<() => void>();
let intervalId: ReturnType<typeof setInterval> | null = null;
let lastNotifiedHourIndex = -1;

export function getCurrentHourlyIndex(): number {
  return Math.floor(Date.now() / HOUR_MS);
}

export function getCurrentHourlyTimestamp(): number {
  return getCurrentHourlyIndex() * HOUR_MS;
}

function getServerHourlySnapshot(): number {
  return 0;
}

function handleTick(): void {
  const currentHour = getCurrentHourlyIndex();
  if (currentHour === lastNotifiedHourIndex) {
    return;
  }
  lastNotifiedHourIndex = currentHour;
  for (const listener of Array.from(subscribers)) {
    listener();
  }
}

function subscribeHourlyClock(listener: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  subscribers.add(listener);
  if (subscribers.size === 1 && intervalId === null) {
    lastNotifiedHourIndex = getCurrentHourlyIndex();
    intervalId = setInterval(handleTick, TICK_INTERVAL_MS);
  }
  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
      lastNotifiedHourIndex = -1;
    }
  };
}

/**
 * Returns the monotonically increasing UTC hour index (`Math.floor(Date.now() / 3_600_000)`)
 * using a single reference-counted 60s rollover timer (`0` on SSR).
 */
export function useHourlyIndex(): number {
  return useSyncExternalStore(
    subscribeHourlyClock,
    getCurrentHourlyIndex,
    getServerHourlySnapshot
  );
}

/**
 * Returns the hourly-floored UTC timestamp in milliseconds (`hourIndex * 3_600_000`)
 * using a single reference-counted 60s rollover timer (`0` on SSR).
 */
export function useHourlyTimestamp(): number {
  return useSyncExternalStore(
    subscribeHourlyClock,
    getCurrentHourlyTimestamp,
    getServerHourlySnapshot
  );
}
