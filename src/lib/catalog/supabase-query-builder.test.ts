import { describe, it, expect, vi } from 'vitest';
import type { DatabaseBook } from '@/types/database.types';
import {
  buildCatalogFacetRpcParams,
  buildCatalogSearchQuery,
  buildCatalogSearchTsQuery,
  filterCatalogBatch,
} from './supabase-query-builder';
import { CATALOG_METADATA_COLUMNS, CATALOG_WITH_QUOTES_COLUMNS } from './catalog-mappers';

function createQueryChainMock() {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    textSearch: vi.fn().mockReturnThis(),
    overlaps: vi.fn().mockReturnThis(),
    neq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    lte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
  };
  return {
    chain,
    supabase: {
      from: vi.fn(() => chain),
    } as never,
  };
}

describe('supabase-query-builder', () => {
  it('uses planned counts on filtered searches, single-column download_count sorting, and Life+100 SQL bounds', () => {
    const { chain, supabase } = createQueryChainMock();

    buildCatalogSearchQuery(
      supabase,
      {
        page: 1,
        limit: 32,
        search: 'Austen',
        topic: 'Fiction',
        languages: ['en'],
        authorYearStart: 1800,
        authorYearEnd: 1850,
        hasQuotes: true,
        ids: '1342, 84',
        country: 'MX',
      },
      'LIFE_100',
      2026
    );

    expect(chain.select).toHaveBeenCalledWith(CATALOG_WITH_QUOTES_COLUMNS, { count: 'planned' });
    expect(chain.eq).toHaveBeenCalledWith('copyright', false);
    expect(chain.in).toHaveBeenCalledWith('id', [1342, 84]);
    expect(chain.textSearch).toHaveBeenCalled();
    expect(chain.overlaps).toHaveBeenCalledWith('languages', ['en']);
    expect(chain.neq).toHaveBeenCalledWith('quotes', '[]');
    expect(chain.gte).toHaveBeenCalledWith('max_author_death_year', 1800);
    expect(chain.lte).toHaveBeenCalledWith('min_author_birth_year', 1850);
    expect(chain.lte).toHaveBeenCalledWith('max_author_death_year', 1925);
    expect(chain.order).toHaveBeenCalledTimes(1);
    expect(chain.order).toHaveBeenCalledWith('download_count', { ascending: false });
  });

  it('omits counts when includeCount is false and uses estimated counts for unfiltered browsing', () => {
    const { chain, supabase } = createQueryChainMock();

    buildCatalogSearchQuery(
      supabase,
      { page: 1, limit: 32, country: 'US', sort: 'ascending' },
      'US_PUBLIC_DOMAIN',
      2026
    );
    expect(chain.select).toHaveBeenCalledWith(CATALOG_METADATA_COLUMNS, { count: 'estimated' });
    expect(chain.order).toHaveBeenCalledWith('id', { ascending: true });

    buildCatalogSearchQuery(
      supabase,
      { page: 1, limit: 32, country: 'US', sort: 'descending' },
      'US_PUBLIC_DOMAIN',
      2026,
      { includeCount: false }
    );
    expect(chain.select).toHaveBeenLastCalledWith(CATALOG_METADATA_COLUMNS);
    expect(chain.order).toHaveBeenLastCalledWith('id', { ascending: false });
  });

  it('filters batches by jurisdiction rules, MIME formats, and sentinel-stripped quotes', () => {
    const rows = [
      {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        download_count: 50000,
        quotes: [{ chapterLabel: 'Ch 1', openingLine: 'Open', quoteExcerpt: 'Quote' }],
      },
      {
        id: 9001,
        title: 'Modern Restricted',
        authors: [{ name: 'Author, Modern', birth_year: 1940, death_year: 2010 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        download_count: 100,
        quotes: [],
      },
      {
        id: 77,
        title: 'Sentinel Only',
        authors: [{ name: 'Author, Old', birth_year: 1800, death_year: 1860 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        download_count: 50,
        quotes: [{ commentary: 'Bibliographic sentinel record' }],
      },
    ] as unknown as DatabaseBook[];

    const batch = filterCatalogBatch(
      rows,
      { page: 1, limit: 32, country: 'DE', mimeType: 'text/plain', hasQuotes: true },
      'DE',
      2026
    );
    expect(batch.validBooks.map((b) => b.id)).toEqual([1342]);
    expect(batch.restrictedCount).toBe(1);
    expect(batch.sentinelCount).toBe(1);
  });

  it('chains separate search_vector filters for search and expanded topic tokens, plus overlaps for exact bookshelves', () => {
    const { chain, supabase } = createQueryChainMock();

    buildCatalogSearchQuery(
      supabase,
      {
        page: 1,
        limit: 32,
        search: 'Shelley',
        topic: 'gothic',
        bookshelf: 'Best Books Ever Listings, Gothic Fiction',
        country: 'US',
      },
      'US_PUBLIC_DOMAIN',
      2026
    );

    expect(chain.select).toHaveBeenCalledWith(CATALOG_METADATA_COLUMNS, { count: 'planned' });
    expect(chain.textSearch).toHaveBeenCalledTimes(2);
    expect(chain.overlaps).toHaveBeenCalledWith('bookshelves', [
      'Best Books Ever Listings',
      'Gothic Fiction',
    ]);
  });

  it('builds GIN-first query_books_by_facet RPC params for bookshelf and non-English language facets only', () => {
    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, bookshelf: 'Punch', country: 'DE', sort: 'popular', authorYearStart: 1850, authorYearEnd: 1920, mimeType: 'application/epub+zip' },
        'LIFE_70',
        2026,
        0,
        25,
        true
      )
    ).toEqual({
      p_languages: null,
      p_bookshelves: ['Punch'],
      p_max_death_year: 1955,
      p_min_death_year: 1850,
      p_max_birth_year: 1920,
      p_content_formats: ['epub'],
      p_sort: 'popular',
      p_limit: 25,
      p_offset: 0,
      p_include_total: true,
    });

    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, languages: ['hu'], country: 'US', sort: 'descending' },
        'US_PUBLIC_DOMAIN',
        2026,
        24,
        24,
        false
      )
    ).toEqual({
      p_languages: ['hu'],
      p_bookshelves: null,
      p_max_death_year: null,
      p_min_death_year: null,
      p_max_birth_year: null,
      p_content_formats: null,
      p_sort: 'descending',
      p_limit: 24,
      p_offset: 24,
      p_include_total: false,
    });

    // Returns null for unfiltered, English-only, FTS, IDs, quote-filtered, restricted metadata, and cover MIME
    expect(
      buildCatalogFacetRpcParams({ page: 1, limit: 24, country: 'US' }, 'US_PUBLIC_DOMAIN', 2026, 0, 25, true)
    ).toBeNull();
    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, languages: ['en'], country: 'US' },
        'US_PUBLIC_DOMAIN',
        2026,
        0,
        25,
        true
      )
    ).toBeNull();
    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, languages: ['hu'], search: 'Jokai', country: 'US' },
        'US_PUBLIC_DOMAIN',
        2026,
        0,
        25,
        true
      )
    ).toBeNull();
    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, bookshelf: 'Punch', hasQuotes: true, country: 'US' },
        'US_PUBLIC_DOMAIN',
        2026,
        0,
        25,
        true
      )
    ).toBeNull();
    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 24, bookshelf: 'Punch', mimeType: 'image/jpeg', country: 'US' },
        'US_PUBLIC_DOMAIN',
        2026,
        0,
        25,
        true
      )
    ).toBeNull();
  });

  it('Batch D (F-11.2): builds accent-folded, transliteration-expanded, and prefix-rescue tsquery specs while preserving websearch phrases', () => {
    expect(buildCatalogSearchTsQuery('Brontë Molière')).toEqual({
      query: 'Bronte Moliere',
      type: 'websearch',
      config: 'english',
      isPrefixQuery: false,
    });

    expect(buildCatalogSearchTsQuery('"Crime and Punishment"')).toEqual({
      query: '"Crime and Punishment"',
      type: 'websearch',
      config: 'english',
      isPrefixQuery: false,
    });

    expect(buildCatalogSearchTsQuery('Fyodor Dostoyevsky')).toEqual({
      query: 'fyodor & (dostoevsky | dostoyevsky | dostoievsky)',
      config: 'english',
      isPrefixQuery: false,
    });

    expect(buildCatalogSearchTsQuery('Dostoev', { prefixFallback: true })).toEqual({
      query: 'dostoev:*',
      config: 'english',
      isPrefixQuery: true,
    });

    // Short (<4 char) tokens skip prefix fallback
    expect(buildCatalogSearchTsQuery('poe', { prefixFallback: true })).toEqual({
      query: 'poe',
      type: 'websearch',
      config: 'english',
      isPrefixQuery: false,
    });
  });

  it('selects CATALOG_WITH_QUOTES_COLUMNS for includeQuotes without adding .neq quotes filter or facet RPC routing', () => {
    const { chain, supabase } = createQueryChainMock();

    expect(
      buildCatalogFacetRpcParams(
        { page: 1, limit: 1, bookshelf: 'Classics', includeQuotes: true, country: 'US' },
        'US_PUBLIC_DOMAIN',
        2026,
        0,
        1,
        true
      )
    ).toBeNull();

    buildCatalogSearchQuery(
      supabase,
      { page: 1, limit: 1, ids: '1342', includeQuotes: true, country: 'US' },
      'US_PUBLIC_DOMAIN',
      2026
    );
    expect(chain.select).toHaveBeenCalledWith(CATALOG_WITH_QUOTES_COLUMNS, { count: 'estimated' });
    expect(chain.neq).not.toHaveBeenCalledWith('quotes', '[]');
  });
});
