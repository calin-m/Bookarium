/**
 * @module
 * @scope SSR-safe, quota-resilient Zustand `StateStorage` wrapper (`safeLocalStorage`) around `window.localStorage`, quota-error emergency transient cache compaction + throttled `STORAGE_QUOTA_EXCEEDED_EVENT` warning dispatch, and client cookie HTTPS attribute helper (`resolveClientCookieSecureAttribute`).
 * @invariant Short-circuit to `null`/no-op whenever `typeof window === 'undefined'` and catch all `QuotaExceededError` / `SecurityError` browser exceptions cleanly without rethrowing; on quota errors run one non-destructive emergency compaction of rebuildable transient caches (`bookarium-extracted-passages-v1`, `bookarium-quote-enriched-books-v1`, legacy persisted `fellowAnnotations`) and retry `setItem` once before emitting a throttled (`60s`) `STORAGE_QUOTA_EXCEEDED_EVENT`; emit `; Secure` only on active `https:` browser origins so local HTTP development keeps functional cookies working.
 * @rationale Node 22+ / Node 24 LTS emits warnings or `TypeError`s on bare `localStorage` access during SSR, while private browsing modes can throw synchronously on `getItem`/`setItem`.
 * @adr ADR-003, ADR-069
 */

import type { StateStorage } from 'zustand/middleware';

export const STORAGE_QUOTA_EXCEEDED_EVENT = 'bookarium:storage-quota-exceeded' as const;
export const STORAGE_QUOTA_NOTICE_THROTTLE_MS = 60_000;

const RECLAIMABLE_TRANSIENT_CACHE_KEYS = [
  'bookarium-extracted-passages-v1',
  'bookarium-quote-enriched-books-v1',
] as const;

const ANNOTATIONS_STORAGE_KEY = 'bookarium-annotations-storage';

let lastQuotaExceededNoticeAt = 0;

/**
 * Resets the internal `STORAGE_QUOTA_EXCEEDED_EVENT` throttle timestamp (used by unit tests).
 */
export function resetStorageQuotaNoticeThrottleForTests(): void {
  lastQuotaExceededNoticeAt = 0;
}

/**
 * Detects browser storage quota exhaustion across Chromium, WebKit/Safari, and Firefox.
 */
export function isQuotaExceededStorageError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { name?: unknown; code?: unknown };
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

/**
 * Performs a single non-destructive eviction of strictly rebuildable transient caches
 * (quote/passage caches and legacy persisted `fellowAnnotations`). Never touches auth tokens,
 * outboxes, personal annotations, reading positions, or saved book IDs.
 */
function attemptEmergencyLocalStorageCompaction(targetKey: string): boolean {
  if (typeof window === 'undefined') return false;
  let freed = false;

  for (const cacheKey of RECLAIMABLE_TRANSIENT_CACHE_KEYS) {
    if (cacheKey === targetKey) continue;
    try {
      if (window.localStorage.getItem(cacheKey) !== null) {
        window.localStorage.removeItem(cacheKey);
        freed = true;
      }
    } catch {
      // Ignore individual key removal errors
    }
  }

  if (targetKey !== ANNOTATIONS_STORAGE_KEY) {
    try {
      const raw = window.localStorage.getItem(ANNOTATIONS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { state?: Record<string, unknown> };
        if (
          parsed &&
          typeof parsed === 'object' &&
          parsed.state &&
          Array.isArray(parsed.state.fellowAnnotations) &&
          parsed.state.fellowAnnotations.length > 0
        ) {
          delete parsed.state.fellowAnnotations;
          window.localStorage.setItem(ANNOTATIONS_STORAGE_KEY, JSON.stringify(parsed));
          freed = true;
        }
      }
    } catch {
      // Never propagate parse or storage errors during emergency compaction
    }
  }

  return freed;
}

function emitThrottledQuotaExceededEvent(key: string): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  const now = Date.now();
  if (
    lastQuotaExceededNoticeAt > 0 &&
    now - lastQuotaExceededNoticeAt < STORAGE_QUOTA_NOTICE_THROTTLE_MS
  ) {
    return;
  }
  lastQuotaExceededNoticeAt = now;
  try {
    window.dispatchEvent(new CustomEvent(STORAGE_QUOTA_EXCEEDED_EVENT, { detail: { key } }));
  } catch {
    // Non-blocking fallback
  }
}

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
    } catch (error) {
      if (isQuotaExceededStorageError(error)) {
        const freed = attemptEmergencyLocalStorageCompaction(key);
        if (freed) {
          try {
            window.localStorage.setItem(key, value);
            return;
          } catch {
            // Fall through to throttled warning event
          }
        }
        emitThrottledQuotaExceededEvent(key);
      }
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
