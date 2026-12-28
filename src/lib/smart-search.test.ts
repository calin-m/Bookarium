import { describe, it, expect } from 'vitest';
import {
  foldSearchDiacritics,
  normalizeSearchText,
  extractSearchTokens,
  expandSearchTokenVariants,
  matchesSmartSearch,
  getBookSearchHaystack,
  filterBooksSmart,
  parseBookIdSearchQuery,
  MAX_ID_SEARCH_BATCH,
} from './smart-search';
import type { CatalogBook } from '@/mocks/handlers';

const mockBooks: CatalogBook[] = [
  {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: ['Courtship -- Fiction', 'England -- Fiction', 'Sisters -- Fiction'],
    bookshelves: ['Best Books Ever', 'Harvard Classics'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 50000,
  },
  {
    id: 84,
    title: 'Frankenstein; Or, The Modern Prometheus',
    authors: [{ name: 'Shelley, Mary Wollstonecraft', birth_year: 1797, death_year: 1851 }],
    translators: [],
    subjects: ['Monsters -- Fiction', 'Science fiction', 'Horror tales'],
    bookshelves: ['Gothic Fiction', 'Precursors of Science Fiction'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 45000,
  },
  {
    id: 2000,
    title: 'Don Quijote de la Mancha',
    authors: [{ name: 'Cervantes Saavedra, Miguel de', birth_year: 1547, death_year: 1616 }],
    translators: [],
    subjects: ['Knights and knighthood -- Spain -- Fiction'],
    bookshelves: ['Classics in Spanish'],
    languages: ['es'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 30000,
  },
  {
    id: 2701,
    title: 'Moby Dick; Or, The Whale',
    authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
    translators: [],
    subjects: ['Whaling -- Fiction', 'Sea stories', 'Adventure stories'],
    bookshelves: ['Best Books Ever'],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 60000,
  },
];

describe('normalizeSearchText', () => {
  it('should return empty string for null, undefined, or empty inputs', () => {
    expect(normalizeSearchText('')).toBe('');
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
  });

  it('should lowercase text', () => {
    expect(normalizeSearchText('HERMAN MELVILLE')).toBe('herman melville');
  });

  it('should strip diacritics and accents', () => {
    expect(normalizeSearchText('Don Quijóte de la Mancha')).toBe('don quijote de la mancha');
    expect(normalizeSearchText('Crème Brûlée & Café')).toBe('creme brulee cafe');
  });

  it('should replace punctuation with single spaces and trim', () => {
    expect(normalizeSearchText('Pride & Prejudice; Or, A Novel')).toBe('pride prejudice or a novel');
  });
});

describe('extractSearchTokens', () => {
  it('should return empty array for empty queries', () => {
    expect(extractSearchTokens('')).toEqual([]);
    expect(extractSearchTokens('   ')).toEqual([]);
    expect(extractSearchTokens(null)).toEqual([]);
  });

  it('should split multi-word query into normalized tokens', () => {
    expect(extractSearchTokens('Pride  Austen')).toEqual(['pride', 'austen']);
    expect(extractSearchTokens('Mary   Shelley;  Frankenstein!')).toEqual([
      'mary',
      'shelley',
      'frankenstein',
    ]);
  });
});

describe('matchesSmartSearch', () => {
  const item = {
    title: 'The Adventures of Sherlock Holmes',
    author: 'Arthur Conan Doyle',
    genre: 'Detective Fiction',
  };
  const getHaystack = (i: typeof item) => `${i.title} ${i.author} ${i.genre}`;

  it('should return true for empty or whitespace query', () => {
    expect(matchesSmartSearch(item, '', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, '   ', getHaystack)).toBe(true);
  });

  it('should match single exact and partial words', () => {
    expect(matchesSmartSearch(item, 'sherlock', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, 'doyle', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, 'detect', getHaystack)).toBe(true);
  });

  it('should match multi-word query in natural order', () => {
    expect(matchesSmartSearch(item, 'sherlock holmes', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, 'arthur conan doyle', getHaystack)).toBe(true);
  });

  it('should match multi-word query in REVERSE / arbitrary word order', () => {
    expect(matchesSmartSearch(item, 'holmes sherlock', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, 'doyle sherlock arthur', getHaystack)).toBe(true);
    expect(matchesSmartSearch(item, 'detective arthur adventures', getHaystack)).toBe(true);
  });

  it('should return false if any token is missing from haystack or haystack is empty', () => {
    expect(matchesSmartSearch(item, 'sherlock poirot', getHaystack)).toBe(false);
    expect(matchesSmartSearch(item, 'doyle agatha', getHaystack)).toBe(false);
    expect(matchesSmartSearch(item, 'sherlock', () => '')).toBe(false);
  });
});

describe('filterBooksSmart', () => {
  it('should return all books when query is empty or blank', () => {
    expect(filterBooksSmart(mockBooks, '')).toHaveLength(4);
    expect(filterBooksSmart(mockBooks, '   ')).toHaveLength(4);
  });

  it('should filter by title', () => {
    const result = filterBooksSmart(mockBooks, 'Frankenstein');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(84);
  });

  it('should filter by author name', () => {
    const result = filterBooksSmart(mockBooks, 'Jane Austen');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(1342);
  });

  it('should filter with title + author in mixed / arbitrary word order', () => {
    const resultForward = filterBooksSmart(mockBooks, 'austen pride');
    const resultReverse = filterBooksSmart(mockBooks, 'pride austen');
    expect(resultForward).toHaveLength(1);
    expect(resultReverse).toHaveLength(1);
    expect(resultForward[0].id).toBe(1342);
    expect(resultReverse[0].id).toBe(1342);
  });

  it('should filter by subject / genre', () => {
    const result = filterBooksSmart(mockBooks, 'Whaling');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(2701);
  });

  it('should filter by bookshelf tag', () => {
    const result = filterBooksSmart(mockBooks, 'Harvard Classics');
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(1342);
  });

  it('should filter with diacritics / accent variations', () => {
    const resultAccented = filterBooksSmart(mockBooks, 'Quijóte');
    const resultUnaccented = filterBooksSmart(mockBooks, 'Quijote');
    expect(resultAccented).toHaveLength(1);
    expect(resultUnaccented).toHaveLength(1);
    expect(resultAccented[0].id).toBe(2000);
    expect(resultUnaccented[0].id).toBe(2000);
  });

  it('should filter cleanly by exact #ID (including 1-digit and multi-ID queries) without matching partial IDs or unprefixed numbers', () => {
    const booksWithPartialId = [
      ...mockBooks,
      {
        ...mockBooks[0],
        id: 134,
        title: 'Volume One Hundred Thirty-Four',
      },
      {
        ...mockBooks[0],
        id: 7,
        title: 'Book Seven',
      },
      {
        ...mockBooks[0],
        id: 19840,
        title: 'London in 1984',
      },
    ];

    expect(filterBooksSmart(booksWithPartialId, '#1342').map((b) => b.id)).toEqual([1342]);
    expect(filterBooksSmart(booksWithPartialId, '#134').map((b) => b.id)).toEqual([134]);
    expect(filterBooksSmart(booksWithPartialId, '#7').map((b) => b.id)).toEqual([7]);
    expect(filterBooksSmart(booksWithPartialId, '#84, #7 #84').map((b) => b.id)).toEqual([84, 7]);
    expect(filterBooksSmart(booksWithPartialId, '1984').map((b) => b.id)).toEqual([19840]);
  });

  it('should return empty array when query does not match any volume', () => {
    const result = filterBooksSmart(mockBooks, 'NonExistentBookXYZ');
    expect(result).toHaveLength(0);
  });
});

describe('parseBookIdSearchQuery', () => {
  it('parses single and comma/space-separated positive #ID tokens up to 8 digits cleanly', () => {
    expect(parseBookIdSearchQuery('#1342')).toEqual({ isPureIdQuery: true, ids: [1342] });
    expect(parseBookIdSearchQuery(' #7 ')).toEqual({ isPureIdQuery: true, ids: [7] });
    expect(parseBookIdSearchQuery('#1342, #84  #1342')).toEqual({
      isPureIdQuery: true,
      ids: [1342, 84],
    });
  });

  it('rejects empty, zero, oversized, unprefixed, or mixed text queries and caps batches at MAX_ID_SEARCH_BATCH', () => {
    expect(parseBookIdSearchQuery('')).toEqual({ isPureIdQuery: false, ids: [] });
    expect(parseBookIdSearchQuery('#0')).toEqual({ isPureIdQuery: false, ids: [] });
    expect(parseBookIdSearchQuery('#123456789')).toEqual({ isPureIdQuery: false, ids: [] });
    expect(parseBookIdSearchQuery('1984')).toEqual({ isPureIdQuery: false, ids: [] });
    expect(parseBookIdSearchQuery('#1342 austen')).toEqual({ isPureIdQuery: false, ids: [] });

    const oversized = Array.from({ length: MAX_ID_SEARCH_BATCH + 10 }, (_, idx) => `#${idx + 1}`).join(' ');
    const parsed = parseBookIdSearchQuery(oversized);
    expect(parsed.isPureIdQuery).toBe(true);
    expect(parsed.ids).toHaveLength(MAX_ID_SEARCH_BATCH);
  });
});

describe('getBookSearchHaystack', () => {
  it('should concatenate title, authors, subjects, bookshelves, and languages into searchable string', () => {
    const haystack = getBookSearchHaystack(mockBooks[0]);
    expect(haystack).toContain('Pride and Prejudice');
    expect(haystack).toContain('Austen, Jane');
    expect(haystack).toContain('Courtship -- Fiction');
    expect(haystack).toContain('Harvard Classics');
    expect(haystack).toContain('en');
  });

  it('handles translators and missing/undefined book properties gracefully', () => {
    const withTranslators = getBookSearchHaystack({
      ...mockBooks[0],
      translators: [{ name: 'Constance Garnett', birth_year: 1861, death_year: 1946 }, { name: '' as any, birth_year: null, death_year: null }],
      authors: [{ name: '' as any, birth_year: null, death_year: null }],
    });
    expect(withTranslators).toContain('Constance Garnett');

    const sparseBook = getBookSearchHaystack({
      id: 1,
      title: '',
      authors: undefined as any,
      translators: undefined as any,
      subjects: undefined as any,
      bookshelves: undefined as any,
      languages: undefined as any,
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 0,
    });
    expect(sparseBook.trim()).toBe('');
  });

  it('Batch D (F-11.2): folds Latin ligatures/diacritics and expands classical author transliterations bidirectionally', () => {
    expect(foldSearchDiacritics('Brontë · Molière · Les Misérables · Straße · Æsop · Cœur')).toBe(
      'Bronte · Moliere · Les Miserables · Strasse · AEsop · Coeur'
    );
    expect(normalizeSearchText('Große Straße')).toBe('grosse strasse');
    expect(expandSearchTokenVariants('Dostoyevsky')).toContain('dostoevsky');
    expect(expandSearchTokenVariants('Tolstoi')).toContain('tolstoy');
    expect(expandSearchTokenVariants('Tchekhov')).toContain('chekhov');
    expect(expandSearchTokenVariants('Vergil')).toContain('virgil');

    const russianBooks: CatalogBook[] = [
      {
        ...mockBooks[0],
        id: 2554,
        title: 'Crime and Punishment',
        authors: [{ name: 'Dostoevsky, Fyodor', birth_year: 1821, death_year: 1881 }],
        translators: [{ name: 'Garnett, Constance', birth_year: 1861, death_year: 1946 }],
      },
    ];
    expect(filterBooksSmart(russianBooks, 'Dostoyevsky').map((b) => b.id)).toEqual([2554]);
    expect(filterBooksSmart(russianBooks, 'Garnett').map((b) => b.id)).toEqual([2554]);
  });
});

