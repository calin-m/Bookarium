/**
 * @module src/app/api/client-errors/route
 * @scope Same-origin, quota-bounded `POST /api/client-errors` ingestion endpoint forwarding sanitized browser Error Boundary, chunk-load skew, and runtime JS failure beacons to `reportServerError`.
 * @invariant Enforce `guardScraperBotRequest`, `isSameOriginBrowserRequest`, isolated `clientErrorsRateLimiter` (`10 req/min/IP`), `application/json` or `text/plain` `Content-Type` allowlist (`415 no-store`), streamed `MAX_CLIENT_ERROR_BODY_BYTES` (`2 KiB`) body cap (`413 no-store`), strict enum/length schema validation, and `/auth` / `/auth/*` route suppression; emit zero PII and return `204 No Content` with `private, no-store, max-age=0`.
 * @rationale A tiny first-party beacon endpoint gives real-browser crash observability with zero third-party CSP widening, zero new privacy sub-processors, and predictable compute bounds even under deploy errors or automated spam.
 * @adr ADR-016, ADR-022, ADR-073, ADR-094
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  getRateLimitClientKey,
  guardScraperBotRequest,
  isSameOriginBrowserRequest,
} from '@/lib/api-utils';
import { clientErrorsRateLimiter } from '@/lib/rate-limiter';
import { reportServerError, stripPathQueryAndHash } from '@/lib/server-error-reporter';

export const maxDuration = 10;

const MAX_CLIENT_ERROR_BODY_BYTES = 2048;
const ALLOWED_CLIENT_ERROR_KINDS = new Set([
  'boundary',
  'chunk_load',
  'window_error',
  'unhandled_rejection',
  'storage_quota',
]);

type BoundedBodyReadResult =
  | { status: 'ok'; text: string }
  | { status: 'too_large' }
  | { status: 'error' };

function createClientErrorsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...buildApiSecurityHeaders('same-origin'),
    'Cache-Control': 'private, no-store, max-age=0',
    ...extra,
  };
}

function isAllowedBeaconContentType(request: NextRequest): boolean {
  const raw = request.headers.get('content-type') || '';
  const mediaType = raw.split(';')[0].trim().toLowerCase();
  return mediaType === 'application/json' || mediaType === 'text/plain';
}

async function readBoundedBeaconText(request: NextRequest): Promise<BoundedBodyReadResult> {
  const rawLength = request.headers.get('content-length');
  if (rawLength !== null && rawLength.trim() !== '') {
    const parsedLength = Number(rawLength);
    if (Number.isFinite(parsedLength) && parsedLength > MAX_CLIENT_ERROR_BODY_BYTES) {
      return { status: 'too_large' };
    }
  }

  try {
    if (request.body && typeof request.body.getReader === 'function') {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_CLIENT_ERROR_BODY_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // Non-blocking cancel cleanup
            }
            return { status: 'too_large' };
          }
          chunks.push(value);
        }
      }
      if (chunks.length === 0) return { status: 'ok', text: '' };
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { status: 'ok', text: new TextDecoder('utf-8').decode(combined) };
    }

    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).byteLength > MAX_CLIENT_ERROR_BODY_BYTES) {
      return { status: 'too_large' };
    }
    return { status: 'ok', text: rawText };
  } catch {
    return { status: 'error' };
  }
}

export async function POST(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) {
    return blockedBotResponse;
  }

  if (!isSameOriginBrowserRequest(request)) {
    return new NextResponse(null, {
      status: 403,
      headers: createClientErrorsHeaders(),
    });
  }

  const rateResult = clientErrorsRateLimiter.check(getRateLimitClientKey(request));
  if (!rateResult.success) {
    const retryAfterSec = Math.max(1, Math.ceil(rateResult.resetMs / 1000));
    return new NextResponse(null, {
      status: 429,
      headers: createClientErrorsHeaders({ 'Retry-After': String(retryAfterSec) }),
    });
  }

  if (!isAllowedBeaconContentType(request)) {
    return new NextResponse(null, {
      status: 415,
      headers: createClientErrorsHeaders(),
    });
  }

  const bodyRead = await readBoundedBeaconText(request);
  if (bodyRead.status === 'too_large') {
    return new NextResponse(null, {
      status: 413,
      headers: createClientErrorsHeaders(),
    });
  }
  if (bodyRead.status !== 'ok' || !bodyRead.text.trim()) {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyRead.text);
  } catch {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  const record = parsed as Record<string, unknown>;
  const rawKind = typeof record.kind === 'string' ? record.kind.trim() : '';
  if (!ALLOWED_CLIENT_ERROR_KINDS.has(rawKind)) {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  const rawPath = typeof record.path === 'string' ? record.path.trim() : '/';
  const safePath = stripPathQueryAndHash(rawPath.startsWith('/') ? rawPath : '/');
  if (safePath === '/auth' || safePath.startsWith('/auth/')) {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  const rawMessage = typeof record.message === 'string' ? record.message : '';
  const safeMessage = rawMessage
    .replace(/https?:\/\/[^\s?#]+[?#][^\s]*/gi, '[url]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 300);
  if (!safeMessage) {
    return new NextResponse(null, {
      status: 204,
      headers: createClientErrorsHeaders(),
    });
  }

  const safeBoundary =
    typeof record.boundary === 'string'
      ? record.boundary.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 48)
      : 'client';
  const safeName =
    typeof record.name === 'string'
      ? record.name.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 64)
      : '';
  const safeDigest =
    typeof record.digest === 'string'
      ? record.digest.replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 64)
      : null;

  reportServerError({
    event: 'client.runtime_error',
    route: safePath,
    reason: safeBoundary ? `${rawKind}:${safeBoundary}` : rawKind,
    digest: safeDigest,
    message: safeName ? `${safeName}: ${safeMessage}` : safeMessage,
    notifyWebhook: rawKind === 'boundary' || rawKind === 'chunk_load',
  });

  return new NextResponse(null, {
    status: 204,
    headers: createClientErrorsHeaders(),
  });
}
