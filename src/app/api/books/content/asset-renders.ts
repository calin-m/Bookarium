/**
 * @module src/app/api/books/content/asset-renders
 * @scope Shared server-side R2 cover response helper (`fetchR2CoverAssetResponse` with `DEFAULT_R2_COVER_HEADERS`), bounded Satori `1200x630` OpenGraph reading card PNG cache/coalescer (`bookCardPngLru` / `MAX_BOOK_CARD_PNG_CACHE_ENTRIES = 64` via `og-card-renderer.ts`), and `HTTP 451` card jurisdiction gate shared across `/api/books/content`, `/covers/[file]`, and `/og/books/[file]`.
 * @invariant Enforce unified `HTTP 451` US + international copyright blocking (`503 no-store` fail-closed on transient Supabase metadata outages across both US and non-US callers, `404 no-store` on confirmed missing rows, and `503 no-store` for non-US unconfigured lookups) ahead of OpenGraph card rendering (`enforceBookAssetJurisdictionGate`), render neutral `ARCHIVE #<bookId>` / `Public Domain Volume #<bookId>` labels on standalone PNG cards via `renderCachedOgCardPng` (`__bookariumBookCardPngLru` + `__bookariumBookCardInFlight`, `clearBookCardPngCache()`) without unlinked Project Gutenberg trademark stamps (`1.E.5`), serve binary covers strictly from private Cloudflare R2 (`404 no-store` on miss/unconfigured, `502 no-store` on R2 error), and emit explicit `CONTENT_COVER_CACHE_CONTROL` / `CONTENT_CARD_CACHE_CONTROL` + `resolveVaryCountryHeader()` while never caching errors.
 * @rationale Centralizing cover streaming, isolate-local PNG coalescing, and shared Satori primitives prevents duplicated layout code and CPU amplification across internal API and crawler-accessible image routes.
 * @adr ADR-016, ADR-036, ADR-080, ADR-082, ADR-084, ADR-086
 */

import React from 'react';
import { NextRequest, NextResponse } from 'next/server';
import type { ImageResponse } from 'next/og';
import { SITE_CONFIG } from '@/config/site-config';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
} from '@/lib/api-utils';
import { isBookPublicDomainInJurisdiction, type GenericBookInput } from '@/lib/copyright-engine';
import {
  resolveClientCountryWithSource,
  resolveVaryCountryHeader,
} from '@/lib/country-resolver';
import { formatAuthorName } from '@/lib/utils';
import {
  CARD_PALETTES,
  decodeReadingCardShareToken,
  quantizeShareCardProgress,
} from '@/lib/reading-card-export';
import { fetchR2CoverBytes } from '@/lib/r2-client';
import {
  BoundedLruCache,
  getAnchoredMap,
} from '@/lib/bounded-lru';
import {
  createArchivalCardFooter,
  createArchivalCardHeader,
  createArchivalCardShell,
  renderCachedOgCardPng,
} from '@/lib/og-card-renderer';
import { consumeBookMetadataStatus, resolveBookMetadata } from './metadata-cache';

export const CONTENT_COVER_CACHE_CONTROL =
  'public, max-age=2592000, s-maxage=2592000, stale-while-revalidate=2592000';

export const CONTENT_CARD_CACHE_CONTROL =
  'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';

export const DEFAULT_R2_COVER_HEADERS: Record<string, string> = {
  'Content-Type': 'image/jpeg',
  'Cache-Control': CONTENT_COVER_CACHE_CONTROL,
  Vary: 'Accept-Encoding',
  'Vercel-Cache-Tag': 'covers',
  'X-Bookarium-Source': 'r2',
  ...buildApiSecurityHeaders('same-origin'),
};

const MAX_BOOK_CARD_PNG_CACHE_ENTRIES = 64;

const bookCardPngLru = new BoundedLruCache<string, ArrayBuffer>({
  maxEntries: MAX_BOOK_CARD_PNG_CACHE_ENTRIES,
  globalKey: '__bookariumBookCardPngLru',
});

function getBookCardInFlight(): Map<string, Promise<ArrayBuffer | null>> {
  return getAnchoredMap<string, Promise<ArrayBuffer | null>>('__bookariumBookCardInFlight');
}

/**
 * Clears the isolate-local OpenGraph reading card PNG LRU cache (for deterministic tests).
 */
export function clearBookCardPngCache(): void {
  bookCardPngLru.clear();
  getBookCardInFlight().clear();
}

export type CardJurisdictionResult =
  | { allowed: true; metadata: GenericBookInput | null }
  | { allowed: false; response: NextResponse };

/**
 * Evaluates US and international public domain clearance ahead of card PNG generation.
 * Disables cookie-based country fallback so CDN-cached responses cannot be poisoned by cookies.
 */
export async function enforceBookAssetJurisdictionGate(
  bookId: number,
  request: NextRequest,
  searchParams: URLSearchParams
): Promise<CardJurisdictionResult> {
  const { country, source } = resolveClientCountryWithSource(request, searchParams, {
    allowCookieFallback: false,
  });
  const resolvedMetadata = await resolveBookMetadata(bookId);
  const resolutionStatus = consumeBookMetadataStatus(bookId);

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
              ...buildApiSecurityHeaders('same-origin'),
            },
          }
        ),
      };
    }
  }

  return { allowed: true, metadata: resolvedMetadata };
}

function buildBookCardPngHeaders(): Record<string, string> {
  return {
    'Content-Type': 'image/png',
    'Cache-Control': CONTENT_CARD_CACHE_CONTROL,
    Vary: resolveVaryCountryHeader(),
    ...buildApiSecurityHeaders('cross-origin'),
  };
}

