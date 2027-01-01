/**
 * @module src/app/api/profiles/revalidate/route
 * @scope Authenticated, same-origin POST route handler surgically evicting a scholar's own `/u/[username]` metadata LRU (`evictServerProfileCache`), Next.js Data Cache tags (`scholar-profile:<handle>`, `scholar-card:<handle>`), and layout path cache after public profile or visibility edits.
 * @invariant Reject disallowed query parameters (`400 no-store`), enforce `profileRevalidateRateLimiter` by IP and authenticated `user:<id>` (`429`, `maxDuration = 15`), require strict same-origin CSRF checks via `isSameOriginBrowserRequest` (rejecting `cross-site`, `same-site`, and headerless requests -> `403 no-store`) and `Content-Type: application/json` (`415 no-store`), reject oversized `Content-Length` or streamed request bodies exceeding `MAX_BODY_BYTES` (`2048`) with `413 no-store` before full buffering, return `503 no-store` when Supabase is unconfigured, require an authenticated Supabase session (`401 no-store`), derive the primary handle strictly from `supabase.rpc('get_own_profile')` (never trusting arbitrary client handles), allow at most one validated optional `previousUsername` only when `ownProfileExists` is true and either `previousUsername === ownHandle` or `supabase.rpc('get_public_profile_by_username')` confirms no active public scholar owns that handle (failing closed on RPC errors or live owners), purge at most 2 handles via `evictServerProfileCache`, `revalidateTag(tag, { expire: 0 })`, and `revalidatePath('/u/<handle>', 'layout')`, and always respond `no-store` with `same-origin` CORP headers.
 * @rationale Surgical per-handle invalidation ensures public sanctuary visibility toggles (`is_public = false`), bio edits, and handle renames propagate immediately without flushing unrelated scholars' caches or introducing unauthenticated purge abuse.
 * @adr ADR-022, ADR-033, ADR-080, ADR-086
 */

import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { profileRevalidateRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  hasUnexpectedQueryParams,
  isSameOriginBrowserRequest,
} from '@/lib/api-utils';
import { resolveCanonicalAuthOrigin } from '@/lib/redirect-sanitizer';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createClient } from '@/lib/supabase/server';
import { reportServerError } from '@/lib/server-error-reporter';
import {
  isValidScholarHandle,
  normalizeScholarHandle,
} from '@/lib/public-profile-queries';
import { evictServerProfileCache } from '@/app/(app)/u/[username]/profile-layout-utils';

export const maxDuration = 15;

const ALLOWED_REVALIDATE_QUERY_KEYS = new Set<string>();
const MAX_BODY_BYTES = 2048;

function isJsonContentType(request: NextRequest): boolean {
  const raw = request.headers.get('content-type') || '';
  const mime = raw.split(';')[0]?.trim().toLowerCase();
  return mime === 'application/json';
}

type BoundedBodyReadResult =
  | { status: 'ok'; text: string }
  | { status: 'too_large' }
  | { status: 'error' };

async function readBoundedRequestText(
  request: NextRequest,
  maxBytes: number
): Promise<BoundedBodyReadResult> {
  const rawLength = request.headers.get('content-length');
  if (rawLength !== null && rawLength.trim() !== '') {
    const parsedLength = Number(rawLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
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
          if (totalBytes > maxBytes) {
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
      if (chunks.length === 0) {
        return { status: 'ok', text: '' };
      }
      const combined = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { status: 'ok', text: new TextDecoder('utf-8').decode(combined) };
    }

    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
      return { status: 'too_large' };
    }
    return { status: 'ok', text: rawText };
  } catch {
    return { status: 'error' };
  }
}

async function readOptionalPreviousUsername(
  request: NextRequest
): Promise<{ status: 'ok'; username: string | null } | { status: 'too_large' }> {
  const bodyRead = await readBoundedRequestText(request, MAX_BODY_BYTES);
  if (bodyRead.status === 'too_large') {
    return { status: 'too_large' };
  }
  if (bodyRead.status !== 'ok' || !bodyRead.text) {
    return { status: 'ok', username: null };
  }
  try {
    const parsed: unknown = JSON.parse(bodyRead.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { status: 'ok', username: null };
    }
    const rawPrev = (parsed as { previousUsername?: unknown }).previousUsername;
    if (typeof rawPrev !== 'string') {
      return { status: 'ok', username: null };
    }
    const normalized = normalizeScholarHandle(rawPrev);
    return { status: 'ok', username: isValidScholarHandle(normalized) ? normalized : null };
  } catch {
    return { status: 'ok', username: null };
  }
}

