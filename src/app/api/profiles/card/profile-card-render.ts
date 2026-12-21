/**
 * @module src/app/api/profiles/card/profile-card-render
 * @scope Shared server-side Satori OpenGraph PNG renderers for both the cached neutral ADR-033 Scholar Sanctuary fallback card and themed public scholar cards.
 * @invariant Cache the neutral fallback PNG strictly once on `globalThis.__bookariumNeutralScholarCardBytes` with per-key in-flight coalescing (`__bookariumNeutralScholarCardInFlightMap`), never interpolate unverified or private handle fields onto neutral fallback cards, and render public cards strictly from pre-filtered `PublicScholarCardPayload` fields and validated `?s=` tokens.
 * @rationale Separating Satori card element trees and isolate-level byte caching from the `/api/profiles/card` route handler mirrors `asset-renders.ts` and keeps HTTP rate-limiting and ADR-033 dispatch crisp and easy to audit.
 * @adr ADR-022, ADR-033, ADR-080, ADR-086
 */

import React from 'react';
import type { NextResponse } from 'next/server';
import { ImageResponse } from 'next/og';
import { SITE_CONFIG } from '@/config/site-config';
import { BoundedLruCache, getAnchoredMap } from '@/lib/bounded-lru';
import {
  createArchivalCardFooter,
  createArchivalCardHeader,
  createArchivalCardShell,
  renderCachedOgCardPng,
} from '@/lib/og-card-renderer';
import { decodeProfileCardShareToken } from '@/lib/profile-card-export';
import { CARD_PALETTES } from '@/lib/share-card-primitives';
import type { PublicScholarCardPayload } from '@/app/(app)/u/[username]/profile-layout-utils';

export const MAX_PUBLIC_SCHOLAR_CARD_CACHE_ENTRIES = 64;

const globalForNeutralCard = globalThis as typeof globalThis & {
  __bookariumNeutralScholarCardBytes?: ArrayBuffer;
};
const NEUTRAL_CARD_FLIGHT_KEY = 'neutral-scholar-card';

function getNeutralCardInFlight(): Map<string, Promise<ArrayBuffer | null>> {
  return getAnchoredMap<string, Promise<ArrayBuffer | null>>(
    '__bookariumNeutralScholarCardInFlightMap'
  );
}

const publicScholarCardCache = new BoundedLruCache<string, ArrayBuffer>({
  maxEntries: MAX_PUBLIC_SCHOLAR_CARD_CACHE_ENTRIES,
  globalKey: '__bookariumPublicScholarCardCache',
});

function getPublicScholarCardInFlight(): Map<string, Promise<ArrayBuffer | null>> {
  return getAnchoredMap<string, Promise<ArrayBuffer | null>>(
    '__bookariumPublicScholarCardInFlightMap'
  );
}

/**
 * Clears the isolate-local cached neutral Scholar Sanctuary card PNG buffer (for deterministic tests).
 */
export function clearNeutralScholarCardCache(): void {
  delete globalForNeutralCard.__bookariumNeutralScholarCardBytes;
  getNeutralCardInFlight().clear();
}

/**
 * Clears the bounded isolate-local LRU cache and in-flight map for public scholar OpenGraph PNG cards.
 */
export function clearPublicScholarCardCache(): void {
  publicScholarCardCache.clear();
  getPublicScholarCardInFlight().clear();
}

function buildPublicScholarCardCacheKey(
  card: PublicScholarCardPayload,
  theme: string,
  includeStats: boolean
): string {
  return JSON.stringify([
    card.username.toLowerCase(),
    card.displayName,
    card.initials,
    card.memberSince,
    card.bio ?? '',
    card.bioBookTitle ?? '',
    card.bioBookAuthor ?? '',
    theme,
    includeStats,
    includeStats ? card.statsPills : [],
  ]);
}

/**
 * Renders (or replays from isolate cache/in-flight coalescer) the uniform neutral
 * Scholar Sanctuary OpenGraph card used for missing, private, malformed, or unavailable handles.
 */
export async function renderNeutralScholarCardResponse(
  headers: Record<string, string>
): Promise<NextResponse | ImageResponse> {
  return renderCachedOgCardPng({
    cacheKey: NEUTRAL_CARD_FLIGHT_KEY,
    getCached: () => globalForNeutralCard.__bookariumNeutralScholarCardBytes,
    setCached: (bytes) => {
      globalForNeutralCard.__bookariumNeutralScholarCardBytes = bytes;
    },
    inFlightMap: getNeutralCardInFlight(),
    headers,
    buildElement: () => {
      const palette = CARD_PALETTES.light;
      return createArchivalCardShell(palette, [
        createArchivalCardHeader(
          palette,
          'BOOKARIUM • SCHOLAR SANCTUARY',
          'PUBLIC DOMAIN ARCHIVE',
          '18px'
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
                fontSize: '52px',
                fontWeight: 700,
                lineHeight: 1.18,
                marginBottom: '18px',
              },
            },
            'Public Domain Scholar Sanctuary'
          ),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                color: palette.secondaryInk,
                fontSize: '28px',
                fontStyle: 'italic',
                lineHeight: 1.35,
              },
            },
            'Explore curated classic bookshelves, Ex-Libris bookplates, and public domain literary notes on Bookarium.'
          )
        ),
        createArchivalCardFooter(
          palette,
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
          `${SITE_CONFIG.SITE_HOST}/u`
        ),
      ]);
    },
  });
}

