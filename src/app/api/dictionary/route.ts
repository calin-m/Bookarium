/**
 * @module src/app/api/dictionary/route
 * @scope Cookie-free read-only Edge/serverless gateway serving bounded 2-letter classic English dictionary prefix shards (`dict/en/<prefix>.json.gz`) from private Cloudflare R2 with 30-day shared CDN caching.
 * @invariant Enforce `guardScraperBotRequest` (`403 private, no-store`), strict query allowlisting (`prefix` only -> `400 no-store`), `dictionaryRateLimiter` (`60 req/min/IP` -> `429`), strict `/^[a-z]{1,2}$/` prefix validation (`400 no-store`, capping global CDN keys at `702`), bounded `64`-entry `5m` `BoundedLruCache` (`globalThis.__bookariumDictionaryShardCache`) + `coalesceInFlight`, `Vercel-Cache-Tag: dictionary`, `Vary: Accept-Encoding`, `CORP: same-origin`, `nosniff`, `404` (`s-maxage=86400`) on confirmed misses, and fail-closed `503 no-store` on unconfigured/error R2 states.
 * @rationale Sharding Webster's 1913 lexicographical JSON into 2-letter prefixes caps CDN cardinality at 702 keys, eliminates third-party runtime API calls, and keeps reader lookups private and near-zero cost.
 * @adr ADR-022, ADR-080, ADR-084, ADR-095
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  guardScraperBotRequest,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { BoundedLruCache, coalesceInFlight, getAnchoredMap } from '@/lib/bounded-lru';
import {
  DICTIONARY_PREFIX_REGEX,
  type DictionaryShardMap,
} from '@/lib/dictionary-lookup';
import { fetchR2DictionaryShard } from '@/lib/r2-client';
import { dictionaryRateLimiter } from '@/lib/rate-limiter';
import { reportServerError } from '@/lib/server-error-reporter';

export const maxDuration = 10;

const ALLOWED_DICTIONARY_QUERY_KEYS = new Set(['prefix']);
const SHARD_CACHE_TTL_MS = 5 * 60 * 1000;
const SHARD_CACHE_MAX_ENTRIES = 64;

interface CachedDictionaryShard {
  status: 'ok' | 'not_found';
  entries?: DictionaryShardMap;
  expiresAt: number;
}

const shardCache = new BoundedLruCache<string, CachedDictionaryShard>({
  maxEntries: SHARD_CACHE_MAX_ENTRIES,
  globalKey: '__bookariumDictionaryShardCache',
  isExpired: (entry, now) => entry.expiresAt <= now,
});

const inFlightShards = getAnchoredMap<string, Promise<CachedDictionaryShard | { status: 'unconfigured' | 'error'; reason?: string }>>(
  '__bookariumDictionaryShardInFlight'
);

export async function GET(request: NextRequest) {
  const blockedBotResponse = guardScraperBotRequest(request);
  if (blockedBotResponse) return blockedBotResponse;

  const clientIp = getRateLimitClientKey(request);
  const rateLimit = dictionaryRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(
      rateLimit,
      'Too many dictionary requests. Please slow down and try again.'
    );
  }

  const searchParams = request.nextUrl?.searchParams ?? new URL(request.url).searchParams;
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_DICTIONARY_QUERY_KEYS)) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  const rawPrefix = (searchParams.get('prefix') || '').trim().toLowerCase();
  if (!DICTIONARY_PREFIX_REGEX.test(rawPrefix)) {
    return createNoStoreErrorResponse('Invalid dictionary prefix. Expected 1 to 2 ASCII letters.', 400);
  }

  const cached = shardCache.get(rawPrefix);
  if (cached) {
    if (cached.status === 'not_found') {
      return NextResponse.json(
        { error: 'Dictionary shard not found.' },
        {
          status: 404,
          headers: {
            ...buildApiSecurityHeaders(),
            'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
            'Vercel-CDN-Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=86400',
            'Vercel-Cache-Tag': 'dictionary',
            Vary: 'Accept-Encoding',
          },
        }
      );
    }
    return NextResponse.json(
      { prefix: rawPrefix, entries: cached.entries, source: 'cache' },
      {
        status: 200,
        headers: {
          ...buildApiSecurityHeaders(),
          'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=2592000',
          'Vercel-Cache-Tag': 'dictionary',
          Vary: 'Accept-Encoding',
        },
      }
    );
  }

  try {
    const resolved = await coalesceInFlight(inFlightShards, rawPrefix, async () => {
      const result = await fetchR2DictionaryShard(rawPrefix);
      if (result.status === 'ok') {
        const entry: CachedDictionaryShard = {
          status: 'ok',
          entries: result.entries,
          expiresAt: Date.now() + SHARD_CACHE_TTL_MS,
        };
        shardCache.set(rawPrefix, entry);
        return entry;
      }
      if (result.status === 'not_found') {
        const entry: CachedDictionaryShard = {
          status: 'not_found',
          expiresAt: Date.now() + SHARD_CACHE_TTL_MS,
        };
        shardCache.set(rawPrefix, entry);
        return entry;
      }
      if (result.status === 'unconfigured') {
        return { status: 'unconfigured' as const };
      }
      return { status: 'error' as const, reason: result.reason };
    });

    if (resolved.status === 'not_found') {
      return NextResponse.json(
        { error: 'Dictionary shard not found.' },
        {
          status: 404,
          headers: {
            ...buildApiSecurityHeaders(),
            'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
            'Vercel-CDN-Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=86400',
            'Vercel-Cache-Tag': 'dictionary',
            Vary: 'Accept-Encoding',
          },
        }
      );
    }

    if (resolved.status !== 'ok') {
      if (resolved.status === 'error') {
        reportServerError({
          event: 'api.dictionary_error',
          route: '/api/dictionary',
          method: 'GET',
          reason: resolved.reason || 'r2_error',
          status: 503,
          message: `Dictionary shard unavailable for prefix "${rawPrefix}"`,
        });
      }
      return createNoStoreErrorResponse('Dictionary service is currently unavailable.', 503);
    }

    return NextResponse.json(
      { prefix: rawPrefix, entries: resolved.entries, source: 'r2' },
      {
        status: 200,
        headers: {
          ...buildApiSecurityHeaders(),
          'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000',
          'Vercel-CDN-Cache-Control': 'public, s-maxage=2592000, stale-while-revalidate=2592000',
          'Vercel-Cache-Tag': 'dictionary',
          Vary: 'Accept-Encoding',
        },
      }
    );
  } catch (err) {
    reportServerError({
      event: 'api.dictionary_error',
      route: '/api/dictionary',
      method: 'GET',
      reason: 'unexpected_error',
      status: 503,
      error: err,
    });
    return createNoStoreErrorResponse('Dictionary service is currently unavailable.', 503);
  }
}
