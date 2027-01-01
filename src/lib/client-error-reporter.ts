/**
 * @module src/lib/client-error-reporter
 * @scope Client-safe, zero-dependency crash reporter (`reportClientError`, `installGlobalClientErrorHandlers`) and shared chunk-load recovery helpers (`CHUNK_RELOAD_STORAGE_KEY`, `isChunkLoadError`, `attemptOneTimeChunkReload`) posting sanitized diagnostics strictly to same-origin `POST /api/client-errors`.
 * @invariant Enforce hard client quota ceilings (`<= 3` beacons per browser session via `sessionStorage` + in-memory fallback, fingerprint deduplication, `100%` sampling on fatal `'boundary'`/`'chunk_load'` vs `10%` sampling on minor `'window_error'`/`'unhandled_rejection'`); suppress reporting when offline, on `navigator.webdriver`, or on `/auth` and `/auth/*` routes; ignore cross-origin script errors in `window.onerror` to block browser-extension noise; strip URL query strings/hashes and transmit zero cookies, user IDs, or reading content.
 * @rationale Providing a tiny, same-origin first-party crash beacon surfaces real-browser Error Boundary, chunk-load skew, and runtime JS faults without widening CSP `connect-src`, adding third-party processors to `/privacy`, or shipping heavy telemetry SDKs.
 * @adr ADR-080, ADR-092, ADR-094
 */

'use client';

import { ROUTES } from '@/config/routes';

export const CHUNK_RELOAD_STORAGE_KEY = 'bookarium-chunk-reload-path';
export const CLIENT_ERROR_COUNT_STORAGE_KEY = 'bookarium-client-error-count';
export const MAX_CLIENT_ERROR_BEACONS_PER_SESSION = 3;
export const MINOR_CLIENT_ERROR_SAMPLE_RATE = 0.1;

export type ClientErrorKind =
  | 'boundary'
  | 'chunk_load'
  | 'window_error'
  | 'unhandled_rejection'
  | 'storage_quota';

export interface ClientErrorReportInput {
  kind: ClientErrorKind;
  boundary?: string;
  name?: string;
  message: string;
  digest?: string;
  path?: string;
  randomValue?: number;
}

const CHUNK_LOAD_ERROR_PATTERN =
  /Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

let inMemoryBeaconsSent = 0;
const sentFingerprints = new Set<string>();

/**
 * Returns true when an error looks like a post-deploy dynamic chunk load failure.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { name?: unknown; message?: unknown };
  if (errObj.name === 'ChunkLoadError') return true;
  return typeof errObj.message === 'string' && CHUNK_LOAD_ERROR_PATTERN.test(errObj.message);
}

/**
 * Attempts a single online page reload per pathname for post-deploy chunk-load skew.
 */
export function attemptOneTimeChunkReload(
  error: unknown,
  onReloadPage?: () => void
): boolean {
  if (!isChunkLoadError(error) || typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const currentPath = window.location.pathname || '/';
  try {
    if (window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) !== currentPath) {
      window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, currentPath);
      if (onReloadPage) {
        onReloadPage();
      } else {
        window.location.reload();
      }
      return true;
    }
  } catch {
    // sessionStorage may be blocked in strict privacy contexts
  }
  return false;
}

