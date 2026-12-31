import { describe, it, expect } from 'vitest';
import {
  buildAcademicCitations,
  buildAuthorStatsSnapshot,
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

  it('builds a 4-rule Public Domain Passport preserving conglomerate labels alongside user membership badge', () => {
    const allowedBook = makeBook();
    const passport = buildPublicDomainPassport(allowedBook, 'RO', 2026);
    expect(passport.userCountry).toBe('RO');
    expect(passport.userMembershipLabel).toBe('Romania (EU-27)');
    expect(passport.latestDeathYear).toBe(1817);
    expect(passport.anchorContributorLabel).toBe('Jane Austen (author)');
    expect(passport.entries).toHaveLength(4);
    expect(passport.entries.find((e) => e.rule === 'LIFE_70')).toMatchObject({
      label: 'EU-27, UK, Canada & Default (Life + 70)',
      isAllowed: true,
      isUserJurisdiction: true,
      userMembershipLabel: 'Romania (EU-27)',
      enteredPublicDomainYear: 1888,
    });
    expect(passport.entries.find((e) => e.rule === 'LIFE_80')?.label).toBe(
      'Life + 75 / 80 Jurisdictions (Life + 80)'
    );
    expect(passport.entries.find((e) => e.rule === 'LIFE_100')?.label).toBe(
      'Life + 95 / 100 Jurisdictions (Life + 100)'
    );

    const modernBook = makeBook({
      id: 99999,
      authors: [{ name: 'Modern, Writer', birth_year: 1920, death_year: 1985 }],
    });
    const restrictedPassport = buildPublicDomainPassport(modernBook, 'FR', 2026);
    expect(restrictedPassport.entries.find((e) => e.rule === 'LIFE_70')).toMatchObject({
      isAllowed: false,
      userMembershipLabel: 'France (EU-27)',
      publicDomainYear: 2056,
    });
  });

  it('aggregates in-memory author stats snapshots including sampling, ranking, language rollup, authorship split, and timeline bounds', () => {
    const works: CatalogBook[] = [
      makeBook({
        id: 1,
        title: 'Work One',
        download_count: 5000,
        subjects: ['Fiction', 'Courtship -- Fiction'],
        bookshelves: ['Classics'],
        languages: ['en'],
        content_format: 'txt',
      }),
      makeBook({
        id: 2,
        title: 'Work Two',
        download_count: 2500,
        authors: [
          { name: 'Austen, Jane', birth_year: 1775, death_year: 1817 },
          { name: 'Coauthor, Test', birth_year: 1780, death_year: 1825 },
        ],
        translators: [{ name: 'Translator, A.', birth_year: 1820, death_year: 1890 }],
        subjects: ['Fiction'],
        bookshelves: ['Classics', 'Romance'],
        languages: ['fr', 'de', 'es', 'it', 'pt', 'ro'],
        content_format: 'epub',
      }),
    ];

    const snapshot = buildAuthorStatsSnapshot({
      worksByAuthor: works,
      relatedWorksCount: 3,
      authorTaxonomy: sampleAuthors[0],
      allAuthors: sampleAuthors,
      contemporaries: [sampleAuthors[1]],
      authorDisplayName: 'Jane Austen',
      currentYear: 2026,
    });

    expect(snapshot.sourceMode).toBe('sample');
    expect(snapshot.totalIndexedVolumes).toBe(10);
    expect(snapshot.loadedWorksCount).toBe(2);
    expect(snapshot.isSampled).toBe(true);
    expect(snapshot.sampleReadsTotal).toBe(7500);
    expect(snapshot.catalogRank).toEqual({ rank: 3, total: 4 });
    expect(snapshot.distinctLanguagesCount).toBe(7);
    expect(snapshot.popularityBars.map((b) => b.id)).toEqual([1, 2]);
    expect(snapshot.popularityBars[0].percentOfMax).toBe(100);
    expect(snapshot.popularityBars[1].percentOfMax).toBe(50);
    expect(snapshot.subjectBars[0]).toEqual({ label: 'Fiction', count: 2, percentOfMax: 100 });
    expect(snapshot.bookshelfBars[0]).toEqual({ label: 'Classics', count: 2, percentOfMax: 100 });
    expect(snapshot.formatSlices.map((s) => s.key).sort()).toEqual(['epub', 'txt']);
    expect(snapshot.languageSlices).toHaveLength(6);
    expect(snapshot.languageSlices[5].key).toBe('other');
    expect(snapshot.authorshipSplit).toEqual({ solo: 1, coAuthored: 1, translated: 1 });
    expect(snapshot.clearanceMeters).toHaveLength(4);
    expect(snapshot.clearanceMeters[0]).toMatchObject({
      clearedCount: 2,
      restrictedCount: 0,
      totalCount: 2,
    });
    expect(snapshot.lifespanTimeline?.rows).toHaveLength(2);
    expect(snapshot.lifespanTimeline?.statutoryReleases.map((r) => r.year)).toEqual([
      1888,
      1898,
      1918,
    ]);

    // Full-corpus weekly pre-aggregated mode overrides sample metrics cleanly
    const fullSnapshot = buildAuthorStatsSnapshot({
      worksByAuthor: works,
      relatedWorksCount: 3,
      authorTaxonomy: sampleAuthors[0],
      allAuthors: sampleAuthors,
      contemporaries: [sampleAuthors[1]],
      authorDisplayName: 'Jane Austen',
      fullStats: {
        version: 1,
        totalVolumes: 330,
        totalReads: 450000,
        topWorks: [
          { id: 9999, title: 'Complete Omnibus', downloadCount: 100000 },
          { id: 1, title: 'Work One', downloadCount: 50000 },
        ],
        topSubjects: [{ label: 'Literature', count: 200 }],
        topBookshelves: [{ label: 'Classics', count: 120 }],
        formats: { txt: 300, epub: 30 },
        languages: { en: 320, fr: 4, de: 2, es: 2, it: 1, pt: 1 },
        authorship: { solo: 310, coAuthored: 20, translated: 15 },
        clearance: { us: 330, life70: 290, life80: 260, life100: 240 },
      },
      currentYear: 2026,
    });
    expect(fullSnapshot.sourceMode).toBe('full_catalog');
    expect(fullSnapshot.isSampled).toBe(false);
    expect(fullSnapshot.totalIndexedVolumes).toBe(330);
    expect(fullSnapshot.sampleReadsTotal).toBe(450000);
    expect(fullSnapshot.popularityBars[0].id).toBe(9999);
    expect(fullSnapshot.languageSlices).toHaveLength(6);
    expect(fullSnapshot.languageSlices[5].key).toBe('other');
    expect(fullSnapshot.clearanceMeters.find((m) => m.rule === 'LIFE_70')).toMatchObject({
      clearedCount: 290,
      restrictedCount: 40,
      totalCount: 330,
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
    expect(citations.mla).toContain('Dostoyevsky, Fyodor. Crime and Punishment.');
    expect(citations.mla).not.toContain('*Crime and Punishment*');
    expect(citations.mla).toContain('Translated by Constance Garnett.');
    expect(citations.apa).toContain('(Constance Garnett, Trans.).');
    expect(citations.apa).not.toContain('*Crime and Punishment*');
    expect(citations.chicago).toContain('Archive #2554');
    expect(citations.chicago).not.toContain('*Crime and Punishment*');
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
