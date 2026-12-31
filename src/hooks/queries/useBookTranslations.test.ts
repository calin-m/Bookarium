import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  useBookTranslations,
  extractRootTitle,
  extractSignificantTitleKeywords,
  extractAuthorSurname,
  resolveLanguageLabel,
} from './useBookTranslations';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
}

describe('useBookTranslations and helpers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('extractRootTitle', () => {
    it('strips subtitles after semicolons and colons', () => {
      expect(extractRootTitle('Frankenstein; Or, The Modern Prometheus')).toBe('Frankenstein');
      expect(extractRootTitle('Faust: A Tragedy in Two Parts')).toBe('Faust');
    });

    it('strips volume and part suffixes', () => {
      expect(extractRootTitle('The German Classics of the 19th Century, Vol. 01')).toBe(
        'The German Classics of the 19th Century'
      );
      expect(extractRootTitle('The History of Rome, Volume 2')).toBe('The History of Rome');
    });

    it('returns original string when no subtitles or volumes exist', () => {
      expect(extractRootTitle('Pride and Prejudice')).toBe('Pride and Prejudice');
      expect(extractRootTitle('')).toBe('');
    });
  });

  describe('extractSignificantTitleKeywords', () => {
    it('strips leading structural stopwords to yield core search keywords', () => {
      expect(extractSignificantTitleKeywords('The History of Don Quixote, Volume 1')).toBe(
        'Don Quixote'
      );
      expect(extractSignificantTitleKeywords('Frankenstein; Or, The Modern Prometheus')).toBe(
        'Frankenstein'
      );
      expect(extractSignificantTitleKeywords('The Metamorphosis')).toBe('Metamorphosis');
    });
  });

  describe('extractAuthorSurname', () => {
    it('extracts surname when author is formatted as "Surname, Forename"', () => {
      expect(extractAuthorSurname('Austen, Jane')).toBe('Austen');
      expect(extractAuthorSurname('Shelley, Mary Wollstonecraft')).toBe('Shelley');
      expect(extractAuthorSurname('Cervantes Saavedra, Miguel de')).toBe('Cervantes');
    });

    it('extracts primary name when author has noble prefix or is formatted without comma', () => {
      expect(extractAuthorSurname('Jane Austen')).toBe('Austen');
      expect(extractAuthorSurname('Miguel de Cervantes Saavedra')).toBe('Cervantes');
      expect(extractAuthorSurname('')).toBe('');
    });
  });

  describe('resolveLanguageLabel', () => {
    it('resolves known ISO codes to human-readable names', () => {
      expect(resolveLanguageLabel('en')).toBe('English');
      expect(resolveLanguageLabel('fr')).toBe('French (Français)');
      expect(resolveLanguageLabel('es')).toBe('Spanish (Español)');
      expect(resolveLanguageLabel('de')).toBe('German (Deutsch)');
    });

    it('falls back to uppercase code for unknown languages', () => {
      expect(resolveLanguageLabel('xx')).toBe('XX');
      expect(resolveLanguageLabel('')).toBe('Unknown');
    });
  });

  describe('useBookTranslations hook', () => {
    it('returns the current book as active translation immediately', () => {
      const { result } = renderHook(
        () => useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en']),
        { wrapper: createWrapper() }
      );

      expect(result.current.currentLanguage).toBe('English');
      expect(result.current.translations).toHaveLength(1);
      expect(result.current.translations[0]).toEqual({
        bookId: 1342,
        title: 'Pride and Prejudice',
        languageCode: 'en',
        languageLabel: 'English',
        isCurrent: true,
      });
    });

    it('fetches and groups available international translations from API', async () => {
      const mockApiResponse = {
        results: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['en'],
          },
          {
            id: 67890,
            title: 'Orgueil et Préjugés',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['fr'],
          },
          {
            id: 54321,
            title: 'Orgullo y Prejuicio',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['es'],
          },
        ],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockApiResponse,
      } as any);

      const { result } = renderHook(
        () => useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(result.current.translations.length).toBe(3);
      });

      // Current English edition should be first
      expect(result.current.translations[0].isCurrent).toBe(true);
      expect(result.current.translations[0].languageCode).toBe('en');

      // Discovered translations
      const frenchEdition = result.current.translations.find((t) => t.languageCode === 'fr');
      expect(frenchEdition).toBeDefined();
      expect(frenchEdition?.bookId).toBe(67890);
      expect(frenchEdition?.languageLabel).toBe('French (Français)');
      expect(frenchEdition?.isCurrent).toBe(false);

      const spanishEdition = result.current.translations.find((t) => t.languageCode === 'es');
      expect(spanishEdition).toBeDefined();
      expect(spanishEdition?.bookId).toBe(54321);
      expect(spanishEdition?.languageLabel).toBe('Spanish (Español)');
      expect(spanishEdition?.isCurrent).toBe(false);
    });

    it('handles a bilingual or multi-language current volume and includes all constituent languages', () => {
      const { result } = renderHook(
        () => useBookTranslations('Aeneid Latin-English Parallel', 'Virgil', 227, ['la', 'en']),
        { wrapper: createWrapper() }
      );

      expect(result.current.currentLanguage).toBe('Latin (Lingua Latina), English');
      expect(result.current.translations).toHaveLength(2);
      expect(result.current.translations.map((t) => t.languageCode)).toEqual(
        expect.arrayContaining(['la', 'en'])
      );
      expect(result.current.translations.every((t) => t.isCurrent)).toBe(true);
    });

    it('pulls all available languages when API returns diverse multilingual editions', async () => {
      const mockApiResponse = {
        results: [
          { id: 996, title: 'Don Quixote', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['en'] },
          { id: 2000, title: 'Don Quijote', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['es'] },
          { id: 55752, title: 'Don Quichotte', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['fr'] },
          { id: 22367, title: 'Leben und Taten des scharfsinnigen Edlen Don Quixote', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['de'] },
          { id: 41234, title: 'L’ingegnoso idalgo don Chisciotte della Mancia', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['it'] },
          { id: 31234, title: 'Дон Кихот', authors: [{ name: 'Cervantes, Miguel de' }], languages: ['ru'] },
        ],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockApiResponse,
      } as any);

      const { result } = renderHook(
        () => useBookTranslations('Don Quixote', 'Miguel de Cervantes', 996, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(result.current.translations.length).toBe(6);
      });

      const codes = result.current.translations.map((t) => t.languageCode);
      expect(codes).toContain('en');
      expect(codes).toContain('es');
      expect(codes).toContain('fr');
      expect(codes).toContain('de');
      expect(codes).toContain('it');
      expect(codes).toContain('ru');
    });

    it('discovers alternative translations bi-directionally when active book is in a non-English edition (e.g. Dutch -> English)', async () => {
      const mockApiResponse = {
        results: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['en'],
          },
          {
            id: 25946,
            title: 'Gevoel en verstand',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['nl'],
          },
          {
            id: 67890,
            title: 'Orgueil et Préjugés',
            authors: [{ name: 'Austen, Jane' }],
            languages: ['fr'],
          },
        ],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockApiResponse,
      } as any);

      // Render hook for the Dutch edition
      const { result } = renderHook(
        () => useBookTranslations('Gevoel en verstand', 'Jane Austen', 25946, ['nl']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(result.current.translations.length).toBe(3);
      });

      // Dutch edition should be marked current
      const currentDutch = result.current.translations.find((t) => t.bookId === 25946);
      expect(currentDutch).toBeDefined();
      expect(currentDutch?.isCurrent).toBe(true);
      expect(currentDutch?.languageCode).toBe('nl');
      expect(currentDutch?.languageLabel).toBe('Dutch (Nederlands)');

      // English edition should be discovered and available
      const discoveredEnglish = result.current.translations.find((t) => t.bookId === 1342);
      expect(discoveredEnglish).toBeDefined();
      expect(discoveredEnglish?.isCurrent).toBe(false);
      expect(discoveredEnglish?.languageCode).toBe('en');
      expect(discoveredEnglish?.languageLabel).toBe('English');

      // French edition should be discovered and available
      const discoveredFrench = result.current.translations.find((t) => t.bookId === 67890);
      expect(discoveredFrench).toBeDefined();
      expect(discoveredFrench?.isCurrent).toBe(false);
      expect(discoveredFrench?.languageCode).toBe('fr');
    });

    it('gracefully handles fetch error and retains current edition', async () => {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      } as any);

      const { result } = renderHook(
        () => useBookTranslations('Frankenstein', 'Mary Shelley', 84, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(result.current.isError).toBe(true);
      });

      expect(result.current.translations).toHaveLength(1);
      expect(result.current.translations[0].bookId).toBe(84);
      expect(result.current.translations[0].isCurrent).toBe(true);
    });

    it('rejects candidate editions from stemmer collisions when author does not match (e.g. The Woman in the Alcove for Joan Alcover)', async () => {
      const mockApiResponse = {
        results: [
          {
            id: 76831,
            title: 'CA - Cap al tard',
            authors: [{ name: 'Alcover, Joan' }],
            languages: ['ca'],
          },
          {
            id: 1851,
            title: 'The Woman in the Alcove',
            authors: [{ name: 'Green, Anna Katharine' }],
            languages: ['en'],
          },
        ],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockApiResponse,
      } as any);

      const { result } = renderHook(
        () => useBookTranslations('Cap al tard', 'Joan Alcover', 76831, ['ca']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        // Must strictly reject #1851 since Anna Katharine Green is not Joan Alcover
        expect(result.current.translations).toHaveLength(1);
      });

      expect(result.current.translations[0].bookId).toBe(76831);
      expect(result.current.translations[0].languageCode).toBe('ca');
      expect(result.current.translations.some((t) => t.bookId === 1851)).toBe(false);
    });

    it('requires title keyword match when volume has an anonymous or placeholder author', async () => {
      const mockApiResponse = {
        results: [
          {
            id: 1001,
            title: 'The Arabian Nights Entertainments',
            authors: [{ name: 'Anonymous' }],
            languages: ['en'],
          },
          {
            id: 2002,
            title: 'Les Mille et Une Nuits',
            authors: [{ name: 'Anonymous' }],
            languages: ['fr'],
          },
          {
            id: 9999,
            title: 'Completely Unrelated Book',
            authors: [{ name: 'Anonymous' }],
            languages: ['de'],
          },
        ],
      };

      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockApiResponse,
      } as any);

      const { result } = renderHook(
        () => useBookTranslations('The Arabian Nights Entertainments', 'Anonymous', 1001, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        // Should keep English (current) and French (title matched via first keyword 'Arabian' or 'Nights' if matching, or reject completely unrelated)
        expect(result.current.translations.some((t) => t.bookId === 9999)).toBe(false);
      });
    });

    it('prioritizes Tier 1 relational database editions when returned from /api/books/translations', async () => {
      const mockDbResponse = {
        results: [
          { bookId: 1342, title: 'Pride and Prejudice', languageCode: 'en', isOriginal: true, isCurrent: true },
          { bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr', isOriginal: false, isCurrent: false },
          { bookId: 50000, title: 'Stolz und Vorurteil', languageCode: 'de', isOriginal: false, isCurrent: false },
        ],
      };

      globalThis.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/books/translations')) {
          return Promise.resolve({
            ok: true,
            json: async () => mockDbResponse,
          });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({ results: [] }),
        });
      });

      const { result } = renderHook(
        () => useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(result.current.translations).toHaveLength(3);
      });

      expect(result.current.translations[0].bookId).toBe(1342);
      expect(result.current.translations[0].isCurrent).toBe(true);
      expect(result.current.translations[1].languageCode).toBe('fr');
      expect(result.current.translations[2].languageCode).toBe('de');
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(globalThis.fetch).toHaveBeenCalledWith('/api/books/translations?id=1342');
    });

    it('covers edge-case helper branches, DB missing current volume injection, and translator/duplicate language prioritization', async () => {
      expect(extractRootTitle('; Only Subtitle')).toBe('; Only Subtitle');
      expect(extractSignificantTitleKeywords('')).toBe('');
      expect(extractSignificantTitleKeywords('The and of')).toBe('The and');
      expect(extractAuthorSurname('   , Jane')).toBe('');
      expect(resolveLanguageLabel('eo')).toContain('Esperanto');

      // Tier 1 DB response that omits current bookId (injects current book via unshift)
      globalThis.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/books/translations')) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              results: [
                { bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr', isCurrent: false },
                { bookId: 50000, title: 'Stolz und Vorurteil', languageCode: 'de', isCurrent: false },
              ],
            }),
          });
        }
        return Promise.resolve({ ok: false, status: 500 });
      });

      const { result: dbResult } = renderHook(
        () => useBookTranslations('', 'Jane Austen', 1342, []),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        expect(dbResult.current.translations).toHaveLength(3);
      });
      expect(dbResult.current.translations[0].bookId).toBe(1342);
      expect(dbResult.current.translations[0].title).toBe('Current Edition');

      // Tier 2 AST fallback with translator match and duplicate language upgrade when title matches
      globalThis.fetch = vi.fn().mockImplementation((url: string) => {
        if (url.includes('/api/books/translations')) {
          return Promise.resolve({ ok: false, status: 404 });
        }
        return Promise.resolve({
          ok: true,
          json: async () => ({
            results: [
              { id: 10, title: 'No Langs', authors: [{ name: 'Austen, Jane' }], languages: [] },
              {
                id: 20,
                title: 'Unrelated Title by Translator',
                authors: [],
                translators: [{ name: 'Austen, Jane' }],
                languages: ['fr'],
              },
              {
                id: 30,
                title: 'Pride in French',
                authors: [{ name: 'Austen, Jane' }],
                languages: ['fr'],
              },
            ],
          }),
        });
      });

      const { result: astResult } = renderHook(
        () => useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en']),
        { wrapper: createWrapper() }
      );

      await waitFor(() => {
        const fr = astResult.current.translations.find((t) => t.languageCode === 'fr');
        expect(fr?.bookId).toBe(30);
      });
    });

    it('partitions translation React Query keys by effectiveCountry so jurisdiction changes refetch cleanly', async () => {
      const { useJurisdictionStore } = await import('@/stores/useJurisdictionStore');
      useJurisdictionStore.setState({ country: 'US', overrideCountry: null });

      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      const wrapper = ({ children }: { children: React.ReactNode }) =>
        React.createElement(QueryClientProvider, { client: queryClient }, children);

      const fetchSpy = vi.fn().mockImplementation(() =>
        Promise.resolve({
          ok: true,
          json: async () => ({
            results: [
              { bookId: 1342, title: 'Pride and Prejudice', languageCode: 'en', isCurrent: true },
              { bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr', isCurrent: false },
            ],
          }),
        })
      );
      globalThis.fetch = fetchSpy;

      const { result, rerender, unmount } = renderHook(
        () => useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en']),
        { wrapper }
      );

      await waitFor(() => expect(result.current.translations).toHaveLength(2));
      expect(queryClient.getQueryCache().find({ queryKey: ['db-book-translations', 1342, 'US'] })).toBeDefined();

      await act(async () => {
        useJurisdictionStore.setState({ country: 'US', overrideCountry: 'de' });
        rerender();
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(result.current.translations).toHaveLength(2);
        expect(
          queryClient.getQueryCache().find({ queryKey: ['db-book-translations', 1342, 'DE'] })
        ).toBeDefined();
      });
      unmount();
      useJurisdictionStore.setState({ country: 'US', overrideCountry: null });
    });

    it('hydrates SSR initialTranslations cleanly without issuing client API calls when enabled is false', () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const { result } = renderHook(
        () =>
          useBookTranslations(
            'Pride and Prejudice',
            'Jane Austen',
            1342,
            ['en'],
            false,
            [{ bookId: 43647, title: 'Orgueil et Préjugé', languageCode: 'fr' }]
          ),
        { wrapper: createWrapper() }
      );

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result.current.isLoading).toBe(false);
      expect(result.current.translations.map((t) => t.bookId)).toEqual([1342, 43647]);
    });

    it('surfaces Tier-1 relational HTTP errors without caching empty results when enableFallbackSearch is false', async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      const wrapper = ({ children }: { children: React.ReactNode }) =>
        React.createElement(QueryClientProvider, { client: queryClient }, children);

      const fetchSpy = vi.fn().mockResolvedValue({ ok: false, status: 503 });
      globalThis.fetch = fetchSpy;

      const { result } = renderHook(
        () =>
          useBookTranslations('Pride and Prejudice', 'Jane Austen', 1342, ['en'], true, undefined, {
            enableFallbackSearch: false,
          }),
        { wrapper }
      );

      await waitFor(() => {
        expect(result.current.isError).toBe(true);
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(queryClient.getQueryData(['db-book-translations', 1342, 'US'])).toBeUndefined();
      expect(result.current.translations).toHaveLength(1);
      expect(result.current.translations[0].bookId).toBe(1342);
    });
  });
});

