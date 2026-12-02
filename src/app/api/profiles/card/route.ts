/**
 * @module src/app/api/profiles/card/route
 * @scope Stateless Next.js GET route rendering 1200x630 OpenGraph PNG scholar profile cards via `ImageResponse` with strict ADR-033 anti-enumeration fallback, pre-DB `?s=` canonical `307` redirect, and isolate-cached neutral fallback bytes.
 * @invariant Enforce `profileCardRateLimiter` via `getRateLimitClientKey`, reject disallowed query keys outside `ALLOWED_PROFILE_CARD_QUERY_KEYS` with `createNoStoreErrorResponse` (`400 no-store`), validate `?s=<token>` synchronously via `decodeProfileCardShareToken` ahead of Supabase queries (returning Edge-cached `307` canonical redirects on invalid tokens to preserve ADR-033 parity with zero DB/Satori cost), reuse a single isolate-cached neutral PNG for private/missing/malformed/unavailable handles, and emit `Cross-Origin-Resource-Policy: cross-origin`.
 * @rationale Rendering Scholar Sanctuary cards from live `is_public = true` Supabase rows while canonicalizing invalid `?s=` probes ahead of DB I/O and caching neutral fallback bytes prevents Satori CPU amplification and guarantees zero profile enumeration across social crawler requests.
 * @adr ADR-022, ADR-033, ADR-080
 */

import React from 'react';
import { NextRequest, NextResponse } from 'next/server';
import { ImageResponse } from 'next/og';
import { ROUTES } from '@/config/routes';
import {
  resolveCanonicalAuthOrigin,
  sanitizeRedirectPath,
} from '@/lib/redirect-sanitizer';
import { SITE_CONFIG } from '@/config/site-config';
import { profileCardRateLimiter } from '@/lib/rate-limiter';
import {
  buildApiSecurityHeaders,
  createNoStoreErrorResponse,
  createRateLimitErrorResponse,
  getRateLimitClientKey,
  hasUnexpectedQueryParams,
} from '@/lib/api-utils';
import { CARD_DIMENSIONS, CARD_PALETTES } from '@/lib/share-card-primitives';
import { decodeProfileCardShareToken } from '@/lib/profile-card-export';
import {
  fetchPublicScholarCardPayload,
  normalizeScholarHandle,
} from '@/app/u/[username]/profile-layout-utils';

const ALLOWED_PROFILE_CARD_QUERY_KEYS = new Set(['username', 's']);
const VALID_CARD_HANDLE_REGEX = /^[a-z0-9_-]{1,40}$/;

const globalForNeutralCard = globalThis as typeof globalThis & {
  __bookariumNeutralScholarCardBytes?: ArrayBuffer;
  __bookariumNeutralScholarCardInFlight?: Promise<ArrayBuffer | null>;
};

const NEUTRAL_CARD_HEADERS = {
  'Content-Type': 'image/png',
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  Vary: 'Accept-Encoding',
  ...buildApiSecurityHeaders('cross-origin'),
};

async function renderNeutralScholarCardResponse(): Promise<NextResponse | ImageResponse> {
  if (globalForNeutralCard.__bookariumNeutralScholarCardBytes) {
    return new NextResponse(globalForNeutralCard.__bookariumNeutralScholarCardBytes.slice(0), {
      status: 200,
      headers: NEUTRAL_CARD_HEADERS,
    });
  }

  if (globalForNeutralCard.__bookariumNeutralScholarCardInFlight) {
    const coalesced = await globalForNeutralCard.__bookariumNeutralScholarCardInFlight;
    if (coalesced) {
      return new NextResponse(coalesced.slice(0), {
        status: 200,
        headers: NEUTRAL_CARD_HEADERS,
      });
    }
  }

  const palette = CARD_PALETTES.light;

  const neutralElement = React.createElement(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: palette.cardSurface,
        padding: '48px 56px',
        border: `4px solid ${palette.outerBorder}`,
        boxSizing: 'border-box',
        fontFamily: 'Georgia, serif',
      },
    },
    React.createElement(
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
        'BOOKARIUM • SCHOLAR SANCTUARY'
      ),
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            color: palette.mutedInk,
            fontSize: '18px',
            fontWeight: 600,
            fontFamily: 'sans-serif',
          },
        },
        'PUBLIC DOMAIN ARCHIVE'
      )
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
    React.createElement(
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
            fontSize: '18px',
            fontWeight: 600,
            color: palette.accent,
          },
        },
        `${SITE_CONFIG.SITE_HOST}/u`
      )
    )
  );

  const rendered = new ImageResponse(neutralElement, {
    width: CARD_DIMENSIONS.width,
    height: CARD_DIMENSIONS.height,
    headers: {
      'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      Vary: 'Accept-Encoding',
      ...buildApiSecurityHeaders('cross-origin'),
    },
  });

  if (typeof rendered.clone === 'function' && typeof rendered.arrayBuffer === 'function') {
    const renderPromise = rendered
      .clone()
      .arrayBuffer()
      .then((buffer) => {
        if (buffer.byteLength > 0) {
          globalForNeutralCard.__bookariumNeutralScholarCardBytes = buffer;
          return buffer;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        globalForNeutralCard.__bookariumNeutralScholarCardInFlight = undefined;
      });
    globalForNeutralCard.__bookariumNeutralScholarCardInFlight = renderPromise;

    const buffer = await renderPromise;
    if (buffer) {
      return new NextResponse(buffer.slice(0), {
        status: 200,
        headers: NEUTRAL_CARD_HEADERS,
      });
    }
  }

  return rendered;
}

