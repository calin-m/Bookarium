/**
 * @module src/lib/og-card-renderer
 * @scope Shared server-side OpenGraph 1200x630 archival card layout primitives, cached/coalesced `ImageResponse` PNG renderer, and canonical `307` share-card redirect builder.
 * @invariant Construct Satori elements via `React.createElement` using `CARD_DIMENSIONS` and `ReadingCardPalette`, render `ImageResponse` lazily only on cache/in-flight miss while coalescing concurrent renders cleanly, and sanitize canonical `307` share-card redirects via `resolveCanonicalAuthOrigin` + `sanitizeRedirectPath` with `CORP: cross-origin`.
 * @rationale Centralizing archival Satori card chrome, isolate PNG buffering, and `?s=` token canonicalization removes duplication across book reading cards and scholar profile cards without shifting visual layout, security headers, or rate-limit boundaries.
 * @adr ADR-016, ADR-033, ADR-036, ADR-080, ADR-086
 */

import React from 'react';
import { NextResponse, type NextRequest } from 'next/server';
import { ImageResponse } from 'next/og';
import { buildApiSecurityHeaders } from '@/lib/api-utils';
import { coalesceInFlight } from '@/lib/bounded-lru';
import {
  resolveCanonicalAuthOrigin,
  sanitizeRedirectPath,
} from '@/lib/redirect-sanitizer';
import { CARD_DIMENSIONS, type ReadingCardPalette } from '@/lib/share-card-primitives';

const CANONICAL_CARD_REDIRECT_CACHE_CONTROL = 'public, max-age=86400, s-maxage=86400';

/**
 * Emits a `24h` Edge-cached `307` redirect to the canonical share-card URL without `?s=`,
 * stripping untrusted/tampered tokens ahead of DB/Satori work while preventing open redirects.
 */
export function createCanonicalShareCardRedirect(
  request: Request | NextRequest,
  canonicalTargetPath: string
): NextResponse {
  const canonicalOrigin = resolveCanonicalAuthOrigin(new URL(request.url).origin);
  const canonicalPath = sanitizeRedirectPath(canonicalTargetPath);
  return NextResponse.redirect(new URL(canonicalPath, canonicalOrigin), {
    status: 307,
    headers: {
      'Cache-Control': CANONICAL_CARD_REDIRECT_CACHE_CONTROL,
      Vary: 'Accept-Encoding',
      ...buildApiSecurityHeaders('cross-origin'),
    },
  });
}

/**
 * Renders the outer 1200x630 archival card shell shared by book and scholar OpenGraph PNG cards.
 */
export function createArchivalCardShell(
  palette: ReadingCardPalette,
  children: React.ReactNode[],
  padding: string = '48px 56px'
): React.ReactElement {
  return React.createElement(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: palette.cardSurface,
        padding,
        border: `4px solid ${palette.outerBorder}`,
        boxSizing: 'border-box',
        fontFamily: 'Georgia, serif',
      },
    },
    ...children
  );
}

/**
 * Renders the standard top pill badge and right-aligned eyebrow label for archival OG cards.
 */
export function createArchivalCardHeader(
  palette: ReadingCardPalette,
  badgeText: string,
  rightLabel: string,
  rightFontSize: string = '20px'
): React.ReactElement {
  return React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
      },
    },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          padding: '8px 20px',
          borderRadius: '999px',
          backgroundColor: palette.accentSoft,
          border: `1.5px solid ${palette.innerBorder}`,
          color: palette.accent,
          fontSize: '18px',
          fontWeight: 700,
          letterSpacing: '0.12em',
          fontFamily: 'sans-serif',
        },
      },
      badgeText
    ),
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          color: palette.mutedInk,
          fontSize: rightFontSize,
          fontWeight: 600,
          fontFamily: 'sans-serif',
        },
      },
      rightLabel
    )
  );
}

/**
 * Renders the bordered bottom footer band with caller-supplied left identity node and canonical path label.
 */
export function createArchivalCardFooter(
  palette: ReadingCardPalette,
  leftContent: React.ReactNode,
  rightLabel: string,
  rightStyle?: React.CSSProperties
): React.ReactElement {
  return React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '100%',
        paddingTop: '18px',
        borderTop: `1.5px solid ${palette.innerBorder}`,
        fontFamily: 'sans-serif',
      },
    },
    leftContent,
    React.createElement(
      'span',
      {
        style: rightStyle ?? {
          fontSize: '18px',
          fontWeight: 600,
          color: palette.accent,
        },
      },
      rightLabel
    )
  );
}

export interface RenderCachedOgCardPngOptions {
  cacheKey: string;
  getCached: () => ArrayBuffer | undefined;
  setCached: (buffer: ArrayBuffer) => void;
  inFlightMap: Map<string, Promise<ArrayBuffer | null>>;
  buildElement: () => React.ReactElement;
  headers: Record<string, string>;
  imageHeaders?: Record<string, string>;
  width?: number;
  height?: number;
}

/**
 * Serves an OpenGraph PNG from an isolate-local cache or coalesced in-flight render,
 * falling back to Satori `ImageResponse` streaming when buffer cloning is unavailable.
 */
export async function renderCachedOgCardPng(
  options: RenderCachedOgCardPngOptions
): Promise<NextResponse | ImageResponse> {
  const {
    cacheKey,
    getCached,
    setCached,
    inFlightMap,
    buildElement,
    headers,
    imageHeaders,
    width = CARD_DIMENSIONS.width,
    height = CARD_DIMENSIONS.height,
  } = options;

  const cachedBytes = getCached();
  if (cachedBytes) {
    return new NextResponse(cachedBytes.slice(0), {
      status: 200,
      headers,
    });
  }

  const pendingRender = inFlightMap.get(cacheKey);
  if (pendingRender) {
    const sharedBytes = await pendingRender;
    if (sharedBytes) {
      return new NextResponse(sharedBytes.slice(0), {
        status: 200,
        headers,
      });
    }
  }

  const rendered = new ImageResponse(buildElement(), {
    width,
    height,
    headers: imageHeaders ?? headers,
  });

  if (typeof rendered.clone === 'function' && typeof rendered.arrayBuffer === 'function') {
    const bytes = await coalesceInFlight(inFlightMap, cacheKey, () =>
      rendered
        .clone()
        .arrayBuffer()
        .then((buffer) => {
          if (buffer.byteLength > 0) {
            setCached(buffer);
            return buffer;
          }
          return null;
        })
        .catch(() => null)
    );
    if (bytes) {
      if (typeof rendered.body?.cancel === 'function') {
        void rendered.body.cancel().catch(() => {});
      }
      return new NextResponse(bytes.slice(0), {
        status: 200,
        headers,
      });
    }
  }

  return rendered;
}
