import { renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CatalogBook, Book } from '@/types/book.types';
import type { OfflineBookRecord } from '@/lib/offline-storage';

const bookIdentityMocks = vi.hoisted(() => ({
  useBooks: vi.fn(),
  getOfflineBookRecord: vi.fn(),
  shelfState: {
    savedBooks: [] as CatalogBook[],
    favoriteBooks: [] as CatalogBook[],
    recentBooks: [] as CatalogBook[],
  },
}));

vi.mock('@/hooks/queries/useBooks', () => ({
  useBooks: (params: unknown, options: unknown) => bookIdentityMocks.useBooks(params, options),
}));

vi.mock('@/lib/offline-storage', () => ({
  getOfflineBookRecord: (bookId: number) => bookIdentityMocks.getOfflineBookRecord(bookId),
}));

vi.mock('@/stores/useBookshelfStore', () => ({
  useBookshelfStore: (selector: (s: typeof bookIdentityMocks.shelfState) => unknown) =>
    selector(bookIdentityMocks.shelfState),
}));

import { useReaderBookIdentity } from './useReaderBookIdentity';

const makeCatalogBook = (overrides: Partial<CatalogBook> = {}): CatalogBook => ({
  id: 2701,
  title: 'Moby Dick; Or, The Whale',
  authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
  translators: [],
  subjects: ['Whaling -- Fiction', 'Sea stories'],
  bookshelves: ['Adventure'],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: { 'image/jpeg': '/covers/2701.jpg' },
  download_count: 15000,
  quotes: [
    {
      chapterLabel: 'Chapter 1',
      openingLine: 'Call me Ishmael.',
      quoteExcerpt: 'Whenever I find myself growing grim about the mouth.',
    },
  ],
  ...overrides,
});

describe('useReaderBookIdentity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bookIdentityMocks.shelfState = {
      savedBooks: [],
      favoriteBooks: [],
      recentBooks: [],
    };
    bookIdentityMocks.useBooks.mockReturnValue({ data: undefined });
    bookIdentityMocks.getOfflineBookRecord.mockResolvedValue(null);
  });

  it('uses complete initialBook synchronously without triggering network useBooks fetch', () => {
    const initialBook = makeCatalogBook();
    const { result } = renderHook(() =>
      useReaderBookIdentity({
        numericId: 2701,
        currentBook: null,
        initialBook,
        isOffline: false,
      })
    );

    expect(bookIdentityMocks.useBooks).toHaveBeenCalledWith(
      expect.objectContaining({
        ids: '2701',
        includeRestrictedMetadata: true,
      }),
      { enabled: false }
    );
    expect(bookIdentityMocks.getOfflineBookRecord).not.toHaveBeenCalled();
    expect(result.current.bookTitle).toBe('Moby Dick');
    expect(result.current.bookAuthor).toContain('Herman Melville');
    expect(result.current.loadingSubjects.length).toBeGreaterThan(0);
    expect(result.current.loadingOpeningHook).toContain('Call me Ishmael.');
    expect(result.current.positionBookMetadata).toMatchObject({
      bookTitle: 'Moby Dick',
      coverUrl: '/covers/2701.jpg',
    });
  });

  it('falls back to IndexedDB offline record and Gutenberg text headers when metadata is missing', async () => {
    const offlineRecord: OfflineBookRecord = {
      bookId: 99999,
      title: 'The Odyssey',
      authors: [{ name: 'Homer', birth_year: -800, death_year: -701 }],
      text: 'Tell me, O Muse, of that ingenious hero.',
      byteSize: 42,
      downloadedAt: '2026-01-01T00:00:00.000Z',
    };
    bookIdentityMocks.getOfflineBookRecord.mockResolvedValue(offlineRecord);

    const incompleteBook: Book = {
      id: 99999,
      title: 'Volume #99999',
      authors: [],
      subjects: [],
      languages: ['en'],
      coverUrl: null,
      epubUrl: null,
      htmlUrl: null,
      txtUrl: null,
      downloadCount: 0,
    };

    const { result } = renderHook(() =>
      useReaderBookIdentity({
        numericId: 99999,
        currentBook: incompleteBook,
        initialBook: null,
        contentText: undefined,
        isOffline: true,
      })
    );

    expect(bookIdentityMocks.useBooks).toHaveBeenCalledWith(expect.anything(), { enabled: false });

    await waitFor(() => {
      expect(result.current.bookTitle).toBe('The Odyssey');
    });
    expect(result.current.bookAuthor).toBe('Homer');
    expect(result.current.positionBookMetadata).toMatchObject({
      bookTitle: 'The Odyssey',
    });
  });

  it('skips redundant useBooks query when authoritative SSR initialBook lacks author lifespans', () => {
    bookIdentityMocks.useBooks.mockClear();
    renderHook(() =>
      useReaderBookIdentity({
        numericId: 77777,
        currentBook: null,
        initialBook: {
          id: 77777,
          title: 'Anonymous Medieval Ballad',
          authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 10,
          content_format: 'txt',
        },
        contentText: undefined,
        isOffline: false,
      })
    );

    expect(bookIdentityMocks.useBooks).toHaveBeenCalledWith(expect.anything(), { enabled: false });
  });

  it('resolves offline unshelved EPUB/HTML-ZIP contentFormat from IndexedDB and clears isOfflineFormatPending', async () => {
    const offlineEpubRecord: OfflineBookRecord = {
      bookId: 55179,
      title: 'Principia Mathematica',
      authors: [{ name: 'Newton, Isaac', birth_year: 1643, death_year: 1727 }],
      text: '',
      contentFormat: 'epub',
      byteSize: 4096,
      downloadedAt: '2026-12-28T00:00:00.000Z',
    };
    bookIdentityMocks.getOfflineBookRecord.mockResolvedValue(offlineEpubRecord);

    const { result } = renderHook(() =>
      useReaderBookIdentity({
        numericId: 55179,
        currentBook: null,
        initialBook: null,
        contentText: undefined,
        isOffline: true,
      })
    );

    expect(result.current.isOfflineFormatPending).toBe(true);
    await waitFor(() => {
      expect(result.current.isOfflineFormatPending).toBe(false);
    });
    expect(result.current.contentFormat).toBe('epub');
    expect(result.current.bookTitle).toBe('Principia Mathematica');
  });
});
