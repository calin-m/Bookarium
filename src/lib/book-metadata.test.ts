import { describe, it, expect } from 'vitest';
import {
  resolveBookMetadata,
  formatAuthorLifespan,
  resolveFeaturedBookPayload,
  isPlaceholderAuthor,
  isPlaceholderTitle,
  cleanBookTitle,
  hasAuthenticAuthors,
  hasAuthorLifespans,
  normalizeAuthorWithLifespans,
  findBookInPools,
  selectRicherCatalogBook,
  findBestBookInPools,
  deduplicateRichestBooksById,
  resolveBestAuthorListFromPools,
  evaluateLocalBookCopyright,
  featuredHeroToCatalogBook,
  formatReaderDocumentTitle,
  truncateTextAtWordBoundary,
  resolveBookOpeningSnippet,
  buildBookContentQueryKey,
  isCorruptedBinaryBookText,
} from './book-metadata';
import type { CatalogBook, CatalogResponse } from '@/mocks/handlers';

describe('src/lib/book-metadata', () => {
  describe('cleanBookTitle', () => {
    it('strips Gutenberg preamble prefixes cleanly', () => {
      expect(cleanBookTitle('The Project Gutenberg eBook of Frankenstein; Or, The Modern Prometheus')).toBe('Frankenstein; Or, The Modern Prometheus');
      expect(cleanBookTitle('The Project Gutenberg EBook of Pride and Prejudice')).toBe('Pride and Prejudice');
      expect(cleanBookTitle("Project Gutenberg's Alice in Wonderland")).toBe('Alice in Wonderland');
      expect(cleanBookTitle('The Project Gutenberg Edition of The Odyssey')).toBe('The Odyssey');
      expect(cleanBookTitle('The Gutenberg eBook of Dracula')).toBe('Dracula');
      expect(cleanBookTitle('Moby Dick')).toBe('Moby Dick');
      expect(cleanBookTitle('')).toBe('');
      expect(cleanBookTitle(null)).toBe('');
      expect(cleanBookTitle(undefined)).toBe('');
    });
  });

  describe('isPlaceholderAuthor', () => {
    it('identifies placeholder and empty authors correctly', () => {
      expect(isPlaceholderAuthor('')).toBe(true);
      expect(isPlaceholderAuthor(null)).toBe(true);
      expect(isPlaceholderAuthor(undefined)).toBe(true);
      expect(isPlaceholderAuthor('Unknown')).toBe(true);
      expect(isPlaceholderAuthor('Unknown Author')).toBe(true);
      expect(isPlaceholderAuthor('anonymous')).toBe(true);
      expect(isPlaceholderAuthor('Classic Masterwork')).toBe(true);
      expect(isPlaceholderAuthor('Public Domain Classic')).toBe(true);
      expect(isPlaceholderAuthor('the author')).toBe(true);
      expect(isPlaceholderAuthor('Project Gutenberg')).toBe(true);
      expect(isPlaceholderAuthor('Various')).toBe(true);
      expect(isPlaceholderAuthor('Various Authors')).toBe(true);

      expect(isPlaceholderAuthor('Jane Austen')).toBe(false);
      expect(isPlaceholderAuthor('F. Scott Fitzgerald')).toBe(false);
    });
  });

  describe('isPlaceholderTitle', () => {
    it('identifies placeholder and generic volume titles correctly', () => {
      expect(isPlaceholderTitle('')).toBe(true);
      expect(isPlaceholderTitle(null)).toBe(true);
      expect(isPlaceholderTitle(undefined)).toBe(true);
      expect(isPlaceholderTitle('Unknown Volume')).toBe(true);
      expect(isPlaceholderTitle('Public Domain Classic')).toBe(true);
      expect(isPlaceholderTitle('Gutenberg Volume #1342')).toBe(true);
      expect(isPlaceholderTitle('Volume #1342')).toBe(true);
      expect(isPlaceholderTitle('volume #79835')).toBe(true);
      expect(isPlaceholderTitle('The Project Gutenberg eBook')).toBe(true);
      expect(isPlaceholderTitle('Project Gutenberg eBook')).toBe(true);

      expect(isPlaceholderTitle('Pride and Prejudice')).toBe(false);
      expect(isPlaceholderTitle('The Great Gatsby')).toBe(false);
    });
  });

  describe('resolveBookMetadata', () => {
    it('resolves curated static fixtures (Tier 1) for featured book IDs with 0ms preloaded data', () => {
      const result = resolveBookMetadata({ id: 64317 });
      expect(result.id).toBe(64317);
      expect(result.title).toBe('The Great Gatsby');
      expect(result.author).toBe('F. Scott Fitzgerald');
      expect(result.displayAuthor).toBe('F. Scott Fitzgerald');
      expect(result.isPublicDomain).toBe(true);
    });

    it('resolves metadata from Zustand client store (Tier 2) when matching ID', () => {
      const storeBook: CatalogBook = {
        id: 9999,
        title: 'Custom Local Novel',
        authors: [{ name: 'Smith, John', birth_year: null, death_year: null }],
        translators: [],
        subjects: ['Adventure Stories'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };

      const result = resolveBookMetadata({ id: 9999, currentBook: storeBook });
      expect(result.id).toBe(9999);
      expect(result.title).toBe('Custom Local Novel');
      expect(result.author).toBe('John Smith');
      expect(result.primarySubject).toBe('Adventure Stories');
    });

    it('resolves metadata from REST API response (Tier 3)', () => {
      const booksData: CatalogResponse = {
        count: 1,
        next: null,
        previous: null,
        results: [
          {
            id: 8888,
            title: 'API Discovered Work',
            authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
            translators: [],
            subjects: ['Gothic Fiction'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 500,
          },
        ],
      };

      const result = resolveBookMetadata({ id: 8888, booksData });
      expect(result.id).toBe(8888);
      expect(result.title).toBe('API Discovered Work');
      expect(result.author).toBe('Mary Wollstonecraft Shelley');
      expect(result.primarySubject).toBe('Gothic Fiction');
    });

    it('falls back to extracted Gutenberg raw text header (Tier 4) when store and API are unavailable or have placeholders', () => {
      const result = resolveBookMetadata({
        id: 7777,
        extractedMeta: {
          title: 'Direct Link Classic Volume',
          author: 'Poe, Edgar Allan',
        },
      });

      expect(result.id).toBe(7777);
      expect(result.title).toBe('Direct Link Classic Volume');
      expect(result.author).toBe('Edgar Allan Poe');
    });

    it('bypasses store placeholder authors and uses authentic API/header authors', () => {
      const placeholderStoreBook: CatalogBook = {
        id: 64317,
        title: 'The Great Gatsby',
        authors: [{ name: 'Unknown', birth_year: null, death_year: null }],
        translators: [],
        subjects: ['Classic'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      };

      const result = resolveBookMetadata({
        id: 64317,
        currentBook: placeholderStoreBook,
      });

      expect(result.author).toBe('F. Scott Fitzgerald');
    });

    it('handles fallback defaults when all metadata sources are empty', () => {
      const result = resolveBookMetadata({ id: 0 });
      expect(result.id).toBe(0);
      expect(result.title).toBe('Public Domain Classic');
      expect(result.author).toBe('');
      expect(result.displayAuthor).toBe('Public Domain Classic');
      expect(result.primarySubject).toBe('Classic Literature');
      expect(result.languages).toEqual(['en']);
      expect(result.isPublicDomain).toBe(true);

      const numericResult = resolveBookMetadata({ id: 12345 });
      expect(numericResult.title).toBe('Gutenberg Volume #12345');
    });

    it('resolves languages correctly with strict ID-guarding from store, API, and header metadata', () => {
      // 1. Store book with matching ID
      const matchingStoreBook: CatalogBook = {
        id: 25946,
        title: 'Gevoel en verstand',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Classic'],
        bookshelves: [],
        languages: ['nl'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      };
      const resultStore = resolveBookMetadata({
        id: 25946,
        currentBook: matchingStoreBook,
      });
      expect(resultStore.languages).toEqual(['nl']);

      // 2. Store book with mismatched ID (stale previous route)
      const staleStoreBook: CatalogBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Classic'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50,
      };
      const resultStale = resolveBookMetadata({
        id: 25946,
        currentBook: staleStoreBook,
        extractedMeta: { title: 'Gevoel en verstand', author: 'Jane Austen', language: 'nl' },
      });
      // Should ignore stale store languages ('en') and use extractedMeta language ('nl')
      expect(resultStale.languages).toEqual(['nl']);

      // 3. API result
      const resultApi = resolveBookMetadata({
        id: 3333,
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 3333,
              title: 'Faust',
              authors: [],
              translators: [],
              subjects: [],
              bookshelves: [],
              languages: ['de'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 10,
            },
          ],
        },
      });
      expect(resultApi.languages).toEqual(['de']);
    });

    it('resolves structured authors with lifespans from featured static fixtures (Tier 1)', () => {
      const resultHomer = resolveBookMetadata({ id: 1727 });
      expect(resultHomer.authors).toEqual([
        {
          name: 'Homer',
          birth_year: -800,
          death_year: -750,
        },
      ]);
      expect(resultHomer.translators).toEqual([]);

      const resultAusten = resolveBookMetadata({ id: 1342 });
      expect(resultAusten.authors).toEqual([
        {
          name: 'Jane Austen',
          birth_year: 1775,
          death_year: 1817,
        },
      ]);
    });

    it('preserves structured authors and translators from API results (Tier 3)', () => {
      const result = resolveBookMetadata({
        id: 7777,
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 7777,
              title: 'The Divine Comedy',
              authors: [{ name: 'Dante Alighieri', birth_year: 1265, death_year: 1321 }],
              translators: [{ name: 'Henry Francis Cary', birth_year: 1772, death_year: 1844 }],
              subjects: ['Epic Poetry'],
              bookshelves: [],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 500,
            },
          ],
        },
      });

      expect(result.authors).toEqual([
        { name: 'Dante Alighieri', birth_year: 1265, death_year: 1321 },
      ]);
      expect(result.translators).toEqual([
        { name: 'Henry Francis Cary', birth_year: 1772, death_year: 1844 },
      ]);
    });

    it('resolves lifespans from canonical Book authorDetails and embedded date strings in storeBook', () => {
      const canonicalBookWithDetails = {
        id: 11,
        title: "Alice's Adventures in Wonderland",
        authors: ['Lewis Carroll'],
        authorDetails: [{ name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 }],
        subjects: ['Fantasy'],
        languages: ['en'],
        coverUrl: null,
        epubUrl: null,
        htmlUrl: null,
        txtUrl: null,
        downloadCount: 500,
      };

      const res1 = resolveBookMetadata({
        id: 11,
        currentBook: canonicalBookWithDetails,
      });
      expect(res1.authors).toEqual([
        { name: 'Carroll, Lewis', birth_year: 1832, death_year: 1898 },
      ]);

      const canonicalWithStringDates = {
        ...canonicalBookWithDetails,
        authors: ['Carroll, Lewis, 1832-1898'],
        authorDetails: undefined,
      };
      const res2 = resolveBookMetadata({
        id: 11,
        currentBook: canonicalWithStringDates,
      });
      expect(res2.authors).toEqual([
        { name: 'Carroll, Lewis, 1832-1898', birth_year: 1832, death_year: 1898 },
      ]);
    });

    it('resolves subjects and bookshelves across fixture, store, API, and empty fallbacks', () => {
      const fixtureMeta = resolveBookMetadata({ id: 84 });
      expect(fixtureMeta.subjects).toEqual(['Gothic Science Fiction & Horror']);
      expect(fixtureMeta.bookshelves).toEqual([]);

      const storeMeta = resolveBookMetadata({
        id: 4001,
        currentBook: {
          id: 4001,
          title: 'Star Archive',
          authors: [{ name: 'Verne, Jules', birth_year: 1828, death_year: 1905 }],
          translators: [],
          subjects: ['Science fiction', 'Voyages, Imaginary'],
          bookshelves: ['Category: Science-Fiction & Fantasy', 'Best Books Ever Listings'],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 250,
        },
      });
      expect(storeMeta.subjects).toEqual(['Science fiction', 'Voyages, Imaginary']);
      expect(storeMeta.bookshelves).toEqual([
        'Category: Science-Fiction & Fantasy',
        'Best Books Ever Listings',
      ]);

      const apiMeta = resolveBookMetadata({
        id: 4002,
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 4002,
              title: 'Mystery Archive',
              authors: [{ name: 'Doyle, Arthur Conan', birth_year: 1859, death_year: 1930 }],
              translators: [],
              subjects: ['Detective and mystery stories'],
              bookshelves: ['Category: Crime, Thrillers and Mystery'],
              languages: ['en'],
              copyright: false,
              media_type: 'Text',
              formats: {},
              download_count: 300,
            },
          ],
        },
      });
      expect(apiMeta.subjects).toEqual(['Detective and mystery stories']);
      expect(apiMeta.bookshelves).toEqual(['Category: Crime, Thrillers and Mystery']);

      const emptyMeta = resolveBookMetadata({ id: 987654 });
      expect(emptyMeta.subjects).toEqual([]);
      expect(emptyMeta.bookshelves).toEqual([]);
    });
  });

  describe('hasAuthenticAuthors, hasAuthorLifespans & featuredHeroToCatalogBook', () => {
    it('evaluates hasAuthenticAuthors across strings, Author objects, and placeholders', () => {
      expect(hasAuthenticAuthors(null)).toBe(false);
      expect(hasAuthenticAuthors([])).toBe(false);
      expect(hasAuthenticAuthors(['Anonymous', 'Unknown Author'])).toBe(false);
      expect(hasAuthenticAuthors([{ name: 'Public Domain Classic' }])).toBe(false);
      expect(hasAuthenticAuthors(['Jane Austen'])).toBe(true);
      expect(hasAuthenticAuthors([{ name: 'Homer', birth_year: -800, death_year: -750 }])).toBe(true);
    });

    it('evaluates hasAuthorLifespans for both numeric fields and embedded name lifespans', () => {
      expect(hasAuthorLifespans(undefined)).toBe(false);
      expect(hasAuthorLifespans([])).toBe(false);
      expect(hasAuthorLifespans([null])).toBe(false);
      expect(hasAuthorLifespans(['Jane Austen'])).toBe(false);
      expect(hasAuthorLifespans([{ name: 'Jane Austen', birth_year: null, death_year: null }])).toBe(false);
      expect(hasAuthorLifespans([{ name: '', birth_year: null, death_year: null }])).toBe(false);
      expect(hasAuthorLifespans(['Austen, Jane, 1775-1817'])).toBe(true);
      expect(hasAuthorLifespans([{ name: 'Austen, Jane, 1775-1817', birth_year: null, death_year: null }])).toBe(true);
      expect(hasAuthorLifespans([{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }])).toBe(true);
    });

    it('converts a FeaturedHeroBook into a canonical CatalogBook with default and custom overrides', () => {
      const defaultBook = featuredHeroToCatalogBook({
        id: 1342,
        title: 'Pride and Prejudice',
        author: 'Jane Austen',
        authorBirthYear: 1775,
        authorDeathYear: 1817,
        primarySubject: 'Domestic Fiction',
      });
      expect(defaultBook.id).toBe(1342);
      expect(defaultBook.authors).toEqual([
        { name: 'Jane Austen', birth_year: 1775, death_year: 1817 },
      ]);
      expect(defaultBook.subjects).toEqual(['Domestic Fiction']);
      expect(defaultBook.formats['image/jpeg']).toBe('/covers/1342.jpg');
      expect(defaultBook.download_count).toBe(0);

      const fallbackBook = featuredHeroToCatalogBook(
        { id: 99, title: 'Untitled' },
        { formats: {}, downloadCount: 50000 }
      );
      expect(fallbackBook.authors[0].name).toBe('Classic Masterwork');
      expect(fallbackBook.subjects).toEqual(['Classic Literature']);
      expect(fallbackBook.formats).toEqual({});
      expect(fallbackBook.download_count).toBe(50000);
    });

    it('formats keyword-first SEO reader titles, truncates cleanly at word boundaries, and resolves opening snippets', () => {
      expect(formatReaderDocumentTitle('Pride and Prejudice', 'Jane Austen')).toBe(
        'Pride and Prejudice by Jane Austen — Read Free Online | Bookarium'
      );
      expect(formatReaderDocumentTitle('Gutenberg Volume #77777', 'Public Domain Classic')).toBe(
        'Gutenberg Volume #77777 — Read Free Online | Bookarium'
      );

      const longTitled = formatReaderDocumentTitle(
        'The Strange Case of Dr. Jekyll and Mr. Hyde: An Extraordinary Philosophical Romance and Allegory',
        'Robert Louis Stevenson'
      );
      expect(longTitled).toContain('— Read Free Online | Bookarium');
      expect(longTitled.length).toBeLessThanOrEqual(78);

      expect(truncateTextAtWordBoundary('It is a truth universally acknowledged,', 27)).toBe(
        'It is a truth universally…'
      );
      expect(
        resolveBookOpeningSnippet(9001, {
          id: 9001,
          title: 'Custom Monograph',
          authors: [],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 10,
          quotes: [
            {
              chapterLabel: 'Chapter I',
              openingLine: 'In the beginning was the archive.',
              quoteExcerpt: 'A quiet room full of books.',
            },
          ],
        })
      ).toBe('In the beginning was the archive.');
      expect(resolveBookOpeningSnippet(1342, null)).toContain('truth universally acknowledged');
    });

    it('falls back to localBook collection or offline metadata ahead of extracted headers while preserving lifespans', () => {
      const localRecord: CatalogBook = {
        id: 77702,
        title: 'The Project Gutenberg eBook of Walden',
        authors: [{ name: 'Thoreau, Henry David', birth_year: 1817, death_year: 1862 }],
        translators: [{ name: 'Translator Example', birth_year: 1850, death_year: 1920 }],
        subjects: ['Solitude', 'Natural history'],
        bookshelves: ['Philosophy'],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 150,
      };

      const resolvedFromLocal = resolveBookMetadata({
        id: 77702,
        localBook: localRecord,
        extractedMeta: { title: 'Header Title', author: 'Header Author', language: 'fr' },
      });

      expect(resolvedFromLocal.title).toBe('Walden');
      expect(resolvedFromLocal.author).toBe('Henry David Thoreau');
      expect(resolvedFromLocal.authors[0]).toEqual({
        name: 'Thoreau, Henry David',
        birth_year: 1817,
        death_year: 1862,
      });
      expect(resolvedFromLocal.translators).toHaveLength(1);
      expect(resolvedFromLocal.subjects).toEqual(['Solitude', 'Natural history']);
      expect(resolvedFromLocal.bookshelves).toEqual(['Philosophy']);
      expect(resolvedFromLocal.languages).toEqual(['en']);

      // Preserves localBook lifespans if apiBook omits birth/death years
      const resolvedMerged = resolveBookMetadata({
        id: 77702,
        localBook: localRecord,
        booksData: {
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              ...localRecord,
              authors: [{ name: 'Thoreau, Henry David', birth_year: null, death_year: null }],
              translators: [],
            },
          ],
        },
      });
      expect(resolvedMerged.authors[0].death_year).toBe(1862);
    });
  });

  describe('multi-pool metadata & lifespan resolver helpers', () => {
    const baseStub: CatalogBook = {
      id: 2701,
      title: 'Volume #2701',
      authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10,
    };

    const richEntry: CatalogBook = {
      ...baseStub,
      title: 'Moby-Dick',
      authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
      download_count: 5000,
    };

    it('normalizes missing birth/death years from embedded author strings cleanly', () => {
      expect(normalizeAuthorWithLifespans({ name: 'Austen, Jane, 1775-1817' })).toEqual({
        name: 'Austen, Jane, 1775-1817',
        birth_year: 1775,
        death_year: 1817,
      });
      expect(
        normalizeAuthorWithLifespans({ name: 'Custom', birth_year: 1900, death_year: 1970 })
      ).toEqual({
        name: 'Custom',
        birth_year: 1900,
        death_year: 1970,
      });
    });

    it('prefers authentic titles and lifespan-complete entries across findBookInPools, findBestBookInPools, and deduplicateRichestBooksById', () => {
      const noLifespanAuthentic: CatalogBook = {
        ...richEntry,
        authors: [{ name: 'Melville, Herman', birth_year: null, death_year: null }],
      };

      expect(findBookInPools(2701, [[baseStub], [noLifespanAuthentic]])?.title).toBe('Volume #2701');
      expect(
        findBookInPools(2701, [[baseStub], [noLifespanAuthentic]], (b) => !isPlaceholderTitle(b.title))
          ?.title
      ).toBe('Moby-Dick');
      expect(findBestBookInPools(2701, [[baseStub], [noLifespanAuthentic]])?.title).toBe('Moby-Dick');
      expect(selectRicherCatalogBook(baseStub, noLifespanAuthentic).title).toBe('Moby-Dick');
      expect(
        selectRicherCatalogBook(noLifespanAuthentic, richEntry).authors[0].death_year
      ).toBe(1891);
      expect(findBestBookInPools(2701, [[baseStub], [noLifespanAuthentic], [richEntry]])?.authors[0].death_year).toBe(
        1891
      );
      expect(
        deduplicateRichestBooksById([[baseStub], [noLifespanAuthentic], [richEntry]])
      ).toEqual([richEntry]);
    });

    it('resolves authors from primary candidates, book pools, position strings, and featured fallback', () => {
      expect(
        resolveBestAuthorListFromPools({
          bookId: 1342,
          primaryCandidates: [[{ name: 'Anonymous' }]],
          bookPools: [[{ id: 1342, authors: [{ name: 'Austen, Jane' }] }]],
          positionAuthors: ['Austen, Jane, 1775-1817'],
          includeFeaturedFallback: true,
          requireLifespans: true,
        })
      ).toEqual(['Austen, Jane, 1775-1817']);

      expect(
        resolveBestAuthorListFromPools({
          bookId: 1342,
          primaryCandidates: [],
          bookPools: [],
          positionAuthors: ['Austen, Jane'],
          includeFeaturedFallback: true,
          requireLifespans: true,
        })
      ).toEqual([{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }]);
    });

    it('evaluates evaluateLocalBookCopyright across US, non-US authors/translators, copyright flags, and server deferral', () => {
      expect(
        evaluateLocalBookCopyright({
          bookId: 9001,
          clientCountry: 'US',
          copyright: false,
        })
      ).toBe('allowed');

      expect(() =>
        evaluateLocalBookCopyright({
          bookId: 9002,
          clientCountry: 'US',
          copyright: true,
        })
      ).toThrow(/451|copyright|Protected/i);

      try {
        evaluateLocalBookCopyright({
          bookId: 9003,
          clientCountry: 'DE',
          primaryCandidates: [[{ name: 'Virgil', birth_year: -70, death_year: -19 }]],
          translatorCandidates: [[{ name: 'Modern Translator', birth_year: 1935, death_year: 2001 }]],
        });
        expect.unreachable('Expected LegalRestrictionError');
      } catch (err: unknown) {
        expect(err).toMatchObject({
          status: 451,
          isLegalRestriction: true,
          details: expect.objectContaining({
            country: 'DE',
            restrictingAuthor: 'Modern Translator (translator)',
            restrictingDeathYear: 2001,
          }),
        });
      }

      expect(
        evaluateLocalBookCopyright({
          bookId: 9004,
          clientCountry: 'DE',
          primaryCandidates: [[{ name: 'Anonymous' }]],
          allowWithoutLifespans: false,
        })
      ).toBe('needs_server_verification');

      expect(
        evaluateLocalBookCopyright({
          bookId: 9004,
          clientCountry: 'DE',
          primaryCandidates: [[{ name: 'Anonymous' }]],
          allowWithoutLifespans: true,
        })
      ).toBe('allowed');
    });

    it('covers content_format preservation, requireAuthenticMeta filtering, and long-title/author budget trimming', () => {
      const noFmtRich: CatalogBook = {
        ...richEntry,
        content_format: undefined,
      };
      const withFmtWeak: CatalogBook = {
        ...baseStub,
        title: 'Moby-Dick',
        authors: [{ name: 'Melville, Herman', birth_year: null, death_year: null }],
        content_format: 'epub',
      };
      expect(selectRicherCatalogBook(noFmtRich, withFmtWeak).content_format).toBe('epub');
      expect(selectRicherCatalogBook(withFmtWeak, noFmtRich).content_format).toBe('epub');

      const placeholderOnly: CatalogBook = {
        ...baseStub,
        title: 'Volume #2701',
        authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
      };
      expect(
        findBestBookInPools(2701, [[placeholderOnly]], { requireAuthenticMeta: true })
      ).toBeUndefined();
      expect(findBestBookInPools(0, [[richEntry]])).toBeUndefined();

      // deduplicateRichestBooksById skips empty pools and picks richer entry
      expect(deduplicateRichestBooksById([undefined, [], [withFmtWeak, noFmtRich]])[0].content_format).toBe(
        'epub'
      );

      // formatReaderDocumentTitle trims semicolon subtitle and very long author-only budget
      const semiTitle = formatReaderDocumentTitle(
        'An Extremely Long Treatise on Classical Mechanics; Or, Notes on Celestial Dynamics and Fluxions',
        'Isaac Newton'
      );
      expect(semiTitle.length).toBeLessThanOrEqual(78);
      const hugeAuthorTitle = formatReaderDocumentTitle(
        'A Very Long Literary History of the Nineteenth Century World',
        'Bartholomew Maximilian vonSchwarzenegger-Habsburg-Lorraine'
      );
      expect(hugeAuthorTitle.length).toBeLessThanOrEqual(78);
    });
  });

  describe('formatAuthorLifespan', () => {
    it('formats lifespans consistently across BCE, unknown-bound, parenthesized, and fallback modes', () => {
      expect(formatAuthorLifespan(1775, 1817)).toBe('1775–1817');
      expect(formatAuthorLifespan(null, 1817)).toBe('d. 1817');
      expect(formatAuthorLifespan(1775, null)).toBe('b. 1775');
      expect(formatAuthorLifespan(null, null)).toBeNull();

      expect(formatAuthorLifespan(-428, -348, { formatBce: true })).toBe('428 BCE–348 BCE');
      expect(formatAuthorLifespan(null, null, { fallback: 'Dates unknown' })).toBe('Dates unknown');

      expect(
        formatAuthorLifespan(1775, null, { includeBirthOnly: false, wrapInParens: true })
      ).toBeNull();
      expect(
        formatAuthorLifespan(null, 1817, { includeBirthOnly: false, wrapInParens: true })
      ).toBe(' (d. 1817)');

      expect(
        formatAuthorLifespan(1775, null, { useUnknownBounds: true, wrapInParens: true })
      ).toBe(' (1775–?)');
      expect(
        formatAuthorLifespan(null, 1817, { useUnknownBounds: true, wrapInParens: true })
      ).toBe(' (?–1817)');
    });
  });

  describe('resolveFeaturedBookPayload', () => {
    it('normalizes direct CatalogBook, wrapper rawBook, hero fixture, and fallback book', () => {
      const direct: CatalogBook = {
        id: 1342,
        title: 'Pride and Prejudice',
        authors: [{ name: 'Austen, Jane' }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 50000,
      };
      expect(resolveFeaturedBookPayload(direct)).toEqual({ bookPayload: direct, bookId: 1342 });
      expect(resolveFeaturedBookPayload({ id: 84, title: 'Frankenstein', rawBook: direct })).toEqual({
        bookPayload: direct,
        bookId: 84,
      });
      const fromHero = resolveFeaturedBookPayload({
        id: 11,
        title: 'Alice in Wonderland',
        author: 'Lewis Carroll',
      });
      expect(fromHero.bookId).toBe(11);
      expect(fromHero.bookPayload?.title).toBe('Alice in Wonderland');
      expect(resolveFeaturedBookPayload(undefined, direct)).toEqual({
        bookPayload: direct,
        bookId: 1342,
      });
      expect(resolveFeaturedBookPayload(undefined)).toEqual({
        bookPayload: null,
        bookId: 1342,
      });
    });

    it('builds normalized 4-tuple book-content query keys and detects corrupted binary text', () => {
      expect(buildBookContentQueryKey(1342, 'de', 'https://example.com/ignored')).toEqual([
        'book-content',
        undefined,
        1342,
        'DE',
      ]);
      expect(buildBookContentQueryKey(undefined, '', 'https://example.com/sample.txt')).toEqual([
        'book-content',
        'https://example.com/sample.txt',
        undefined,
        'US',
      ]);
      expect(isCorruptedBinaryBookText('')).toBe(false);
      expect(isCorruptedBinaryBookText('Clean UTF-8 prose — naïve, œuvre, «bonjour».')).toBe(false);
      expect(isCorruptedBinaryBookText('\x1f\uFFFD\x08\x00pf')).toBe(true);
      expect(isCorruptedBinaryBookText('\uFFFD'.repeat(20) + 'abcde')).toBe(true);
      expect(isCorruptedBinaryBookText('abc\x00def\x00ghi\x00jkl')).toBe(true);
    });
  });
});


