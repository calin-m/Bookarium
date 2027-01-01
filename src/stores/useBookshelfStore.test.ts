import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAuthStore } from './useAuthStore';
import { useReaderStore } from './useReaderStore';
import {
  useBookshelfStore,
  useHydratedBookshelf,
  useHydratedBookshelfCounts,
  useSavedBooksCount,
  useIsBookSaved,
  useIsBookFavorite,
  useBookRating,
  useReadingStatus,
  useBookCuration,
  applyDeterministicItemOrdering,
} from './useBookshelfStore';
import { mockBooks } from '@/mocks/handlers';
import type { CatalogBook } from '@/types/book.types';

const mockFrom = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

describe('useBookshelfStore', () => {
  beforeEach(() => {
    useBookshelfStore.getState().clearBookshelf();
    useBookshelfStore.setState({ outbox: [] });
    useReaderStore.setState({ readingProgress: {} });
    useAuthStore.setState({ user: null, profile: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize with empty collections', () => {
    const state = useBookshelfStore.getState();
    expect(state.savedBooks).toEqual([]);
    expect(state.readingQueue).toEqual([]);
    expect(state.favoriteBookIds).toEqual([]);
    expect(state.recentBooks).toEqual([]);
  });

  it('should toggle save book in bookshelf', async () => {
    const book = mockBooks[0];
    const store = useBookshelfStore.getState();

    expect(store.isBookSaved(book.id)).toBe(false);

    await store.toggleSaveBook(book);
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(true);

    await useBookshelfStore.getState().toggleSaveBook(book);
    expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
    expect(useBookshelfStore.getState().isBookSaved(book.id)).toBe(false);
  });

  it('should clean up orphaned IndexedDB offline cache when removing a book or clearing saved books', async () => {
    const offlineStorage = await import('@/lib/offline-storage');
    const removeSpy = vi.spyOn(offlineStorage, 'removeOfflineBook').mockResolvedValue(undefined);

    const book1 = mockBooks[0];
    const book2 = mockBooks[1];

    await useBookshelfStore.getState().toggleSaveBook(book1);
    await useBookshelfStore.getState().toggleSaveBook(book2);
    expect(removeSpy).not.toHaveBeenCalled();

    // Unsaving book1 removes its offline copy
    await useBookshelfStore.getState().toggleSaveBook(book1);
    expect(removeSpy).toHaveBeenCalledWith(book1.id);

    removeSpy.mockClear();

    // Clearing bookshelf removes unreferenced saved books' offline copies
    useBookshelfStore.getState().clearSavedBooks();
    expect(removeSpy).toHaveBeenCalledWith(book2.id);

    removeSpy.mockClear();

    // Clearing saved books preserves offline_books when still referenced by favorites, reading progress, or custom cloud shelves
    const { useReaderStore } = await import('./useReaderStore');
    useReaderStore.setState({ readingProgress: { [book2.id]: 42 } });
    useBookshelfStore.setState({
      savedBooks: [book1, book2, { ...book2, id: 999 }],
      favoriteBookIds: [book1.id],
      cloudBookshelves: [
        { id: 'shelf-default', user_id: 'u1', name: 'General', is_default: true, is_public: false, created_at: '', updated_at: '' },
        { id: 'shelf-custom', user_id: 'u1', name: 'Essays', is_default: false, is_public: false, created_at: '', updated_at: '' },
      ],
      cloudBookshelfItems: [
        { bookshelf_id: 'shelf-custom', user_id: 'u1', book_id: 999, created_at: '' },
      ],
    });
    useBookshelfStore.getState().clearSavedBooks();
    expect(removeSpy).not.toHaveBeenCalled();
    useReaderStore.setState({ readingProgress: {} });

    removeSpy.mockRestore();
  });

  it('should manage reading queue', () => {
    const book1 = mockBooks[0];
    const book2 = mockBooks[1];

    useBookshelfStore.getState().addToQueue(book1);
    useBookshelfStore.getState().addToQueue(book2);
    // duplicate addition should be ignored
    useBookshelfStore.getState().addToQueue(book1);

    expect(useBookshelfStore.getState().readingQueue).toHaveLength(2);
    expect(useBookshelfStore.getState().isInQueue(book1.id)).toBe(true);

    useBookshelfStore.getState().removeFromQueue(book1.id);
    expect(useBookshelfStore.getState().readingQueue).toHaveLength(1);
    expect(useBookshelfStore.getState().isInQueue(book1.id)).toBe(false);
  });

  it('should toggle favorite status and store favoriteBooks', () => {
    const book = mockBooks[0];
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(false);

    useBookshelfStore.getState().toggleFavoriteBook(book);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);
    expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(1);
    expect(useBookshelfStore.getState().favoriteBooks[0].id).toBe(book.id);

    useBookshelfStore.getState().toggleFavoriteBook(book);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(false);
    expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(0);

    // Also support ID-based toggle
    useBookshelfStore.getState().toggleFavoriteBook(book.id);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(true);
    useBookshelfStore.getState().toggleFavoriteBook(book.id);
    expect(useBookshelfStore.getState().isBookFavorite(book.id)).toBe(false);
  });

  it('should sync and clear favorite books', () => {
    const book = mockBooks[0];
    useBookshelfStore.setState({ favoriteBookIds: [book.id], favoriteBooks: [] });

    useBookshelfStore.getState().syncFavoriteBooks([book]);
    expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(1);
    expect(useBookshelfStore.getState().favoriteBooks[0].id).toBe(book.id);

    useBookshelfStore.getState().clearFavoriteBooks();
    expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(0);
    expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(0);
  });

  it('should enrich saved books with fresh author lifespans', async () => {
    const incompleteBook = {
      ...mockBooks[0],
      authors: [{ name: 'Austen, Jane', birth_year: null, death_year: null }],
    };
    useBookshelfStore.setState({ savedBooks: [incompleteBook] });

    const freshBook = {
      ...mockBooks[0],
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
    };

    await useBookshelfStore.getState().enrichSavedBooks([freshBook]);

    const updated = useBookshelfStore.getState().savedBooks;
    expect(updated[0].authors[0].birth_year).toBe(1775);
    expect(updated[0].authors[0].death_year).toBe(1817);
  });

  it('should call Supabase upsert and delete on toggleFavoriteBook with userId', async () => {
    const mockUpsert = vi.fn().mockResolvedValue({ error: null });
    const mockEqBook = vi.fn().mockResolvedValue({ error: null });
    const mockEqUser = vi.fn().mockReturnValue({ eq: mockEqBook });
    const mockDelete = vi.fn().mockReturnValue({ eq: mockEqUser });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'user_favorites') {
        return {
          upsert: mockUpsert,
          delete: mockDelete,
        };
      }
      return {};
    });

    const book = mockBooks[0];
    // Favorite with userId
    await act(async () => {
      await useBookshelfStore.getState().toggleFavoriteBook(book, 'user-1');
    });
    expect(mockUpsert).toHaveBeenCalledWith({
      user_id: 'user-1',
      book_id: book.id,
    });

    // Unfavorite with userId
    await act(async () => {
      await useBookshelfStore.getState().toggleFavoriteBook(book, 'user-1');
    });
    expect(mockDelete).toHaveBeenCalled();
  });

  describe('useHydratedBookshelf', () => {
    it('returns live hydrated state and reactive actions', () => {
      const book = mockBooks[0];
      const { result } = renderHook(() => useHydratedBookshelf());

      expect(result.current.hasMounted).toBe(true);
      expect(result.current.isSaved(book.id)).toBe(false);
      expect(result.current.isFavorite(book.id)).toBe(false);
      expect(result.current.savedCount).toBe(0);

      act(() => {
        result.current.toggleSaveBook(book);
        result.current.toggleFavoriteBook(book);
      });

      expect(result.current.isSaved(book.id)).toBe(true);
      expect(result.current.isFavorite(book.id)).toBe(true);
      expect(result.current.savedCount).toBe(1);
      expect(result.current.favoriteCount).toBe(1);

      act(() => {
        result.current.addToQueue(book);
      });
      expect(result.current.queueCount).toBe(1);
      expect(result.current.readingQueue).toHaveLength(1);

      act(() => {
        result.current.removeFromQueue(book.id);
      });
      expect(result.current.queueCount).toBe(0);

      act(() => {
        result.current.clearBookshelf();
      });
      expect(result.current.savedCount).toBe(0);
      expect(result.current.favoriteCount).toBe(0);
    });

    it('clears only books on the specified custom shelf without affecting General or other shelves', async () => {
      useBookshelfStore.setState({
        savedBooks: [mockBooks[0], mockBooks[1]],
        cloudBookshelves: [
          { id: 'shelf-general', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
          { id: 'shelf-philosophy', user_id: 'user-1', name: 'Philosophy', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-general',
            user_id: 'user-1',
            book_id: mockBooks[0].id,
            created_at: '',
          },
          {
            bookshelf_id: 'shelf-philosophy',
            user_id: 'user-1',
            book_id: mockBooks[1].id,
            created_at: '',
          },
        ],
      });

      await act(async () => {
        await useBookshelfStore.getState().clearCustomShelfBooks('shelf-philosophy');
      });

      const state = useBookshelfStore.getState();
      expect(state.savedBooks.map((b) => b.id)).toEqual([mockBooks[0].id]);
      expect(state.cloudBookshelfItems.map((i) => i.book_id)).toEqual([mockBooks[0].id]);
      expect(state.cloudBookshelves).toHaveLength(2);
    });

    it('handles activeBookshelfId selection and cloud bookshelf list', () => {
      const { result } = renderHook(() => useHydratedBookshelf());
      expect(result.current.cloudBookshelves).toEqual([]);
      expect(result.current.activeBookshelfId).toBeNull();

      act(() => {
        result.current.setActiveBookshelfId('shelf-123');
      });
      expect(useBookshelfStore.getState().activeBookshelfId).toBe('shelf-123');
    });

    it('handles syncWithCloud fetching bookshelves and items', async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'Favorites', is_default: true, created_at: '', updated_at: '' }],
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockResolvedValueOnce({
                data: [
                  {
                    id: 'item-1',
                    bookshelf_id: 'shelf-1',
                    user_id: 'user-1',
                    book_id: 11,
                    book_title: 'Alice in Wonderland',
                    book_authors: ['Lewis Carroll'],
                    cover_url: 'https://example.com/cover.jpg',
                    added_at: '',
                  },
                ],
              }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [
                    {
                      user_id: 'user-1',
                      book_id: 84,
                      book_title: 'Frankenstein',
                      book_authors: ['Mary Wollstonecraft Shelley'],
                      cover_url: 'https://example.com/frankenstein.jpg',
                      created_at: '',
                    },
                  ],
                }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());
      await act(async () => {
        await result.current.syncWithCloud('user-1');
      });

      expect(useBookshelfStore.getState().cloudBookshelves).toHaveLength(1);
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().savedBooks[0].title).toBe('Alice in Wonderland');
      expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().favoriteBooks[0].title).toBe('Frankenstein');
      expect(useBookshelfStore.getState().favoriteBookIds).toContain(84);
    });

    it('orders bookshelf_items by created_at descending during syncWithCloud for stable placement', async () => {
      const orderMock = vi.fn().mockResolvedValueOnce({
        data: [
          {
            id: 'item-2',
            bookshelf_id: 'shelf-1',
            user_id: 'user-1',
            book_id: 200,
            book_title: 'The Great Gatsby',
            book_authors: ['F. Scott Fitzgerald'],
            cover_url: null,
            created_at: '2026-02-01T00:00:00Z',
          },
          {
            id: 'item-1',
            bookshelf_id: 'shelf-1',
            user_id: 'user-1',
            book_id: 100,
            book_title: 'Pride and Prejudice',
            book_authors: ['Jane Austen'],
            cover_url: null,
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: orderMock,
              }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({ data: [] }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());

      await act(async () => {
        await result.current.syncWithCloud('user-1');
      });

      expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(2);
      expect(useBookshelfStore.getState().savedBooks[0].id).toBe(200);
      expect(useBookshelfStore.getState().savedBooks[1].id).toBe(100);
    });

    it('preserves existing local savedBooks and favoriteBooks when Supabase queries error out during syncWithCloud', async () => {
      // Pre-seed store with local saved and favorite books
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 11,
            title: 'Alice in Wonderland',
            authors: [{ name: 'Lewis Carroll', birth_year: 1832, death_year: 1898 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 100,
          },
        ],
        favoriteBooks: [
          {
            id: 84,
            title: 'Frankenstein',
            authors: [{ name: 'Mary Wollstonecraft Shelley', birth_year: 1797, death_year: 1851 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 200,
          },
        ],
        favoriteBookIds: [84],
        lastBookshelfSyncAt: '2026-01-01T00:00:00Z',
        lastFavoritesSyncAt: '2026-01-01T00:00:00Z',
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: null,
                  error: { message: 'column bookshelf_items.created_at does not exist', code: '42703' },
                }),
              }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: null,
                  error: { message: 'network timeout', code: '500' },
                }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());

      await act(async () => {
        await result.current.syncWithCloud('user-1');
      });

      // Anti-data-loss verification: local books must NOT be wiped
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().savedBooks[0].id).toBe(11);
      expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().favoriteBooks[0].id).toBe(84);
    });

    it('bidirectionally pushes unsynced local books and favorites to Supabase during syncWithCloud', async () => {
      const itemsUpsertMock = vi.fn().mockResolvedValue({ error: null });
      const favsUpsertMock = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [{ id: 'shelf-gen', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockResolvedValueOnce({
                data: [], // cloud is currently empty
              }),
            }),
            upsert: itemsUpsertMock,
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [], // cloud is currently empty
                }),
              }),
            }),
            upsert: favsUpsertMock,
          };
        }
        return {};
      });

      // Populate local store with books from guest session
      useBookshelfStore.setState({
        savedBooks: [mockBooks[0]],
        favoriteBooks: [mockBooks[1]],
        favoriteBookIds: [mockBooks[1].id],
      });

      await act(async () => {
        await useBookshelfStore.getState().syncWithCloud('user-1');
      });

      // Verify books were uploaded to Supabase as lean relational rows
      expect(itemsUpsertMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          {
            bookshelf_id: 'shelf-gen',
            user_id: 'user-1',
            book_id: mockBooks[0].id,
          },
        ]),
        { onConflict: 'bookshelf_id,book_id' }
      );

      // Verify favorites were uploaded to Supabase as lean relational rows
      expect(favsUpsertMock).toHaveBeenCalledWith(
        expect.arrayContaining([
          {
            user_id: 'user-1',
            book_id: mockBooks[1].id,
          },
        ]),
        { onConflict: 'user_id,book_id' }
      );
    });

    it('treats Supabase as authoritative for savedBooks on subsequent syncs and does not re-upload missing books', async () => {
      const itemsUpsertMock = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({
                  data: [{ id: 'shelf-gen', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockResolvedValueOnce({
                data: [], // cloud is empty (item was deleted on another device)
              }),
            }),
            upsert: itemsUpsertMock,
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                order: vi.fn().mockResolvedValueOnce({ data: [] }),
              }),
            }),
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        return {};
      });

      // Local store has previously synced (anchor exists) and still has mockBooks[0]
      useBookshelfStore.setState({
        savedBooks: [mockBooks[0]],
        lastBookshelfSyncAt: '2026-09-01T00:00:00.000Z',
      });

      await act(async () => {
        await useBookshelfStore.getState().syncWithCloud('user-1');
      });

      // Supabase is authoritative: local savedBooks becomes empty, no re-upload
      expect(itemsUpsertMock).not.toHaveBeenCalled();
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
    });

    it('handles createCloudBookshelf and migrateLocalBooksToCloud', async () => {
      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            insert: vi.fn().mockReturnValueOnce({
              select: vi.fn().mockReturnValueOnce({
                single: vi.fn().mockResolvedValueOnce({
                  data: { id: 'shelf-custom', user_id: 'user-1', name: 'Sci-Fi', is_default: false },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            upsert: vi.fn().mockResolvedValueOnce({ error: null }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());
      let newShelf: any;
      await act(async () => {
        newShelf = await result.current.createCloudBookshelf('Sci-Fi', 'user-1');
      });

      expect(newShelf?.name).toBe('Sci-Fi');
      expect(useBookshelfStore.getState().cloudBookshelves.some((s) => s.name === 'Sci-Fi')).toBe(true);

      await act(async () => {
        useBookshelfStore.setState({ savedBooks: [mockBooks[0]] });
        await useBookshelfStore.getState().migrateLocalBooksToCloud('user-1');
      });
    });

    it('updates cloud bookshelf name and updates local store state', async () => {
      useBookshelfStore.setState({
        cloudBookshelves: [
          { id: 'shelf-1', user_id: 'user-1', name: 'Main', is_default: true, created_at: '', updated_at: '' },
          { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
        ],
        activeBookshelfId: 'shelf-2',
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockResolvedValueOnce({ error: null }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());

      let updateSuccess = false;
      await act(async () => {
        updateSuccess = await result.current.updateCloudBookshelf('shelf-2', 'Greek Philosophy', 'user-1');
      });
      expect(updateSuccess).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelves.find((s) => s.id === 'shelf-2')?.name).toBe('Greek Philosophy');
    });

    it('updates bookshelf privacy status via updateBookshelfPrivacy', async () => {
      useBookshelfStore.setState({
        cloudBookshelves: [
          { id: 'shelf-1', user_id: 'user-1', name: 'Main', is_default: true, is_public: true, created_at: '', updated_at: '' },
          { id: 'shelf-2', user_id: 'user-1', name: 'Secret Notes', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ],
        activeBookshelfId: 'shelf-2',
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockResolvedValueOnce({ error: null }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());

      let success = false;
      await act(async () => {
        success = await result.current.updateBookshelfPrivacy('shelf-2', false, 'user-1');
      });
      expect(success).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelves.find((s) => s.id === 'shelf-2')?.is_public).toBe(false);
    });

    it('deletes cloud bookshelf and falls back activeBookshelfId to default shelf', async () => {
      useBookshelfStore.setState({
        cloudBookshelves: [
          { id: 'shelf-1', user_id: 'user-1', name: 'Main', is_default: true, created_at: '', updated_at: '' },
          { id: 'shelf-2', user_id: 'user-1', name: 'Philosophy', is_default: false, created_at: '', updated_at: '' },
        ],
        activeBookshelfId: 'shelf-2',
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            delete: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockResolvedValueOnce({ error: null }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());

      let deleteSuccess = false;
      await act(async () => {
        deleteSuccess = await result.current.deleteCloudBookshelf('shelf-2', 'user-1');
      });
      expect(deleteSuccess).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelves).toHaveLength(1);
      expect(useBookshelfStore.getState().activeBookshelfId).toBe('shelf-1');
    });

    it('handles moveBookToShelf properly', async () => {
      useBookshelfStore.setState({
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-1',
            user_id: 'user-1',
            book_id: 84,
            created_at: '',
          },
        ],
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelf_items') {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockResolvedValueOnce({ error: null }),
              }),
            }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());
      let moveSuccess = false;
      await act(async () => {
        moveSuccess = await result.current.moveBookToShelf(84, 'shelf-2', 'user-1');
      });

      expect(moveSuccess).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelfItems[0].bookshelf_id).toBe('shelf-2');
    });

    it('creates a new bookshelf item if book is not in cloudBookshelfItems yet', async () => {
      useBookshelfStore.setState({
        cloudBookshelfItems: [],
        savedBooks: [
          {
            id: 1342,
            title: 'Pride and Prejudice',
            authors: [{ name: 'Jane Austen', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': 'https://example.com/cover.jpg' },
            download_count: 5000,
          },
        ],
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelf_items') {
          return {
            update: vi.fn().mockReturnValueOnce({
              eq: vi.fn().mockReturnValueOnce({
                eq: vi.fn().mockResolvedValueOnce({ error: { message: 'not found' } }),
              }),
            }),
            insert: vi.fn().mockResolvedValueOnce({ error: null }),
          };
        }
        return {};
      });

      const { result } = renderHook(() => useHydratedBookshelf());
      let moveSuccess = false;
      await act(async () => {
        moveSuccess = await result.current.moveBookToShelf(1342, 'shelf-2', 'user-1');
      });

      expect(moveSuccess).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelfItems).toHaveLength(1);
      expect(useBookshelfStore.getState().cloudBookshelfItems[0].book_id).toBe(1342);
      expect(useBookshelfStore.getState().cloudBookshelfItems[0].bookshelf_id).toBe('shelf-2');
    });

    it('queues offline actions to outbox when Supabase network rejects and flushes them on syncWithCloud', async () => {
      // 1. Setup store with a saved book and default shelf
      useBookshelfStore.setState({
        cloudBookshelves: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
        activeBookshelfId: 'shelf-1',
        savedBooks: [mockBooks[0]],
        cloudBookshelfItems: [{
          bookshelf_id: 'shelf-1',
          user_id: 'user-1',
          book_id: mockBooks[0].id,
          created_at: '',
        }],
      });

      // 2. Simulate offline network failure on deletion
      const deleteEqMock = vi.fn().mockReturnValue({
        eq: vi.fn().mockRejectedValueOnce(new Error('Network Offline')),
      });
      mockFrom.mockReturnValue({
        delete: vi.fn().mockReturnValue({ eq: deleteEqMock }),
      });

      // Toggle to delete while offline
      await useBookshelfStore.getState().toggleSaveBook(mockBooks[0], 'user-1');

      // Assert it was queued to the outbox
      const outbox = useBookshelfStore.getState().outbox;
      expect(outbox).toHaveLength(1);
      expect(outbox[0].type).toBe('DELETE_BOOK');
      expect((outbox[0].payload as { book_id: number }).book_id).toBe(mockBooks[0].id);

      // 3. Now simulate reconnection and flush
      const successfulDeleteEq = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });
      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelf_items') {
          return {
            delete: vi.fn().mockReturnValue({ eq: successfulDeleteEq }),
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [] }),
            }),
          };
        }
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true }] }),
              }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [] }),
              }),
            }),
          };
        }
        return {};
      });

      await useBookshelfStore.getState().flushOutbox('user-1');
      expect(useBookshelfStore.getState().outbox).toHaveLength(0);
    });

    it('queues MOVE_BOOK and UPDATE_SHELF to outbox when offline and flushes them on reconnect', async () => {
      useBookshelfStore.setState({
        cloudBookshelves: [
          { id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, is_public: true, created_at: '', updated_at: '' },
          { id: 'shelf-2', user_id: 'user-1', name: 'Classics', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-1',
            user_id: 'user-1',
            book_id: 84,
            created_at: '',
          },
        ],
        outbox: [],
      });

      // Simulate offline network rejection on moveBookToShelf and updateCloudBookshelf
      mockFrom.mockReturnValue({
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockRejectedValue(new Error('Network Offline')),
          }),
        }),
      });

      const moveResult = await useBookshelfStore.getState().moveBookToShelf(84, 'shelf-2', 'user-1');
      expect(moveResult).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelfItems[0].bookshelf_id).toBe('shelf-2');

      const updateResult = await useBookshelfStore.getState().updateCloudBookshelf('shelf-2', 'Gothic Classics', 'user-1', false);
      expect(updateResult).toBe(true);
      expect(useBookshelfStore.getState().cloudBookshelves.find((s) => s.id === 'shelf-2')?.name).toBe('Gothic Classics');
      expect(useBookshelfStore.getState().cloudBookshelves.find((s) => s.id === 'shelf-2')?.is_public).toBe(false);

      const outbox = useBookshelfStore.getState().outbox;
      expect(outbox).toHaveLength(2);
      expect(outbox[0].type).toBe('MOVE_BOOK');
      expect(outbox[1].type).toBe('UPDATE_SHELF');

      // Reconnect and flush outbox
      const mockUpdateEq2 = vi.fn().mockResolvedValue({ error: null });
      const mockUpdateEq1 = vi.fn().mockReturnValue({ eq: mockUpdateEq2 });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockUpdateEq1 });
      mockFrom.mockReturnValue({
        update: mockUpdate,
      });

      await useBookshelfStore.getState().flushOutbox('user-1');
      expect(useBookshelfStore.getState().outbox).toHaveLength(0);
      expect(mockUpdate).toHaveBeenCalledTimes(2);
    });

    it('preserves activeBookshelfId when set to __downloaded__ during syncWithCloud', async () => {
      useBookshelfStore.setState({
        activeBookshelfId: '__downloaded__',
        cloudBookshelves: [],
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              order: vi.fn().mockResolvedValue({ data: [], error: null }),
            }),
          }),
        };
      });

      await useBookshelfStore.getState().syncWithCloud('user-1');
      expect(useBookshelfStore.getState().activeBookshelfId).toBe('__downloaded__');

      useBookshelfStore.setState({ activeBookshelfId: '__favorites__' });
      await useBookshelfStore.getState().syncWithCloud('user-1');
      expect(useBookshelfStore.getState().activeBookshelfId).toBe('__favorites__');
    });
  });

  describe('Atomic Selector Hooks', () => {
    it('returns saved books count via useSavedBooksCount', () => {
      const { result } = renderHook(() => useSavedBooksCount());
      expect(result.current).toBe(0);

      act(() => {
        useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
      });

      const { result: updated } = renderHook(() => useSavedBooksCount());
      expect(updated.current).toBe(1);
    });

    it('returns isSaved status via useIsBookSaved', () => {
      const { result } = renderHook(() => useIsBookSaved(mockBooks[0].id));
      expect(result.current).toBe(false);

      act(() => {
        useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
      });

      const { result: updated } = renderHook(() => useIsBookSaved(mockBooks[0].id));
      expect(updated.current).toBe(true);
    });

    it('returns book rating via useBookRating', async () => {
      const { result } = renderHook(() => useBookRating(1342));
      expect(result.current).toBeNull();

      await act(async () => {
        await useBookshelfStore.getState().setBookRating(1342, 5);
      });

      const { result: updated } = renderHook(() => useBookRating(1342));
      expect(updated.current).toBe(5);
    });

    it('returns reading status via useReadingStatus', async () => {
      const { result } = renderHook(() => useReadingStatus(1342));
      expect(result.current).toBeNull();

      await act(async () => {
        await useBookshelfStore.getState().setReadingStatus(1342, 'currently_reading');
      });

      const { result: updated } = renderHook(() => useReadingStatus(1342));
      expect(updated.current).toBe('currently_reading');
    });

    it('returns combined curation via useBookCuration', async () => {
      await act(async () => {
        await useBookshelfStore.getState().setBookRating(1342, 4);
        await useBookshelfStore.getState().setReadingStatus(1342, 'finished');
      });

      const { result } = renderHook(() => useBookCuration(1342));
      expect(result.current).toEqual({
        rating: 4,
        status: 'finished',
      });
    });
  });

  describe('Personal Curation (Ratings & Reading Statuses)', () => {
    it('initializes with empty ratings and statuses', () => {
      const state = useBookshelfStore.getState();
      expect(state.bookRatings).toEqual({});
      expect(state.bookStatuses).toEqual({});
      expect(state.getBookRating(100)).toBeNull();
      expect(state.getReadingStatus(100)).toBeNull();
      expect(state.getBookCuration(100)).toEqual({ rating: null, status: null });
    });

    it('sets and clears 1-5 star ratings with proper clamping', async () => {
      const store = useBookshelfStore.getState();

      // Normal rating 1-5
      await store.setBookRating(1342, 5);
      expect(useBookshelfStore.getState().getBookRating(1342)).toBe(5);

      // Clamping lower bound (0 or negative -> 1)
      await store.setBookRating(1342, 0);
      expect(useBookshelfStore.getState().getBookRating(1342)).toBe(1);

      // Clamping upper bound (> 5 -> 5)
      await store.setBookRating(1342, 7);
      expect(useBookshelfStore.getState().getBookRating(1342)).toBe(5);

      // Clearing rating (null)
      await store.setBookRating(1342, null);
      expect(useBookshelfStore.getState().getBookRating(1342)).toBeNull();
      expect(useBookshelfStore.getState().bookRatings[1342]).toBeUndefined();
    });

    it('sets and toggles reading statuses', async () => {
      const store = useBookshelfStore.getState();

      await store.setReadingStatus(84, 'want_to_read');
      expect(useBookshelfStore.getState().getReadingStatus(84)).toBe('want_to_read');

      await store.setReadingStatus(84, 'currently_reading');
      expect(useBookshelfStore.getState().getReadingStatus(84)).toBe('currently_reading');

      await store.setReadingStatus(84, 'finished');
      expect(useBookshelfStore.getState().getReadingStatus(84)).toBe('finished');

      // Clearing status
      await store.setReadingStatus(84, null);
      expect(useBookshelfStore.getState().getReadingStatus(84)).toBeNull();
      expect(useBookshelfStore.getState().bookStatuses[84]).toBeUndefined();
    });

    it('queues outbox action when rating a book while offline/authenticated', async () => {
      mockFrom.mockReturnValue({
        upsert: vi.fn().mockRejectedValue(new Error('Network error')),
        delete: vi.fn().mockRejectedValue(new Error('Network error')),
      });

      await useBookshelfStore.getState().setBookRating(1342, 4, 'user-offline-1');

      const outbox = useBookshelfStore.getState().outbox;
      expect(outbox).toHaveLength(1);
      const action = outbox[0];
      expect(action.type).toBe('UPSERT_CURATION');
      if (action.type === 'UPSERT_CURATION') {
        expect(action.payload.user_id).toBe('user-offline-1');
        expect(action.payload.book_id).toBe(1342);
        expect(action.payload.rating).toBe(4);
      }
    });

    it('flushes UPSERT_CURATION and DELETE_CURATION from outbox', async () => {
      const mockUpsert = vi.fn().mockResolvedValue({ error: null });
      const mockDelete = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'user_book_curation') {
          return {
            upsert: mockUpsert,
            delete: mockDelete,
          };
        }
        return {};
      });

      useBookshelfStore.setState({
        outbox: [
          {
            id: 'cur-1',
            type: 'UPSERT_CURATION',
            payload: { user_id: 'user-1', book_id: 1342, rating: 5, reading_status: 'finished' },
            timestamp: new Date().toISOString(),
          },
          {
            id: 'cur-2',
            type: 'DELETE_CURATION',
            payload: { user_id: 'user-1', book_id: 84 },
            timestamp: new Date().toISOString(),
          },
        ],
      });

      await useBookshelfStore.getState().flushOutbox('user-1');
      expect(useBookshelfStore.getState().outbox).toHaveLength(0);
      expect(mockUpsert).toHaveBeenCalled();
    });

    it('syncs curation from cloud and merges with local guest ratings', async () => {
      const mockCurationUpsert = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true }] }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [] }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [] }),
              }),
            }),
          };
        }
        if (table === 'user_book_curation') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  { user_id: 'user-1', book_id: 1342, rating: 5, reading_status: 'finished' },
                ],
              }),
            }),
            upsert: mockCurationUpsert,
          };
        }
        return {};
      });

      // Guest rated book 84 locally prior to login
      useBookshelfStore.setState({
        bookRatings: { 84: 4 },
        bookStatuses: { 84: 'want_to_read' },
      });

      await useBookshelfStore.getState().syncWithCloud('user-1');

      const state = useBookshelfStore.getState();
      // Should have both remote 1342 and local 84
      expect(state.bookRatings[1342]).toBe(5);
      expect(state.bookStatuses[1342]).toBe('finished');
      expect(state.bookRatings[84]).toBe(4);
      expect(state.bookStatuses[84]).toBe('want_to_read');

      // Unsynced guest curation should have been pushed to cloud
      expect(mockCurationUpsert).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ user_id: 'user-1', book_id: 84, rating: 4, reading_status: 'want_to_read' }),
        ]),
        { onConflict: 'user_id,book_id' }
      );
    });

    it('resets curation upon clearBookshelf', async () => {
      await useBookshelfStore.getState().setBookRating(1342, 5);
      await useBookshelfStore.getState().setReadingStatus(1342, 'finished');

      useBookshelfStore.getState().clearBookshelf();

      expect(useBookshelfStore.getState().bookRatings).toEqual({});
      expect(useBookshelfStore.getState().bookStatuses).toEqual({});
      expect(useBookshelfStore.getState().curationHistory).toEqual({});
    });

    it('synchronizes reading progress to 100% in reader store when marked finished', async () => {
      const { useReaderStore } = await import('./useReaderStore');
      useReaderStore.setState({ readingProgress: { 1342: 45 } });

      await useBookshelfStore.getState().setReadingStatus(1342, 'finished');

      expect(useReaderStore.getState().readingProgress[1342]).toBe(100);
    });

    it('enriches sparse readingPositions from local shelf collections when marked finished', async () => {
      const { useReaderStore } = await import('./useReaderStore');
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 7742,
            title: 'Barchester Towers',
            authors: [{ name: 'Trollope, Anthony', birth_year: 1815, death_year: 1882 }],
            translators: [],
            subjects: ['Satire'],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': '/covers/7742.jpg' },
            download_count: 100,
          },
        ],
        favoriteBooks: [],
        recentBooks: [],
      });
      useReaderStore.setState({
        currentBook: null,
        readingPositions: {
          7742: {
            chapterIndex: 4,
            chapterPage: 2,
            globalPage: 19,
            bookmarkRow: 5,
            bookmarkText: 'Memorable opening passage',
            lastReadAt: '2026-11-27T10:00:00.000Z',
          },
        },
        readingProgress: { 7742: 60 },
      });

      await useBookshelfStore.getState().setReadingStatus(7742, 'finished');

      expect(useReaderStore.getState().readingProgress[7742]).toBe(100);
      expect(useReaderStore.getState().readingPositions[7742]).toMatchObject({
        chapterIndex: 4,
        chapterPage: 2,
        bookTitle: 'Barchester Towers',
        bookAuthors: ['Trollope, Anthony, 1815-1882'],
        coverUrl: '/covers/7742.jpg',
      });
      expect(useReaderStore.getState().readingPositions[7742]?.bookmarkRow).toBeUndefined();
    });

    it('tracks mutation timestamps in curationHistory', async () => {
      await useBookshelfStore.getState().setBookRating(1342, 5);
      const timestamp1 = useBookshelfStore.getState().curationHistory[1342];
      expect(timestamp1).toBeDefined();

      await useBookshelfStore.getState().setReadingStatus(1342, 'finished');
      const timestamp2 = useBookshelfStore.getState().curationHistory[1342];
      expect(timestamp2).toBeDefined();
    });

    it('preserves newer local offline curation over older cloud records via LWW', async () => {
      const mockCurationUpsert = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [{ id: 'shelf-1', name: 'General', is_default: true }] }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ data: [] }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                order: vi.fn().mockResolvedValue({ data: [] }),
              }),
            }),
          };
        }
        if (table === 'user_book_curation') {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({
                data: [
                  {
                    user_id: 'user-1',
                    book_id: 1342,
                    rating: 2,
                    reading_status: 'want_to_read',
                    updated_at: '2026-01-01T00:00:00.000Z', // Old cloud timestamp
                  },
                ],
              }),
            }),
            upsert: mockCurationUpsert,
          };
        }
        return {};
      });

      // User modified book 1342 more recently locally while offline
      useBookshelfStore.setState({
        bookRatings: { 1342: 5 },
        bookStatuses: { 1342: 'finished' },
        curationHistory: { 1342: '2026-09-01T00:00:00.000Z' }, // Newer local timestamp
      });

      await useBookshelfStore.getState().syncWithCloud('user-1');

      const state = useBookshelfStore.getState();
      // Local changes should win over older cloud record
      expect(state.bookRatings[1342]).toBe(5);
      expect(state.bookStatuses[1342]).toBe('finished');

      // Newer local edit should be pushed to cloud
      expect(mockCurationUpsert).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ user_id: 'user-1', book_id: 1342, rating: 5, reading_status: 'finished' }),
        ]),
        { onConflict: 'user_id,book_id' }
      );
    });

    it('manages deletedBookIds tombstones and suppresses ghost resurrection during syncWithCloud', async () => {
      const book = mockBooks[0]; // id: 1342
      const mockDelete = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true }],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: () => ({
              eq: () => Promise.resolve({
                data: [
                  {
                    id: 'item-1342',
                    bookshelf_id: 'shelf-1',
                    user_id: 'user-1',
                    book_id: book.id,
                    book_title: book.title,
                    book_authors: ['Jane Austen'],
                    cover_url: null,
                  },
                ],
                error: null,
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: mockDelete,
              }),
            }),
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        if (table === 'user_favorites' || table === 'user_book_curation') {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
            }),
          };
        }
        return {};
      });

      // 1. Save book
      await useBookshelfStore.getState().toggleSaveBook(book);
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().deletedBookIds[book.id]).toBeUndefined();

      // 2. Delete book -> tombstone is created
      await useBookshelfStore.getState().toggleSaveBook(book);
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
      expect(useBookshelfStore.getState().deletedBookIds[book.id]).toBeDefined();

      // 3. Sync with cloud (where book 1342 still exists remotely)
      await useBookshelfStore.getState().syncWithCloud('user-1');

      // 4. Assert book 1342 was NOT resurrected
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);

      // 5. Re-save book -> tombstone must be cleared
      await useBookshelfStore.getState().toggleSaveBook(book);
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(1);
      expect(useBookshelfStore.getState().deletedBookIds[book.id]).toBeUndefined();

      // 6. Test clearSavedBooks records tombstones
      await useBookshelfStore.getState().clearSavedBooks();
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
      expect(useBookshelfStore.getState().deletedBookIds[book.id]).toBeDefined();

      // 7. Test clearBookshelf resets all tombstones
      useBookshelfStore.getState().clearBookshelf();
      expect(useBookshelfStore.getState().deletedBookIds).toEqual({});
    });

    it('manages deletedFavoriteBookIds and suppresses ghost favorite resurrection during syncWithCloud', async () => {
      const book = mockBooks[0]; // id: 1342
      const mockFavDelete = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true }],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({
                  data: [
                    {
                      book_id: book.id,
                      book_title: book.title,
                      book_authors: ['Jane Austen'],
                      cover_url: null,
                      created_at: '2026-01-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: mockFavDelete,
              }),
            }),
            upsert: vi.fn().mockResolvedValue({ error: null }),
          };
        }
        if (table === 'user_book_curation') {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
            }),
          };
        }
        return {};
      });

      // 1. Favorite book
      await useBookshelfStore.getState().toggleFavoriteBook(book);
      expect(useBookshelfStore.getState().favoriteBookIds).toContain(book.id);
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeUndefined();

      // 2. Unfavorite book -> tombstone is created
      await useBookshelfStore.getState().toggleFavoriteBook(book);
      expect(useBookshelfStore.getState().favoriteBookIds).not.toContain(book.id);
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeDefined();

      // 3. Sync with cloud (where book 1342 still exists remotely)
      await useBookshelfStore.getState().syncWithCloud('user-1');

      // 4. Assert book 1342 was NOT resurrected
      expect(useBookshelfStore.getState().favoriteBookIds).not.toContain(book.id);
      expect(mockFavDelete).toHaveBeenCalled();

      // 5. Re-favorite book -> tombstone is cleared
      await useBookshelfStore.getState().toggleFavoriteBook(book);
      expect(useBookshelfStore.getState().favoriteBookIds).toContain(book.id);
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeUndefined();

      // 6. Test clearFavoriteBooks records tombstones offline and prunes confirmed tombstones online
      await useBookshelfStore.getState().clearFavoriteBooks();
      expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(0);
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeDefined();
      expect(useBookshelfStore.getState().lastFavoritesSyncAt).toBeDefined();

      useBookshelfStore.setState({ favoriteBooks: [book], favoriteBookIds: [book.id], deletedFavoriteBookIds: {} });
      mockFrom.mockImplementation(() => ({
        delete: () => ({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      }));
      await useBookshelfStore.getState().clearFavoriteBooks('user-1');
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeUndefined();

      // 7. Test clearBookshelf resets all
      useBookshelfStore.getState().clearBookshelf();
      expect(useBookshelfStore.getState().deletedFavoriteBookIds).toEqual({});
      expect(useBookshelfStore.getState().lastFavoritesSyncAt).toBeNull();
    });

    it('removes local favorite when deleted on another device and syncing with cloud', async () => {
      const book = mockBooks[0]; // id: 1342
      const favsUpsertMock = vi.fn().mockResolvedValue({ error: null });

      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({
                  data: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true }],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
            }),
          };
        }
        if (table === 'user_favorites') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({
                  data: [], // Remote favorites is empty (deleted on Device A)
                  error: null,
                }),
              }),
            }),
            delete: () => ({
              eq: () => ({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            }),
            upsert: favsUpsertMock,
          };
        }
        if (table === 'user_book_curation') {
          return {
            select: () => ({
              eq: () => Promise.resolve({ data: [], error: null }),
            }),
          };
        }
        return {};
      });

      // Device B previously synced with cloud and has book 1342 in local state
      useBookshelfStore.setState({
        favoriteBooks: [book],
        favoriteBookIds: [book.id],
        lastFavoritesSyncAt: '2026-09-01T12:00:00.000Z',
        deletedFavoriteBookIds: {},
      });

      // Device B syncs with cloud
      await useBookshelfStore.getState().syncWithCloud('user-1');

      // Assert book was removed locally and NOT resurrected to cloud
      expect(useBookshelfStore.getState().favoriteBookIds).toHaveLength(0);
      expect(favsUpsertMock).not.toHaveBeenCalled();
    });

    it('enriches savedBooks and recentBooks with author lifespans and translators', async () => {
      const incompleteBook: CatalogBook = {
        id: 1727,
        title: 'The Odyssey',
        authors: [{ name: 'Homer', birth_year: null, death_year: null }],
        translators: [],
        subjects: ['Epic poetry'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 500,
      };

      useBookshelfStore.setState({
        savedBooks: [incompleteBook],
        recentBooks: [incompleteBook],
      });

      const freshBook: CatalogBook = {
        id: 1727,
        title: 'The Odyssey',
        authors: [{ name: 'Homer', birth_year: -800, death_year: -750 }],
        translators: [{ name: 'Butler, Samuel', birth_year: 1835, death_year: 1902 }],
        subjects: ['Epic poetry'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: { 'text/html': 'https://www.gutenberg.org/files/1727/1727-h/1727-h.htm' },
        download_count: 500,
      };

      await useBookshelfStore.getState().enrichSavedBooks([freshBook]);

      const state = useBookshelfStore.getState();
      expect(state.savedBooks[0].authors).toEqual([
        { name: 'Homer', birth_year: -800, death_year: -750 },
      ]);
      expect(state.savedBooks[0].translators).toEqual([
        { name: 'Butler, Samuel', birth_year: 1835, death_year: 1902 },
      ]);
      expect(state.savedBooks[0].formats['text/html']).toBeDefined();

      expect(state.recentBooks[0].authors).toEqual([
        { name: 'Homer', birth_year: -800, death_year: -750 },
      ]);
      expect(state.recentBooks[0].translators).toEqual([
        { name: 'Butler, Samuel', birth_year: 1835, death_year: 1902 },
      ]);
    });

    it('covers syncFavoriteBooks, authenticated curation deletion/error outbox fallbacks, and toggleSaveBook insert outbox', async () => {
      // 1. syncFavoriteBooks branches
      const incompleteFav: CatalogBook = {
        ...mockBooks[0],
        id: 1342,
        authors: [{ name: 'Jane Austen', birth_year: null, death_year: null }],
        translators: [],
      };
      useBookshelfStore.setState({
        favoriteBookIds: [1342, 84],
        favoriteBooks: [incompleteFav],
      });

      const freshFav1342: CatalogBook = {
        ...mockBooks[0],
        id: 1342,
        authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
        translators: [{ name: 'Editor', birth_year: 1900, death_year: 1980 }],
      };
      const freshFav84: CatalogBook = {
        ...mockBooks[1],
        id: 84,
      };
      const ignoredBook: CatalogBook = {
        ...mockBooks[0],
        id: 9999,
      };

      useBookshelfStore.getState().syncFavoriteBooks([freshFav1342, freshFav84, ignoredBook]);
      expect(useBookshelfStore.getState().favoriteBooks).toHaveLength(2);
      expect(useBookshelfStore.getState().favoriteBooks[0].authors[0].birth_year).toBe(1775);

      // Calling syncFavoriteBooks again with no changes returns early
      useBookshelfStore.getState().syncFavoriteBooks([freshFav1342]);

      // 2. toggleSaveBook insert failure -> queues INSERT_BOOK
      useBookshelfStore.setState({
        savedBooks: [],
        cloudBookshelves: [{ id: 'shelf-1', user_id: 'user-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
        activeBookshelfId: 'shelf-1',
        outbox: [],
      });
      mockFrom.mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: new Error('Insert failed') }),
        upsert: vi.fn().mockResolvedValue({ error: new Error('Upsert failed') }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: new Error('Delete failed') }),
          }),
        }),
      });

      await useBookshelfStore.getState().toggleSaveBook(mockBooks[0], 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'INSERT_BOOK')).toBe(true);

      // 3. toggleFavoriteBook upsert & delete failure -> queues UPSERT_FAVORITE and DELETE_FAVORITE
      useBookshelfStore.setState({ favoriteBookIds: [], favoriteBooks: [], outbox: [] });
      await useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0], 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'UPSERT_FAVORITE')).toBe(true);

      await useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0].id, 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'DELETE_FAVORITE')).toBe(true);

      // 4. setBookRating(bookId, null) when status is null & delete fails -> queues DELETE_CURATION
      useBookshelfStore.setState({ bookRatings: { 1342: 5 }, bookStatuses: {}, outbox: [] });
      await useBookshelfStore.getState().setBookRating(1342, null, 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'DELETE_CURATION')).toBe(true);

      // 5. setReadingStatus(bookId, 'reading'), setReadingStatus(bookId, 'finished') bookmark reset, & setReadingStatus(bookId, null) when delete/upsert fails
      const { useReaderStore } = await import('./useReaderStore');
      useReaderStore.setState({
        readingProgress: { 1342: 45 },
        readingPositions: {
          1342: {
            chapterIndex: 2,
            chapterPage: 3,
            globalPage: 15,
            bookmarkRow: 5,
            bookmarkText: 'It is a truth universally acknowledged',
            lastReadAt: '2026-09-01T00:00:00Z',
            bookTitle: 'Pride and Prejudice',
            bookAuthors: ['Austen, Jane (1775-1817)'],
            coverUrl: 'https://example.com/1342.jpg',
          },
        },
      });
      useBookshelfStore.setState({ bookRatings: {}, bookStatuses: {}, outbox: [] });
      await useBookshelfStore.getState().setReadingStatus(1342, 'currently_reading', 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'UPSERT_CURATION')).toBe(true);

      await useBookshelfStore.getState().setReadingStatus(1342, 'finished', 'user-1');
      expect(useReaderStore.getState().readingProgress[1342]).toBe(100);
      expect(useReaderStore.getState().readingPositions[1342].bookmarkRow).toBeUndefined();
      expect(useReaderStore.getState().readingPositions[1342].bookmarkText).toBeUndefined();
      expect(useReaderStore.getState().readingPositions[1342].bookTitle).toBe('Pride and Prejudice');

      useBookshelfStore.setState({ bookRatings: {}, bookStatuses: { 1342: 'currently_reading' }, outbox: [] });
      await useBookshelfStore.getState().setReadingStatus(1342, null, 'user-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'DELETE_CURATION')).toBe(true);
    });
  });

  describe('applyDeterministicItemOrdering', () => {
    it('chains created_at DESC and book_id ASC when order function is available on query builder', () => {
      const secondOrder = vi.fn().mockReturnValue('chained-query');
      const firstOrder = vi.fn().mockReturnValue({ order: secondOrder });
      const mockQuery = { order: firstOrder };

      const result = applyDeterministicItemOrdering(mockQuery);

      expect(firstOrder).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(secondOrder).toHaveBeenCalledWith('book_id', { ascending: true });
      expect(result).toBe('chained-query');
    });

    it('gracefully handles single-order mocks where first order returns a Promise or non-chainable object', () => {
      const mockResolved = Promise.resolve({ data: [] });
      const firstOrder = vi.fn().mockReturnValue(mockResolved);
      const mockQuery = { order: firstOrder };

      const result = applyDeterministicItemOrdering(mockQuery);

      expect(firstOrder).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(result).toBe(mockResolved);
    });

    it('returns original query if query has no order function', () => {
      const mockQuery = { select: vi.fn(), order: undefined };
      expect(applyDeterministicItemOrdering(mockQuery)).toBe(mockQuery);
    });

    it('enriches savedBooks and favoriteBooks with authentic authors when incoming fresh books have authentic authors without lifespans', async () => {
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 600,
            title: 'Book 600',
            authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 0,
          },
        ],
        favoriteBooks: [
          {
            id: 601,
            title: 'Book 601',
            authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 0,
          },
        ],
      });

      await useBookshelfStore.getState().enrichSavedBooks([
        {
          id: 600,
          title: 'Book 600',
          authors: [{ name: 'Agatha Christie', birth_year: null, death_year: null }],
          translators: [{ name: 'Translator Guy', birth_year: null, death_year: null }],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 0,
        },
        {
          id: 601,
          title: 'Book 601',
          authors: [{ name: 'Jules Verne', birth_year: null, death_year: null }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 0,
        },
      ]);

      const state = useBookshelfStore.getState();
      expect(state.savedBooks[0].authors[0].name).toBe('Agatha Christie');
      expect(state.favoriteBooks[0].authors[0].name).toBe('Jules Verne');
    });

    it('covers enrichSavedBooks with recentBooks, cloudBookshelfItems, authenticated userId, and clearCustomShelfBooks cloud delete', async () => {
      const { useAuthStore } = await import('./useAuthStore');
      useAuthStore.setState({ user: { id: 'user-enrich-1' } as any });

      // Empty freshBooks guard
      await useBookshelfStore.getState().enrichSavedBooks([]);

      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 700,
            title: 'Book 700',
            authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 0,
          },
        ],
        recentBooks: [
          {
            id: 701,
            title: 'Book 701',
            authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 0,
          },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-1',
            user_id: 'user-enrich-1',
            book_id: 700,
            created_at: '',
          },
          {
            bookshelf_id: 'shelf-1',
            user_id: 'user-enrich-1',
            book_id: 99999,
            created_at: '',
          },
        ],
      });

      const updateSpy = vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      });
      mockFrom.mockReturnValue({
        update: updateSpy,
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        }),
      });

      const freshBooks: CatalogBook[] = [
        {
          id: 700,
          title: 'Book 700',
          authors: [{ name: 'Homer', birth_year: -800, death_year: -701 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: { 'image/jpeg': 'https://example.com/homer.jpg' },
          download_count: 100,
        },
        {
          id: 701,
          title: 'Book 701',
          authors: [{ name: 'Virgil', birth_year: -70, death_year: -19 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: {},
          download_count: 100,
        },
      ];

      await useBookshelfStore.getState().enrichSavedBooks(freshBooks);
      expect(useBookshelfStore.getState().recentBooks[0].authors[0].name).toBe('Virgil');
      // Normalized bookshelf_items no longer stores duplicated metadata columns -> zero cloud UPDATE queries
      expect(updateSpy).not.toHaveBeenCalled();

      // Second call with no new metadata returns early
      await useBookshelfStore.getState().enrichSavedBooks(freshBooks);

      // clearCustomShelfBooks on empty shelf returns early
      await useBookshelfStore.getState().clearCustomShelfBooks('empty-shelf-id', 'user-enrich-1');
      // clearCustomShelfBooks on populated shelf with userId
      await useBookshelfStore.getState().clearCustomShelfBooks('shelf-1', 'user-enrich-1');
      expect(useBookshelfStore.getState().cloudBookshelfItems).toHaveLength(0);

      // toggleSaveBook when activeBookshelfId is '__downloaded__' and unsave fails in cloud -> queues DELETE_BOOK
      useBookshelfStore.setState({
        savedBooks: [freshBooks[0]],
        cloudBookshelves: [{ id: 'shelf-def', user_id: 'user-enrich-1', name: 'General', is_default: true, created_at: '', updated_at: '' }],
        activeBookshelfId: '__downloaded__',
        outbox: [],
      });
      mockFrom.mockReturnValue({
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: new Error('Delete failed') }),
          }),
        }),
      });
      await useBookshelfStore.getState().toggleSaveBook(freshBooks[0], 'user-enrich-1');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'DELETE_BOOK')).toBe(true);

      // toggleSaveBook while activeBookshelfId is '__favorites__' adds/removes against General without assigning to '__favorites__'
      useBookshelfStore.setState({
        savedBooks: [],
        activeBookshelfId: '__favorites__',
      });
      await useBookshelfStore.getState().toggleSaveBook(freshBooks[0]);
      expect(useBookshelfStore.getState().savedBooks.map((b) => b.id)).toContain(freshBooks[0].id);
      expect(useBookshelfStore.getState().cloudBookshelfItems.some((i) => i.bookshelf_id === '__favorites__')).toBe(false);

      // Verify atomic hooks useIsBookFavorite and useHydratedBookshelfCounts
      useBookshelfStore.setState({
        savedBooks: [freshBooks[0]],
        favoriteBookIds: [700],
      });
      const { result: favHook } = renderHook(() => useIsBookFavorite(700));
      expect(favHook.current).toBe(true);
      const { result: nonFavHook } = renderHook(() => useIsBookFavorite(999));
      expect(nonFavHook.current).toBe(false);
      const { result: countsHook } = renderHook(() => useHydratedBookshelfCounts());
      expect(countsHook.current).toEqual({
        hasMounted: true,
        savedCount: 1,
        favoriteCount: 1,
      });

      // Verify clearBookshelf resets both cloudBookshelfItems and outbox
      act(() => {
        useBookshelfStore.setState({
          cloudBookshelfItems: [
            {
              bookshelf_id: 'shelf-def',
              user_id: 'user-enrich-1',
              book_id: 700,
              created_at: '',
            },
          ],
          outbox: [
            {
              id: 'outbox-1',
              type: 'DELETE_BOOK',
              payload: { bookshelf_id: 'shelf-def', book_id: 700 },
              timestamp: '',
            },
          ],
        });
        useBookshelfStore.getState().clearBookshelf();
      });
      expect(useBookshelfStore.getState().cloudBookshelfItems).toEqual([]);
      expect(useBookshelfStore.getState().outbox).toEqual([]);

      act(() => {
        useAuthStore.setState({ user: null });
      });
    });

    it('heals legacy Gutenberg cover URLs locally and strips retired cloud fields in onRehydrateStorage', async () => {
      const { useAuthStore } = await import('./useAuthStore');
      const updateSpy = vi.fn();
      mockFrom.mockReturnValue({ update: updateSpy });

      useAuthStore.setState({
        user: { id: 'user-cover-heal', email: 'cover@bookarium.org' } as never,
      });

      const legacyPgCover = 'https://www.gutenberg.org/cache/epub/700/pg700.cover.medium.jpg';
      const customCover = 'https://cdn.example.com/custom-701.jpg';
      useBookshelfStore.setState({
        savedBooks: [
          {
            id: 700,
            title: 'Book 700',
            authors: [{ name: 'Homer', birth_year: -800, death_year: -701 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': legacyPgCover },
            download_count: 100,
          },
          {
            id: 701,
            title: 'Book 701',
            authors: [{ name: 'Virgil', birth_year: -70, death_year: -19 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: { 'image/jpeg': customCover },
            download_count: 100,
          },
        ],
        cloudBookshelfItems: [
          {
            bookshelf_id: 'shelf-def',
            user_id: 'user-cover-heal',
            book_id: 700,
            created_at: '',
          },
          {
            bookshelf_id: 'shelf-def',
            user_id: 'user-cover-heal',
            book_id: 701,
            created_at: '',
          },
        ],
      });

      await useBookshelfStore.getState().enrichSavedBooks([
        {
          id: 700,
          title: 'Book 700',
          authors: [{ name: 'Homer', birth_year: -800, death_year: -701 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: { 'image/jpeg': '/covers/700.jpg' },
          download_count: 100,
        },
        {
          id: 701,
          title: 'Book 701',
          authors: [{ name: 'Virgil', birth_year: -70, death_year: -19 }],
          translators: [],
          subjects: [],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          media_type: 'Text',
          formats: { 'image/jpeg': customCover },
          download_count: 100,
        },
      ]);

      expect(useBookshelfStore.getState().savedBooks[0].formats['image/jpeg']).toBe(
        '/covers/700.jpg'
      );
      expect(useBookshelfStore.getState().savedBooks[1].formats['image/jpeg']).toBe(customCover);
      expect(updateSpy).not.toHaveBeenCalled();

      // Rehydration from persisted localStorage rewrites legacy PG URLs locally and strips retired cloud & outbox fields
      const persistName = useBookshelfStore.persist.getOptions().name || 'bookarium-bookshelf';
      localStorage.setItem(
        persistName,
        JSON.stringify({
          state: {
            savedBooks: [
              {
                id: 1342,
                title: 'Pride and Prejudice',
                authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
                translators: [],
                subjects: [],
                bookshelves: [],
                languages: ['en'],
                copyright: false,
                media_type: 'Text',
                formats: {
                  'image/jpeg': 'https://aleph.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
                },
                download_count: 500,
              },
            ],
            favoriteBooks: [],
            recentBooks: [],
            readingQueue: [],
            cloudBookshelfItems: [
              {
                id: 'item-rehydrate-1342',
                bookshelf_id: 'shelf-def',
                user_id: 'user-cover-heal',
                book_id: 1342,
                book_title: 'Pride and Prejudice',
                book_authors: ['Austen, Jane'],
                cover_url: 'https://gutenberg.pglaf.org/cache/epub/1342/pg1342.cover.medium.jpg',
                created_at: '2026-11-28T00:00:00Z',
              },
            ],
            outbox: [
              {
                id: 'legacy-ob-1',
                type: 'INSERT_BOOK',
                payload: {
                  bookshelf_id: 'shelf-def',
                  user_id: 'user-cover-heal',
                  book_id: 1342,
                  book_title: 'Pride and Prejudice',
                  book_authors: ['Austen, Jane'],
                  cover_url: null,
                },
                timestamp: '2026-11-28T00:00:00Z',
              },
              {
                id: 'legacy-ob-2',
                type: 'UPSERT_FAVORITE',
                payload: {
                  user_id: 'user-cover-heal',
                  book_id: 84,
                  book_title: 'Frankenstein',
                  book_authors: ['Shelley, Mary'],
                  cover_url: null,
                },
                timestamp: '2026-11-28T00:00:00Z',
              },
            ],
          },
          version: 0,
        })
      );
      await useBookshelfStore.persist.rehydrate();
      expect(useBookshelfStore.getState().savedBooks[0].formats['image/jpeg']).toBe(
        '/covers/1342.jpg'
      );
      expect(useBookshelfStore.getState().cloudBookshelfItems[0]).toEqual({
        bookshelf_id: 'shelf-def',
        user_id: 'user-cover-heal',
        book_id: 1342,
        created_at: '2026-11-28T00:00:00Z',
      });
      expect(useBookshelfStore.getState().outbox[0].payload).toEqual({
        bookshelf_id: 'shelf-def',
        user_id: 'user-cover-heal',
        book_id: 1342,
      });
      expect(useBookshelfStore.getState().outbox[1].payload).toEqual({
        user_id: 'user-cover-heal',
        book_id: 84,
      });

      act(() => {
        useAuthStore.setState({ user: null });
      });
    });

    it('heals placeholder Volume #<id> titles in savedBooks, recentBooks, and favoriteBooks via enrichSavedBooks and syncFavoriteBooks', async () => {
      useBookshelfStore.setState({
        savedBooks: [
          {
            ...mockBooks[0],
            id: 79835,
            title: 'Volume #79835',
            authors: [{ name: 'Author, Classic', birth_year: 1810, death_year: 1880 }],
          },
        ],
        favoriteBooks: [
          {
            ...mockBooks[0],
            id: 79835,
            title: 'Volume #79835',
            authors: [{ name: 'Author, Classic', birth_year: 1810, death_year: 1880 }],
          },
        ],
        favoriteBookIds: [79835],
        recentBooks: [
          {
            ...mockBooks[0],
            id: 79835,
            title: 'Volume #79835',
            authors: [{ name: 'Author, Classic', birth_year: 1810, death_year: 1880 }],
          },
        ],
      });

      const healedBook = {
        ...mockBooks[0],
        id: 79835,
        title: 'The Restored Volume',
        authors: [{ name: 'Author, Classic', birth_year: 1810, death_year: 1880 }],
      };

      await useBookshelfStore.getState().enrichSavedBooks([healedBook]);
      expect(useBookshelfStore.getState().savedBooks[0].title).toBe('The Restored Volume');
      expect(useBookshelfStore.getState().recentBooks[0].title).toBe('The Restored Volume');
      expect(useBookshelfStore.getState().favoriteBooks[0].title).toBe('The Restored Volume');

      // Also verify syncFavoriteBooks directly heals placeholder titles & missing authors
      useBookshelfStore.setState({
        favoriteBooks: [
          {
            ...mockBooks[0],
            id: 79835,
            title: 'Volume #79835',
            authors: [],
          },
        ],
        favoriteBookIds: [79835],
      });
      useBookshelfStore.getState().syncFavoriteBooks([healedBook]);
      expect(useBookshelfStore.getState().favoriteBooks[0].title).toBe('The Restored Volume');
      expect(useBookshelfStore.getState().favoriteBooks[0].authors[0].name).toBe('Author, Classic');
    });

    it('supports numeric toggleFavoriteBook upsert/fallback and queues DELETE_BOOK on clearCustomShelfBooks error', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      useAuthStore.setState({
        user: { id: 'user-shelf-err' } as unknown as ReturnType<typeof useAuthStore.getState>['user'],
      });
      useBookshelfStore.setState({
        savedBooks: [{ ...mockBooks[0], id: 84, title: 'Frankenstein' }],
        cloudBookshelves: [
          { id: 'shelf-custom', user_id: 'user-shelf-err', name: 'Gothic', is_default: false, is_public: true, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          { bookshelf_id: 'shelf-custom', user_id: 'user-shelf-err', book_id: 84, created_at: '' },
        ],
      });

      const favUpsert = vi.fn().mockResolvedValue({ error: { message: 'Favorites write failed' } });
      const shelfDeleteEq2 = vi.fn().mockResolvedValue({ error: { message: 'Delete denied' } });
      mockFrom.mockImplementation((table: string) => {
        if (table === 'user_favorites') {
          return { upsert: favUpsert };
        }
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ eq: shelfDeleteEq2 }),
          }),
        };
      });

      await useBookshelfStore.getState().toggleFavoriteBook(84, 'user-shelf-err');
      expect(favUpsert).toHaveBeenCalledWith({ user_id: 'user-shelf-err', book_id: 84 });

      await useBookshelfStore.getState().clearCustomShelfBooks('shelf-custom');
      expect(shelfDeleteEq2).toHaveBeenCalledWith('user_id', 'user-shelf-err');
      expect(useBookshelfStore.getState().outbox).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'UPSERT_FAVORITE',
            payload: { user_id: 'user-shelf-err', book_id: 84 },
          }),
          expect.objectContaining({
            type: 'DELETE_BOOK',
            payload: { bookshelf_id: 'shelf-custom', book_id: 84, user_id: 'user-shelf-err' },
          }),
        ])
      );

      useAuthStore.setState({ user: null });
    });

    it('removes custom-shelf-only books via toggleSaveBook and syncs clearFavoriteBooks/clearSavedBooks deletions to Supabase', async () => {
      const book = mockBooks[0];
      useAuthStore.setState({ user: { id: 'user-bulk-1' } as any });

      const deleteMock = vi.fn(() => {
        const chain: any = {
          eq: vi.fn(() => chain),
          then: (resolve: (v: unknown) => unknown) => resolve({ error: null }),
        };
        return chain;
      });
      mockFrom.mockImplementation(() => ({
        delete: deleteMock,
      }));

      // 1. toggleSaveBook removes book stored only on a custom shelf
      useBookshelfStore.setState({
        savedBooks: [book],
        cloudBookshelves: [
          { id: 'shelf-gen', user_id: 'user-bulk-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
          { id: 'shelf-custom', user_id: 'user-bulk-1', name: 'Sci-Fi', is_default: false, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          { bookshelf_id: 'shelf-custom', user_id: 'user-bulk-1', book_id: book.id, created_at: '' },
        ],
        activeBookshelfId: null,
      });

      await useBookshelfStore.getState().toggleSaveBook(book, 'user-bulk-1');
      expect(useBookshelfStore.getState().savedBooks).toHaveLength(0);
      expect(useBookshelfStore.getState().cloudBookshelfItems).toHaveLength(0);
      expect(mockFrom).toHaveBeenCalledWith('bookshelf_items');

      // 2. clearSavedBooks clears cloudBookshelfItems for default shelf and deletes remotely
      useBookshelfStore.setState({
        savedBooks: [book],
        cloudBookshelves: [
          { id: 'shelf-gen', user_id: 'user-bulk-1', name: 'General', is_default: true, created_at: '', updated_at: '' },
        ],
        cloudBookshelfItems: [
          { bookshelf_id: 'shelf-gen', user_id: 'user-bulk-1', book_id: book.id, created_at: '' },
        ],
      });
      mockFrom.mockClear();
      await useBookshelfStore.getState().clearSavedBooks('user-bulk-1');
      expect(useBookshelfStore.getState().cloudBookshelfItems).toHaveLength(0);
      expect(mockFrom).toHaveBeenCalledWith('bookshelf_items');

      // 3. clearFavoriteBooks queues DELETE_FAVORITE on remote failure
      useBookshelfStore.setState({
        favoriteBooks: [book],
        favoriteBookIds: [book.id],
        deletedFavoriteBookIds: {},
        outbox: [],
      });
      mockFrom.mockImplementation(() => ({
        delete: () => ({
          eq: vi.fn().mockResolvedValue({ error: { message: 'offline' } }),
        }),
      }));
      await useBookshelfStore.getState().clearFavoriteBooks('user-bulk-1');
      expect(useBookshelfStore.getState().deletedFavoriteBookIds[book.id]).toBeDefined();
      expect(useBookshelfStore.getState().outbox).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'DELETE_FAVORITE',
            payload: { user_id: 'user-bulk-1', book_id: book.id },
          }),
        ])
      );

      useAuthStore.setState({ user: null });
    });

    it('Batch B (F-06): partialize excludes isSyncing, strips quotes while keeping subjects/bookshelves, and caps tombstones at 500', () => {
      const bloatedBook = {
        ...mockBooks[0],
        subjects: ['Fiction'],
        bookshelves: ['Classics'],
        quotes: [{ text: 'Long quote '.repeat(200), chapterIndex: 0, chapterPage: 1 }],
      } as unknown as typeof mockBooks[0];

      const oversizedTombstones: Record<number, string> = {};
      for (let i = 1; i <= 520; i++) {
        oversizedTombstones[i] = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
      }

      useBookshelfStore.setState({
        savedBooks: [bloatedBook],
        isSyncing: true,
        deletedBookIds: oversizedTombstones,
        deletedFavoriteBookIds: oversizedTombstones,
      });

      const persistApi = useBookshelfStore.persist;
      const persistedState = persistApi.getOptions().partialize!(useBookshelfStore.getState()) as Record<string, unknown>;
      expect('isSyncing' in persistedState).toBe(false);
      const saved = persistedState.savedBooks as Array<Record<string, unknown>>;
      expect(saved[0].quotes).toBeUndefined();
      expect(saved[0].subjects).toEqual(['Fiction']);
      expect(saved[0].bookshelves).toEqual(['Classics']);
      expect(Object.keys(persistedState.deletedBookIds as Record<string, string>)).toHaveLength(500);
      expect((persistedState.deletedBookIds as Record<string, string>)[1]).toBeUndefined();
      expect((persistedState.deletedBookIds as Record<string, string>)[520]).toBeDefined();
      expect(Object.keys(persistedState.deletedFavoriteBookIds as Record<string, string>)).toHaveLength(500);
    });

    it('covers rehydration sanitization of legacy cloud items, outbox, and clearSavedBooks delete failure queuing', async () => {
      // 1. onRehydrateStorage strips legacy properties from cloudBookshelfItems & resets isSyncing
      const rehydrateCb = useBookshelfStore.persist.getOptions().onRehydrateStorage?.({} as never);
      const mockRehydrated = {
        isSyncing: true,
        savedBooks: [{ ...mockBooks[0], quotes: [{ text: 'Strip me' }] }],
        favoriteBooks: [],
        recentBooks: [],
        readingQueue: [],
        deletedBookIds: {},
        deletedFavoriteBookIds: {},
        cloudBookshelfItems: [
          {
            id: 'legacy-row-id',
            bookshelf_id: 'shelf-1',
            user_id: 'u-reh',
            book_id: 1342,
            book_title: 'Legacy Title',
            added_at: '2026-01-01T00:00:00Z',
          },
        ],
        outbox: [],
      } as unknown as ReturnType<typeof useBookshelfStore.getState>;
      rehydrateCb?.(mockRehydrated, undefined);
      expect(mockRehydrated.isSyncing).toBe(false);
      expect('id' in (mockRehydrated.cloudBookshelfItems[0] as unknown as Record<string, unknown>)).toBe(false);
      expect(mockRehydrated.cloudBookshelfItems[0].created_at).toBe('2026-01-01T00:00:00Z');

      // 2. clearSavedBooks queues DELETE_BOOK on remote error
      useBookshelfStore.setState({
        savedBooks: [mockBooks[0]],
        favoriteBookIds: [],
        cloudBookshelves: [{ id: 'shelf-gen', user_id: 'u-del', name: 'General', is_default: true, is_public: true, created_at: '', updated_at: '' }],
        cloudBookshelfItems: [{ bookshelf_id: 'shelf-gen', user_id: 'u-del', book_id: mockBooks[0].id, created_at: '' }],
        deletedBookIds: {},
        outbox: [],
      });
      mockFrom.mockImplementation(() => ({
        delete: () => ({
          eq: () => ({
            eq: vi.fn().mockRejectedValue(new Error('Network down')),
          }),
        }),
      }));
      await useBookshelfStore.getState().clearSavedBooks('u-del');
      expect(useBookshelfStore.getState().outbox.some((a) => a.type === 'DELETE_BOOK')).toBe(true);

      // 3. addToQueue deduplicates, removeFromQueue removes, isInQueue reflects state
      useBookshelfStore.setState({ readingQueue: [] });
      useBookshelfStore.getState().addToQueue(mockBooks[0]);
      useBookshelfStore.getState().addToQueue(mockBooks[0]);
      expect(useBookshelfStore.getState().isInQueue(mockBooks[0].id)).toBe(true);
      expect(useBookshelfStore.getState().readingQueue).toHaveLength(1);
      useBookshelfStore.getState().removeFromQueue(mockBooks[0].id);
      expect(useBookshelfStore.getState().isInQueue(mockBooks[0].id)).toBe(false);
    });
  });
});



