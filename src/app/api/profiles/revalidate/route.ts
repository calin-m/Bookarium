/**
 * @module src/app/api/profiles/revalidate/route
 * @scope Authenticated, same-origin POST route handler surgically evicting a scholar's own `/u/[username]` metadata LRU (`evictServerProfileCache`), Next.js Data Cache tags (`scholar-profile:<handle>`, `scholar-card:<handle>`), and layout path cache after public profile or visibility edits.
 * @invariant Reject disallowed query parameters (`400 no-store`), enforce `profileRevalidateRateLimiter` (`429`, `maxDuration = 15`), require strict same-origin CSRF checks via `isSameOriginBrowserRequest` (rejecting `cross-site`, `same-site`, and headerless requests -> `403 no-store`) and `Content-Type: application/json` (`415 no-store`), return `503 no-store` when Supabase is unconfigured, require an authenticated Supabase session (`401 no-store`), derive the primary handle strictly from `supabase.rpc('get_own_profile')` (never trusting arbitrary client handles), allow at most one validated optional `previousUsername` from a bounded JSON body (`<= 2048` bytes) only when `previousUsername === ownHandle` or `supabase.rpc('get_public_profile_by_username')` confirms no active public scholar owns that handle (failing closed on RPC errors or live owners), purge at most 2 handles via `evictServerProfileCache`, `revalidateTag(tag, { expire: 0 })`, and `revalidatePath('/u/<handle>', 'layout')`, and always respond `no-store` with `same-origin` CORP headers.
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

async function readOptionalPreviousUsername(request: NextRequest): Promise<string | null> {
  try {
    const rawText = await request.text();
    if (!rawText || rawText.length > MAX_BODY_BYTES) {
      return null;
    }
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const rawPrev = (parsed as { previousUsername?: unknown }).previousUsername;
    if (typeof rawPrev !== 'string') {
      return null;
    }
    const normalized = normalizeScholarHandle(rawPrev);
    return isValidScholarHandle(normalized) ? normalized : null;
  } catch {
    return null;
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

    const handles = new Set<string>();
    let ownHandle: string | null = null;
    if (typeof supabase.rpc === 'function') {
      const { data: ownProfileData } = await supabase.rpc('get_own_profile');
      const ownRow = Array.isArray(ownProfileData) ? ownProfileData[0] : ownProfileData;
      if (ownRow && typeof ownRow === 'object' && 'username' in ownRow) {
        const rawHandle = (ownRow as { username?: unknown }).username;
        if (typeof rawHandle === 'string') {
          const normalized = normalizeScholarHandle(rawHandle);
          if (isValidScholarHandle(normalized)) {
            ownHandle = normalized;
          }
        }
      }
    }

    const previousUsername = await readOptionalPreviousUsername(request);
    if (previousUsername && previousUsername !== ownHandle && typeof supabase.rpc === 'function') {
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
      } catch {
        // Fail closed when ownership verification RPC fails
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
  } catch {
    return createNoStoreErrorResponse('Failed to revalidate scholar profile cache.', 503);
  }
}
