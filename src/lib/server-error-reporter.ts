/**
 * @module src/lib/server-error-reporter
 * @scope Server-only, zero-dependency, Edge-compatible structured error logger (`reportServerError`), SSRF-safe webhook validator (`parseSafeAlertWebhookUrl`), path sanitizer (`stripPathQueryAndHash`), and per-isolate throttled webhook alert dispatcher anchored on `globalThis`.
 * @invariant Contain zero `node:*` imports so `src/proxy.ts`, `src/instrumentation.ts`, and all API Route Handlers share one runtime-safe reporter; strip query strings and fragments before logging paths; never serialize cookies, headers, user IDs, emails, or client IPs; validate `ERROR_ALERT_WEBHOOK_URL` strictly to HTTPS public hosts without embedded credentials (`parseSafeAlertWebhookUrl`); enforce hard per-isolate throttling (`<= 1` alert per `(event, route, reason)` per `15m`, `<= 3` alerts per `15m` globally, bounded `256`-entry `Map`, `1,500ms` timeout) scheduled via Next.js `after()` when inside a request scope.
 * @rationale Centralizing sanitized server error logging and quota-proof webhook alerting eliminates silent `catch` blindness across Route Handlers, Proxy, and R2 streams on Vercel Hobby without introducing third-party SDKs, client bundle weight, or alert-storm CPU burn.
 * @adr ADR-073, ADR-085, ADR-094
 */

import { after } from 'next/server';

export const SERVER_ALERT_COOLDOWN_MS = 15 * 60 * 1000;
export const SERVER_ALERT_GLOBAL_MAX_PER_WINDOW = 3;
export const SERVER_ALERT_MAX_FINGERPRINTS = 256;
export const SERVER_ALERT_TIMEOUT_MS = 1500;

export interface ServerErrorReportInput {
  event: string;
  path?: string;
  route?: string;
  method?: string;
  reason?: string;
  status?: number;
  upstreamStatus?: number;
  key?: string;
  digest?: string | null;
  routerKind?: string;
  routePath?: string;
  routeType?: string;
  error?: unknown;
  message?: string;
  notifyWebhook?: boolean;
}

export interface SanitizedServerErrorPayload {
  level: 'error';
  event: string;
  method?: string;
  path?: string;
  route?: string;
  reason?: string;
  status?: number;
  upstreamStatus?: number;
  key?: string;
  routerKind?: string;
  routePath?: string;
  routeType?: string;
  digest?: string | null;
  message: string;
}

interface AlertThrottleState {
  byFingerprint: Map<string, number>;
  globalTimestamps: number[];
}

const globalForServerAlerts = globalThis as typeof globalThis & {
  __bookariumServerAlertThrottle?: AlertThrottleState;
};

function getAlertThrottleState(): AlertThrottleState {
  if (!globalForServerAlerts.__bookariumServerAlertThrottle) {
    globalForServerAlerts.__bookariumServerAlertThrottle = {
      byFingerprint: new Map<string, number>(),
      globalTimestamps: [],
    };
  }
  return globalForServerAlerts.__bookariumServerAlertThrottle;
}

/**
 * Strips URL query strings and fragments so tokens/OAuth codes never enter logs or alerts.
 */
export function stripPathQueryAndHash(rawPath: string): string {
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
 * Extracts a short, sanitized error message safe for single-line JSON logs.
 */
export function extractSanitizedErrorMessage(err: unknown, fallback = 'Unknown server error'): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : fallback;
  const singleLine = raw.replace(/[\r\n\t]+/g, ' ').trim();
  return (singleLine || fallback).slice(0, 500);
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host === '::' ||
    host === '0.0.0.0'
  ) {
    return true;
  }

  // IPv6 loopback / unique-local (fc00::/7) / link-local (fe80::/10)
  if (host.includes(':')) {
    if (
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('::ffff:')
    ) {
      return true;
    }
    return false;
  }

  // IPv4 private / loopback / link-local / CGNAT / unspecified
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

/**
 * Validates `ERROR_ALERT_WEBHOOK_URL` strictly to public HTTPS endpoints without credentials.
 */
