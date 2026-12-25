/**
 * @module src/app/api/books/content/asset-renders
 * @scope Bounded Satori `1200x630` OpenGraph reading card PNG cache/coalescer (`bookCardPngLru` / `MAX_BOOK_CARD_PNG_CACHE_ENTRIES = 64` via `og-card-renderer.ts`) powering `/og/books/[file]` (re-exporting `enforceBookAssetJurisdictionGate` from `jurisdiction-gate.ts`).
 * @invariant Enforce unified `HTTP 451` US + international copyright blocking (`503 no-store` fail-closed on transient Supabase metadata outages across both US and non-US callers, `404 no-store` on confirmed missing rows, and `503 no-store` for non-US unconfigured lookups) ahead of OpenGraph card rendering (`enforceBookAssetJurisdictionGate`), render neutral `ARCHIVE #<bookId>` / `Public Domain Volume #<bookId>` labels on standalone PNG cards via `renderCachedOgCardPng` (`__bookariumBookCardPngLru` + `__bookariumBookCardInFlight`, `clearBookCardPngCache()`) without unlinked Project Gutenberg trademark stamps (`1.E.5`), and emit explicit `CONTENT_CARD_CACHE_CONTROL` + `resolveBookAssetVaryHeader(metadata)` while never caching errors.
 * @rationale Centralizing isolate-local PNG coalescing and shared Satori primitives keeps `/og/books/[file]` isolated from `/covers/[file]` and `/api/books/content` so non-OG routes never trace `next/og`, `@img/sharp`, or `resvg.wasm`.
 * @adr ADR-016, ADR-036, ADR-080, ADR-082, ADR-084, ADR-086, ADR-092
 */

import React from 'react';
import { NextResponse } from 'next/server';
import type { ImageResponse } from 'next/og';
import { SITE_CONFIG } from '@/config/site-config';
import { buildApiSecurityHeaders } from '@/lib/api-utils';
import type { GenericBookInput } from '@/lib/copyright-engine';
import { formatAuthorName } from '@/lib/utils';
import {
  CARD_PALETTES,
  decodeReadingCardShareToken,
  quantizeShareCardProgress,
} from '@/lib/reading-card-export';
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
import {
  enforceBookAssetJurisdictionGate,
  resolveBookAssetVaryHeader,
  type CardJurisdictionResult,
} from './jurisdiction-gate';

export { enforceBookAssetJurisdictionGate, type CardJurisdictionResult };

export const CONTENT_CARD_CACHE_CONTROL =
  'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800';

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

function buildBookCardPngHeaders(varyHeader: string, bookId: number): Record<string, string> {
  return {
    'Content-Type': 'image/png',
    'Cache-Control': CONTENT_CARD_CACHE_CONTROL,
    Vary: varyHeader,
    'Vercel-Cache-Tag': `book-og,book:${bookId}`,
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

  const varyHeader = resolveBookAssetVaryHeader(metadata);

  return renderCachedOgCardPng({
    cacheKey,
    getCached: () => bookCardPngLru.get(cacheKey),
    setCached: (buffer) => {
      bookCardPngLru.set(cacheKey, buffer);
    },
    inFlightMap: getBookCardInFlight(),
    headers: buildBookCardPngHeaders(varyHeader, bookId),
    imageHeaders: {
      'Cache-Control': CONTENT_CARD_CACHE_CONTROL,
      Vary: varyHeader,
      'Vercel-Cache-Tag': `book-og,book:${bookId}`,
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
