import { describe, it, expect, beforeEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './server';
import {
  assertUnhandledMswFrameAllowed,
  handleUnhandledMswRequest,
  mockBooks,
  sampleBookText,
} from './handlers';

describe('MSW test isolation handlers & fail-closed guard', () => {
  beforeEach(() => {
    vi.stubGlobal('location', new URL('http://localhost:3000/'));
  });
  it('intercepts hosted Supabase endpoints across rest, auth, storage, realtime, functions, and graphql with 503 offline fallback', async () => {
    const services = ['rest', 'auth', 'storage', 'realtime', 'functions', 'graphql'] as const;

    for (const service of services) {
      const response = await fetch(`https://example-project.supabase.co/${service}/v1/health`);
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ message: 'Mock offline fallback' });
    }
  });

  it('intercepts local Supabase CLI :54321 endpoints cleanly without live socket I/O', async () => {
    const loopbackOrigins = ['127.0.0.1:54321', 'localhost:54321'] as const;

    for (const host of loopbackOrigins) {
      const localUrl = new URL('/rest/v1/user_annotations', `http://${host}`).toString();
      const response = await fetch(localUrl);
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toEqual({ message: 'Mock offline fallback' });
    }
  });

  it('provides deterministic catalog and content mocks via MSW', async () => {
    expect(mockBooks.length).toBeGreaterThan(0);
    expect(sampleBookText).toContain('Pride and Prejudice');

    server.use(
      http.get('/api/books', () => {
        return HttpResponse.json({
          count: 1,
          next: null,
          previous: null,
          results: [mockBooks[0]],
          source: 'supabase',
        });
      })
    );

    const res = await fetch(new URL('/api/books?search=Pride', 'http://localhost:3000').toString());
    expect(res.ok).toBe(true);
    const data = (await res.json()) as { results: Array<{ id: number }>; source: string };
    expect(data.results.map((b) => b.id)).toEqual([1342]);
    expect(data.source).toBe('supabase');
  });

  it('throws fail-closed when handleUnhandledMswRequest sees unmocked Supabase, :54321, or external URLs', () => {
    expect(() =>
      handleUnhandledMswRequest(new Request('https://abc.supabase.co/rest/v2/unknown'))
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      handleUnhandledMswRequest(new Request(new URL('/functions/v2/edge', 'http://127.0.0.1:54321')))
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      handleUnhandledMswRequest(new Request('https://api.external-service.example/data'))
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      handleUnhandledMswRequest(new Request(new URL('/api/books?page=1', 'http://localhost:3000')))
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      handleUnhandledMswRequest(new Request(new URL('/api/books/content?id=1342', 'http://127.0.0.1:3000')))
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      handleUnhandledMswRequest(new Request(new URL('/_next/static/chunk.js', 'http://localhost:3000')))
    ).not.toThrow();
  });

  it('enforces fail-closed MSW v3 frame interception across HTTP and WebSocket frames', async () => {
    expect(() =>
      assertUnhandledMswFrameAllowed({
        protocol: 'http',
        data: { id: 'req-1', request: new Request('https://abc.supabase.co/rest/v2/unknown') },
      })
    ).toThrow(/\[MSW Fail-Closed\]/);

    expect(() =>
      assertUnhandledMswFrameAllowed({
        protocol: 'http',
        data: {
          id: 'req-2',
          request: new Request(new URL('/_next/static/chunk.js', 'http://localhost:3000')),
        },
      })
    ).not.toThrow();

    expect(() =>
      assertUnhandledMswFrameAllowed({
        protocol: 'ws',
        data: {
          connection: {
            client: { url: new URL('wss://abc.supabase.co/realtime/v1') },
          },
        },
      })
    ).toThrow(/\[MSW Fail-Closed\] Unhandled WebSocket/);

    expect(() =>
      assertUnhandledMswFrameAllowed({
        protocol: 'ws',
        data: {
          connection: {
            client: { url: 'ws://127.0.0.1:54321/realtime/v1' },
          },
        },
      })
    ).toThrow(/\[MSW Fail-Closed\] Unhandled WebSocket/);

    expect(() =>
      assertUnhandledMswFrameAllowed({
        protocol: 'ws',
        data: {
          connection: {
            client: { url: new URL('ws://localhost:3000/_next/webpack-hmr') },
          },
        },
      })
    ).not.toThrow();

    const blockedSupabaseResponse = await fetch('https://abc.supabase.co/rest/v2/unknown');
    expect(blockedSupabaseResponse.status).toBe(500);
    expect(blockedSupabaseResponse.statusText).toBe('Unhandled Exception');
    await expect(blockedSupabaseResponse.json()).resolves.toMatchObject({
      message: expect.stringContaining('[MSW Fail-Closed]'),
    });

    const blockedExternalResponse = await fetch('https://api.external-service.example/data');
    expect(blockedExternalResponse.status).toBe(500);
    expect(blockedExternalResponse.statusText).toBe('Unhandled Exception');
    await expect(blockedExternalResponse.json()).resolves.toMatchObject({
      message: expect.stringContaining('[MSW Fail-Closed]'),
    });
  });

  it('maintains live-route parity across /api/books, taxonomies, content archives, translations, OG cards, and auth/callback', async () => {
    const origin = 'http://localhost:3000';

    // 1. /api/books additive envelope fields & has_quotes fallback
    const booksRes = await fetch(`${origin}/api/books?search=Pride`);
    expect(booksRes.status).toBe(200);
    await expect(booksRes.json()).resolves.toMatchObject({
      source: 'supabase',
      clientCountry: 'US',
      jurisdictionRule: 'US Public Domain (Pre-1931)',
      latencyMs: 1,
    });

    const clientErrorRes = await fetch(`${origin}/api/client-errors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'boundary', message: 'test' }),
    });
    expect(clientErrorRes.status).toBe(204);

    const dictBadRes = await fetch(`${origin}/api/dictionary?prefix=123`);
    expect(dictBadRes.status).toBe(400);
    const dictOkRes = await fetch(`${origin}/api/dictionary?prefix=al`);
    expect(dictOkRes.status).toBe(200);
    await expect(dictOkRes.json()).resolves.toMatchObject({ prefix: 'al', source: 'cache' });

    const quotesFallbackRes = await fetch(`${origin}/api/books?ids=1342&has_quotes=true`);
    expect(quotesFallbackRes.status).toBe(503);
    await expect(quotesFallbackRes.json()).resolves.toEqual({
      error: 'Mock quote pool fallback',
      results: [],
      count: 0,
    });

    // 2. /api/books/taxonomies?author_slug= and kind+author_slug 400 conflict
    const conflictRes = await fetch(`${origin}/api/books/taxonomies?kind=author&author_slug=jane-austen`);
    expect(conflictRes.status).toBe(400);

    const badSlugRes = await fetch(`${origin}/api/books/taxonomies?author_slug=BAD_SLUG!`);
    expect(badSlugRes.status).toBe(400);

    const statsRes = await fetch(`${origin}/api/books/taxonomies?author_slug=jane-austen`);
    expect(statsRes.status).toBe(200);
    await expect(statsRes.json()).resolves.toMatchObject({
      slug: 'jane-austen',
      source: 'cache',
      stats: { version: 1, totalVolumes: 1, distinctLanguages: 1 },
    });

    const colConflictRes = await fetch(
      `${origin}/api/books/taxonomies?kind=category&collection_kind=category&collection_slug=novels`
    );
    expect(colConflictRes.status).toBe(400);

    const colStatsRes = await fetch(
      `${origin}/api/books/taxonomies?collection_kind=reading_list&collection_slug=best-books-ever`
    );
    expect(colStatsRes.status).toBe(200);
    await expect(colStatsRes.json()).resolves.toMatchObject({
      kind: 'reading_list',
      slug: 'best-books-ever',
      source: 'cache',
      stats: { version: 1, totalVolumes: 12, uniqueAuthors: 6 },
    });

    const genreKindRes = await fetch(`${origin}/api/books/taxonomies?kind=genre`);
    expect(genreKindRes.status).toBe(200);
    await expect(genreKindRes.json()).resolves.toMatchObject({
      genres: [],
      languages: [],
      eras: [],
      source: 'cache',
    });

    const corpusRes = await fetch(`${origin}/api/books/taxonomies?corpus_stats=1`);
    expect(corpusRes.status).toBe(200);
    await expect(corpusRes.json()).resolves.toMatchObject({
      source: 'cache',
      stats: { version: 1, totalVolumes: 78215, distinctLanguages: 68 },
    });

    const corpusConflictRes = await fetch(
      `${origin}/api/books/taxonomies?kind=author&corpus_stats=1`
    );
    expect(corpusConflictRes.status).toBe(400);

    // 3. /api/books/content archive modes, invalid ID 400, and EPUB-only 55179 404
    const badContentIdRes = await fetch(`${origin}/api/books/content?id=abc`);
    expect(badContentIdRes.status).toBe(400);

    const epubRes = await fetch(`${origin}/api/books/content?id=55179&type=epub`);
    expect(epubRes.status).toBe(200);
    expect(epubRes.headers.get('Content-Type')).toBe('application/epub+zip');

    const htmlZipRes = await fetch(`${origin}/api/books/content?id=1342&type=html_zip`);
    expect(htmlZipRes.status).toBe(200);
    expect(htmlZipRes.headers.get('Content-Type')).toBe('application/zip');

    const epubOnly404 = await fetch(`${origin}/api/books/content?id=55179`);
    expect(epubOnly404.status).toBe(404);
    await expect(epubOnly404.json()).resolves.toMatchObject({ availableFormat: 'epub' });

    // 4. /api/books/translations rejects leading/trailing whitespace
    const paddedIdRes = await fetch(`${origin}/api/books/translations?id=%201342`);
    expect(paddedIdRes.status).toBe(400);

    // 5. /api/profiles/card, /og/books/:file, and /auth/callback default handlers
    const profileCardRes = await fetch(`${origin}/api/profiles/card?u=jane`);
    expect(profileCardRes.status).toBe(200);
    expect(profileCardRes.headers.get('Content-Type')).toBe('image/png');

    const ogBookRes = await fetch(`${origin}/og/books/1342.png`);
    expect(ogBookRes.status).toBe(200);
    expect(ogBookRes.headers.get('Content-Type')).toBe('image/png');

    const callbackGetRes = await fetch(`${origin}/auth/callback`, { redirect: 'manual' });
    expect(callbackGetRes.status).toBe(307);
    expect(callbackGetRes.headers.get('Location')).toBe(`${origin}/`);

    const callbackPostRes = await fetch(`${origin}/auth/callback`, {
      method: 'POST',
      redirect: 'manual',
    });
    expect(callbackPostRes.status).toBe(303);
    expect(callbackPostRes.headers.get('Location')).toBe(`${origin}/`);
  });
});
