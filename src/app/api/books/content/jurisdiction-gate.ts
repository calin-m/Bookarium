/**
 * @module src/app/api/books/content/jurisdiction-gate
 * @scope Pure non-OG `HTTP 451` jurisdiction clearance gate (`enforceBookAssetJurisdictionGate`) and global-PD `Vary` resolver (`resolveBookAssetVaryHeader`) shared across `/api/books/content` and `/og/books/[file]` without importing `next/og`, `@img/sharp`, or `resvg.wasm`.
 * @invariant Evaluate US and international copyright clearance with `allowCookieFallback: false` directly against `resolveBookMetadataStatus(bookId)` (eliminating shared status map races and returning `503 no-store` fail-closed on transient Supabase metadata outages, `404 no-store` on confirmed missing rows, `503 no-store` on non-US unconfigured lookups, and `451` tagged with `options.cacheTagScope` defaulting to `book-content` + `book:<id>` on restricted volumes), and collapse `Vary` strictly to `'Accept-Encoding'` via `resolveBookAssetVaryHeader` ONLY when `metadata !== null && metadata.copyright !== true && isBookPublicDomainInJurisdiction(metadata, 'US').isAllowed && isBookPublicDomainInJurisdiction(metadata, 'MX').isAllowed` (universally public-domain clearance); otherwise emit `resolveVaryCountryHeader()`.
 * @rationale Separating jurisdiction enforcement from Satori/Resvg rendering keeps `/api/books/content` free of the ~22 MB `next/og` bundle trace, while collapsing `Vary` on universally public-domain classics unifies ~200 country Edge cache keys into a single global CDN entry with zero Edge Middleware.
 * @adr ADR-016, ADR-036, ADR-080, ADR-082, ADR-084, ADR-092
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
} from '@/lib/api-utils';
import { isBookPublicDomainInJurisdiction, type GenericBookInput } from '@/lib/copyright-engine';
import {
  resolveClientCountryWithSource,
  resolveVaryCountryHeader,
} from '@/lib/country-resolver';
import { resolveBookMetadataStatus } from './metadata-cache';

export type CardJurisdictionResult =
  | {
      allowed: true;
      metadata: GenericBookInput | null;
      contentFormat?: 'txt' | 'epub' | 'html_zip' | 'none' | null;
    }
  | { allowed: false; response: NextResponse };

export type AssetJurisdictionResult = CardJurisdictionResult;

/**
 * Resolves the CDN `Vary` header for a jurisdiction-cleared book asset response.
 * When metadata passes the strictest global `Life+100` rule (`MX`), the response is
 * byte-identical worldwide and safe to cache under a single `Accept-Encoding` key.
 */
export function resolveBookAssetVaryHeader(metadata: GenericBookInput | null): string {
  if (
    metadata !== null &&
    metadata.copyright !== true &&
    isBookPublicDomainInJurisdiction(metadata, 'US').isAllowed &&
    isBookPublicDomainInJurisdiction(metadata, 'MX').isAllowed
  ) {
    return 'Accept-Encoding';
  }
  return resolveVaryCountryHeader();
}

/**
 * Evaluates US and international public domain clearance ahead of book asset streaming
 * or OpenGraph card generation. Disables cookie-based country fallback so CDN-cached
 * responses cannot be poisoned by cookies.
 */
export async function enforceBookAssetJurisdictionGate(
  bookId: number,
  request: NextRequest,
  searchParams: URLSearchParams,
  options?: { cacheTagScope?: 'book-content' | 'book-og' }
): Promise<CardJurisdictionResult> {
  const cacheTagScope = options?.cacheTagScope ?? 'book-content';
  const { country, source } = resolveClientCountryWithSource(request, searchParams, {
    allowCookieFallback: false,
  });
  const resolution = await resolveBookMetadataStatus(bookId);
  const resolvedMetadata = resolution.status === 'found' ? resolution.book : null;
  const resolutionStatus = resolution.status;

  if (resolutionStatus === 'unavailable') {
    return {
      allowed: false,
      response: createNoStoreErrorResponse(
        'Unable to verify copyright clearance at this time.',
        503,
        {
          country,
          reason:
            'Upstream metadata verification is temporarily unavailable. Asset streaming withheld under fail-closed protocol.',
        }
      ),
    };
  }

  if (resolutionStatus === 'not_found') {
    return {
      allowed: false,
      response: createNoStoreErrorResponse(
        'Book metadata was not found in the catalog.',
        404,
        { country }
      ),
    };
  }

  if (country !== 'US' && !resolvedMetadata) {
    return {
      allowed: false,
      response: createNoStoreErrorResponse(
        'Unable to verify copyright clearance for your jurisdiction at this time.',
        503,
        {
          country,
          reason:
            'Upstream metadata verification is unavailable. Streaming withheld under international fail-closed protocol.',
        }
      ),
    };
  }

  if (resolvedMetadata) {
    const evaluation = isBookPublicDomainInJurisdiction(resolvedMetadata, country);
    if (!evaluation.isAllowed) {
      return {
        allowed: false,
        response: NextResponse.json(
          {
            error: 'This work is protected by copyright in your jurisdiction and cannot be streamed.',
            country: evaluation.country,
            rule: evaluation.rule,
            restrictingAuthor: evaluation.restrictingAuthor,
            restrictingDeathYear: evaluation.restrictingDeathYear,
            publicDomainYear: evaluation.publicDomainYear,
            reason: evaluation.reason,
          },
          {
            status: 451,
            headers: {
              'Content-Type': 'application/json',
              Vary: resolveVaryCountryHeader(),
              'Cache-Control':
                source === 'geo-cookie' ? 'private, no-store' : 'public, s-maxage=86400',
              ...(source === 'geo-cookie'
                ? {}
                : { 'Vercel-Cache-Tag': `${cacheTagScope},book:${bookId}` }),
              ...buildApiSecurityHeaders('same-origin'),
            },
          }
        ),
      };
    }
  }

  return {
    allowed: true,
    metadata: resolvedMetadata,
    ...(resolution.status === 'found' && resolution.contentFormat !== undefined
      ? { contentFormat: resolution.contentFormat }
      : {}),
  };
}