export async function POST(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_REVALIDATE_QUERY_KEYS)) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = profileRevalidateRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  const canonicalOrigin = resolveCanonicalAuthOrigin(new URL(request.url).origin);
  if (
    !isSameOriginBrowserRequest(request, {
      additionalAllowedOrigins: [canonicalOrigin],
    })
  ) {
    return createNoStoreErrorResponse('Cross-origin profile revalidation is forbidden.', 403);
  }

  if (!isJsonContentType(request)) {
    return createNoStoreErrorResponse('Content-Type must be application/json.', 415);
  }

  if (!isSupabaseConfigured()) {
    return createNoStoreErrorResponse('Profile service is unavailable.', 503);
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user?.id) {
      return createNoStoreErrorResponse('Authentication required.', 401);
    }

    const userRateLimit = profileRevalidateRateLimiter.check(`user:${user.id}`);
    if (!userRateLimit.success) {
      return createRateLimitErrorResponse(userRateLimit);
    }

    const handles = new Set<string>();
    let ownHandle: string | null = null;
    let ownProfileExists = false;
    if (typeof supabase.rpc === 'function') {
      const { data: ownProfileData } = await supabase.rpc('get_own_profile');
      const ownRow = Array.isArray(ownProfileData) ? ownProfileData[0] : ownProfileData;
      if (ownRow && typeof ownRow === 'object') {
        ownProfileExists = true;
        if ('username' in ownRow) {
          const rawHandle = (ownRow as { username?: unknown }).username;
          if (typeof rawHandle === 'string') {
            const normalized = normalizeScholarHandle(rawHandle);
            if (isValidScholarHandle(normalized)) {
              ownHandle = normalized;
            }
          }
        }
      }
    }

    const previousRead = await readOptionalPreviousUsername(request);
    if (previousRead.status === 'too_large') {
      return createNoStoreErrorResponse('Request body exceeds 2048 byte limit.', 413);
    }
    const previousUsername = previousRead.username;
    if (
      ownProfileExists &&
      previousUsername &&
      previousUsername !== ownHandle &&
      typeof supabase.rpc === 'function'
    ) {
      try {
        const { data: prevData, error: prevErr } = await supabase.rpc(
          'get_public_profile_by_username',
          { target_username: previousUsername }
        );
        const hasLivePublicOwner = Array.isArray(prevData)
          ? prevData.length > 0
          : Boolean(prevData);
        if (!prevErr && !hasLivePublicOwner) {
          handles.add(previousUsername);
        }
      } catch (err) {
        // Fail closed when ownership verification RPC fails
        reportServerError({
          event: 'api.profile_revalidate_error',
          route: '/api/profiles/revalidate',
          method: 'POST',
          reason: 'ownership_rpc_failed',
          error: err,
          notifyWebhook: false,
        });
      }
    }

    if (ownHandle) {
      handles.add(ownHandle);
    }

    const revalidated = Array.from(handles).slice(0, 2);
    for (const handle of revalidated) {
      evictServerProfileCache(handle);
      revalidateTag(`scholar-profile:${handle}`, { expire: 0 });
      revalidateTag(`scholar-card:${handle}`, { expire: 0 });
      revalidatePath(`/u/${encodeURIComponent(handle)}`, 'layout');
    }
    revalidateTag('scholar-directory', { expire: 0 });

    return NextResponse.json(
      { revalidated },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, max-age=0',
          ...buildApiSecurityHeaders('same-origin'),
        },
      }
    );
  } catch (err) {
    reportServerError({
      event: 'api.profile_revalidate_error',
      route: '/api/profiles/revalidate',
      method: 'POST',
      reason: 'unhandled',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Failed to revalidate scholar profile cache.', 503);
  }
}
