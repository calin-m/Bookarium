/**
 * @module src/app/api/books/content/route
 * @scope Multi-purpose non-OG book asset endpoint streaming plain-text volumes (`type=''`), original EPUB/HTML-ZIP archives (`type=epub|html_zip`), and legacy R2-backed cover JPEGs (`type=cover`), strictly isolated from `next/og` / `@img/sharp` / `resvg.wasm` (`src/proxy.ts`-excluded, guarded directly via `guardContentAssetRequest`).
 * @invariant Reject disallowed query params (`ALLOWED_CONTENT_QUERY_KEYS`: `id`, `type` only — `?s=` and `?url=` rejected with `400 no-store`) and unsupported `type` values (`SUPPORTED_CONTENT_TYPES`: `''`, `'cover'`, `'epub'`, `'html_zip'` — legacy `type=card` returns `400 no-store`) ahead of rate limiting, enforce defense-in-depth Fetch Metadata isolation (`guardContentAssetRequest` returning `403 no-store` on browser deeplinks and `cross-site` hotlinks for text, `type=epub|html_zip`, and `type=cover`, plus disallowed bot UAs and non-`empty` destinations on text/archives, while exempting headerless crawlers/Node probes), enforce mode-scoped and non-additive context-scoped rate limiters (checking `bookContentRateLimiter` first for all plain-text/archive requests plus `bookContentUnverifiedRateLimiter` when unverified, alongside `bookCoverRateLimiter`) partitioned by `/64`-normalized IP keys (`getRateLimitClientKey`), emit `resolveBookAssetVaryHeader(resolvedMetadata)` on `200` jurisdiction-filtered streams (`'Accept-Encoding'` for global `Life+100`-cleared volumes, `resolveVaryCountryHeader()` otherwise), reject HTTP `200` `text/html` outage/interstitial pages (`isHtmlPayload`), and bound payloads (`MAX_R2_BOOK_BYTES` text, `MAX_R2_ARCHIVE_BYTES` archive with `PK\x03\x04` magic-byte check, and `MAX_R2_COVER_BYTES` cover).
 * @invariant Enforce `HTTP 451` gatekeeping whenever resolved metadata restricts a volume in the caller's jurisdiction (including US `copyright === true` blocks) on plain-text and `type=epub|html_zip` requests via `enforceBookAssetJurisdictionGate` (`jurisdiction-gate.ts`), fail closed with `503` on transient configured DB outages across both US and international callers (`404` on confirmed missing rows) while bypassing `resolveBookMetadata` for `type=cover` requests; emit `Cross-Origin-Resource-Policy: same-origin` on all responses.
 * @invariant Serve `type=cover`, plain text (with raw `Content-Encoding: gzip` passthrough via `fetchR2BookGzipBytes` / `bookContentGzipLruCache` when the caller advertises `Accept-Encoding: gzip`), and fallback archives (`type=epub|html_zip` with `request.signal` abort forwarding, `Content-Disposition: attachment`, and sandboxed `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'none'`) strictly from private Cloudflare R2 (`404` on R2 miss—enriching plain-text `404` payloads with `availableFormat` via `headR2AvailableArchiveFormat`—and `503` when R2 is unconfigured for plain text/archives or `404` for covers, zero Project Gutenberg or external mirror fallback), fail closed cleanly via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, coalesce concurrent upstream R2 fetches per `bookId` inside `inFlightR2Fetches` / `inFlightR2GzipFetches`, cache resolved payloads in `bookContentLruCache` / `bookContentGzipLruCache`, and attach `Vercel-Cache-Tag` (`covers` on `200` cover responses, `book-content` on `200` plain-text and archive responses) while keeping `no-store` errors untagged.
 * @rationale Keeping R2 credentials server-only eliminates browser/runtime Project Gutenberg requests and external cover hotlinking completely, isolating `/api/books/content` from `next/og` sheds ~22 MB of serverless trace per deployment, excluding it from `src/proxy.ts` removes duplicate Fluid Compute invocations on CDN hits, and collapsing `Vary` on `Life+100`-cleared classics eliminates ~200× country cache fragmentation.
 * @adr ADR-016, ADR-022, ADR-039, ADR-080, ADR-082, ADR-084, ADR-087, ADR-089, ADR-092
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  bookContentRateLimiter,
  bookContentUnverifiedRateLimiter,
  bookCoverRateLimiter,
} from '@/lib/rate-limiter';
import {
  MAX_BOOK_ID,
  getRateLimitClientKey,
  createRateLimitErrorResponse,
  buildApiSecurityHeaders,
  hasUnexpectedQueryParams,
  createNoStoreErrorResponse,
  guardContentAssetRequest,
  hasVerifiedSameOriginRequestContext,
  parsePositiveBookId,
} from '@/lib/api-utils';
import {
  fetchR2BookGzipBytes,
  fetchR2BookText,
  fetchR2BookArchiveStream,
  headR2AvailableArchiveFormat,
  type R2BookGzipFetchResult,
  type R2BookTextFetchResult,
} from '@/lib/r2-client';
import { coalesceInFlight } from '@/lib/bounded-lru';

import {
  getCachedBookContent,
  getCachedBookGzipContent,
  setCachedBookContent,
  setCachedBookGzipContent,
} from './metadata-cache';
import {
  enforceBookAssetJurisdictionGate,
  resolveBookAssetVaryHeader,
} from './jurisdiction-gate';
import { fetchR2CoverAssetResponse } from './cover-asset';

export const maxDuration = 30;

const ALLOWED_CONTENT_QUERY_KEYS = new Set(['id', 'type']);
const DEV_ONLY_CONTENT_QUERY_KEYS = new Set(['country']);
const SUPPORTED_CONTENT_TYPES = new Set(['', 'cover', 'epub', 'html_zip']);
const inFlightR2Fetches = new Map<number, Promise<R2BookTextFetchResult>>();
const inFlightR2GzipFetches = new Map<number, Promise<R2BookGzipFetchResult>>();

async function mapMissingBookTextError(
  bookId: number,
  status: 'unconfigured' | 'not_found' | 'error'
): Promise<NextResponse> {
  if (status === 'unconfigured') {
    return createNoStoreErrorResponse(
      'Cloudflare R2 asset storage is not configured for this environment. Open an offline-saved volume or configure R2_* credentials.',
      503
    );
  }

  if (status === 'not_found') {
    const availableFormat = await headR2AvailableArchiveFormat(bookId);
    if (availableFormat) {
      return NextResponse.json(
        {
          error: 'Book text is not available in R2 asset storage.',
          availableFormat,
        },
        {
          status: 404,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            ...buildApiSecurityHeaders('same-origin'),
          },
        }
      );
    }
    return createNoStoreErrorResponse(
      'Book text is not available in R2 asset storage.',
      404
    );
  }

  return createNoStoreErrorResponse(
    'Failed to fetch unabridged text from R2 asset storage.',
    502
  );
}

export async function GET(request: NextRequest) {
  const blockedAssetResponse = guardContentAssetRequest(request);
  if (blockedAssetResponse) {
    return blockedAssetResponse;
  }

  const clientIp = getRateLimitClientKey(request);
  const { searchParams } = new URL(request.url);
  const typeParam = (searchParams.get('type') || '').trim();

  if (
    hasUnexpectedQueryParams(
      searchParams,
      ALLOWED_CONTENT_QUERY_KEYS,
      DEV_ONLY_CONTENT_QUERY_KEYS
    )
  ) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  if (!SUPPORTED_CONTENT_TYPES.has(typeParam)) {
    return createNoStoreErrorResponse('Unsupported content "type" parameter.', 400);
  }

  if (typeParam === 'cover') {
    const rateLimit = bookCoverRateLimiter.check(clientIp);
    if (!rateLimit.success) {
      return createRateLimitErrorResponse(rateLimit);
    }
  } else {
    const contentRateLimit = bookContentRateLimiter.check(clientIp);
    if (!contentRateLimit.success) {
      return createRateLimitErrorResponse(contentRateLimit);
    }
    if (!hasVerifiedSameOriginRequestContext(request)) {
      const unverifiedRateLimit = bookContentUnverifiedRateLimiter.check(clientIp);
      if (!unverifiedRateLimit.success) {
        return createRateLimitErrorResponse(unverifiedRateLimit);
      }
    }
  }

  try {
    const idParam = searchParams.get('id') || '';

    if (!idParam) {
      return createNoStoreErrorResponse('Missing "id" parameter.', 400);
    }

    const bookId = parsePositiveBookId(idParam, MAX_BOOK_ID, { allowWhitespace: false });
    if (!bookId) {
      return createNoStoreErrorResponse('Missing or invalid Project Gutenberg book ID.', 400);
    }

    // Extract user jurisdiction through deterministic priority cascade
    // Jurisdictional Copyright Gatekeeper:
    // Verify public domain status across US (`copyright === true` -> 451) and international jurisdictions (`503` fail-closed when metadata unavailable), while bypassing metadata lookups on `type=cover`.
    let resolvedMetadata = null;
    if (typeParam !== 'cover') {
      const gate = await enforceBookAssetJurisdictionGate(bookId, request, searchParams);
      if (!gate.allowed) {
        return gate.response;
      }
      resolvedMetadata = gate.metadata;
    }
    const assetVaryHeader = resolveBookAssetVaryHeader(resolvedMetadata);

    // ==========================================================================
    // Binary Cover Image Streaming (Strict Private Cloudflare R2 Storage)
    // ==========================================================================
    if (typeParam === 'cover') {
      return await fetchR2CoverAssetResponse(bookId, () => ({
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000',
        Vary: 'Accept-Encoding',
        'Vercel-Cache-Tag': 'covers',
        'X-Bookarium-Source': 'r2',
        ...buildApiSecurityHeaders('same-origin'),
      }));
    }

    // ==========================================================================
    // Binary Rich Edition Archive Streaming (EPUB / HTML-ZIP via ReadableStream)
    // ==========================================================================
    if (typeParam === 'epub' || typeParam === 'html_zip') {
      const streamResult = await fetchR2BookArchiveStream(bookId, typeParam, request.signal);
      if (streamResult.status === 'unconfigured') {
        return createNoStoreErrorResponse(
          'Cloudflare R2 asset storage is not configured for this environment.',
          503
        );
      }
      if (streamResult.status === 'not_found') {
        return createNoStoreErrorResponse(
          'Book archive is not available in R2 asset storage.',
          404
        );
      }
      if (streamResult.status !== 'ok') {
        return createNoStoreErrorResponse(
          'Failed to stream book archive from R2 asset storage.',
          502
        );
      }

      const ext = typeParam === 'epub' ? 'epub' : 'html.zip';
      const archiveHeaders: Record<string, string> = {
        'Content-Type': streamResult.contentType,
        'Content-Disposition': `attachment; filename="bookarium-${bookId}.${ext}"`,
        'Content-Security-Policy': "default-src 'none'; sandbox; frame-ancestors 'none'",
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        Vary: assetVaryHeader,
        'Vercel-Cache-Tag': 'book-content',
        'X-Bookarium-Source': 'r2',
        ...buildApiSecurityHeaders('same-origin'),
      };
      if (streamResult.contentLength !== null) {
        archiveHeaders['Content-Length'] = String(streamResult.contentLength);
      }

      return new NextResponse(streamResult.stream, {
        status: 200,
        headers: archiveHeaders,
      });
    }

    // ==========================================================================
    // Tier 0 / Tier 1: Plain Text & Gzip-Passthrough Storage (books/<id>.txt.gz)
    // ==========================================================================
    const acceptsGzip = (request.headers.get('accept-encoding') || '')
      .toLowerCase()
      .includes('gzip');

    if (acceptsGzip) {
      const cachedGzip = getCachedBookGzipContent(bookId);
      if (cachedGzip) {
        return new NextResponse(cachedGzip.bytes.slice(0), {
          status: 200,
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Content-Encoding': 'gzip',
            'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
            Vary: assetVaryHeader,
            'Vercel-Cache-Tag': 'book-content',
            'X-Bookarium-Source': cachedGzip.source,
            ...buildApiSecurityHeaders('same-origin'),
          },
        });
      }

      const gzipResult = await coalesceInFlight(inFlightR2GzipFetches, bookId, () =>
        fetchR2BookGzipBytes(bookId)
      );
      if (gzipResult.status !== 'ok') {
        return await mapMissingBookTextError(bookId, gzipResult.status);
      }

      setCachedBookGzipContent(bookId, gzipResult.bytes, 'r2');

      return new NextResponse(gzipResult.bytes.slice(0), {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Encoding': 'gzip',
          'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
          Vary: assetVaryHeader,
          'Vercel-Cache-Tag': 'book-content',
          'X-Bookarium-Source': 'r2',
          ...buildApiSecurityHeaders('same-origin'),
        },
      });
    }

    const cachedBook = getCachedBookContent(bookId);
    if (cachedBook) {
      const responseHeaders: Record<string, string> = {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'Vary': assetVaryHeader,
        'Vercel-Cache-Tag': 'book-content',
        ...buildApiSecurityHeaders('same-origin'),
      };
      if (cachedBook.source === 'r2') {
        responseHeaders['X-Bookarium-Source'] = cachedBook.source;
      }
      return new NextResponse(cachedBook.text, {
        status: 200,
        headers: responseHeaders,
      });
    }

    const r2Result = await coalesceInFlight(inFlightR2Fetches, bookId, () =>
      fetchR2BookText(bookId)
    );

    if (r2Result.status !== 'ok') {
      return await mapMissingBookTextError(bookId, r2Result.status);
    }
    if (!r2Result.text) {
      return await mapMissingBookTextError(bookId, 'error');
    }

    setCachedBookContent(bookId, r2Result.text, 'r2');

    return new NextResponse(r2Result.text, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'Vary': assetVaryHeader,
        'Vercel-Cache-Tag': 'book-content',
        'X-Bookarium-Source': 'r2',
        ...buildApiSecurityHeaders('same-origin'),
      },
    });
  } catch {
    return createNoStoreErrorResponse('Failed to serve book content.', 503);
  }
}