export async function GET(request: NextRequest) {
  const clientIp = getRateLimitClientKey(request);
  const rateLimit = profileCardRateLimiter.check(clientIp);
  if (!rateLimit.success) {
    return createRateLimitErrorResponse(rateLimit);
  }

  const { searchParams } = new URL(request.url);
  if (hasUnexpectedQueryParams(searchParams, ALLOWED_PROFILE_CARD_QUERY_KEYS)) {
    return createNoStoreErrorResponse('Unsupported or disallowed query parameter.', 400);
  }

  const rawUsername = (searchParams.get('username') || '').trim();
  const normalizedHandle = rawUsername ? normalizeScholarHandle(rawUsername) : '';
  const hasValidHandle = Boolean(normalizedHandle && VALID_CARD_HANDLE_REGEX.test(normalizedHandle));
  const sParam = searchParams.get('s');

  // Short-circuit invalid/malformed handles immediately without querying Supabase or re-rasterizing
  if (!hasValidHandle) {
    return renderNeutralScholarCardResponse();
  }

  // Canonicalize malformed ?s= tokens ahead of Supabase I/O so both public and private handles
  // return identical 307 redirects (preserving ADR-033 anti-enumeration with 0 DB/Satori cost).
  if (searchParams.has('s') && decodeProfileCardShareToken(normalizedHandle, sParam) === null) {
    const canonicalOrigin = resolveCanonicalAuthOrigin(new URL(request.url).origin);
    const canonicalPath = sanitizeRedirectPath(
      `${ROUTES.API_PROFILE_CARD}?username=${encodeURIComponent(normalizedHandle)}`
    );
    return NextResponse.redirect(new URL(canonicalPath, canonicalOrigin), {
      status: 307,
      headers: {
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
        Vary: 'Accept-Encoding',
        ...buildApiSecurityHeaders('cross-origin'),
      },
    });
  }

  const resolution = await fetchPublicScholarCardPayload(normalizedHandle);

  // Strict ADR-033 anti-enumeration: private, missing, malformed, and unavailable handles collapse
  // uniformly to an identical cached neutral Bookarium card with zero account details leaked.
  if (resolution.status !== 'public') {
    return renderNeutralScholarCardResponse();
  }

  const { card } = resolution;
  const decoded = decodeProfileCardShareToken(card.username, sParam) ?? {
    theme: 'light' as const,
    includeStats: true,
  };
  const palette = CARD_PALETTES[decoded.theme] ?? CARD_PALETTES.light;
  const displayedPills = decoded.includeStats ? card.statsPills : [];

  const truncatedBio =
    card.bio && card.bio.length > 155 ? `${card.bio.slice(0, 152).trimEnd()}…` : card.bio;
  const attributionText = card.bioBookTitle
    ? card.bioBookAuthor
      ? `— ${card.bioBookTitle}, ${card.bioBookAuthor}`
      : `— ${card.bioBookTitle}`
    : null;

  const cardElement = React.createElement(
    'div',
    {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: palette.cardSurface,
        padding: '46px 56px',
        border: `4px solid ${palette.outerBorder}`,
        boxSizing: 'border-box',
        fontFamily: 'Georgia, serif',
      },
    },
    React.createElement(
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
        'BOOKARIUM • PUBLIC SCHOLAR'
      ),
      React.createElement(
        'div',
        {
          style: {
            display: 'flex',
            color: palette.mutedInk,
            fontSize: '18px',
            fontWeight: 600,
            fontFamily: 'sans-serif',
          },
        },
        `SCHOLAR SINCE ${card.memberSince.toUpperCase()}`
      )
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
      React.createElement(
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
        React.createElement(
          'span',
          {
            style: {
              fontSize: '19px',
              fontWeight: 700,
              color: palette.primaryInk,
            },
          },
          `${SITE_CONFIG.SITE_HOST}/u/${card.username.toLowerCase()}`
        )
      )
    )
  );

  return new ImageResponse(cardElement, {
    width: CARD_DIMENSIONS.width,
    height: CARD_DIMENSIONS.height,
    headers: {
      'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
      Vary: 'Accept-Encoding',
      ...buildApiSecurityHeaders('cross-origin'),
    },
  });
}
