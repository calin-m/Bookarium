// @vitest-environment node
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  createCanonicalShareCardRedirect,
  createArchivalCardShell,
  createArchivalCardHeader,
  createArchivalCardFooter,
  renderCachedOgCardPng,
} from './og-card-renderer';
import { CARD_PALETTES } from './share-card-primitives';

describe('og-card-renderer shared server helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('emits 24h cached 307 canonical share-card redirects anchored to canonical origin', () => {
    const req = new NextRequest('http://localhost:3000/api/books/content?id=1342&type=card&s=tampered');
    const res = createCanonicalShareCardRedirect(req, '/api/books/content?id=1342&type=card');

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe(
      'http://localhost:3000/api/books/content?id=1342&type=card'
    );
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400, s-maxage=86400');
    expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('cross-origin');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('builds consistent Satori archival shell, header, and footer element trees', () => {
    const createElementSpy = vi.spyOn(React, 'createElement');
    const palette = CARD_PALETTES.sepia;
    const shell = createArchivalCardShell(palette, [
      createArchivalCardHeader(palette, 'BADGE', 'ARCHIVE #84'),
      createArchivalCardFooter(
        palette,
        React.createElement('span', null, 'BOOKARIUM'),
        'bookarium.app/read/84'
      ),
    ]);

    expect(shell.type).toBe('div');
    const children = createElementSpy.mock.calls.flatMap((args) => args.slice(2));
    expect(children).toContain('BADGE');
    expect(children).toContain('ARCHIVE #84');
    expect(children).toContain('BOOKARIUM');
    expect(children).toContain('bookarium.app/read/84');
  });

  it('renders once, populates isolate cache, replays cached bytes cleanly, and coalesces in-flight promises', async () => {
    let cachedBuffer: ArrayBuffer | undefined;
    const inFlightMap = new Map<string, Promise<ArrayBuffer | null>>();
    const buildElement = vi.fn(() =>
      React.createElement('div', { style: { display: 'flex' } }, 'Test Card')
    );
    const headers = {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    };

    const firstRes = await renderCachedOgCardPng({
      cacheKey: 'book:1342',
      getCached: () => cachedBuffer,
      setCached: (buf) => {
        cachedBuffer = buf;
      },
      inFlightMap,
      buildElement,
      headers,
    });
    expect(firstRes.status).toBe(200);
    expect(buildElement).toHaveBeenCalledTimes(1);
    expect(cachedBuffer).toBeInstanceOf(ArrayBuffer);

    // Subsequent call hits cache synchronously without rebuilding Satori elements
    const secondRes = await renderCachedOgCardPng({
      cacheKey: 'book:1342',
      getCached: () => cachedBuffer,
      setCached: () => {},
      inFlightMap,
      buildElement,
      headers,
    });
    expect(secondRes.status).toBe(200);
    expect(buildElement).toHaveBeenCalledTimes(1);

    // Pre-seeded in-flight render coalesces cleanly
    cachedBuffer = undefined;
    const sharedBytes = new Uint8Array([1, 2, 3, 4]).buffer;
    inFlightMap.set('book:1342', Promise.resolve(sharedBytes));
    const thirdRes = await renderCachedOgCardPng({
      cacheKey: 'book:1342',
      getCached: () => cachedBuffer,
      setCached: () => {},
      inFlightMap,
      buildElement,
      headers,
    });
    expect(thirdRes.status).toBe(200);
    expect(new Uint8Array(await thirdRes.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(buildElement).toHaveBeenCalledTimes(1);
  });

  it('cancels unread original ImageResponse stream after cloning PNG bytes', async () => {
    const cancelSpy = vi.spyOn(ReadableStream.prototype, 'cancel');
    const inFlightMap = new Map<string, Promise<ArrayBuffer | null>>();

    const res = await renderCachedOgCardPng({
      cacheKey: 'book:9999',
      getCached: () => undefined,
      setCached: () => {},
      inFlightMap,
      buildElement: () => React.createElement('div', { style: { display: 'flex' } }, 'Cancel Check'),
      headers: { 'Content-Type': 'image/png' },
    });

    expect(res.status).toBe(200);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });
});
