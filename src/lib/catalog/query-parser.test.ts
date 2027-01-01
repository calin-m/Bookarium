import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  parseCatalogQuery,
  DEFAULT_QUOTE_POOL_LIMIT,
  MAX_BOOKSHELF_LENGTH,
  MAX_CATALOG_PAGE,
  MAX_SEARCH_LENGTH,
  MAX_TOPIC_LENGTH,
  MAX_IDS_BATCH,
  MAX_LANGUAGES,
} from './query-parser';
import { GEO_COOKIE_NAME } from '@/proxy';

describe('parseCatalogQuery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to safe base values when no query parameters are provided', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const req = new NextRequest('http://localhost:3000/api/books');
    const options = parseCatalogQuery(req);

    expect(options.page).toBe(1);
    expect(options.limit).toBe(24);
    expect(options.country).toBe('US');
    expect(options.search).toBeUndefined();
    expect(options.topic).toBeUndefined();
    expect(options.languages).toBeUndefined();
    expect(options.sort).toBe('');
    vi.unstubAllEnvs();
  });

  it('normalizes whitespace in search query and trims input', () => {
    const req = new NextRequest('http://localhost:3000/api/books?search=Jane%20%20%20Austen%20%20');
    const options = parseCatalogQuery(req);

    expect(options.search).toBe('Jane Austen');
  });

  it('drops single-character search queries to protect upstream API', () => {
    const req = new NextRequest('http://localhost:3000/api/books?search=a');
    const options = parseCatalogQuery(req);

    expect(options.search).toBeUndefined();
  });

  it('promotes pure #ID search queries (including 1-digit #ID) to bounded ids while keeping unprefixed numbers as search', () => {
    const singleIdReq = new NextRequest('http://localhost:3000/api/books?search=%231342');
    const singleOptions = parseCatalogQuery(singleIdReq);
    expect(singleOptions.ids).toBe('1342');
    expect(singleOptions.search).toBeUndefined();

    const oneDigitReq = new NextRequest('http://localhost:3000/api/books?search=%237');
    const oneDigitOptions = parseCatalogQuery(oneDigitReq);
    expect(oneDigitOptions.ids).toBe('7');
    expect(oneDigitOptions.search).toBeUndefined();

    const multiIdReq = new NextRequest('http://localhost:3000/api/books?search=%231342,%20%2384%20%231342');
    const multiOptions = parseCatalogQuery(multiIdReq);
    expect(multiOptions.ids).toBe('1342,84');
    expect(multiOptions.search).toBeUndefined();

    // Explicit ids parameter takes precedence if both ids and search are provided
    const explicitIdsReq = new NextRequest('http://localhost:3000/api/books?ids=84&search=%231342');
    const explicitOptions = parseCatalogQuery(explicitIdsReq);
    expect(explicitOptions.ids).toBe('84');
    expect(explicitOptions.search).toBe('#1342');

    // Unprefixed year/number stays standard text search
    const yearReq = new NextRequest('http://localhost:3000/api/books?search=1984');
    const yearOptions = parseCatalogQuery(yearReq);
    expect(yearOptions.ids).toBeUndefined();
    expect(yearOptions.search).toBe('1984');
  });

  it('parses valid numeric page and limit while defaulting invalid values', () => {
    const validReq = new NextRequest('http://localhost:3000/api/books?page=4&limit=16');
    const validOptions = parseCatalogQuery(validReq);
    expect(validOptions.page).toBe(4);
    expect(validOptions.limit).toBe(16);

    const invalidReq = new NextRequest('http://localhost:3000/api/books?page=-1&limit=9999');
    const invalidOptions = parseCatalogQuery(invalidReq);
    expect(invalidOptions.page).toBe(1);
    expect(invalidOptions.limit).toBe(24);

    const cappedPageReq = new NextRequest('http://localhost:3000/api/books?page=999999');
    expect(parseCatalogQuery(cappedPageReq).page).toBe(MAX_CATALOG_PAGE);
  });

  it('truncates long search/topic queries, bounds language & id arrays, and validates mime_type and era ranges', () => {
    const longQuery = 'a'.repeat(MAX_SEARCH_LENGTH + 50);
    const longTopic = 'b'.repeat(MAX_TOPIC_LENGTH + 40);
    const excessiveIds = Array.from({ length: MAX_IDS_BATCH + 25 }, (_, i) => i + 1).join(',');
    const req = new NextRequest(
      `http://localhost:3000/api/books?search=${longQuery}&topic=${longTopic}&languages=EN,fr,de,es,it,la,zz_bad&ids=${excessiveIds},1,abc,0&mime_type=${encodeURIComponent('text/plain; charset=utf-8')}&author_year_start=-9999&author_year_end=9999`
    );
    const options = parseCatalogQuery(req);

    expect(options.search?.length).toBe(MAX_SEARCH_LENGTH);
    expect(options.topic?.length).toBe(MAX_TOPIC_LENGTH);
    expect(options.languages).toEqual(['en', 'fr', 'de', 'es', 'it']);
    expect(options.languages).toHaveLength(MAX_LANGUAGES);
    expect(options.ids?.split(',')).toHaveLength(MAX_IDS_BATCH);
    expect(options.mimeType).toBe('text/plain; charset=utf-8');
    expect(options.authorYearStart).toBeUndefined();
    expect(options.authorYearEnd).toBeUndefined();

    const badMimeReq = new NextRequest(
      'http://localhost:3000/api/books?mime_type=not-a-valid-mime<script>'
    );
    expect(parseCatalogQuery(badMimeReq).mimeType).toBeUndefined();
  });

  it('parses author year bounds, sort directions, and mime_type', () => {
    const req = new NextRequest(
      'http://localhost:3000/api/books?author_year_start=1800&author_year_end=1900&sort=popular&mime_type=text/html&ids=1342,863'
    );
    const options = parseCatalogQuery(req);

    expect(options.authorYearStart).toBe(1800);
    expect(options.authorYearEnd).toBe(1900);
    expect(options.sort).toBe('popular');
    expect(options.mimeType).toBe('text/html');
    expect(options.ids).toBe('1342,863');
  });

  it('parses include_restricted_metadata and has_quotes flags (ignoring include_restricted_metadata without ids)', () => {
    const req = new NextRequest(
      'http://localhost:3000/api/books?ids=31635&include_restricted_metadata=true&has_quotes=true'
    );
    const options = parseCatalogQuery(req);

    expect(options.ids).toBe('31635');
    expect(options.includeRestrictedMetadata).toBe(true);
    expect(options.hasQuotes).toBe(true);

    const withQuotesReq = new NextRequest(
      'http://localhost:3000/api/books?ids=31635&include_quotes=true'
    );
    expect(parseCatalogQuery(withQuotesReq).includeQuotes).toBe(true);

    const unscopedReq = new NextRequest(
      'http://localhost:3000/api/books?search=pride&include_restricted_metadata=true&include_quotes=true'
    );
    const unscopedOptions = parseCatalogQuery(unscopedReq);
    expect(unscopedOptions.ids).toBeUndefined();
    expect(unscopedOptions.includeRestrictedMetadata).toBeUndefined();
    expect(unscopedOptions.includeQuotes).toBeUndefined();
  });

  it('automatically expands default limit up to 100 when ids batch exceeds 32 items and limit is omitted', () => {
    const fortyIds = Array.from({ length: 40 }, (_, idx) => idx + 1).join(',');
    const req = new NextRequest(`http://localhost:3000/api/books?ids=${fortyIds}`);
    const options = parseCatalogQuery(req);

    expect(options.limit).toBe(40);
  });

  it('parses comma-separated languages into string array', () => {
    const req = new NextRequest('http://localhost:3000/api/books?languages=en,fr,de');
    const options = parseCatalogQuery(req);

    expect(options.languages).toEqual(['en', 'fr', 'de']);
  });

  it('parses pool=quotes parameter with 48 default and strict DEFAULT_QUOTE_POOL_LIMIT ceiling', () => {
    // 1. Explicit pool=quotes with omitted limit defaults to DEFAULT_QUOTE_POOL_LIMIT (48)
    const req1 = new NextRequest('http://localhost:3000/api/books?pool=quotes');
    const options1 = parseCatalogQuery(req1);
    expect(options1.pool).toBe('quotes');
    expect(options1.limit).toBe(DEFAULT_QUOTE_POOL_LIMIT);

    // 2. Custom valid limit within [1, DEFAULT_QUOTE_POOL_LIMIT]
    const req2 = new NextRequest('http://localhost:3000/api/books?pool=quotes&limit=24');
    const options2 = parseCatalogQuery(req2);
    expect(options2.pool).toBe('quotes');
    expect(options2.limit).toBe(24);
    expect(DEFAULT_QUOTE_POOL_LIMIT).toBe(48);

    // 3. Requests above DEFAULT_QUOTE_POOL_LIMIT (48) fall back to DEFAULT_QUOTE_POOL_LIMIT (48)
    const req3 = new NextRequest('http://localhost:3000/api/books?pool=quotes&limit=250');
    const options3 = parseCatalogQuery(req3);
    expect(options3.pool).toBe('quotes');
    expect(options3.limit).toBe(DEFAULT_QUOTE_POOL_LIMIT);

    const req4 = new NextRequest('http://localhost:3000/api/books?pool=quotes&limit=9999');
    const options4 = parseCatalogQuery(req4);
    expect(options4.pool).toBe('quotes');
    expect(options4.limit).toBe(DEFAULT_QUOTE_POOL_LIMIT);

    // 4. Invalid or unrecognized pool values are ignored
    const req5 = new NextRequest('http://localhost:3000/api/books?pool=invalid&limit=50');
    const options5 = parseCatalogQuery(req5);
    expect(options5.pool).toBeUndefined();
    expect(options5.limit).toBe(50);
  });

  it('Batch D (SEC-M9): validateCatalogQueryParams rejects malformed copyright/sort/pool/boolean params', async () => {
    const { validateCatalogQueryParams } = await import('./query-parser');
    expect(
      validateCatalogQueryParams(
        new URLSearchParams('copyright=false&sort=popular&pool=quotes&has_quotes=true&include_quotes=false&include_restricted_metadata=true')
      )
    ).toBeNull();
    expect(validateCatalogQueryParams(new URLSearchParams('copyright=true'))).toMatch(/copyright/i);
    expect(validateCatalogQueryParams(new URLSearchParams('copyright=random'))).toMatch(/copyright/i);
    expect(validateCatalogQueryParams(new URLSearchParams('sort=invalid'))).toMatch(/sort/i);
    expect(validateCatalogQueryParams(new URLSearchParams('pool=other'))).toMatch(/pool/i);
    expect(validateCatalogQueryParams(new URLSearchParams('has_quotes=yes'))).toMatch(/has_quotes/i);
    expect(validateCatalogQueryParams(new URLSearchParams('include_quotes=1'))).toMatch(/include_quotes/i);
    expect(validateCatalogQueryParams(new URLSearchParams('include_restricted_metadata=maybe'))).toMatch(/include_restricted_metadata/i);
  });

  it('resolves country code through the priority cascade', () => {
    // 1. Development query parameter
    vi.stubEnv('NODE_ENV', 'development');
    const devReq = new NextRequest('http://localhost:3000/api/books?country=de');
    expect(parseCatalogQuery(devReq).country).toBe('DE');
    vi.unstubAllEnvs();

    // 2. Vercel IP header
    const vercelReq = new NextRequest('http://localhost:3000/api/books', {
      headers: { 'x-vercel-ip-country': 'FR' },
    });
    expect(parseCatalogQuery(vercelReq).country).toBe('FR');

    // 3. Unverified x-bookarium-country header is ignored on stateless Edge catalog API to prevent spoofing when proxy.ts is bypassed
    const proxyReq = new NextRequest('http://localhost:3000/api/books', {
      headers: { 'x-bookarium-country': 'IT' },
    });
    expect(parseCatalogQuery(proxyReq).country).toBe('US');

    // 4. Geo cookie fallback is intentionally disabled on stateless Edge catalog API to prevent CDN cache poisoning
    vi.stubEnv('NODE_ENV', 'production');
    const cookieReq = new NextRequest('http://localhost:3000/api/books', {
      headers: { cookie: `${GEO_COOKIE_NAME}=GB` },
    });
    expect(parseCatalogQuery(cookieReq).country).toBe('US');

    // 5. Default fallback in production
    const defaultReq = new NextRequest('http://localhost:3000/api/books');
    expect(parseCatalogQuery(defaultReq).country).toBe('US');
    vi.unstubAllEnvs();

    // 6. System timezone fallback in development
    vi.stubEnv('NODE_ENV', 'development');
    vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
      resolvedOptions: () => ({ timeZone: 'Europe/Bucharest' }),
    } as unknown as Intl.DateTimeFormat);
    const tzReq = new NextRequest('http://localhost:3000/api/books');
    expect(parseCatalogQuery(tzReq).country).toBe('RO');
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('parses bounded bookshelf parameter cleanly while dropping empty values', () => {
    const req = new NextRequest(
      `http://localhost:3000/api/books?bookshelf=${encodeURIComponent('Best Books Ever Listings, Gothic Fiction')}`
    );
    expect(parseCatalogQuery(req).bookshelf).toBe('Best Books Ever Listings, Gothic Fiction');

    const longBookshelf = 'x'.repeat(MAX_BOOKSHELF_LENGTH + 25);
    const boundedReq = new NextRequest(`http://localhost:3000/api/books?bookshelf=${longBookshelf}`);
    expect(parseCatalogQuery(boundedReq).bookshelf).toHaveLength(MAX_BOOKSHELF_LENGTH);

    const emptyReq = new NextRequest('http://localhost:3000/api/books?bookshelf=%20%20');
    expect(parseCatalogQuery(emptyReq).bookshelf).toBeUndefined();
  });
});

