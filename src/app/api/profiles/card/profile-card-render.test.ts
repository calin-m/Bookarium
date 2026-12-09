// @vitest-environment node
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearNeutralScholarCardCache,
  clearPublicScholarCardCache,
  renderNeutralScholarCardResponse,
  renderPublicScholarCardResponse,
} from './profile-card-render';
import { encodeProfileCardShareToken } from '@/lib/profile-card-export';

describe('profile-card-render Satori helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearNeutralScholarCardCache();
    clearPublicScholarCardCache();
  });

  it('caches neutral Sanctuary card PNG across repeated invocations and exposes deterministic reset', async () => {
    const createElementSpy = vi.spyOn(React, 'createElement');
    const headers = {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    };

    const firstRes = await renderNeutralScholarCardResponse(headers);
    expect(firstRes.status).toBe(200);
    expect(createElementSpy).toHaveBeenCalled();

    const firstCallCount = createElementSpy.mock.calls.length;
    const secondRes = await renderNeutralScholarCardResponse(headers);
    expect(secondRes.status).toBe(200);
    expect(createElementSpy.mock.calls.length).toBe(firstCallCount);

    clearNeutralScholarCardCache();
    await renderNeutralScholarCardResponse(headers);
    expect(createElementSpy.mock.calls.length).toBeGreaterThan(firstCallCount);
  });

  it('renders truncated long bio/displayName/attribution and applies validated share-token themes', async () => {
    const createElementSpy = vi.spyOn(React, 'createElement');
    const token = encodeProfileCardShareToken({
      username: 'mary_shelley',
      theme: 'sepia',
      includeStats: false,
    });

    const response = await renderPublicScholarCardResponse({
      card: {
        username: 'mary_shelley',
        displayName: 'Mary Wollstonecraft Shelley — Author of Frankenstein and The Last Man',
        initials: 'MS',
        memberSince: 'March 2025',
        bio: 'A'.repeat(180),
        bioBookTitle: 'Frankenstein; Or, The Modern Prometheus — Illustrated Omnibus Edition',
        bioBookAuthor: 'Mary Wollstonecraft Shelley',
        statsPills: ['7d Streak', '5/12 Goal'],
      },
      shareToken: token,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=86400',
      },
    });

    expect(response.status).toBe(200);
    const children = createElementSpy.mock.calls.flatMap((args) => args.slice(2));
    expect(children).toContain('SCHOLAR SINCE MARCH 2025');
    expect(children).toContain('@mary_shelley');
    expect(children).not.toContain('7d Streak');
    expect(children.some((c) => typeof c === 'string' && c.endsWith('…'))).toBe(true);
    expect(
      createElementSpy.mock.calls.some(
        (args) => (args[1] as { style?: { backgroundColor?: string } } | null)?.style?.backgroundColor === '#f4ecd8'
      )
    ).toBe(true);
  });

  it('caches public scholar cards per card payload and share token and clears on clearPublicScholarCardCache()', async () => {
    const createElementSpy = vi.spyOn(React, 'createElement');
    const card = {
      username: 'ada_lovelace',
      displayName: 'Ada Lovelace',
      initials: 'AL',
      memberSince: 'April 2025',
      bio: 'Notes on the Analytical Engine.',
      bioBookTitle: 'Sketch of the Analytical Engine',
      bioBookAuthor: 'Ada Lovelace',
      statsPills: ['12d Streak'],
    };
    const tokenA = encodeProfileCardShareToken({
      username: 'ada_lovelace',
      theme: 'light',
      includeStats: true,
    });
    const tokenB = encodeProfileCardShareToken({
      username: 'ada_lovelace',
      theme: 'dark',
      includeStats: true,
    });
    const headers = {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=3600',
    };

    const res1 = await renderPublicScholarCardResponse({ card, shareToken: tokenA, headers });
    expect(res1.status).toBe(200);
    const countAfterFirst = createElementSpy.mock.calls.length;
    expect(countAfterFirst).toBeGreaterThan(0);

    const res2 = await renderPublicScholarCardResponse({ card, shareToken: tokenA, headers });
    expect(res2.status).toBe(200);
    expect(createElementSpy.mock.calls.length).toBe(countAfterFirst);

    const res3 = await renderPublicScholarCardResponse({ card, shareToken: tokenB, headers });
    expect(res3.status).toBe(200);
    expect(createElementSpy.mock.calls.length).toBeGreaterThan(countAfterFirst);

    const countBeforeClear = createElementSpy.mock.calls.length;
    clearPublicScholarCardCache();
    await renderPublicScholarCardResponse({ card, shareToken: tokenA, headers });
    expect(createElementSpy.mock.calls.length).toBeGreaterThan(countBeforeClear);
  });
});
