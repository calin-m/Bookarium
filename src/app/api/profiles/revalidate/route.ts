/**
 * @module src/app/api/profiles/revalidate/route
 * @scope Authenticated, same-origin POST route handler surgically evicting a scholar's own `/u/[username]` metadata LRU (`evictServerProfileCache`), Next.js Data Cache tags (`scholar-profile:<handle>`, `scholar-card:<handle>`), and layout path cache after public profile or visibility edits.
 * @invariant Reject disallowed query parameters (`400 no-store`), enforce `profileRevalidateRateLimiter` (`429`), require same-origin CSRF checks (`Sec-Fetch-Site !== 'cross-site'` and matching `Origin` when present -> `403 no-store`), return `503 no-store` when Supabase is unconfigured, require an authenticated Supabase session (`401 no-store`), derive the primary handle strictly from `supabase.rpc('get_own_profile')` (never trusting arbitrary client handles), allow at most one validated optional `previousUsername` from a bounded JSON body (`<= 2048` bytes) for handle renames, purge at most 2 handles via `evictServerProfileCache`, `revalidateTag(tag, { expire: 0 })`, and `revalidatePath('/u/<handle>', 'layout')`, and always respond `no-store` with `same-origin` CORP headers.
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
} from '@/lib/api-utils';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { createClient } from '@/lib/supabase/server';
import {
  isValidScholarHandle,
  normalizeScholarHandle,
} from '@/lib/public-profile-queries';
import { evictServerProfileCache } from '@/app/(app)/u/[username]/profile-layout-utils';

const ALLOWED_REVALIDATE_QUERY_KEYS = new Set<string>();
const MAX_BODY_BYTES = 2048;

function isSameOriginRequest(request: NextRequest): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const originHeader = request.headers.get('origin')?.trim();
  if (!originHeader) {
    return true;
  }

  try {
    const parsedOrigin = new URL(originHeader).origin;
    const requestUrlOrigin = new URL(request.url).origin;
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const hostHeader = forwardedHost || request.headers.get('host')?.trim();
    if (parsedOrigin === requestUrlOrigin) {
      return true;
    }
    if (hostHeader) {
      const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
      const expectedProto =
        forwardedProto === 'http' || forwardedProto === 'https'
          ? forwardedProto
          : new URL(request.url).protocol.replace(/:$/, '');
      return parsedOrigin === `${expectedProto}://${hostHeader}`;
    }
    return false;
  } catch {
    return false;
  }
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

  if (!isSameOriginRequest(request)) {
    return createNoStoreErrorResponse('Cross-origin profile revalidation is forbidden.', 403);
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
    const previousUsername = await readOptionalPreviousUsername(request);
    if (previousUsername) {
      handles.add(previousUsername);
    }

    if (typeof supabase.rpc === 'function') {
      const { data: ownProfileData } = await supabase.rpc('get_own_profile');
      const ownRow = Array.isArray(ownProfileData) ? ownProfileData[0] : ownProfileData;
      if (ownRow && typeof ownRow === 'object' && 'username' in ownRow) {
        const rawHandle = (ownRow as { username?: unknown }).username;
        if (typeof rawHandle === 'string') {
          const normalized = normalizeScholarHandle(rawHandle);
          if (isValidScholarHandle(normalized)) {
            handles.add(normalized);
          }
        }
      }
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