/**
 * Renders the canonical stateless 1200x630 OpenGraph reading card PNG via `next/og`
 * backed by a bounded 64-entry isolate LRU cache and in-flight coalescing keyed on
 * `(bookId, theme, includeProgress, quantizedProgress)`.
 */
export async function renderBookCardAssetResponse(options: {
  bookId: number;
  metadata: GenericBookInput | null;
  shareToken: string | null;
}): Promise<NextResponse | ImageResponse> {
  const { bookId, metadata, shareToken } = options;
  const rawTitle = metadata?.title || `Public Domain Volume #${bookId}`;
  const firstAuthor = metadata?.authors?.[0];
  const rawAuthor = firstAuthor
    ? typeof firstAuthor === 'string'
      ? firstAuthor
      : firstAuthor.name
    : 'Classic Literature';
  const displayAuthor = formatAuthorName(rawAuthor) || 'Classic Literature';

  const decoded = decodeReadingCardShareToken(bookId, shareToken) ?? {
    theme: 'light' as const,
    includeProgress: false,
    progress: 0,
    currentSection: 1,
    totalSections: 1,
  };
  const quantizedProgress = decoded.includeProgress
    ? quantizeShareCardProgress(decoded.progress)
    : 0;
  const cacheKey = `${bookId}:${decoded.theme}:${decoded.includeProgress ? 1 : 0}:${quantizedProgress}:${rawTitle}:${displayAuthor}`;

  return renderCachedOgCardPng({
    cacheKey,
    getCached: () => bookCardPngLru.get(cacheKey),
    setCached: (buffer) => {
      bookCardPngLru.set(cacheKey, buffer);
    },
    inFlightMap: getBookCardInFlight(),
    headers: buildBookCardPngHeaders(),
    imageHeaders: {
      'Cache-Control': CONTENT_CARD_CACHE_CONTROL,
      Vary: resolveVaryCountryHeader(),
      ...buildApiSecurityHeaders('cross-origin'),
    },
    buildElement: () => {
      const palette = CARD_PALETTES[decoded.theme];
      return createArchivalCardShell(palette, [
        createArchivalCardHeader(
          palette,
          decoded.includeProgress ? 'CURRENTLY READING' : 'FEATURED CLASSIC',
          `ARCHIVE #${bookId}`
        ),
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              marginTop: '16px',
              marginBottom: '16px',
            },
          },
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                color: palette.primaryInk,
                fontSize: '54px',
                fontWeight: 700,
                lineHeight: 1.18,
                marginBottom: '16px',
              },
            },
            rawTitle.length > 90 ? `${rawTitle.slice(0, 87)}...` : rawTitle
          ),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                color: palette.secondaryInk,
                fontSize: '30px',
                fontStyle: 'italic',
              },
            },
            `by ${displayAuthor}`
          )
        ),
        React.createElement(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
            },
          },
          decoded.includeProgress
            ? React.createElement(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                    width: '100%',
                    marginBottom: '22px',
                  },
                },
                React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      justifyContent: 'space-between',
                      width: '100%',
                      marginBottom: '10px',
                      fontFamily: 'sans-serif',
                      fontSize: '20px',
                      fontWeight: 600,
                      color: palette.mutedInk,
                    },
                  },
                  React.createElement('span', null, 'Reading Progress'),
                  React.createElement(
                    'span',
                    { style: { color: palette.accent, fontWeight: 700 } },
                    `${quantizedProgress}% Completed`
                  )
                ),
                React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      width: '100%',
                      height: '14px',
                      borderRadius: '999px',
                      backgroundColor: palette.trackBg,
                      overflow: 'hidden',
                    },
                  },
                  React.createElement('div', {
                    style: {
                      display: 'flex',
                      width: `${Math.max(2, quantizedProgress)}%`,
                      height: '100%',
                      borderRadius: '999px',
                      backgroundColor: palette.accent,
                    },
                  })
                )
              )
            : null,
          createArchivalCardFooter(
            palette,
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  flexDirection: 'column',
                },
              },
              React.createElement(
                'span',
                {
                  style: {
                    fontSize: '24px',
                    fontWeight: 700,
                    color: palette.primaryInk,
                    letterSpacing: '0.08em',
                  },
                },
                'BOOKARIUM'
              ),
              React.createElement(
                'span',
                {
                  style: {
                    fontSize: '16px',
                    color: palette.mutedInk,
                  },
                },
                'Unabridged Public Domain Literature — Free & Legal Forever'
              )
            ),
            `${SITE_CONFIG.SITE_HOST}/read/${bookId}`
          )
        ),
      ]);
    },
  });
}

/**
 * Fetches binary cover bytes strictly from private Cloudflare R2 and maps errors cleanly.
 */
export async function fetchR2CoverAssetResponse(
  bookId: number,
  buildSuccessHeaders: () => Record<string, string> = () => DEFAULT_R2_COVER_HEADERS
): Promise<NextResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const coverResult = await fetchR2CoverBytes(bookId, controller.signal);
    clearTimeout(timeoutId);

    if (coverResult.status === 'ok') {
      return new NextResponse(coverResult.bytes, {
        status: 200,
        headers: buildSuccessHeaders(),
      });
    }

    if (coverResult.status === 'not_found' || coverResult.status === 'unconfigured') {
      return createNoStoreErrorResponse(
        'Cover artwork is not available in R2 asset storage.',
        404
      );
    }

    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  } catch {
    clearTimeout(timeoutId);
    return createNoStoreErrorResponse(
      'Failed to fetch cover image from R2 asset storage.',
      502
    );
  }
}