function readSessionBeaconCount(): number {
  let stored = 0;
  try {
    const raw = window.sessionStorage.getItem(CLIENT_ERROR_COUNT_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    if (Number.isFinite(parsed) && parsed > 0) {
      stored = parsed;
    }
  } catch {
    // Fall back to in-memory counter when sessionStorage is unavailable
  }
  return Math.max(inMemoryBeaconsSent, stored);
}

function incrementSessionBeaconCount(nextCount: number): void {
  inMemoryBeaconsSent = nextCount;
  try {
    window.sessionStorage.setItem(CLIENT_ERROR_COUNT_STORAGE_KEY, String(nextCount));
  } catch {
    // Non-blocking storage restriction fallback
  }
}

function stripClientPath(rawPath: string): string {
  const safe = String(rawPath || '/').trim();
  const queryIdx = safe.indexOf('?');
  const hashIdx = safe.indexOf('#');
  let cutIdx = safe.length;
  if (queryIdx !== -1 && queryIdx < cutIdx) cutIdx = queryIdx;
  if (hashIdx !== -1 && hashIdx < cutIdx) cutIdx = hashIdx;
  const cleaned = safe.slice(0, cutIdx);
  return cleaned.startsWith('/') ? cleaned.slice(0, 160) : '/';
}

function sanitizeClientMessage(rawMessage: string): string {
  return String(rawMessage || 'Unknown client error')
    .replace(/https?:\/\/[^\s?#]+[?#][^\s]*/gi, '[url]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 300);
}

function isSameOriginScriptUrl(filename: string | undefined): boolean {
  if (!filename) return true;
  if (typeof window === 'undefined') return false;
  try {
    const resolved = new URL(filename, window.location.origin);
    return resolved.origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Resets in-memory session error ceilings and deduplication state (test helper).
 */
export function resetClientErrorReporterForTests(): void {
  inMemoryBeaconsSent = 0;
  sentFingerprints.clear();
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(CLIENT_ERROR_COUNT_STORAGE_KEY);
    } catch {
      // Ignore storage access restrictions
    }
  }
}

/**
 * Sends a single sanitized, quota-bounded error beacon to `POST /api/client-errors`.
 * Returns `true` when dispatched, `false` when dropped by privacy/quota/sampling guards.
 */
export function reportClientError(input: ClientErrorReportInput): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined') {
    if (navigator.webdriver === true) return false;
    if (typeof navigator.onLine === 'boolean' && navigator.onLine === false) return false;
  }

  const safePath = stripClientPath(input.path ?? window.location.pathname ?? '/');
  if (safePath === '/auth' || safePath.startsWith('/auth/')) return false;

  const isMinor =
    input.kind === 'window_error' || input.kind === 'unhandled_rejection';
  if (isMinor) {
    const sample =
      typeof input.randomValue === 'number' ? input.randomValue : Math.random();
    if (sample >= MINOR_CLIENT_ERROR_SAMPLE_RATE) return false;
  }

  const safeMessage = sanitizeClientMessage(input.message);
  if (!safeMessage) return false;

  const safeBoundary = input.boundary
    ? String(input.boundary).replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 48)
    : undefined;
  const safeName = input.name
    ? String(input.name).replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 64)
    : undefined;
  const safeDigest = input.digest
    ? String(input.digest).replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 64)
    : undefined;

  const fingerprint = `${input.kind}|${safeBoundary || 'global'}|${safePath}|${safeMessage.slice(0, 80)}`;
  if (sentFingerprints.has(fingerprint)) return false;

  const currentCount = readSessionBeaconCount();
  if (currentCount >= MAX_CLIENT_ERROR_BEACONS_PER_SESSION) return false;

  sentFingerprints.add(fingerprint);
  incrementSessionBeaconCount(currentCount + 1);

  const payload = JSON.stringify({
    kind: input.kind,
    boundary: safeBoundary,
    name: safeName,
    message: safeMessage,
    digest: safeDigest,
    path: safePath,
  });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon(ROUTES.API_CLIENT_ERRORS, blob)) {
        return true;
      }
    }
  } catch {
    // Fall through to fetch keepalive fallback
  }

  try {
    void fetch(ROUTES.API_CLIENT_ERRORS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Best-effort beacon must never trigger recursive unhandled rejections
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Registers global `error` and `unhandledrejection` listeners on `window` and returns
 * a cleanup disposer. Filters out cross-origin browser-extension errors automatically.
 */
export function installGlobalClientErrorHandlers(): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleWindowError = (event: ErrorEvent) => {
    if (!isSameOriginScriptUrl(event.filename)) return;
    const errObj = event.error instanceof Error ? event.error : null;
    const message = errObj?.message || event.message || 'Unhandled window error';
    reportClientError({
      kind: isChunkLoadError(errObj ?? { message }) ? 'chunk_load' : 'window_error',
      boundary: 'window',
      name: errObj?.name || 'Error',
      message,
    });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const errObj = reason instanceof Error ? reason : null;
    const message = errObj
      ? errObj.message
      : typeof reason === 'string'
        ? reason
        : 'Unhandled promise rejection';
    reportClientError({
      kind: isChunkLoadError(reason) ? 'chunk_load' : 'unhandled_rejection',
      boundary: 'promise',
      name: errObj?.name || 'UnhandledRejection',
      message,
    });
  };

  window.addEventListener('error', handleWindowError);
  window.addEventListener('unhandledrejection', handleUnhandledRejection);

  return () => {
    window.removeEventListener('error', handleWindowError);
    window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  };
}
