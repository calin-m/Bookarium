/**
 * @module
 * @scope SSR-safe, quota-resilient Zustand `StateStorage` wrapper (`safeLocalStorage`) around `window.localStorage`, plus client cookie HTTPS attribute helper (`resolveClientCookieSecureAttribute`).
 * @invariant Short-circuit to `null`/no-op whenever `typeof window === 'undefined'` and catch all `QuotaExceededError` / `SecurityError` browser exceptions cleanly without rethrowing; emit `; Secure` only on active `https:` browser origins so local HTTP development keeps functional cookies working.
 * @rationale Node 22+ / Node 24 LTS emits warnings or `TypeError`s on bare `localStorage` access during SSR, while private browsing modes can throw synchronously on `getItem`/`setItem`.
 * @adr ADR-003, ADR-069
 */

import type { StateStorage } from 'zustand/middleware';

/**
 * Universal SSR-safe storage adapter for Zustand `persist` middleware.
 *
 * Why this exists:
 * 1. Node.js / Next.js Server-Side Rendering:
 *    On Node 22+ / Node 24 LTS (Vercel deployment runtime), referencing the bare `localStorage` identifier
 *    emits `(node) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided`.
 *    Furthermore, calling `store.setState(...)` during SSR (e.g. `initializeTheme(initialTheme)`) causes
 *    Zustand's default `createJSONStorage(() => localStorage)` to throw:
 *    `TypeError: Cannot read properties of undefined (reading 'setItem')`.
 * 2. Storage Quota & Private Browsing Resilience:
 *    In restricted browser environments (e.g. Safari Private Browsing or disabled cookies/storage),
 *    invoking `localStorage.setItem` can throw `QuotaExceededError` or `SecurityError`.
 *
 * Behavior:
 * - On the server (`typeof window === 'undefined'`), `getItem` returns `null` and `setItem` / `removeItem`
 *   are safe no-ops, allowing the server to update store state in memory without crashing or emitting Node warnings.
 * - In the browser (`typeof window !== 'undefined'`), operations delegate directly to `window.localStorage`
 *   with graceful try/catch error boundaries.
 */
export const safeLocalStorage: StateStorage = {
  getItem: (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Graceful degradation when storage quota is exceeded or storage is disabled
    }
  },
  removeItem: (key: string): void => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Graceful degradation
    }
  },
};

/**
 * Appends `; Secure` to functional `document.cookie` writes on HTTPS origins without breaking `http://localhost` development.
 */
export function resolveClientCookieSecureAttribute(): string {
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:') {
    return '; Secure';
  }
  return '';
}

/**
 * Reads and URL-decodes a browser cookie value by exact name, returning `null`
 * during SSR, when absent, or when percent-encoding is malformed.
 */
export function getCookieValue(cookieName: string): string | null {
  if (typeof document === 'undefined' || !cookieName) return null;
  const prefix = `${cookieName}=`;
  for (const segment of document.cookie.split(';')) {
    const trimmed = segment.trimStart();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}
