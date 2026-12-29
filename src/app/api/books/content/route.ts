/**
 * @module src/app/api/books/content/route
 * @scope Multi-purpose non-OG book asset endpoint streaming plain-text volumes (`type=''`), original EPUB/HTML-ZIP archives (`type=epub|html_zip`), and legacy R2-backed cover JPEGs (`type=cover`), strictly isolated from `next/og` / `@img/sharp` / `resvg.wasm` (`src/proxy.ts`-excluded, guarded directly via `guardContentAssetRequest`).
 * @invariant Reject disallowed query params (`ALLOWED_CONTENT_QUERY_KEYS`: `id`, `type` only — `?s=` and `?url=` rejected with `400 no-store`) and unsupported `type` values (`SUPPORTED_CONTENT_TYPES`: `''`, `'cover'`, `'epub'`, `'html_zip'` — legacy `type=card` returns `400 no-store`) ahead of rate limiting, enforce defense-in-depth Fetch Metadata isolation (`guardContentAssetRequest` returning `403 no-store` on browser deeplinks and `cross-site` hotlinks for text, `type=epub|html_zip`, and `type=cover`, plus disallowed bot UAs and non-`empty` destinations on text/archives, while exempting headerless crawlers/Node probes), enforce mode-scoped and stacked context-scoped rate limiters (checking `bookContentRateLimiter` first for all plain-text/archive requests plus `bookContentUnverifiedRateLimiter` when unverified, alongside `bookCoverRateLimiter`) partitioned by `/64`-normalized IP keys (`getRateLimitClientKey`), emit `resolveBookAssetVaryHeader(resolvedMetadata)` on `200` jurisdiction-filtered streams (`'Accept-Encoding'` for global `Life+100`-cleared volumes, `resolveVaryCountryHeader()` otherwise), reject HTTP `200` `text/html` outage/interstitial pages (`isHtmlPayload`), and bound payloads (`MAX_R2_BOOK_BYTES` text, `MAX_R2_ARCHIVE_BYTES` archive with `PK\x03\x04` magic-byte check, and `MAX_R2_COVER_BYTES` cover).
 * @invariant Enforce `HTTP 451` gatekeeping whenever resolved metadata restricts a volume in the caller's jurisdiction (including US `copyright === true` blocks) on plain-text and `type=epub|html_zip` requests via `enforceBookAssetJurisdictionGate` (`jurisdiction-gate.ts`), fail closed with `503` on transient configured DB outages across both US and international callers (`404` on confirmed missing rows) while bypassing `resolveBookMetadata` for `type=cover` requests; emit `Cross-Origin-Resource-Policy: same-origin` on all responses.
 * @invariant Serve `type=cover`, streamed decompressed UTF-8 text (`books/<id>.txt.gz` validated via `fetchR2BookTextStream` + `gunzipBounded` pre-header bomb check, coalesced behind an isolated internal `AbortController` in `acquireCoalescedR2TextStream` so a leader disconnect never aborts concurrent waiters, and emitted in `64 KiB` `ReadableStream` chunks so Next.js / Vercel Edge apply transport compression cleanly without double-encoding or buffering past Vercel's 4.5 MB limit), and fallback archives (`type=epub|html_zip` with `request.signal` abort forwarding, `Content-Disposition: attachment`, and sandboxed `Content-Security-Policy: default-src 'none'; sandbox; frame-ancestors 'none'`) strictly from private Cloudflare R2 (`404` short-circuit ahead of R2 `GET` and `HEAD` probes whenever projected `contentFormat` is incompatible—plain text skips R2 for `'epub' | 'html_zip' | 'none'`, archives skip R2 for `'none' | 'txt'` or mismatched archive types—enriching plain-text `404` payloads with `availableFormat` via `headR2AvailableArchiveFormat` only when format is unknown or `'txt'`, and `503` when R2 is unconfigured for plain text/archives or `404` for covers, zero Project Gutenberg or external mirror fallback), fail closed cleanly via top-level `try/catch` (`503 no-store`) on unexpected runtime errors, cache resolved text payloads `<= MAX_CACHEABLE_BOOK_CHARS` in `bookContentLruCache`, and attach surgical `Vercel-Cache-Tag` (`covers,cover:<bookId>` on `200` and confirmed `404` cover responses, `book-content,book:<bookId>` on `200` plain-text and archive responses) while keeping `no-store` errors untagged.
 * @rationale Keeping R2 credentials server-only eliminates browser/runtime Project Gutenberg requests and external cover hotlinking completely, isolating `/api/books/content` from `next/og` sheds ~22 MB of serverless trace per deployment, excluding it from `src/proxy.ts` removes duplicate Fluid Compute invocations on CDN hits, and collapsing `Vary` on `Life+100`-cleared classics eliminates ~200× country cache fragmentation.
 * @adr ADR-016, ADR-022, ADR-080, ADR-082, ADR-084, ADR-087, ADR-089, ADR-092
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
  fetchR2BookTextStream,
  fetchR2BookArchiveStream,
  headR2AvailableArchiveFormat,
} from '@/lib/r2-client';

import {
  MAX_CACHEABLE_BOOK_CHARS,
  getCachedBookContent,
  setCachedBookContent,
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

interface CoalescedR2TextStreamEntry {
  controller: AbortController;
  promise: Promise<
    | { status: 'ok' }
    | { status: 'not_found' | 'unconfigured' | 'error' }
  >;
  remaining: ReadableStream<Uint8Array> | null;
  waiters: number;
  settled: boolean;
}

const inFlightR2TextStreams = new Map<number, CoalescedR2TextStreamEntry>();

async function acquireCoalescedR2TextStream(
  bookId: number,
  signal: AbortSignal
): Promise<
  | { status: 'ok'; stream: ReadableStream<Uint8Array> }
  | { status: 'not_found' | 'unconfigured' | 'error' }
> {
  if (signal.aborted) {
    return { status: 'error' };
  }

  let entry = inFlightR2TextStreams.get(bookId);
  if (!entry) {
    const controller = new AbortController();
    const newEntry: CoalescedR2TextStreamEntry = {
      controller,
      promise: Promise.resolve({ status: 'error' }),
      remaining: null,
      waiters: 0,
      settled: false,
    };
    newEntry.promise = fetchR2BookTextStream(bookId, controller.signal, {
      maxCacheChars: MAX_CACHEABLE_BOOK_CHARS,
      onCompleteText: (text) => setCachedBookContent(bookId, text, 'r2'),
    }).then((result) => {
      newEntry.settled = true;
      if (result.status === 'ok') {
        if (newEntry.waiters === 0) {
          void result.stream.cancel().catch(() => {});
          return { status: 'error' as const };
        }
        newEntry.remaining = result.stream;
        return { status: 'ok' as const };
      }
      return { status: result.status };
    }).catch(() => {
      newEntry.settled = true;
      return { status: 'error' as const };
    });
    entry = newEntry;
    inFlightR2TextStreams.set(bookId, entry);
  }

  entry.waiters++;
  let onCallerAbort: (() => void) | null = null;
  try {
    const outcome = await new Promise<
      | { status: 'ok' }
      | { status: 'not_found' | 'unconfigured' | 'error' }
      | { status: 'caller_aborted' }
    >((resolve) => {
      if (signal.aborted) {
        resolve({ status: 'caller_aborted' });
        return;
      }
      onCallerAbort = () => resolve({ status: 'caller_aborted' });
      signal.addEventListener('abort', onCallerAbort, { once: true });
      entry.promise.then(resolve, () => resolve({ status: 'error' }));
    });

    if (outcome.status === 'caller_aborted') {
      return { status: 'error' };
    }
    if (outcome.status !== 'ok' || !entry.remaining) {
      return outcome.status === 'ok' ? { status: 'error' } : outcome;
    }
    if (entry.waiters === 1) {
      const stream = entry.remaining;
      entry.remaining = null;
      return { status: 'ok', stream };
    }
    const [branch, rest] = entry.remaining.tee();
    entry.remaining = rest;
    return { status: 'ok', stream: branch };
  } finally {
    if (onCallerAbort) {
      signal.removeEventListener('abort', onCallerAbort);
    }
    entry.waiters--;
    if (entry.waiters === 0) {
      if (inFlightR2TextStreams.get(bookId) === entry) {
        inFlightR2TextStreams.delete(bookId);
      }
      if (!entry.settled) {
        entry.controller.abort();
      }
      if (entry.remaining) {
        void entry.remaining.cancel().catch(() => {});
        entry.remaining = null;
      }
    }
  }
}

async function mapMissingBookTextError(
  bookId: number,
  status: 'unconfigured' | 'not_found' | 'error',
  knownContentFormat?: 'txt' | 'epub' | 'html_zip' | 'none' | null
): Promise<NextResponse> {
  if (status === 'unconfigured') {
    return createNoStoreErrorResponse(
      'Cloudflare R2 asset storage is not configured for this environment. Open an offline-saved volume or configure R2_* credentials.',
      503
    );
  }

  if (status === 'not_found') {
    if (knownContentFormat === 'epub' || knownContentFormat === 'html_zip') {
      return createNoStoreErrorResponse(
        'Book text is not available in R2 asset storage.',
        404,
        { availableFormat: knownContentFormat }
      );
    }
    if (knownContentFormat === 'none') {
      return createNoStoreErrorResponse(
        'Book text is not available in R2 asset storage.',
        404
      );
    }
    const availableFormat = await headR2AvailableArchiveFormat(bookId);
    if (availableFormat) {
      return createNoStoreErrorResponse(
        'Book text is not available in R2 asset storage.',
        404,
        { availableFormat }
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
    let knownContentFormat: 'txt' | 'epub' | 'html_zip' | 'none' | null | undefined;
    if (typeParam !== 'cover') {
      const gate = await enforceBookAssetJurisdictionGate(bookId, request, searchParams);
      if (!gate.allowed) {
        return gate.response;
      }
      resolvedMetadata = gate.metadata;
      knownContentFormat = gate.contentFormat;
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
        'Vercel-Cache-Tag': `covers,cover:${bookId}`,
        'X-Bookarium-Source': 'r2',
        ...buildApiSecurityHeaders('same-origin'),
      }));
    }

    // ==========================================================================
    // Binary Rich Edition Archive Streaming (EPUB / HTML-ZIP via ReadableStream)
    // ==========================================================================
    if (typeParam === 'epub' || typeParam === 'html_zip') {
      if (
        knownContentFormat === 'none' ||
        knownContentFormat === 'txt' ||
        (knownContentFormat && knownContentFormat !== typeParam)
      ) {
        return createNoStoreErrorResponse(
          'Book archive is not available in R2 asset storage.',
          404
        );
      }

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
        'Vercel-Cache-Tag': `book-content,book:${bookId}`,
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
    // Tier 0 / Tier 1: Plain Text Storage (books/<id>.txt.gz)
    // ==========================================================================
    const cachedBook = getCachedBookContent(bookId);
    if (cachedBook) {
      const responseHeaders: Record<string, string> = {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'Vary': assetVaryHeader,
        'Vercel-Cache-Tag': `book-content,book:${bookId}`,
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

    if (
      knownContentFormat === 'epub' ||
      knownContentFormat === 'html_zip' ||
      knownContentFormat === 'none'
    ) {
      return await mapMissingBookTextError(bookId, 'not_found', knownContentFormat);
    }

    const r2Result = await acquireCoalescedR2TextStream(bookId, request.signal);

    if (r2Result.status !== 'ok') {
      return await mapMissingBookTextError(bookId, r2Result.status, knownContentFormat);
    }

    return new NextResponse(r2Result.stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'Vary': assetVaryHeader,
        'Vercel-Cache-Tag': `book-content,book:${bookId}`,
        'X-Bookarium-Source': 'r2',
        ...buildApiSecurityHeaders('same-origin'),
      },
    });
  } catch {
    return createNoStoreErrorResponse('Failed to serve book content.', 503);
  }
}
