import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { NextRequest } from 'next/server';
import { GET, maxDuration } from './route';
import { SITE_CONFIG } from '@/config/site-config';
import { profileCardRateLimiter } from '@/lib/rate-limiter';
import { encodeProfileCardShareToken } from '@/lib/profile-card-export';
import * as profileLayoutUtils from '@/app/(app)/u/[username]/profile-layout-utils';
import { clearPublicScholarCardCache } from './profile-card-render';

describe('GET /api/profiles/card', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    profileCardRateLimiter.reset();
    delete (globalThis as Record<string, unknown>).__bookariumNeutralScholarCardBytes;
    clearPublicScholarCardCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects disallowed scraper bots with 403 private, no-store ahead of rate limiting', async () => {
    const rateSpy = vi.spyOn(profileCardRateLimiter, 'check');
    const botRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=jane_austen', {
        headers: { 'user-agent': 'GPTBot/1.0' },
      })
    );
    expect(botRes.status).toBe(403);
    expect(botRes.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
    expect(rateSpy).not.toHaveBeenCalled();
  });

  it('enforces profileCardRateLimiter (20/min) and rejects unexpected query parameters with 400 no-store', async () => {
    const unknownRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=jane_austen&extra=1')
    );
    expect(unknownRes.status).toBe(400);
    expect(unknownRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(unknownRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
    expect(unknownRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    vi.spyOn(profileCardRateLimiter, 'check').mockReturnValueOnce({
      success: false,
      limit: 20,
      remaining: 0,
      resetMs: 30_000,
    });

    const limitedRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=jane_austen')
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('Retry-After')).toBe('30');
    expect(limitedRes.headers.get('X-RateLimit-Limit')).toBe('20');
    expect(limitedRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
  });

  it('collapses missing, private, malformed, and unavailable handles uniformly into a neutral PNG card (ADR-033)', async () => {
    const createElementSpy = vi.spyOn(React, 'createElement');

    vi.spyOn(profileLayoutUtils, 'fetchPublicScholarCardPayload')
      .mockResolvedValueOnce({ status: 'private_or_missing' })
      .mockResolvedValueOnce({ status: 'unavailable' });

    const missingHandleRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card')
    );
    const privateRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=secret_scholar')
    );
    const unavailableRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=offline_scholar')
    );

    expect(missingHandleRes.status).toBe(200);
    expect(maxDuration).toBe(15);
    expect(missingHandleRes.headers.get('Content-Type')).toContain('image/png');
    expect(missingHandleRes.headers.get('Cache-Control')).toBe(
      'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
    );
    expect(missingHandleRes.headers.get('Vercel-Cache-Tag')).toBeNull();
    expect(missingHandleRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(missingHandleRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    expect(privateRes.status).toBe(200);
    expect(privateRes.headers.get('Content-Type')).toContain('image/png');
    expect(privateRes.headers.get('Cache-Control')).toBe(
      'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'
    );
    expect(privateRes.headers.get('Vercel-Cache-Tag')).toBe('scholar-card,scholar-card:secret_scholar');
    expect(privateRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(privateRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    expect(unavailableRes.status).toBe(200);
    expect(unavailableRes.headers.get('Content-Type')).toContain('image/png');
    expect(unavailableRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(unavailableRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(unavailableRes.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const emitted = createElementSpy.mock.calls.flatMap((args) => args.slice(2));
    expect(emitted).toContain('BOOKARIUM • SCHOLAR SANCTUARY');
    expect(emitted).toContain('Public Domain Scholar Sanctuary');
    expect(emitted).not.toContain('@secret_scholar');
    expect(emitted).not.toContain('@offline_scholar');
  });

  it('renders a themed 1200x630 PNG scholar card honoring handle-signed ?s= visual flags and ignoring tampered tokens', async () => {
    const createElementSpy = vi.spyOn(React, 'createElement');

    vi.spyOn(profileLayoutUtils, 'fetchPublicScholarCardPayload').mockResolvedValue({
      status: 'public',
      card: {
        username: 'jane_austen',
        displayName: 'Jane Austen',
        initials: 'JA',
        memberSince: 'June 2025',
        bio: 'Vanity and pride are different things.',
        bioBookTitle: 'Pride and Prejudice',
        bioBookAuthor: 'Jane Austen',
        statsPills: ['14d Streak', '10/25 Goal'],
      },
    });

    // 1. Valid handle-bound dark theme + includeStats=false token
    const validToken = encodeProfileCardShareToken({
      username: 'jane_austen',
      theme: 'dark',
      includeStats: false,
    });
    const darkNoStatsRes = await GET(
      new NextRequest(`http://localhost:3000/api/profiles/card?username=jane_austen&s=${validToken}`)
    );

    expect(darkNoStatsRes.status).toBe(200);
    expect(darkNoStatsRes.headers.get('Content-Type')).toContain('image/png');
    expect(darkNoStatsRes.headers.get('Cache-Control')).toBe(
      'public, max-age=300, s-maxage=300, stale-while-revalidate=3600'
    );
    expect(darkNoStatsRes.headers.get('Vercel-Cache-Tag')).toBe(
      'scholar-card,scholar-card:jane_austen'
    );
    expect(darkNoStatsRes.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');

    const darkChildren = createElementSpy.mock.calls.flatMap((args) => args.slice(2));
    expect(darkChildren).toContain('Jane Austen');
    expect(darkChildren).toContain('@jane_austen');
    expect(darkChildren).toContain('SCHOLAR SINCE JUNE 2025');
    expect(darkChildren).toContain('— Pride and Prejudice, Jane Austen');
    expect(darkChildren).toContain(`${SITE_CONFIG.SITE_HOST}/u/jane_austen`);
    expect(darkChildren).not.toContain('14d Streak');

    // Verify dark surface color was applied on root card element
    const darkSurfaceApplied = createElementSpy.mock.calls.some(
      (args) => (args[1] as { style?: { backgroundColor?: string } } | null)?.style?.backgroundColor === '#181816'
    );
    expect(darkSurfaceApplied).toBe(true);

    // 2. Cross-handle / tampered token short-circuits with Edge-cached 307 canonical redirect before DB/Satori
    createElementSpy.mockClear();
    const fetchSpy = vi.mocked(profileLayoutUtils.fetchPublicScholarCardPayload);
    fetchSpy.mockClear();
    const replayedToken = encodeProfileCardShareToken({
      username: 'another_user',
      theme: 'dark',
      includeStats: false,
    });
    const redirectRes = await GET(
      new NextRequest(
        `http://localhost:3000/api/profiles/card?username=jane_austen&s=${replayedToken}`
      )
    );
    expect(redirectRes.status).toBe(307);
    expect(redirectRes.headers.get('location')).toBe(
      'http://localhost:3000/api/profiles/card?username=jane_austen'
    );
    expect(redirectRes.headers.get('Cache-Control')).toBe('public, max-age=86400, s-maxage=86400');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(createElementSpy).not.toHaveBeenCalled();

    // 3. Clean canonical URL renders default light palette & full server stats
    const canonicalRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=jane_austen')
    );
    expect(canonicalRes.status).toBe(200);
    const lightSurfaceApplied = createElementSpy.mock.calls.some(
      (args) => (args[1] as { style?: { backgroundColor?: string } } | null)?.style?.backgroundColor === '#fdfbf7'
    );
    expect(lightSurfaceApplied).toBe(true);
    const fallbackChildren = createElementSpy.mock.calls.flatMap((args) => args.slice(2));
    expect(fallbackChildren).toContain('14d Streak');
    expect(fallbackChildren).toContain('10/25 Goal');
  });

  it('fails closed with 503 no-store if scholar card resolution throws unexpectedly', async () => {
    vi.spyOn(profileLayoutUtils, 'fetchPublicScholarCardPayload').mockRejectedValueOnce(
      new Error('Unexpected upstream crash')
    );

    const res503 = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card?username=jane_austen')
    );
    expect(res503.status).toBe(503);
    expect(res503.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(res503.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

    // M-7: Async rejection inside awaited card render helper also fails closed with 503 no-store
    const cardRenderMod = await import('./profile-card-render');
    vi.spyOn(cardRenderMod, 'renderNeutralScholarCardResponse').mockRejectedValueOnce(
      new Error('Neutral card encoder failure')
    );
    const neutralCrashRes = await GET(
      new NextRequest('http://localhost:3000/api/profiles/card')
    );
    expect(neutralCrashRes.status).toBe(503);
    expect(neutralCrashRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(neutralCrashRes.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
  });
});
