import { describe, it, expect } from 'vitest';
import {
  GENRE_HUBS,
  LANGUAGE_HUBS,
  ERA_HUBS,
  POPULAR_HUB,
  MAX_HUB_PAGE,
  FOOTER_COLLECTION_SLUGS,
  getGenreHubBySlug,
  getLanguageHubByCode,
  getEraHubBySlug,
  normalizeAuthorSlug,
  formatAuthorDisplayName,
  buildAuthorSearchQuery,
  resolveVerifiedAuthorHub,
  pickVerifiedAuthorsForBooks,
  resolvePrimaryGenreHubForBook,
  resolveOpenGraphLocale,
  buildDiscoveryHubStructuredData,
  parseBoundedHubPage,
  buildDiscoveryPageMetadata,
  formatEraYearRange,
  selectHubSiblingEntries,
} from './seo-hubs';

describe('seo-hubs pure registry and locale/schema helpers', () => {
  it('registers all 32 curated genres and 20 languages with unique slugs and reader-focused metadata', () => {
    expect(GENRE_HUBS).toHaveLength(32);
    expect(LANGUAGE_HUBS).toHaveLength(20);
    expect(new Set(GENRE_HUBS.map((g) => g.slug)).size).toBe(32);
    expect(new Set(LANGUAGE_HUBS.map((l) => l.code)).size).toBe(20);

    const sciFi = getGenreHubBySlug('Science-Fiction');
    expect(sciFi?.topicId).toBe('science fiction');
    expect(sciFi?.h1).toBe('Free Science Fiction & Fantasy Books Online');
    expect(sciFi?.metaTitle).toContain('Free Science Fiction & Fantasy Books Online');
    expect(sciFi?.metaDescription).toContain('free online');

    const french = getLanguageHubByCode('FR');
    expect(french?.code).toBe('fr');
    expect(french?.englishName).toBe('French');
    expect(french?.metaDescription).toContain('free online');

    expect(getGenreHubBySlug('nonexistent-genre')).toBeNull();
    expect(getGenreHubBySlug(null)).toBeNull();
    expect(getLanguageHubByCode('xx')).toBeNull();
    expect(getLanguageHubByCode(undefined)).toBeNull();

    for (const col of FOOTER_COLLECTION_SLUGS) {
      expect(getGenreHubBySlug(col.slug)).not.toBeNull();
    }
  });

  it('resolves highest-specificity genre hubs from book subjects/bookshelves and maps BCP-47 locales', () => {
    expect(
      resolvePrimaryGenreHubForBook(['Science fiction', 'Fiction'], ['Gothic Fiction'])?.slug
    ).toBe('science-fiction');
    expect(
      resolvePrimaryGenreHubForBook(['Love stories', 'Fiction'], ['Classics'])?.slug
    ).toBe('romance');
    expect(resolvePrimaryGenreHubForBook([], [])?.slug).toBe('classics');

    expect(resolveOpenGraphLocale(['fr'])).toBe('fr_FR');
    expect(resolveOpenGraphLocale(['de'])).toBe('de_DE');
    expect(resolveOpenGraphLocale(['unknown'])).toBe('en_US');
    expect(resolveOpenGraphLocale(undefined)).toBe('en_US');
  });

  it('builds valid CollectionPage + BreadcrumbList structured data for hubs', () => {
    const { collectionJsonLd, breadcrumbJsonLd } = buildDiscoveryHubStructuredData({
      name: 'Free Poetry Books Online',
      description: 'Read classic Poetry free online.',
      canonicalPath: '/genres/poetry',
      breadcrumbLabel: 'Poetry',
      items: [{ name: 'Leaves of Grass', url: 'https://bookarium.vercel.app/read/1322' }],
    });

    expect(collectionJsonLd['@type']).toBe('CollectionPage');
    expect(collectionJsonLd.isAccessibleForFree).toBe(true);
    expect(collectionJsonLd.mainEntity.numberOfItems).toBe(1);
    expect(breadcrumbJsonLd.itemListElement).toHaveLength(3);
    expect(breadcrumbJsonLd.itemListElement[1].name).toBe('Genres & Languages');
    expect(breadcrumbJsonLd.itemListElement[2].name).toBe('Poetry');

    const { breadcrumbJsonLd: customParentCrumb } = buildDiscoveryHubStructuredData({
      name: 'Free Literature Books',
      description: 'Read classics free online.',
      canonicalPath: '/collections/literature',
      breadcrumbLabel: 'Literature',
      parentBreadcrumb: { name: 'Reading Lists & Categories', path: '/collections' },
      items: [],
    });
    expect(customParentCrumb.itemListElement[1]).toMatchObject({
      name: 'Reading Lists & Categories',
      item: 'https://bookarium.vercel.app/collections',
    });
  });

  it('registers ERA_HUBS, POPULAR_HUB, MAX_HUB_PAGE, and canonical author slug normalization helpers', () => {
    expect(MAX_HUB_PAGE).toBe(2);
    expect(ERA_HUBS.length).toBeGreaterThanOrEqual(6);
    expect(POPULAR_HUB.slug).toBe('popular');
    expect(getEraHubBySlug(ERA_HUBS[0].slug)?.label).toBe(ERA_HUBS[0].label);
    expect(getEraHubBySlug('invalid-era')).toBeNull();

    expect(formatAuthorDisplayName('Austen, Jane')).toBe('Jane Austen');
    expect(formatAuthorDisplayName('Austen, Jane, 1775-1817')).toBe('Jane Austen');
    expect(normalizeAuthorSlug('Austen, Jane')).toBe('jane-austen');
    expect(normalizeAuthorSlug('Jane Austen')).toBe('jane-austen');
    expect(normalizeAuthorSlug('Tolstoy, Leo, graf')).toBe('leo-tolstoy');
    expect(
      resolveVerifiedAuthorHub([
        { name: 'Classic Literature' },
        { name: 'Various Authors' },
        { name: 'Project Gutenberg' },
      ])
    ).toBeNull();
    expect(
      pickVerifiedAuthorsForBooks(
        [{ authors: [{ name: 'Classic Literature' }, { name: 'Project Gutenberg' }] }],
        [{ slug: 'classic-literature', label: 'Classic Literature' }]
      )
    ).toEqual([]);
    expect(buildAuthorSearchQuery('Wells, H. G.')).toBe('H G Wells');

    const matched = resolveVerifiedAuthorHub([{ name: 'Austen, Jane' }]);
    expect(matched).toEqual({
      slug: 'jane-austen',
      name: 'Jane Austen',
      rawName: 'Austen, Jane',
    });
    expect(resolveVerifiedAuthorHub([{ name: 'Anonymous' }])).toBeNull();
    expect(resolveVerifiedAuthorHub([{ name: 'Unlisted Contributor' }])).toBeNull();
  });

  it('pickVerifiedAuthorsForBooks projects only matching minimal author hub entries', () => {
    const allAuthors = [
      { slug: 'jane-austen', label: 'Jane Austen', book_count: 10 },
      { slug: 'charles-dickens', label: 'Charles Dickens', book_count: 45 },
      { slug: 'mary-shelley', label: 'Mary Shelley', book_count: 8 },
    ];
    const books = [
      { authors: [{ name: 'Austen, Jane' }, { name: 'Anonymous' }] },
      { authors: [{ name: 'Unknown Author' }] },
    ];
    expect(pickVerifiedAuthorsForBooks(books, allAuthors)).toEqual([
      { slug: 'jane-austen', label: 'Jane Austen' },
    ]);
    expect(pickVerifiedAuthorsForBooks([], allAuthors)).toEqual([]);
    expect(pickVerifiedAuthorsForBooks(books, [])).toEqual([]);
  });

  it('parseBoundedHubPage validates integer page bounds strictly within 1..MAX_HUB_PAGE', () => {
    expect(parseBoundedHubPage('1')).toBe(1);
    expect(parseBoundedHubPage(String(MAX_HUB_PAGE))).toBe(MAX_HUB_PAGE);
    expect(parseBoundedHubPage('0')).toBeNull();
    expect(parseBoundedHubPage(String(MAX_HUB_PAGE + 1))).toBeNull();
    expect(parseBoundedHubPage('-1')).toBeNull();
    expect(parseBoundedHubPage('abc')).toBeNull();
  });

  it('buildDiscoveryPageMetadata supports default and absolute titles, custom locale, and ogAlt', () => {
    const defaultMeta = buildDiscoveryPageMetadata({
      title: 'Classic Authors',
      description: 'Browse authors.',
      canonicalPath: '/authors',
    });
    expect(defaultMeta.title).toBe('Classic Authors');
    expect(defaultMeta.alternates?.canonical).toBe('/authors');
    expect(defaultMeta.openGraph?.title).toContain('Classic Authors');
    expect(defaultMeta.openGraph?.locale).toBe('en_US');

    const absMeta = buildDiscoveryPageMetadata({
      title: 'Romanian Classics | Bookarium',
      useAbsoluteTitle: true,
      description: 'Read Romanian classics.',
      canonicalPath: '/languages/ro',
      ogAlt: 'Romanian Classics',
      locale: 'ro_RO',
    });
    expect(absMeta.title).toEqual({ absolute: 'Romanian Classics | Bookarium' });
    expect(absMeta.openGraph?.title).toBe('Romanian Classics | Bookarium');
    expect(absMeta.openGraph?.locale).toBe('ro_RO');
    expect(absMeta.twitter?.title).toBe('Romanian Classics | Bookarium');
  });

  it('formatEraYearRange formats BCE ranges cleanly and selectHubSiblingEntries keeps active slug included', () => {
    expect(formatEraYearRange(-800, 500)).toBe('800 BCE–500');
    expect(formatEraYearRange(-800, -1)).toBe('800 BCE–1 BCE');
    expect(formatEraYearRange(1837, 1901)).toBe('1837–1901');

    const entries = Array.from({ length: 15 }, (_, idx) => ({ slug: `item-${idx + 1}` }));
    expect(selectHubSiblingEntries(entries, 'item-3', 12).map((e) => e.slug)).toEqual(
      entries.slice(0, 12).map((e) => e.slug)
    );
    const rankedOut = selectHubSiblingEntries(entries, 'item-14', 12).map((e) => e.slug);
    expect(rankedOut).toHaveLength(12);
    expect(rankedOut[11]).toBe('item-14');
  });
});