/**
 * Renders (or replays from a 64-entry bounded isolate LRU cache with in-flight coalescing)
 * a themed 1200x630 OpenGraph card PNG for a verified public scholar profile.
 */
export async function renderPublicScholarCardResponse(options: {
  card: PublicScholarCardPayload;
  shareToken: string | null;
  headers: Record<string, string>;
}): Promise<NextResponse | ImageResponse> {
  const { card, shareToken, headers } = options;
  const decoded = decodeProfileCardShareToken(card.username, shareToken) ?? {
    theme: 'light' as const,
    includeStats: true,
  };
  const cacheKey = buildPublicScholarCardCacheKey(card, decoded.theme, decoded.includeStats);

  return renderCachedOgCardPng({
    cacheKey,
    getCached: () => publicScholarCardCache.get(cacheKey),
    setCached: (bytes) => {
      publicScholarCardCache.set(cacheKey, bytes);
    },
    inFlightMap: getPublicScholarCardInFlight(),
    headers,
    buildElement: () => {
      const palette = CARD_PALETTES[decoded.theme] ?? CARD_PALETTES.light;
      const displayedPills = decoded.includeStats ? card.statsPills : [];

      const truncatedBio =
        card.bio && card.bio.length > 155 ? `${card.bio.slice(0, 152).trimEnd()}…` : card.bio;
      const attributionText = card.bioBookTitle
        ? card.bioBookAuthor
          ? `— ${card.bioBookTitle}, ${card.bioBookAuthor}`
          : `— ${card.bioBookTitle}`
        : null;

      return createArchivalCardShell(
        palette,
        [
          createArchivalCardHeader(
            palette,
            'BOOKARIUM • PUBLIC SCHOLAR',
            `SCHOLAR SINCE ${card.memberSince.toUpperCase()}`,
            '18px'
          ),
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                marginTop: '12px',
                marginBottom: '12px',
              },
            },
            React.createElement(
              'div',
              {
                style: {
                  display: 'flex',
                  alignItems: 'center',
                  gap: '22px',
                  marginBottom: '20px',
                },
              },
              React.createElement(
                'div',
                {
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '72px',
                    height: '72px',
                    borderRadius: '999px',
                    backgroundColor: palette.accentSoft,
                    border: `2px solid ${palette.accent}`,
                    color: palette.accent,
                    fontSize: '26px',
                    fontWeight: 700,
                  },
                },
                card.initials
              ),
              React.createElement(
                'div',
                {
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                  },
                },
                React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      color: palette.primaryInk,
                      fontSize: '46px',
                      fontWeight: 700,
                      lineHeight: 1.15,
                    },
                  },
                  card.displayName.length > 42
                    ? `${card.displayName.slice(0, 39).trimEnd()}…`
                    : card.displayName
                ),
                React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      color: palette.accent,
                      fontSize: '22px',
                      fontWeight: 600,
                      fontFamily: 'sans-serif',
                    },
                  },
                  `@${card.username.toLowerCase()}`
                )
              )
            ),
            truncatedBio
              ? React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    },
                  },
                  React.createElement(
                    'div',
                    {
                      style: {
                        display: 'flex',
                        color: palette.secondaryInk,
                        fontSize: '26px',
                        fontStyle: 'italic',
                        lineHeight: 1.35,
                      },
                    },
                    `“${truncatedBio}”`
                  ),
                  attributionText
                    ? React.createElement(
                        'div',
                        {
                          style: {
                            display: 'flex',
                            color: palette.mutedInk,
                            fontSize: '18px',
                            fontFamily: 'sans-serif',
                          },
                        },
                        attributionText.length > 90
                          ? `${attributionText.slice(0, 87).trimEnd()}…`
                          : attributionText
                      )
                    : null
                )
              : React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      color: palette.secondaryInk,
                      fontSize: '26px',
                      fontStyle: 'italic',
                      lineHeight: 1.35,
                    },
                  },
                  'Curated public domain shelves, pinned Ex-Libris bookplates, and reading milestones.'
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
            displayedPills.length > 0
              ? React.createElement(
                  'div',
                  {
                    style: {
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '12px',
                      marginBottom: '18px',
                    },
                  },
                  ...displayedPills.map((pill) =>
                    React.createElement(
                      'span',
                      {
                        key: pill,
                        style: {
                          display: 'flex',
                          padding: '6px 16px',
                          borderRadius: '8px',
                          backgroundColor: palette.accentSoft,
                          border: `1.5px solid ${palette.innerBorder}`,
                          color: palette.accent,
                          fontSize: '17px',
                          fontWeight: 700,
                          fontFamily: 'sans-serif',
                        },
                      },
                      pill
                    )
                  )
                )
              : null,
            createArchivalCardFooter(
              palette,
              React.createElement(
                'span',
                {
                  style: {
                    fontSize: '20px',
                    color: palette.mutedInk,
                  },
                },
                'Curated Public Domain Sanctuary'
              ),
              `${SITE_CONFIG.SITE_HOST}/u/${card.username.toLowerCase()}`,
              {
                fontSize: '19px',
                fontWeight: 700,
                color: palette.primaryInk,
              }
            )
          ),
        ],
        '46px 56px'
      );
    },
  });
}
