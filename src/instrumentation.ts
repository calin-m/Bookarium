/**
 * @module src/instrumentation
 * @scope Next.js 16 server instrumentation hooks (`register`, `onRequestError`) and sanitized structured JSON error formatting (`formatSanitizedRequestErrorLog`) for Vercel Runtime Logs.
 * @invariant Strip URL query strings and fragments (`stripQueryAndHash`) before logging `request.path`, never serialize cookies/headers/tokens, and emit single-line JSON via `console.error` so unhandled RSC, Route Handler, and Server Action failures are observable without PII or secret leakage.
 * @rationale Adding Next.js's built-in `onRequestError` hook gives zero-dependency server error observability across App Router boundaries without shipping client telemetry SDKs or exposing auth callback parameters.
 * @adr ADR-073, ADR-085, ADR-092
 */

export interface InstrumentationRequestInfo {
  path: string;
  method: string;
  headers?: NodeJS.Dict<string | string[]>;
}

export interface InstrumentationErrorContext {
  routerKind: string;
  routePath: string;
  routeType: string;
  renderSource?: string;
  revalidateReason?: 'on-demand' | 'stale' | undefined;
  renderType?: 'dynamic' | 'dynamic-resume';
}

export interface SanitizedRequestErrorLog {
  level: 'error';
  event: 'nextjs.request_error';
  method: string;
  path: string;
  routerKind: string;
  routePath: string;
  routeType: string;
  digest: string | null;
  message: string;
}

function stripQueryAndHash(rawPath: string): string {
  const safe = String(rawPath || '').trim();
  if (!safe) return '/';
  const queryIdx = safe.indexOf('?');
  const hashIdx = safe.indexOf('#');
  let cutIdx = safe.length;
  if (queryIdx !== -1 && queryIdx < cutIdx) cutIdx = queryIdx;
  if (hashIdx !== -1 && hashIdx < cutIdx) cutIdx = hashIdx;
  const cleaned = safe.slice(0, cutIdx);
  return cleaned || '/';
}

/**
 * Formats an unhandled Next.js request error into a single sanitized structured JSON payload
 * safe for server runtime logs (strips query strings/fragments, excludes headers and cookies).
 */
export function formatSanitizedRequestErrorLog(
  err: unknown,
  request: InstrumentationRequestInfo,
  context: InstrumentationErrorContext
): SanitizedRequestErrorLog {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Unknown server request error';
  const digest =
    err && typeof err === 'object' && 'digest' in err && typeof err.digest === 'string'
      ? err.digest
      : null;

  return {
    level: 'error',
    event: 'nextjs.request_error',
    method: String(request?.method || 'GET').toUpperCase(),
    path: stripQueryAndHash(request?.path || '/'),
    routerKind: String(context?.routerKind || 'App Router'),
    routePath: stripQueryAndHash(context?.routePath || '/'),
    routeType: String(context?.routeType || 'render'),
    digest,
    message: rawMessage.slice(0, 500),
  };
}

/**
 * Next.js server lifecycle initialization hook.
 */
export function register(): void {
  // No runtime monkey-patching or background timers required.
}

/**
 * Next.js 16 server error hook capturing unhandled RSC, Route Handler, and Server Action failures.
 */
export function onRequestError(
  err: unknown,
  request: InstrumentationRequestInfo,
  context: InstrumentationErrorContext
): void {
  const payload = formatSanitizedRequestErrorLog(err, request, context);
  console.error(JSON.stringify(payload));
}
