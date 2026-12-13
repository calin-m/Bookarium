/**
 * @module src/app/og/site.png/route
 * @scope Crawler-accessible stateless `1200x630` site OpenGraph card endpoint (`/og/site.png`) backing root, legal, and genre/language discovery hub social unfurls.
 * @invariant Enforce `bookCardRateLimiter.check(clientIp)` and strict empty query-parameter validation (`hasUnexpectedQueryParams`), fail closed (`503 no-store`) on unexpected runtime errors, coalesce PNG renders via `renderCachedOgCardPng` (`__bookariumSiteCardPngLru` + `__bookariumSiteCardInFlight`) using archival Satori primitives (`og-card-renderer.ts`), and emit `Cross-Origin-Resource-Policy: cross-origin` with long-lived CDN caching.
 * @rationale Providing a clean crawler-accessible 1200x630 editorial OpenGraph card under `/og/site.png` upgrades social shares from the 512x512 app icon to `summary_large_image` parity while respecting `proxy.ts` cookie/nonce exclusions and upstream rate shielding.
 * @adr ADR-016, ADR-080, ADR-086, ADR-090
 */

import React from 'react';
import { NextRequest } from 'next/server';
import { SITE_CONFIG } from '@/config/site-config';
import { bookCardRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { CARD_PALETTES } from '@/lib/share-card-primitives';
import { BoundedLruCache, getAnchoredMap } from '@/lib/bounded-lru';
import {
  createArchivalCardFooter,
  createArchivalCardHeader,
  createArchivalCardShell,
  renderCachedOgCardPng,
} from '@/lib/og-card-renderer';

const ALLOWED_SITE_CARD_QUERY_KEYS = new Set<string>();
const SITE_CARD_CACHE_KEY = 'site-og-card-v1';
const SITE_CARD_CACHE_CONTROL =
  'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400';

const siteCardPngLru = new BoundedLruCache<string, ArrayBuffer>({
  maxEntries: 2,
  globalKey: '__bookariumSiteCardPngLru',
});

function getSiteCardInFlight(): Map<string, Promise<ArrayBuffer | null>> {
  return getAnchoredMap<string, Promise<ArrayBuffer | null>>('__bookariumSiteCardInFlight');
}

export async function GET(request: NextRequest) {
  const clientIp = getRateLimitClientKey(request);
  const rateLimit = bookCardRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  try {
    const { searchParams } = new URL(request.url);
    if (
      hasUnexpectedQueryParams(
        searchParams,
        ALLOWED_SITE_CARD_QUERY_KEYS,
        ALLOWED_SITE_CARD_QUERY_KEYS
      )
    ) {
      return createNoStoreErrorResponse('Unsupported query parameter.', 400);
    }

    const palette = CARD_PALETTES.light;
    const headers: Record<string, string> = {
      'Content-Type': 'image/png',
      'Cache-Control': SITE_CARD_CACHE_CONTROL,
      Vary: 'Accept-Encoding',
      ...buildApiSecurityHeaders('cross-origin'),
    };

    return await renderCachedOgCardPng({
      cacheKey: SITE_CARD_CACHE_KEY,
      getCached: () => siteCardPngLru.get(SITE_CARD_CACHE_KEY),
      setCached: (buffer) => siteCardPngLru.set(SITE_CARD_CACHE_KEY, buffer),
      inFlightMap: getSiteCardInFlight(),
      headers,
      buildElement: () =>
        createArchivalCardShell(palette, [
          createArchivalCardHeader(
            palette,
            'PUBLIC DOMAIN ATHENAEUM',
            '78,000+ Free Classic Volumes'
          ),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                flex: 1,
                padding: '20px 0',
              },
            },
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  color: palette.primaryInk,
                  fontSize: '58px',
                  fontWeight: 700,
                  lineHeight: 1.15,
                  marginBottom: '18px',
                },
              },
              'Read Classic Books Free Online'
            ),
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  color: palette.secondaryInk,
                  fontSize: '28px',
                  lineHeight: 1.4,
                  fontFamily: 'sans-serif',
                },
              },
              'Distraction-free browser reader with EPUB, HTML, plain text downloads, synchronized Read Aloud & offline shelf.'
            )
          ),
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
                    fontSize: '26px',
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
                '100% Legal Public Domain • Zero Ads • Zero Paywalls'
              )
            ),
            SITE_CONFIG.SITE_HOST
          ),
        ]),
    });
  } catch {
    return createNoStoreErrorResponse('Failed to render site OpenGraph card.', 503);
  }
}
