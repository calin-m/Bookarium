import { http, HttpResponse, type UnhandledFrameHandle } from 'msw';
import type { CatalogBook, CatalogResponse } from '@/types/book.types';
import {
  CURATED_AUTHOR_TAXONOMIES,
  CURATED_CATEGORY_TAXONOMIES,
  CURATED_READING_LIST_TAXONOMIES,
} from '@/config/catalog-filters';
import { buildR2BookFormats } from '@/lib/utils';

export type { CatalogBook, CatalogResponse };

export const mockBooks: CatalogBook[] = [
  {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: [
      'Courtship -- Fiction',
      'Domestic fiction',
      'England -- Social life and customs -- 19th century -- Fiction',
      'Love stories',
      'Sisters -- Fiction',
      'Young women -- Fiction',
    ],
    bookshelves: ['Best Books Ever Listings', 'Classic Literature', 'Romantic Fiction'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(1342, 'txt'),
    download_count: 65420,
  },
  {
    id: 84,
    title: 'Frankenstein; Or, The Modern Prometheus',
    authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
    translators: [],
    subjects: [
      'Frankenstein (Fictitious character) -- Fiction',
      'Frankenstein\'s monster (Fictitious character) -- Fiction',
      'Gothic fiction',
      'Horror tales',
      'Monsters -- Fiction',
      'Science fiction',
      'Scientists -- Fiction',
    ],
    bookshelves: ['Gothic Fiction', 'Science Fiction', 'Precursors of Science Fiction'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(84, 'txt'),
    download_count: 54100,
  },
  {
    id: 1497,
    title: 'The Republic',
    authors: [{ name: 'Plato', birth_year: -428, death_year: -348 }],
    translators: [{ name: 'Jowett, Benjamin', birth_year: 1817, death_year: 1893 }],
    subjects: [
      'Classical literature',
      'Justice -- Early works to 1800',
      'Philosophy, Ancient',
      'Political science -- Early works to 1800',
      'Utopias -- Early works to 1800',
    ],
    bookshelves: ['Philosophy', 'Politics', 'Classics'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(1497, 'txt'),
    download_count: 32800,
  },
  {
    id: 35,
    title: 'The Time Machine',
    authors: [{ name: 'Wells, H. G. (Herbert George)', birth_year: 1866, death_year: 1946 }],
    translators: [],
    subjects: [
      'Dystopias -- Fiction',
      'Science fiction',
      'Time travel -- Fiction',
    ],
    bookshelves: ['Science Fiction', 'Movie Books'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(35, 'txt'),
    download_count: 28900,
  },
  {
    id: 11,
    title: "Alice's Adventures in Wonderland",
    authors: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
    translators: [],
    subjects: [
      'Alice (Fictitious character from Carroll) -- Juvenile fiction',
      'Children\'s stories',
      'Fantasy fiction',
      'Imaginary places -- Juvenile fiction',
    ],
    bookshelves: ['Children\'s Literature', 'Classic Literature'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(11, 'txt'),
    download_count: 42100,
  },
  {
    id: 55179,
    title: 'The King in Yellow',
    authors: [{ name: 'Chambers, Robert W. (Robert William)', birth_year: 1865, death_year: 1933 }],
    translators: [],
    subjects: ['Short stories, American', 'Gothic fiction'],
    bookshelves: ['Horror Fiction'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: buildR2BookFormats(55179, 'epub'),
    download_count: 12500,
  },
];

export const sampleBookText = `The Project Gutenberg eBook of Pride and Prejudice, by Jane Austen

Chapter 1

It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.

However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.

"My dear Mr. Bennet," said his lady to him one day, "have you heard that Netherfield Park is let at last?"

Mr. Bennet replied that he had not.

"But it is," returned she; "for Mrs. Long has just been here, and she told me all about it."

Mr. Bennet made no answer.

"Do you not want to know who has taken it?" cried his wife impatiently.

"You want to tell me, and I have no objection to hearing it."

This was invitation enough.

"Why, my dear, you must know, Mrs. Long says that Netherfield is taken by a young man of large fortune from the north of England; that he came down on Monday in a chaise and four to see the place, and was so much delighted with it, that he agreed with Mr. Morris immediately; that he is to take possession before Michaelmas, and some of his servants are to be in the house by the end of next week."

"What is his name?"

"Bingley."

"Is he married or single?"

"Oh! Single, my dear, to be sure! A single man of large fortune; four or five thousand a year. What a fine thing for our girls!"

"How so? How can it affect them?"

"My dear Mr. Bennet," replied his wife, "how can you be so tiresome! You must know that I am thinking of his marrying one of them."
`;

export const handlers = [
  // Next.js internal API proxy handler
  http.get('/api/books', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const pool = url.searchParams.get('pool');
    const hasQuotes = url.searchParams.get('has_quotes') === 'true';

    if (pool === 'quotes' || hasQuotes) {
      return HttpResponse.json(
        { error: 'Mock quote pool fallback', results: [], count: 0 },
        { status: 503, headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const search = url.searchParams.get('search')?.toLowerCase() || '';
    const topic = url.searchParams.get('topic')?.toLowerCase() || '';
    const bookshelf = url.searchParams.get('bookshelf')?.toLowerCase() || '';
    const languages = url.searchParams.get('languages')?.toLowerCase() || '';
    const ids = url.searchParams.get('ids');
    const includeQuotes = Boolean(ids) && url.searchParams.get('include_quotes') === 'true';

    let filtered = [...mockBooks];

    if (ids) {
      const idList = ids.split(',').map((id) => parseInt(id.trim(), 10)).filter((n) => !isNaN(n));
      if (idList.length > 0) {
        filtered = filtered.filter((b) => idList.includes(b.id));
      }
    }

    if (includeQuotes) {
      filtered = filtered.map((b) => ({
        ...b,
        quotes: Array.isArray(b.quotes) ? b.quotes : [],
      }));
    }

    if (search) {
      filtered = filtered.filter(
        (b) =>
          b.title.toLowerCase().includes(search) ||
          b.authors.some((a) => a.name.toLowerCase().includes(search))
      );
    }

    if (topic) {
      filtered = filtered.filter(
        (b) =>
          b.subjects.some((s) => s.toLowerCase().includes(topic)) ||
          b.bookshelves.some((bs) => bs.toLowerCase().includes(topic))
      );
    }

    if (bookshelf) {
      filtered = filtered.filter((b) =>
        b.bookshelves.some((bs) => bs.toLowerCase() === bookshelf)
      );
    }

    if (languages) {
      const langs = languages.split(',');
      filtered = filtered.filter((b) => b.languages.some((l) => langs.includes(l.toLowerCase())));
    }

    return HttpResponse.json({
      count: filtered.length,
      next: null,
      previous: null,
      results: filtered,
      source: 'supabase',
      clientCountry: 'US',
      jurisdictionRule: 'US Public Domain (Pre-1931)',
      latencyMs: 1,
    });
  }),

  // Pre-aggregated catalog taxonomies internal proxy handler
  http.get('/api/books/taxonomies', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const kind = url.searchParams.get('kind')?.trim().toLowerCase() || '';
    const authorSlug = url.searchParams.get('author_slug')?.trim().toLowerCase() || '';
    const collectionKind = url.searchParams.get('collection_kind')?.trim().toLowerCase() || '';
    const collectionSlug = url.searchParams.get('collection_slug')?.trim().toLowerCase() || '';
    const hasCollectionParams = Boolean(collectionKind || collectionSlug);
    const hasCorpusStatsParam = url.searchParams.has('corpus_stats');
    const corpusStatsVal = url.searchParams.get('corpus_stats')?.trim() || '';

    const activeModes =
      (kind ? 1 : 0) +
      (authorSlug ? 1 : 0) +
      (hasCollectionParams ? 1 : 0) +
      (hasCorpusStatsParam ? 1 : 0);

    if (activeModes > 1) {
      return HttpResponse.json(
        { error: 'Cannot combine kind, author_slug, collection, and corpus_stats parameters', source: 'cache' },
        { status: 400 }
      );
    }
    if (hasCorpusStatsParam) {
      if (corpusStatsVal !== '1') {
        return HttpResponse.json(
          { error: 'Invalid corpus_stats parameter', source: 'cache' },
          { status: 400 }
        );
      }
      return HttpResponse.json({
        stats: {
          version: 1,
          totalVolumes: 78215,
          totalReads: 12000000,
          datedAuthorsCount: 480,
          distinctLanguages: 68,
          topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 60000 }],
          topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 42, reads: 350000 }],
          topSubjects: [{ label: 'Fiction', count: 24000 }],
          centuries: { antiquity: 800, c19: 38000, c20: 19000 },
          formats: { txt: 70000, epub: 8215 },
          languages: { en: 62000, fr: 4000, de: 2500 },
          clearance: { us: 78215, life70: 68000, life80: 62000, life100: 55000 },
        },
        source: 'cache',
      });
    }
    if (hasCollectionParams) {
      if (collectionKind !== 'category' && collectionKind !== 'reading_list') {
        return HttpResponse.json(
          { error: 'Invalid collection_kind parameter', source: 'cache' },
          { status: 400 }
        );
      }
      if (!/^[a-z0-9-]{1,80}$/.test(collectionSlug)) {
        return HttpResponse.json(
          { error: 'Invalid collection_slug parameter', source: 'cache' },
          { status: 400 }
        );
      }
      return HttpResponse.json({
        kind: collectionKind,
        slug: collectionSlug,
        stats: {
          version: 1,
          totalVolumes: 12,
          totalReads: 120000,
          uniqueAuthors: 6,
          distinctLanguages: 3,
          topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
          topAuthors: [{ name: 'Jane Austen', slug: 'jane-austen', count: 3, reads: 80000 }],
          topSubjects: [{ label: 'Fiction', count: 10 }],
          eras: { c19: 8, c18: 4 },
          formats: { txt: 10, epub: 2 },
          languages: { en: 10, fr: 1, de: 1 },
          clearance: { us: 12, life70: 11, life80: 10, life100: 9 },
        },
        source: 'cache',
      });
    }
    if (authorSlug) {
      if (!/^[a-z0-9-]{1,80}$/.test(authorSlug)) {
        return HttpResponse.json(
          { error: 'Invalid author_slug parameter', source: 'cache' },
          { status: 400 }
        );
      }
      return HttpResponse.json({
        slug: authorSlug,
        stats: {
          version: 1,
          totalVolumes: 1,
          totalReads: 50000,
          distinctLanguages: 1,
          topWorks: [{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000 }],
          topSubjects: [{ label: 'Fiction', count: 1 }],
          topBookshelves: [{ label: 'Classics', count: 1 }],
          formats: { txt: 1 },
          languages: { en: 1 },
          authorship: { solo: 1, coAuthored: 0, translated: 0 },
          clearance: { us: 1, life70: 1, life80: 1, life100: 1 },
        },
        source: 'cache',
      });
    }
    if (
      kind &&
      kind !== 'category' &&
      kind !== 'reading_list' &&
      kind !== 'author' &&
      kind !== 'genre' &&
      kind !== 'language' &&
      kind !== 'era' &&
      kind !== 'corpus'
    ) {
      return HttpResponse.json(
        {
          categories: [],
          readingLists: [],
          authors: [],
          genres: [],
          languages: [],
          eras: [],
          source: 'cache',
          error: 'Invalid kind',
        },
        { status: 400 }
      );
    }
    return HttpResponse.json({
      categories: !kind || kind === 'category' ? [...CURATED_CATEGORY_TAXONOMIES] : [],
      readingLists: !kind || kind === 'reading_list' ? [...CURATED_READING_LIST_TAXONOMIES] : [],
      authors: !kind || kind === 'author' ? [...CURATED_AUTHOR_TAXONOMIES] : [],
      genres: [],
      languages: [],
      eras: [],
      source: 'cache',
    });
  }),

  // Book content internal proxy handler (text, cover JPEG, and epub/html_zip archive modes)
  http.get('/api/books/content', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const rawId = url.searchParams.get('id');
    const type = (url.searchParams.get('type') || '').trim().toLowerCase();
    if (rawId !== null) {
      if (!/^\d{1,8}$/.test(rawId) || Number(rawId) <= 0) {
        return HttpResponse.json(
          { error: 'Valid positive numeric book id is required' },
          { status: 400, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }
    if (type === 'cover') {
      return new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }
    if (type === 'epub' || type === 'html_zip') {
      return new HttpResponse(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), {
        headers: {
          'Content-Type': type === 'epub' ? 'application/epub+zip' : 'application/zip',
        },
      });
    }
    if (rawId === '55179') {
      return HttpResponse.json(
        { error: 'Plain text unavailable', availableFormat: 'epub' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return new HttpResponse(sampleBookText, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }),

  // Unified R2 cover endpoint handler (/covers/<id>.jpg)
  http.get('/covers/:file', () => {
    return new HttpResponse(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
      headers: { 'Content-Type': 'image/jpeg' },
    });
  }),

  // OpenGraph profile & book card PNG mock handlers
  http.get('/api/profiles/card', () => {
    return new HttpResponse(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      { headers: { 'Content-Type': 'image/png' } }
    );
  }),

  http.get('/og/books/:file', () => {
    return new HttpResponse(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      { headers: { 'Content-Type': 'image/png' } }
    );
  }),

  // Auth callback redirect mock handlers
  http.get('/auth/callback', ({ request }) => {
    const origin = new URL(request.url, 'http://localhost:3000').origin;
    return new HttpResponse(null, {
      status: 307,
      headers: { Location: `${origin}/`, 'Cache-Control': 'no-store, max-age=0' },
    });
  }),

  http.post('/auth/callback', ({ request }) => {
    const origin = new URL(request.url, 'http://localhost:3000').origin;
    return new HttpResponse(null, {
      status: 303,
      headers: { Location: `${origin}/`, 'Cache-Control': 'no-store, max-age=0' },
    });
  }),

  // Authenticated profile cache revalidation endpoint mock
  http.post('/api/profiles/revalidate', () => {
    return HttpResponse.json(
      { revalidated: [] },
      { status: 200, headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  }),

  // Book translations internal proxy handler (FRBR relational cluster mock)
  http.get('/api/books/translations', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const rawId = url.searchParams.get('id') ?? '';
    if (rawId !== rawId.trim() || !/^\d{1,8}$/.test(rawId) || Number(rawId) <= 0) {
      return HttpResponse.json(
        { error: 'Valid positive numeric book id is required', results: [] },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const bookId = Number(rawId);
    if (bookId === 1342) {
      return HttpResponse.json({
        results: [
          {
            bookId: 1342,
            title: 'Pride and Prejudice',
            languageCode: 'en',
            isOriginal: true,
            isCurrent: true,
          },
          {
            bookId: 43647,
            title: 'Orgueil et Préjugé',
            languageCode: 'fr',
            isOriginal: false,
            isCurrent: false,
          },
        ],
      });
    }

    return HttpResponse.json({ results: [] });
  }),

  // First-party client crash beacon handler (returns 204 No Content in offline/test runs)
  http.post('/api/client-errors', () => {
    return new HttpResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  }),

  // Double-opt-in Public Scholar Directory handler (bounded 10 pages, non-bio projection)
  http.get('/api/profiles/directory', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const rawPage = url.searchParams.get('page');
    const page = rawPage === null ? 1 : Number(rawPage);
    if (!Number.isInteger(page) || page < 1 || page > 10) {
      return HttpResponse.json({ error: 'Invalid page parameter.' }, { status: 400 });
    }
    return HttpResponse.json(
      {
        scholars: [],
        page,
        pageSize: 24,
        totalCount: 0,
        totalPages: 0,
        hasNextPage: false,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=120, s-maxage=600, stale-while-revalidate=3600',
          'Vercel-Cache-Tag': 'scholar-directory',
        },
      }
    );
  }),

  // Classic dictionary 2-letter prefix shard proxy handler
  http.get('/api/dictionary', ({ request }) => {
    const url = new URL(request.url, 'http://localhost:3000');
    const prefix = url.searchParams.get('prefix')?.trim().toLowerCase() || '';
    if (!/^[a-z]{1,2}$/.test(prefix)) {
      return HttpResponse.json({ error: 'Invalid dictionary prefix.' }, { status: 400 });
    }
    return HttpResponse.json(
      {
        prefix,
        entries: {
          alack: { pos: 'interj.', defs: ['An exclamation expressive of sorrow or regret; alas.'] },
        },
        source: 'cache',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000',
          'Vercel-Cache-Tag': 'dictionary',
        },
      }
    );
  }),

  // Default catch-all Supabase PostgREST, Auth, Storage, Realtime, Functions & GraphQL handlers
  // Covers both hosted *.supabase.co projects and local Supabase CLI ports (127.0.0.1:54321 / localhost:54321)
  // Returns 503 so offline-first Zustand stores immediately fall back to local test-seeded state in <1ms without DNS/socket waits
  http.all(
    /^https?:\/\/(?:[a-z0-9.-]+\.supabase\.co|(?:127\.0\.0\.1|localhost):54321)\/(?:rest|auth|storage|realtime|functions|graphql)\/v1(?:\/.*)?$/i,
    () => {
      return HttpResponse.json({ message: 'Mock offline fallback' }, { status: 503 });
    }
  ),
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isRequestLike(value: unknown): value is Request {
  return (
    value instanceof Request ||
    (isRecord(value) && typeof value.url === 'string' && typeof value.method === 'string')
  );
}

function extractWebSocketUrl(frameData: unknown): string | null {
  if (!isRecord(frameData)) return null;
  const { connection } = frameData;
  if (!isRecord(connection)) return null;
  const { client } = connection;
  if (!isRecord(client)) return null;
  const { url } = client;
  if (url instanceof URL) return url.toString();
  return typeof url === 'string' ? url : null;
}

function isDisallowedUnhandledUrl(url: string): boolean {
  const parsed = new URL(url, 'http://localhost');
  const isLocalSupabasePort =
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
    parsed.port === '54321';
  const isHostedSupabase = /\.supabase\.co$/i.test(parsed.hostname);
  const isExternalNetworkHost =
    (parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'ws:' ||
      parsed.protocol === 'wss:') &&
    parsed.hostname !== 'localhost' &&
    parsed.hostname !== '127.0.0.1';
  const isUnhandledInternalApi =
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.pathname.startsWith('/api/');

  return (
    isHostedSupabase ||
    isLocalSupabasePort ||
    isExternalNetworkHost ||
    isUnhandledInternalApi
  );
}

/**
 * Fail-closed MSW unhandled-request guard for Vitest.
 * Prevents tests from accidentally leaking HTTP/HTTPS requests to live Supabase projects,
 * local Docker Supabase ports, or external hosts when mock handlers are missing.
 */
export function handleUnhandledMswRequest(request: Request): void {
  const url = request.url;
  if (isDisallowedUnhandledUrl(url)) {
    throw new Error(
      `[MSW Fail-Closed] Unhandled network request blocked in tests: ${request.method} ${url}`
    );
  }
}

/**
 * Inspects an arbitrary MSW v3 network frame (`http` or `ws`) and enforces fail-closed
 * isolation against unmocked Supabase, `:54321`, external, or internal `/api/*` targets.
 */
export function assertUnhandledMswFrameAllowed(frame: { protocol: string; data: unknown }): void {
  if (frame.protocol === 'http' && isRecord(frame.data) && isRequestLike(frame.data.request)) {
    handleUnhandledMswRequest(frame.data.request);
    return;
  }

  if (frame.protocol === 'ws') {
    const wsUrl = extractWebSocketUrl(frame.data);
    if (wsUrl && isDisallowedUnhandledUrl(wsUrl)) {
      throw new Error(
        `[MSW Fail-Closed] Unhandled WebSocket request blocked in tests: ${wsUrl}`
      );
    }
  }
}

/**
 * MSW v3 `onUnhandledFrame` adapter registered with `setupServer().listen(...)`.
 */
export const handleUnhandledMswFrame: UnhandledFrameHandle = ({ frame }) => {
  assertUnhandledMswFrameAllowed(frame);
};

