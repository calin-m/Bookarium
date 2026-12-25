import { describe, it, expect } from 'vitest';
import {
  isBookPublicDomainInJurisdiction,
  getJurisdictionRule,
  getJurisdictionTermYears,
  normalizeCountryCode,
  getJurisdictionRuleDescription,
  getCountryMembershipContext,
  getPassportRegionGroups,
  JURISDICTION_BASELINE_COUNTS,
  getCountryDisplayName,
  getJurisdictionShortLabel,
  partitionBooksByJurisdiction,
  parseLifespansFromName,
} from './copyright-engine';
import type { CatalogBook, Book } from '@/types/book.types';

describe('copyright-engine', () => {
  const currentYear = 2026;

  describe('normalizeCountryCode', () => {
    it('normalizes valid 2-letter codes to uppercase', () => {
      expect(normalizeCountryCode('gb')).toBe('GB');
      expect(normalizeCountryCode('us')).toBe('US');
      expect(normalizeCountryCode('mx')).toBe('MX');
      expect(normalizeCountryCode(' de ')).toBe('DE');
    });

    it('defaults null, undefined, or empty values to US', () => {
      expect(normalizeCountryCode(null)).toBe('US');
      expect(normalizeCountryCode(undefined)).toBe('US');
      expect(normalizeCountryCode('')).toBe('US');
      expect(normalizeCountryCode('   ')).toBe('US');
    });
  });

  describe('getJurisdictionRule', () => {
    it('identifies US jurisdictions', () => {
      expect(getJurisdictionRule('US')).toBe('US_PUBLIC_DOMAIN');
      expect(getJurisdictionRule('PR')).toBe('US_PUBLIC_DOMAIN');
      expect(getJurisdictionRule('VI')).toBe('US_PUBLIC_DOMAIN');
    });

    it('identifies Life + 100 jurisdictions', () => {
      expect(getJurisdictionRule('MX')).toBe('LIFE_100');
      expect(getJurisdictionRule('CI')).toBe('LIFE_100');
      expect(getJurisdictionRule('JM')).toBe('LIFE_100');
    });

    it('identifies Life + 80 jurisdictions', () => {
      expect(getJurisdictionRule('CO')).toBe('LIFE_80');
      expect(getJurisdictionRule('ES')).toBe('LIFE_80');
      expect(getJurisdictionRule('GQ')).toBe('LIFE_80');
      expect(getJurisdictionRule('GT')).toBe('LIFE_80');
      expect(getJurisdictionRule('HN')).toBe('LIFE_80');
      expect(getJurisdictionRule('VC')).toBe('LIFE_80');
      expect(getJurisdictionRule('WS')).toBe('LIFE_80');
    });

    it('enforces extended Life+75/80 and Life+95/100 terms across newly mapped countries', () => {
      const died1953: CatalogBook = {
        id: 99001,
        title: 'Mid-Century Classic',
        authors: [{ name: 'Author, Test', birth_year: 1890, death_year: 1953 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };
      // 2026 >= 1953 + 70 + 1 (2024) -> cleared in GB, blocked in Life+80 (2034) and Life+100 (2054)
      expect(isBookPublicDomainInJurisdiction(died1953, 'GB', currentYear).isAllowed).toBe(true);
      for (const code of ['GQ', 'GT', 'HN', 'VC', 'WS']) {
        const res = isBookPublicDomainInJurisdiction(died1953, code, currentYear);
        expect(res.isAllowed).toBe(false);
        expect(res.rule).toBe('LIFE_80');
        expect(res.publicDomainYear).toBe(2034);
      }
      const jm1953 = isBookPublicDomainInJurisdiction(died1953, 'JM', currentYear);
      expect(jm1953.isAllowed).toBe(false);
      expect(jm1953.rule).toBe('LIFE_100');
      expect(jm1953.publicDomainYear).toBe(2054);

      const died1940: CatalogBook = { ...died1953, id: 99002, authors: [{ name: 'Author, Test', birth_year: 1880, death_year: 1940 }] };
      // 2026 >= 1940 + 80 + 1 (2021) -> cleared in CO/GT, blocked in JM (2041)
      expect(isBookPublicDomainInJurisdiction(died1940, 'CO', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(died1940, 'GT', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(died1940, 'JM', currentYear).isAllowed).toBe(false);
    });

    it('identifies Life + 70 EU and non-EU jurisdictions', () => {
      expect(getJurisdictionRule('GB')).toBe('LIFE_70');
      expect(getJurisdictionRule('DE')).toBe('LIFE_70');
      expect(getJurisdictionRule('FR')).toBe('LIFE_70');
      expect(getJurisdictionRule('CA')).toBe('LIFE_70');
      expect(getJurisdictionRule('AU')).toBe('LIFE_70');
      expect(getJurisdictionRule('JP')).toBe('LIFE_70');
    });

    it('defaults unknown or unmapped international countries to Life + 70', () => {
      expect(getJurisdictionRule('ZZ')).toBe('LIFE_70');
      expect(getJurisdictionRule('XY')).toBe('LIFE_70');
    });
  });

  describe('isBookPublicDomainInJurisdiction - Literary Authors & Jurisdictions', () => {
    const agathaChristieBook: CatalogBook = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      subjects: ['Detective and mystery stories'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 5000,
    };

    const ernestHemingwayBook: CatalogBook = {
      id: 67138,
      title: 'The Sun Also Rises',
      authors: [{ name: 'Hemingway, Ernest', birth_year: 1899, death_year: 1961 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 4000,
    };

    const fScottFitzgeraldBook: CatalogBook = {
      id: 64317,
      title: 'The Great Gatsby',
      authors: [{ name: 'Fitzgerald, F. Scott (Francis Scott)', birth_year: 1896, death_year: 1940 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10000,
    };

    const arthurConanDoyleBook: CatalogBook = {
      id: 1661,
      title: 'The Adventures of Sherlock Holmes',
      authors: [{ name: 'Doyle, Arthur Conan', birth_year: 1859, death_year: 1930 }],
      translators: [],
      subjects: ['Detective and mystery stories'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 8000,
    };

    const janeAustenBook: CatalogBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Courtship -- Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 20000,
    };

    it('evaluates Agatha Christie (d. 1976): Allowed in US, Blocked in GB/EU and MX', () => {
      // US: Allowed (published 1920 <= 1930)
      const usResult = isBookPublicDomainInJurisdiction(agathaChristieBook, 'US', currentYear);
      expect(usResult.isAllowed).toBe(true);
      expect(usResult.rule).toBe('US_PUBLIC_DOMAIN');

      // GB (Life + 70): Blocked until 1976 + 71 = 2047
      const gbResult = isBookPublicDomainInJurisdiction(agathaChristieBook, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.rule).toBe('LIFE_70');
      expect(gbResult.publicDomainYear).toBe(2047);
      expect(gbResult.restrictingDeathYear).toBe(1976);
      expect(gbResult.restrictingAuthor).toContain('Christie, Agatha');

      // MX (Life + 100): Blocked until 1976 + 101 = 2077
      const mxResult = isBookPublicDomainInJurisdiction(agathaChristieBook, 'MX', currentYear);
      expect(mxResult.isAllowed).toBe(false);
      expect(mxResult.rule).toBe('LIFE_100');
      expect(mxResult.publicDomainYear).toBe(2077);
    });

    it('evaluates Ernest Hemingway (d. 1961): Allowed in US, Blocked in GB/CA/AU and MX', () => {
      // US: Allowed
      const usResult = isBookPublicDomainInJurisdiction(ernestHemingwayBook, 'US', currentYear);
      expect(usResult.isAllowed).toBe(true);

      // GB (Life + 70): Blocked until 1961 + 71 = 2032
      const gbResult = isBookPublicDomainInJurisdiction(ernestHemingwayBook, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.publicDomainYear).toBe(2032);

      // MX (Life + 100): Blocked until 1961 + 101 = 2062
      const mxResult = isBookPublicDomainInJurisdiction(ernestHemingwayBook, 'MX', currentYear);
      expect(mxResult.isAllowed).toBe(false);
      expect(mxResult.publicDomainYear).toBe(2062);
    });

    it('evaluates F. Scott Fitzgerald (d. 1940): Allowed in US and GB, but Blocked in Mexico (Life + 100)', () => {
      // US: Allowed
      const usResult = isBookPublicDomainInJurisdiction(fScottFitzgeraldBook, 'US', currentYear);
      expect(usResult.isAllowed).toBe(true);

      // GB (Life + 70): Allowed (entered public domain in 1940 + 71 = 2011)
      const gbResult = isBookPublicDomainInJurisdiction(fScottFitzgeraldBook, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(true);

      // MX (Life + 100): Blocked until 1940 + 101 = 2041
      const mxResult = isBookPublicDomainInJurisdiction(fScottFitzgeraldBook, 'MX', currentYear);
      expect(mxResult.isAllowed).toBe(false);
      expect(mxResult.publicDomainYear).toBe(2041);
    });

    it('evaluates Arthur Conan Doyle (d. 1930): Allowed in US and GB, but Blocked in Mexico (Life + 100)', () => {
      // GB (Life + 70): Allowed (1930 + 71 = 2001)
      const gbResult = isBookPublicDomainInJurisdiction(arthurConanDoyleBook, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(true);

      // MX (Life + 100): Blocked until 1930 + 101 = 2031
      const mxResult = isBookPublicDomainInJurisdiction(arthurConanDoyleBook, 'MX', currentYear);
      expect(mxResult.isAllowed).toBe(false);
      expect(mxResult.publicDomainYear).toBe(2031);
    });

    it('evaluates Jane Austen (d. 1817): Allowed globally', () => {
      expect(isBookPublicDomainInJurisdiction(janeAustenBook, 'US', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(janeAustenBook, 'GB', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(janeAustenBook, 'DE', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(janeAustenBook, 'MX', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(janeAustenBook, 'CO', currentYear).isAllowed).toBe(true);
    });
  });

  describe('Joint Authorship (Berne Art. 7bis)', () => {
    it('withholds work if any co-author died within the regional copyright period', () => {
      const jointBook: CatalogBook = {
        id: 99999,
        title: 'Collaborative Treatise',
        authors: [
          { name: 'Early Author', birth_year: 1850, death_year: 1910 }, // Expired
          { name: 'Late Author', birth_year: 1895, death_year: 1968 },  // Protected in Life + 70 until 2040
        ],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };

      const gbResult = isBookPublicDomainInJurisdiction(jointBook, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.restrictingAuthor).toContain('Late Author');
      expect(gbResult.publicDomainYear).toBe(2039);
    });
  });

  describe('Translators (Berne Art. 2(3))', () => {
    it('withholds ancient work if modern translator died within regional term', () => {
      const translatedPlato: CatalogBook = {
        id: 1497,
        title: 'The Republic',
        authors: [{ name: 'Plato', birth_year: -428, death_year: -348 }],
        translators: [{ name: 'Modern Scholar', birth_year: 1888, death_year: 1965 }], // Protected in Life+70 until 2036
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 500,
      };

      const gbResult = isBookPublicDomainInJurisdiction(translatedPlato, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.restrictingAuthor).toContain('Modern Scholar (translator)');
      expect(gbResult.publicDomainYear).toBe(2036);
    });

    it('allows ancient work if translator died long ago', () => {
      const historicalPlato: CatalogBook = {
        id: 1498,
        title: 'The Republic',
        authors: [{ name: 'Plato', birth_year: -428, death_year: -348 }],
        translators: [{ name: 'Benjamin Jowett', birth_year: 1817, death_year: 1893 }], // 1893 + 71 = 1964
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 500,
      };

      expect(isBookPublicDomainInJurisdiction(historicalPlato, 'GB', currentYear).isAllowed).toBe(true);
      expect(isBookPublicDomainInJurisdiction(historicalPlato, 'MX', currentYear).isAllowed).toBe(true);
    });
  });

  describe('Longevity Heuristic for Missing Death Years', () => {
    it('blocks author born in 1890 with null death year in Life + 70', () => {
      const unlistedDeathAuthor: CatalogBook = {
        id: 12345,
        title: 'Mysterious Novel',
        authors: [{ name: 'Obscure Writer', birth_year: 1890, death_year: null }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      };

      const gbResult = isBookPublicDomainInJurisdiction(unlistedDeathAuthor, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.reason).toContain('does not guarantee contributor died >= 70 years ago');
    });

    it('clears author born in 1840 with null death year in Life + 70', () => {
      const ancientAuthor: CatalogBook = {
        id: 12346,
        title: 'Victorian Chronicle',
        // 2026 - 70 - 100 - 1 = 1855. Born in 1840 means they could at most have lived to 1940 (died 86 years ago).
        authors: [{ name: 'Early Victorian', birth_year: 1840, death_year: null }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      };

      const gbResult = isBookPublicDomainInJurisdiction(ancientAuthor, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(true);
    });

    it('withholds book outside US if both birth and death years are null (fail-closed)', () => {
      const anonymousAuthor: CatalogBook = {
        id: 12347,
        title: 'Folklore of the Highlands',
        authors: [{ name: 'Anonymous Chronicler', birth_year: null, death_year: null }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      };

      // Allowed in US (Project Gutenberg US cleared)
      expect(isBookPublicDomainInJurisdiction(anonymousAuthor, 'US', currentYear).isAllowed).toBe(true);

      // Blocked in GB (fail-closed)
      const gbResult = isBookPublicDomainInJurisdiction(anonymousAuthor, 'GB', currentYear);
      expect(gbResult.isAllowed).toBe(false);
      expect(gbResult.reason).toContain('Lifespan dates are unlisted');
    });
  });

  describe('Edge Cases & Canonical Book Input', () => {
    it('handles null or undefined book gracefully', () => {
      const result = isBookPublicDomainInJurisdiction(null, 'GB');
      expect(result.isAllowed).toBe(false);
      expect(result.reason).toContain('No book entity provided');
    });

    it('blocks book in US if copyright === true', () => {
      const copyrightedBook: CatalogBook = {
        id: 9999,
        title: 'Modern Licensed Volume',
        authors: [{ name: 'Living Author', birth_year: 1980, death_year: null }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: true,
        media_type: 'Text',
        formats: {},
        download_count: 10,
      };

      expect(isBookPublicDomainInJurisdiction(copyrightedBook, 'US').isAllowed).toBe(false);
    });

    it('evaluates canonical Book interface with string authors and authorDetails', () => {
      const canonicalBook: Book & { authorDetails?: any[] } = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: ['Jane Austen'],
        authorDetails: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        subjects: [],
        languages: ['en'],
        coverUrl: null,
        epubUrl: null,
        htmlUrl: null,
        txtUrl: null,
        downloadCount: 1000,
      };

      expect(isBookPublicDomainInJurisdiction(canonicalBook, 'GB', currentYear).isAllowed).toBe(true);
    });

    it('withholds book if authors array is completely empty outside US', () => {
      const emptyAuthorBook = {
        id: 1001,
        title: 'Nameless Pamphlet',
        authors: [],
        translators: [],
        copyright: false,
      };

      expect(isBookPublicDomainInJurisdiction(emptyAuthorBook, 'GB').isAllowed).toBe(false);
    });

    it('formats human-readable descriptions for all jurisdiction rules', () => {
      expect(getJurisdictionRuleDescription('US_PUBLIC_DOMAIN', 'US')).toContain('United States Public Domain');
      expect(getJurisdictionRuleDescription('LIFE_100', 'MX')).toContain('Life + 100 Years');
      expect(getJurisdictionRuleDescription('LIFE_80', 'CO')).toContain('Life + 80 Years');
      expect(getJurisdictionRuleDescription('LIFE_70', 'GB')).toContain('Life + 70 Years');
    });

    it('coerces string birth and death years correctly', () => {
      const stringYearBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: '1775' as unknown as number, death_year: '1817' as unknown as number }],
        translators: [],
        copyright: false,
      };

      expect(isBookPublicDomainInJurisdiction(stringYearBook, 'RO', currentYear).isAllowed).toBe(true);
    });

    it('extracts embedded birth and death years from author name string when fields are null', () => {
      const embeddedDatesBook = {
        id: 21839,
        title: 'Sense and Sensibility',
        authors: [{ name: 'Austen, Jane, 1775-1817', birth_year: null, death_year: null }],
        translators: [],
        copyright: false,
      };

      expect(isBookPublicDomainInJurisdiction(embeddedDatesBook, 'RO', currentYear).isAllowed).toBe(true);

      const plainStringAuthorBook = {
        id: 21839,
        title: 'Sense and Sensibility',
        authors: ['Jane Austen (1775-1817)'],
        translators: [],
        copyright: false,
      };

      expect(isBookPublicDomainInJurisdiction(plainStringAuthorBook, 'RO', currentYear).isAllowed).toBe(true);
    });

    it('ignores secondary illustrators and visual contributors with unlisted dates', () => {
      const illustratedBook = {
        id: 31635,
        title: 'The Silent Barrier',
        authors: [
          { name: 'Tracy, Louis', birth_year: 1863, death_year: 1928 },
          { name: 'McFall, J. V. [Illustrator]', birth_year: null, death_year: null },
          { name: 'Parsons, A. W. [Illustrator]', birth_year: null, death_year: null },
        ],
        translators: [],
        copyright: false,
      };

      const result = isBookPublicDomainInJurisdiction(illustratedBook, 'RO', currentYear);
      expect(result.isAllowed).toBe(true);
    });
  });

  describe('JURISDICTION_BASELINE_COUNTS', () => {
    it('defines calibrated baseline counts for all jurisdiction rules', () => {
      expect(JURISDICTION_BASELINE_COUNTS.US_PUBLIC_DOMAIN).toBe(78086);
      expect(JURISDICTION_BASELINE_COUNTS.LIFE_70).toBe(55754);
      expect(JURISDICTION_BASELINE_COUNTS.LIFE_80).toBe(50200);
      expect(JURISDICTION_BASELINE_COUNTS.LIFE_100).toBe(42100);
    });
  });

  describe('getCountryDisplayName', () => {
    it('resolves valid country codes to full English names', () => {
      expect(getCountryDisplayName('RO')).toBe('Romania');
      expect(getCountryDisplayName('US')).toBe('United States');
      expect(getCountryDisplayName('GB')).toBe('United Kingdom');
      expect(getCountryDisplayName('DE')).toBe('Germany');
      expect(getCountryDisplayName('FR')).toBe('France');
    });

    it('gracefully handles unmapped or normalized codes', () => {
      expect(getCountryDisplayName('ro')).toBe('Romania');
      expect(getCountryDisplayName('us')).toBe('United States');
    });
  });

  describe('getJurisdictionShortLabel', () => {
    it('generates concise badge labels with authentic country names', () => {
      expect(getJurisdictionShortLabel('US_PUBLIC_DOMAIN', 'US')).toBe('United States');
      expect(getJurisdictionShortLabel('LIFE_70', 'RO')).toBe('Romania • Life + 70');
      expect(getJurisdictionShortLabel('LIFE_70', 'GB')).toBe('United Kingdom • Life + 70');
      expect(getJurisdictionShortLabel('LIFE_80', 'CO')).toBe('Colombia • Life + 80');
      expect(getJurisdictionShortLabel('LIFE_100', 'MX')).toBe('Mexico • Life + 100');
    });
  });

  describe('partitionBooksByJurisdiction', () => {
    const currentYear = 2026;
    const prideAndPrejudice: CatalogBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: ['Best Books Ever'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 50000,
    };

    const deathOnTheNile: CatalogBook = {
      id: 9999,
      title: 'Death on the Nile',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      subjects: ['Detective and mystery stories'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 30000,
    };

    it('partitions all books into downloadable in US jurisdiction', () => {
      const { downloadableBooks, restrictedBooks } = partitionBooksByJurisdiction(
        [prideAndPrejudice, deathOnTheNile],
        'US',
        currentYear
      );

      expect(downloadableBooks).toHaveLength(2);
      expect(restrictedBooks).toHaveLength(0);
    });

    it('partitions books accurately in Life + 70 jurisdiction (e.g. GB / RO)', () => {
      const { downloadableBooks, restrictedBooks } = partitionBooksByJurisdiction(
        [prideAndPrejudice, deathOnTheNile],
        'GB',
        currentYear
      );

      expect(downloadableBooks.map((b) => b.id)).toEqual([1342]);
      expect(restrictedBooks.map((b) => b.id)).toEqual([9999]);
    });

    it('handles empty collection gracefully', () => {
      const { downloadableBooks, restrictedBooks } = partitionBooksByJurisdiction([], 'RO', currentYear);
      expect(downloadableBooks).toEqual([]);
      expect(restrictedBooks).toEqual([]);
    });
  });

  describe('parseLifespansFromName', () => {
    it('parses standard 4-digit year ranges, BCE negative ranges, and single-bound death/birth dates', () => {
      expect(parseLifespansFromName('Austen, Jane, 1775-1817')).toEqual({
        birthYear: 1775,
        deathYear: 1817,
      });
      expect(parseLifespansFromName('Homer, -800--750')).toEqual({
        birthYear: -800,
        deathYear: -750,
      });
      expect(parseLifespansFromName('Augustus, -63-14')).toEqual({
        birthYear: -63,
        deathYear: 14,
      });
      expect(parseLifespansFromName('Malory, Thomas, Sir, d. 1471')).toEqual({
        birthYear: null,
        deathYear: 1471,
      });
      expect(parseLifespansFromName('Modern Author, b. 1905')).toEqual({
        birthYear: 1905,
        deathYear: null,
      });
    });
  });

  describe('getJurisdictionTermYears', () => {
    it('maps Berne and national jurisdiction rules to canonical post-mortem terms', () => {
      expect(getJurisdictionTermYears('LIFE_100')).toBe(100);
      expect(getJurisdictionTermYears('LIFE_80')).toBe(80);
      expect(getJurisdictionTermYears('LIFE_70')).toBe(70);
      expect(getJurisdictionTermYears('US_PUBLIC_DOMAIN')).toBe(70);
    });
  });

  it('constructs canonical LegalRestrictionError with HTTP 451 metadata', async () => {
    const { LegalRestrictionError } = await import('./copyright-engine');
    const customErr = new LegalRestrictionError({
      country: 'DE',
      rule: 'LIFE_70',
      restrictingAuthor: 'Restricted Author',
      restrictingDeathYear: 1990,
      publicDomainYear: 2061,
      reason: 'Custom jurisdiction notice.',
    });
    expect(customErr).toBeInstanceOf(Error);
    expect(customErr.name).toBe('LegalRestrictionError');
    expect(customErr.status).toBe(451);
    expect(customErr.isLegalRestriction).toBe(true);
    expect(customErr.message).toBe('Custom jurisdiction notice.');

    const defaultErr = new LegalRestrictionError({ country: 'FR', rule: 'LIFE_70' });
    expect(defaultErr.message).toContain('protected by copyright');
  });

  describe('getCountryMembershipContext & getPassportRegionGroups', () => {
    it('resolves regional conglomerate membership accurately across EU, US territories, exceptions, and default countries', () => {
      expect(getCountryMembershipContext('RO')).toMatchObject({
        code: 'RO',
        rule: 'LIFE_70',
        isEuMember: true,
        isUsTerritory: false,
        groupTag: 'EU-27',
        membershipLabel: 'Romania (EU-27)',
      });
      expect(getCountryMembershipContext('ES')).toMatchObject({
        code: 'ES',
        rule: 'LIFE_80',
        isEuMember: true,
        membershipLabel: 'Spain (EU-27 • Life + 80 exception)',
      });
      expect(getCountryMembershipContext('PR')).toMatchObject({
        code: 'PR',
        rule: 'US_PUBLIC_DOMAIN',
        isUsTerritory: true,
        membershipLabel: 'Puerto Rico (US Territory)',
      });
      expect(getCountryMembershipContext('US')).toMatchObject({
        code: 'US',
        rule: 'US_PUBLIC_DOMAIN',
        isUsTerritory: false,
        membershipLabel: 'United States',
      });
      expect(getCountryMembershipContext('JM')).toMatchObject({
        code: 'JM',
        rule: 'LIFE_100',
        membershipLabel: 'Jamaica (Life + 95 → 100)',
      });
      expect(getCountryMembershipContext('GT')).toMatchObject({
        code: 'GT',
        rule: 'LIFE_80',
        membershipLabel: 'Guatemala (Life + 75 → 80)',
      });
      expect(getCountryMembershipContext('CO')).toMatchObject({
        code: 'CO',
        rule: 'LIFE_80',
        membershipLabel: 'Colombia (Life + 80)',
      });
      expect(getCountryMembershipContext('GB')).toMatchObject({
        code: 'GB',
        rule: 'LIFE_70',
        isEuMember: false,
        membershipLabel: 'United Kingdom (Life + 70)',
      });
      expect(getCountryMembershipContext('IN')).toMatchObject({
        code: 'IN',
        rule: 'LIFE_70',
        isEuMember: false,
        membershipLabel: 'India (Default Life + 70)',
      });
    });

    it('builds sorted passport region groups directly from authoritative sets', () => {
      const groups = getPassportRegionGroups();
      expect(groups.map((g) => g.id)).toEqual([
        'us_territories',
        'eu_27',
        'non_eu_life_70',
        'life_80',
        'life_100',
        'default_life_70',
      ]);
      const euGroup = groups.find((g) => g.id === 'eu_27')!;
      expect(euGroup.countries).toHaveLength(27);
      expect(euGroup.countries.some((c) => c.code === 'RO')).toBe(true);
      expect(euGroup.countries.some((c) => c.code === 'ES')).toBe(true);

      const life80Codes = groups.find((g) => g.id === 'life_80')!.countries.map((c) => c.code);
      expect(life80Codes.sort()).toEqual(['CO', 'ES', 'GQ', 'GT', 'HN', 'VC', 'WS']);

      const life100Codes = groups.find((g) => g.id === 'life_100')!.countries.map((c) => c.code);
      expect(life100Codes.sort()).toEqual(['CI', 'JM', 'MX']);

      // Cached reference identity across repeated calls
      expect(getPassportRegionGroups()).toBe(groups);
    });
  });
});



