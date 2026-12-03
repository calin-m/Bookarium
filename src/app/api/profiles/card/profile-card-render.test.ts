// @vitest-environment node
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  clearNeutralScholarCardCache,
  renderNeutralScholarCardResponse,
  renderPublicScholarCardResponse,
} from './profile-card-render';
import { encodeProfileCardShareToken } from '@/lib/profile-card-export';

describe('profile-card-render Satori helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearNeutralScholarCardCache();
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

  it('renders truncated long bio/displayName/attribution and applies validated share-token themes', () => {
    const createElementSpy = vi.spyOn(React, 'createElement');
    const token = encodeProfileCardShareToken({
      username: 'mary_shelley',
      theme: 'sepia',
      includeStats: false,
    });

    const response = renderPublicScholarCardResponse({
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
});