export function parseSafeAlertWebhookUrl(rawUrl: string | undefined): URL | null {
  const cleaned = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrLocalHostname(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Enforces hard per-isolate webhook alert ceilings (`<= 1` per fingerprint per 15m,
 * `<= 3` global alerts per 15m) to prevent alert storms and Fluid CPU exhaustion.
 */
export function shouldEmitWebhookAlert(fingerprint: string, nowMs: number = Date.now()): boolean {
  const state = getAlertThrottleState();
  const windowStart = nowMs - SERVER_ALERT_COOLDOWN_MS;

  state.globalTimestamps = state.globalTimestamps.filter((ts) => ts > windowStart);
  if (state.globalTimestamps.length >= SERVER_ALERT_GLOBAL_MAX_PER_WINDOW) {
    return false;
  }

  for (const [key, lastSentAt] of state.byFingerprint.entries()) {
    if (lastSentAt <= windowStart) {
      state.byFingerprint.delete(key);
    }
  }

  const prevSentAt = state.byFingerprint.get(fingerprint);
  if (typeof prevSentAt === 'number' && prevSentAt > windowStart) {
    return false;
  }

  if (state.byFingerprint.size >= SERVER_ALERT_MAX_FINGERPRINTS) {
    const oldestKey = state.byFingerprint.keys().next().value;
    if (oldestKey !== undefined) {
      state.byFingerprint.delete(oldestKey);
    }
  }

  state.byFingerprint.set(fingerprint, nowMs);
  state.globalTimestamps.push(nowMs);
  return true;
}

/**
 * Clears per-isolate alert throttle state (test helper).
 */
export function resetServerErrorAlertThrottleForTests(): void {
  const state = getAlertThrottleState();
  state.byFingerprint.clear();
  state.globalTimestamps = [];
}

function buildWebhookSummary(payload: SanitizedServerErrorPayload): string {
  const routeLabel = payload.route || payload.routePath || payload.path || payload.key || 'runtime';
  const reasonLabel = payload.reason || payload.event;
  return `[Bookarium] ${payload.event} (${routeLabel} · ${reasonLabel}): ${payload.message.slice(0, 240)}`;
}

async function deliverWebhookAlert(
  webhookUrl: URL,
  payload: SanitizedServerErrorPayload
): Promise<void> {
  const summary = buildWebhookSummary(payload);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SERVER_ALERT_TIMEOUT_MS);
    try {
      await fetch(webhookUrl.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: summary,
          text: summary,
          service: 'bookarium',
          payload,
        }),
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Best-effort alerting must never crash request handling or recurse into reportServerError.
  }
}

function scheduleWebhookAlert(payload: SanitizedServerErrorPayload): void {
  const webhookUrl = parseSafeAlertWebhookUrl(process.env.ERROR_ALERT_WEBHOOK_URL);
  if (!webhookUrl) return;

  const fingerprint = `${payload.event}|${payload.route || payload.routePath || payload.path || payload.key || 'unknown'}|${payload.reason || 'error'}`;
  if (!shouldEmitWebhookAlert(fingerprint)) return;

  const runDelivery = () => {
    void deliverWebhookAlert(webhookUrl, payload);
  };

  try {
    after(runDelivery);
  } catch {
    // Outside a Next.js request scope (e.g., standalone tests or instrumentation edge cases).
    runDelivery();
  }
}

/**
 * Emits a sanitized single-line JSON error record to `console.error` and optionally
 * dispatches a throttled, SSRF-validated HTTPS webhook alert via Next.js `after()`.
 */
export function reportServerError(input: ServerErrorReportInput): SanitizedServerErrorPayload {
  const payload: SanitizedServerErrorPayload = {
    level: 'error',
    event: String(input.event || 'server.error').slice(0, 80),
    message:
      typeof input.message === 'string' && input.message.trim()
        ? input.message.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 500)
        : extractSanitizedErrorMessage(input.error),
  };

  if (input.method) payload.method = String(input.method).toUpperCase().slice(0, 12);
  if (input.path) payload.path = stripPathQueryAndHash(input.path).slice(0, 160);
  if (input.route) payload.route = stripPathQueryAndHash(input.route).slice(0, 160);
  if (input.reason) payload.reason = String(input.reason).slice(0, 80);
  if (typeof input.status === 'number') payload.status = input.status;
  if (typeof input.upstreamStatus === 'number') payload.upstreamStatus = input.upstreamStatus;
  if (input.key) payload.key = String(input.key).slice(0, 160);
  if (input.routerKind) payload.routerKind = String(input.routerKind).slice(0, 60);
  if (input.routePath) payload.routePath = stripPathQueryAndHash(input.routePath).slice(0, 160);
  if (input.routeType) payload.routeType = String(input.routeType).slice(0, 40);
  if (input.digest !== undefined) payload.digest = input.digest ? String(input.digest).slice(0, 80) : null;

  console.error(JSON.stringify(payload));

  if (input.notifyWebhook !== false) {
    scheduleWebhookAlert(payload);
  }

  return payload;
}
