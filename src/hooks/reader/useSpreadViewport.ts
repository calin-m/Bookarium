'use client';

/**
 * @module src/hooks/reader/useSpreadViewport
 * @scope SSR-safe responsive viewport eligibility hook (`useSpreadViewport`) tracking whether the active screen meets `READER_PAGE_LAYOUT_CONFIG.SPREAD_MIN_VIEWPORT_WIDTH` (`>= 1024px`) for Dual-Page Open-Book Spread rendering.
 * @invariant Use `useSyncExternalStore` with `getServerSnapshot = () => false` for zero SSR hydration mismatch and zero synchronous `setState`-in-effect warnings; subscribe to `window.matchMedia('(min-width: 1024px)')` (`addEventListener('change')` with legacy `addListener` fallback) plus `window` `resize`, fall back to `isSpreadLayoutEligible(window.innerWidth)` when `matchMedia` is unavailable, and remove all listeners cleanly on unmount.
 * @rationale Driving spread breakpoint detection through `useSyncExternalStore` lets narrow viewports automatically fall back to single-page reading without mutating the scholar's persisted `pageLayout` preference.
 * @adr ADR-096
 */

import { useSyncExternalStore } from 'react';
import {
  READER_PAGE_LAYOUT_CONFIG,
  isSpreadLayoutEligible,
} from '@/config/reader-config';

const SPREAD_MEDIA_QUERY = `(min-width: ${READER_PAGE_LAYOUT_CONFIG.SPREAD_MIN_VIEWPORT_WIDTH}px)`;

function getServerSpreadViewportSnapshot(): boolean {
  return false;
}

function getClientSpreadViewportSnapshot(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  if (typeof window.matchMedia === 'function') {
    return Boolean(window.matchMedia(SPREAD_MEDIA_QUERY)?.matches);
  }
  return isSpreadLayoutEligible(window.innerWidth);
}

function subscribeSpreadViewport(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let mql: MediaQueryList | null = null;
  if (typeof window.matchMedia === 'function') {
    mql = window.matchMedia(SPREAD_MEDIA_QUERY);
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onStoreChange);
      } else if (typeof mql.addListener === 'function') {
        mql.addListener(onStoreChange);
      }
    }
  }

  window.addEventListener('resize', onStoreChange);

  return () => {
    if (mql) {
      if (typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', onStoreChange);
      } else if (typeof mql.removeListener === 'function') {
        mql.removeListener(onStoreChange);
      }
    }
    window.removeEventListener('resize', onStoreChange);
  };
}

/**
 * Returns `true` when the browser viewport is wide enough (`>= 1024px`) for Dual-Page Spread mode.
 */
export function useSpreadViewport(): boolean {
  return useSyncExternalStore(
    subscribeSpreadViewport,
    getClientSpreadViewportSnapshot,
    getServerSpreadViewportSnapshot
  );
}
