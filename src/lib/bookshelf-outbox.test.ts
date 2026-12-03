import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sanitizeBookshelfOutboxAction,
  executeFlushOutbox,
  invalidateBookshelfSyncCooldown,
  markBookshelfOutboxDirty,
  bookshelfSyncController,
  type BookshelfSyncSlice,
  type OutboxAction,
} from './bookshelf-outbox';

const mockFrom = vi.fn();
const mockGetSession = vi.fn();

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
    auth: {
      getSession: mockGetSession,
    },
  }),
}));

describe('bookshelf-outbox', () => {
  let state: BookshelfSyncSlice;
  const get = () => state;
  const set = (partial: Partial<BookshelfSyncSlice>) => {
    state = { ...state, ...partial };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: 'tok-1', user: { id: 'u1' } } },
      error: null,
    });
    state = {
      savedBooks: [],
      favoriteBooks: [],
      favoriteBookIds: [],
      bookRatings: {},
      bookStatuses: {},
      curationHistory: {},
      deletedBookIds: {},
      deletedFavoriteBookIds: {},
      lastFavoritesSyncAt: null,
      lastBookshelfSyncAt: null,
      cloudBookshelves: [],
      cloudBookshelfItems: [],
      activeBookshelfId: null,
      isSyncing: false,
      outbox: [],
      flushOutbox: async () => {},
    };
  });

  it('strips retired bibliographic columns from INSERT_BOOK and UPSERT_FAVORITE actions', () => {
    const legacyInsert = {
      id: 'a1',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'INSERT_BOOK',
      payload: {
        bookshelf_id: 'shelf-1',
        user_id: 'u1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        book_authors: ['Jane Austen'],
        cover_url: 'https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg',
      },
    } as unknown as OutboxAction;

    expect(sanitizeBookshelfOutboxAction(legacyInsert)).toEqual({
      id: 'a1',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'INSERT_BOOK',
      payload: {
        bookshelf_id: 'shelf-1',
        user_id: 'u1',
        book_id: 1342,
      },
    });

    const legacyFav = {
      id: 'a2',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'UPSERT_FAVORITE',
      payload: {
        user_id: 'u1',
        book_id: 84,
        cover_url: 'https://example.com/c.jpg',
      },
    } as unknown as OutboxAction;

    expect(sanitizeBookshelfOutboxAction(legacyFav)).toEqual({
      id: 'a2',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'UPSERT_FAVORITE',
      payload: {
        user_id: 'u1',
        book_id: 84,
      },
    });

    const cleanDelete: OutboxAction = {
      id: 'a3',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'DELETE_BOOK',
      payload: { bookshelf_id: 'shelf-1', book_id: 1342 },
    };
    expect(sanitizeBookshelfOutboxAction(cleanDelete)).toBe(cleanDelete);
  });

  it('dispatches all outbox mutation types and retains only failed items', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const updateEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
    const updateSpy = vi.fn().mockReturnValue({ eq: updateEq1 });
    const deleteEq2Ok = vi.fn().mockResolvedValue({ error: null });
    const deleteEq2Fail = vi.fn().mockResolvedValue({ error: new Error('Temporary failure') });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'user_book_curation') {
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ eq: deleteEq2Fail }),
          }),
          upsert: upsertSpy,
        };
      }
      return {
        upsert: upsertSpy,
        update: updateSpy,
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ eq: deleteEq2Ok }),
        }),
      };
    });

    state.outbox = [
      { id: '1', timestamp: '', type: 'INSERT_BOOK', payload: { bookshelf_id: 's1', user_id: 'u1', book_id: 11 } },
      { id: '2', timestamp: '', type: 'UPSERT_FAVORITE', payload: { user_id: 'u1', book_id: 11 } },
      { id: '3', timestamp: '', type: 'UPSERT_CURATION', payload: { user_id: 'u1', book_id: 11, rating: 5 } },
      { id: '4', timestamp: '', type: 'MOVE_BOOK', payload: { user_id: 'u1', book_id: 11, bookshelf_id: 's2' } },
      { id: '5', timestamp: '', type: 'UPDATE_SHELF', payload: { shelf_id: 's2', user_id: 'u1', name: 'Poetry', is_public: false } },
      { id: '6', timestamp: '', type: 'DELETE_FAVORITE', payload: { user_id: 'u1', book_id: 84 } },
      { id: '7', timestamp: '', type: 'DELETE_CURATION', payload: { user_id: 'u1', book_id: 84 } },
    ];

    await executeFlushOutbox('u1', get, set);

    expect(upsertSpy).toHaveBeenCalledTimes(3);
    expect(updateSpy).toHaveBeenCalledWith({ bookshelf_id: 's2' });
    expect(updateSpy).toHaveBeenCalledWith({ name: 'Poetry', is_public: false });
    expect(state.outbox).toHaveLength(1);
    expect(state.outbox[0].id).toBe('7');
  });

  it('aborts flush when active cloud session verification fails and exposes cooldown helpers', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    state.outbox = [
      { id: '1', timestamp: '', type: 'DELETE_BOOK', payload: { bookshelf_id: 's1', book_id: 1342 } },
    ];

    await executeFlushOutbox('u1', get, set);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(state.outbox).toHaveLength(1);

    bookshelfSyncController.markSynced('u1');
    expect(bookshelfSyncController.canSkipPassiveSync('u1', 15_000, false)).toBe(true);
    invalidateBookshelfSyncCooldown('u1');
    expect(bookshelfSyncController.canSkipPassiveSync('u1', 15_000, false)).toBe(false);
    expect(() => markBookshelfOutboxDirty('u1')).not.toThrow();
  });
});
