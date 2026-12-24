import { describe, it, expect } from 'vitest';
import {
  buildAcademicCitations,
  buildAuthorTimelineBuckets,
  buildPublicDomainPassport,
  filterAndSortCompendiumAuthors,
  filterAndSortTaxonomies,
  findAuthorContemporaries,
  getAuthorInitialLetter,
  partitionAuthorBibliography,
} from './compendium-utils';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';

const makeBook = (overrides: Partial<CatalogBook> = {}): CatalogBook => ({
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: ['Courtship -- Fiction'],
  bookshelves: ['Best Books Ever Listings'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
  ...overrides,
});

const sampleAuthors: CatalogTaxonomyItem[] = [
  {
    kind: 'author',
    slug: 'jane-austen',
    raw_value: 'Austen, Jane',
    label: 'Jane Austen',
    book_count: 10,
    us_book_count: 10,
    birth_year: 1775,
    death_year: 1817,
  },
  {
    kind: 'author',
    slug: 'mary-shelley',
    raw_value: 'Shelley, Mary Wollstonecraft',
    label: 'Mary Wollstonecraft Shelley',
    book_count: 8,
    us_book_count: 8,
    birth_year: 1797,
    death_year: 1851,
  },
  {
    kind: 'author',
    slug: 'leo-tolstoy',
    raw_value: 'Tolstoy, Leo, graf',
    label: 'Leo Tolstoy',
    book_count: 42,
    us_book_count: 42,
    birth_year: 1828,
    death_year: 1910,
  },
  {
    kind: 'author',
    slug: 'homer',
    raw_value: 'Homer',
    label: 'Homer',
    book_count: 15,
    us_book_count: 15,
    birth_year: -800,
    death_year: -701,
  },
];

describe('compendium-utils', () => {
  it('partitions author bibliography cleanly including nobility suffixes', () => {
    const books = [
      makeBook({ id: 2600, title: 'War and Peace', authors: [{ name: 'Tolstoy, Leo, graf', birth_year: 1828, death_year: 1910 }] }),
      makeBook({ id: 9001, title: 'A Biography of Leo Tolstoy', authors: [{ name: 'Biographer, A.', birth_year: 1860, death_year: 1920 }] }),
    ];
    const result = partitionAuthorBibliography(books, 'Leo Tolstoy');
    expect(result.worksByAuthor.map((b) => b.id)).toEqual([2600]);
    expect(result.relatedWorks.map((b) => b.id)).toEqual([9001]);

    const empty = partitionAuthorBibliography(books, '   ');
    expect(empty.worksByAuthor).toEqual([]);
    expect(empty.relatedWorks).toHaveLength(2);
  });

  it('finds overlapping contemporaries and excludes self or undated entries', () => {
    const withUndated: CatalogTaxonomyItem[] = [
      ...sampleAuthors,
      {
        kind: 'author',
        slug: 'undated-author',
        raw_value: 'Undated, Author',
        label: 'Undated Author',
        book_count: 5,
        us_book_count: 5,
        birth_year: null,
        death_year: null,
      },
    ];
    const peers = findAuthorContemporaries(sampleAuthors[0], withUndated, 5);
    expect(peers.map((p) => p.slug)).toEqual(['mary-shelley']);
    expect(findAuthorContemporaries(null, sampleAuthors)).toEqual([]);
    expect(findAuthorContemporaries(withUndated[4], withUndated)).toEqual([]);

    // Multiple overlapping contemporaries sorted by midpoint proximity then book_count
    const crowded: CatalogTaxonomyItem[] = [
      ...sampleAuthors,
      {
        kind: 'author',
        slug: 'charles-dickens',
        raw_value: 'Dickens, Charles',
        label: 'Charles Dickens',
        book_count: 60,
        us_book_count: 60,
        birth_year: 1812,
        death_year: 1870,
      },
      {
        kind: 'author',
        slug: 'john-keats',
        raw_value: 'Keats, John',
        label: 'John Keats',
        book_count: 12,
        us_book_count: 12,
        birth_year: 1795,
        death_year: 1821,
      },
      {
        kind: 'author',
        slug: 'percy-shelley',
        raw_value: 'Shelley, Percy Bysshe',
        label: 'Percy Bysshe Shelley',
        book_count: 18,
        us_book_count: 18,
        birth_year: 1792,
        death_year: 1822,
      },
    ];
    const rankedPeers = findAuthorContemporaries(sampleAuthors[0], crowded, 5);
    expect(rankedPeers[0].slug).toBe('percy-shelley');
    expect(rankedPeers.map((p) => p.slug)).toContain('charles-dickens');
  });

  it('extracts initial letter and filters/sorts authors and taxonomies', () => {
    expect(getAuthorInitialLetter({ label: 'Émile Zola' })).toBe('E');
    expect(getAuthorInitialLetter({ label: '123 Press' })).toBe('#');

    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, {
        query: 'tolstoy',
      }).map((a) => a.slug)
    ).toEqual(['leo-tolstoy']);

    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, {
        letter: 'J',
      }).map((a) => a.slug)
    ).toEqual(['jane-austen']);

    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, {
        eraStart: 1800,
        eraEnd: 1900,
        sort: 'birth_asc',
      }).map((a) => a.slug)
    ).toEqual(['jane-austen', 'mary-shelley', 'leo-tolstoy']);

    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, {
        minBooks: 15,
        sort: 'death_desc',
      }).map((a) => a.slug)
    ).toEqual(['leo-tolstoy', 'homer']);

    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, { sort: 'name_asc' })[0].slug
    ).toBe('homer');
    expect(
      filterAndSortCompendiumAuthors(sampleAuthors, { sort: 'name_desc' })[0].slug
    ).toBe('mary-shelley');

    const taxItems: CatalogTaxonomyItem[] = [
      { kind: 'category', slug: 'fiction', raw_value: 'Category: Fiction', label: 'Fiction', book_count: 100, us_book_count: 100 },
      { kind: 'category', slug: 'art', raw_value: 'Category: Art', label: 'Art', book_count: 25, us_book_count: 25 },
    ];
    expect(filterAndSortTaxonomies(taxItems, { sort: 'name_asc' }).map((t) => t.slug)).toEqual(['art', 'fiction']);
    expect(filterAndSortTaxonomies(taxItems, { sort: 'name_desc' }).map((t) => t.slug)).toEqual(['fiction', 'art']);
    expect(filterAndSortTaxonomies(taxItems, { query: 'art' }).map((t) => t.slug)).toEqual(['art']);
  });

  it('builds a 4-rule Public Domain Passport for both cleared and restricted books', () => {
    const allowedBook = makeBook();
    const passport = buildPublicDomainPassport(allowedBook, 'RO', 2026);
    expect(passport.userCountry).toBe('RO');
    expect(passport.latestDeathYear).toBe(1817);
    expect(passport.entries).toHaveLength(4);
    expect(passport.entries.find((e) => e.rule === 'LIFE_70')).toMatchObject({
      isAllowed: true,
      isUserJurisdiction: true,
      enteredPublicDomainYear: 1888,
    });

    const modernBook = makeBook({
      id: 99999,
      authors: [{ name: 'Modern, Writer', birth_year: 1920, death_year: 1985 }],
    });
    const restrictedPassport = buildPublicDomainPassport(modernBook, 'FR', 2026);
    expect(restrictedPassport.entries.find((e) => e.rule === 'LIFE_70')).toMatchObject({
      isAllowed: false,
      publicDomainYear: 2056,
    });
  });

  it('formats MLA, APA, Chicago, and BibTeX citations cleanly including translator metadata', () => {
    const book = makeBook({
      id: 2554,
      title: 'Crime and Punishment',
      authors: [{ name: 'Dostoyevsky, Fyodor', birth_year: 1821, death_year: 1881 }],
      translators: [{ name: 'Garnett, Constance', birth_year: 1861, death_year: 1946 }],
    });
    const citations = buildAcademicCitations(book, 'https://bookarium.app/read/2554');
    expect(citations.mla).toContain('Dostoyevsky, Fyodor');
    expect(citations.mla).toContain('Translated by Constance Garnett.');
    expect(citations.apa).toContain('(Constance Garnett, Trans.).');
    expect(citations.chicago).toContain('Archive #2554');
    expect(citations.bibtex).toContain('@book{dostoyevsky_pg2554,');
    expect(citations.bibtex).toContain('translator = {Constance Garnett}');
  });

  it('buckets dated authors chronologically into canonical centuries and excludes undated records', () => {
    const withUndated: CatalogTaxonomyItem[] = [
      ...sampleAuthors,
      {
        kind: 'author',
        slug: 'undated-scribe',
        raw_value: 'Scribe, Undated',
        label: 'Undated Scribe',
        book_count: 20,
        us_book_count: 20,
        birth_year: null,
        death_year: null,
      },
      {
        kind: 'author',
        slug: 'death-only',
        raw_value: 'Writer, DeathOnly',
        label: 'DeathOnly Writer',
        book_count: 12,
        us_book_count: 12,
        birth_year: null,
        death_year: 1620,
      },
    ];

    const allBuckets = buildAuthorTimelineBuckets(withUndated);
    expect(allBuckets.map((b) => b.id)).toEqual(['antiquity', 'c16', 'c18', 'c19']);
    expect(allBuckets.find((b) => b.id === 'c18')?.authors.map((a) => a.slug)).toEqual([
      'jane-austen',
      'mary-shelley',
    ]);
    expect(allBuckets.find((b) => b.id === 'c16')?.authors.map((a) => a.slug)).toEqual([
      'death-only',
    ]);

    const filtered = buildAuthorTimelineBuckets(withUndated, { query: 'tolstoy', minBooks: 20 });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('c19');
    expect(filtered[0].authors[0].slug).toBe('leo-tolstoy');
  });
});
