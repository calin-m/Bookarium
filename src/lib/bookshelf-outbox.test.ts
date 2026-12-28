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
      lastCurationSyncAt: null,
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

    const cleanInsert: OutboxAction = {
      id: 'a4',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'INSERT_BOOK',
      payload: { bookshelf_id: 'shelf-1', user_id: 'u1', book_id: 1342 },
    };
    expect(sanitizeBookshelfOutboxAction(cleanInsert)).toBe(cleanInsert);

    const cleanFav: OutboxAction = {
      id: 'a5',
      timestamp: '2026-01-01T00:00:00Z',
      type: 'UPSERT_FAVORITE',
      payload: { user_id: 'u1', book_id: 84 },
    };
    expect(sanitizeBookshelfOutboxAction(cleanFav)).toBe(cleanFav);

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a6',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'INSERT_BOOK',
        payload: { bookshelf_id: 's1', user_id: 'u1', book_id: 1, book_authors: ['Author'] },
      } as unknown as OutboxAction).payload
    ).toEqual({ bookshelf_id: 's1', user_id: 'u1', book_id: 1 });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a7',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'UPSERT_FAVORITE',
        payload: { user_id: 'u1', book_id: 2, book_title: 'Legacy Title' },
      } as unknown as OutboxAction).payload
    ).toEqual({ user_id: 'u1', book_id: 2 });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a8',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'UPSERT_CURATION',
        payload: {
          user_id: 'u1',
          book_id: 42,
          rating: 5,
          reading_status: 'finished',
          updated_at: '2026-02-01T00:00:00Z',
          created_at: 'spoofed-created',
          is_admin: true,
        },
      } as unknown as OutboxAction).payload
    ).toEqual({
      user_id: 'u1',
      book_id: 42,
      rating: 5,
      reading_status: 'finished',
      updated_at: '2026-02-01T00:00:00Z',
    });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a9',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'DELETE_BOOK',
        payload: { bookshelf_id: 's1', book_id: 9, user_id: 'u1', extra: 'drop' },
      } as unknown as OutboxAction).payload
    ).toEqual({ bookshelf_id: 's1', book_id: 9, user_id: 'u1' });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a10',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'DELETE_FAVORITE',
        payload: { user_id: 'u1', book_id: 9, extra: 'drop' },
      } as unknown as OutboxAction).payload
    ).toEqual({ user_id: 'u1', book_id: 9 });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a11',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'DELETE_CURATION',
        payload: { user_id: 'u1', book_id: 9, extra: 'drop' },
      } as unknown as OutboxAction).payload
    ).toEqual({ user_id: 'u1', book_id: 9 });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a12',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'MOVE_BOOK',
        payload: { user_id: 'u1', book_id: 9, bookshelf_id: 's2', extra: 'drop' },
      } as unknown as OutboxAction).payload
    ).toEqual({ user_id: 'u1', book_id: 9, bookshelf_id: 's2' });

    expect(
      sanitizeBookshelfOutboxAction({
        id: 'a13',
        timestamp: '2026-01-01T00:00:00Z',
        type: 'UPDATE_SHELF',
        payload: { shelf_id: 's2', user_id: 'u1', name: 'Classics', is_public: true, extra: 'drop' },
      } as unknown as OutboxAction).payload
    ).toEqual({ shelf_id: 's2', user_id: 'u1', name: 'Classics', is_public: true });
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
      {
        id: '3',
        timestamp: '',
        type: 'UPSERT_CURATION',
        payload: {
          user_id: 'u1',
          book_id: 11,
          rating: 5,
          created_at: 'spoofed-created',
          unexpected_col: 'strip-me',
        },
      } as unknown as OutboxAction,
      { id: '4', timestamp: '', type: 'MOVE_BOOK', payload: { user_id: 'u1', book_id: 11, bookshelf_id: 's2' } },
      { id: '5', timestamp: '', type: 'UPDATE_SHELF', payload: { shelf_id: 's2', user_id: 'u1', name: 'Poetry', is_public: false } },
      { id: '6', timestamp: '', type: 'DELETE_FAVORITE', payload: { user_id: 'u1', book_id: 84 } },
      { id: '7', timestamp: '', type: 'DELETE_CURATION', payload: { user_id: 'u1', book_id: 84 } },
    ];

    await executeFlushOutbox('u1', get, set);

    expect(upsertSpy).toHaveBeenCalledTimes(3);
    expect(upsertSpy).toHaveBeenCalledWith(
      { user_id: 'u1', book_id: 11, rating: 5 },
      { onConflict: 'user_id,book_id' }
    );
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

  it('scopes DELETE_BOOK by optional user_id, supports single-field UPDATE_SHELF updates, and ignores unknown action types', async () => {
    const updateEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateEq1 = vi.fn().mockReturnValue({ eq: updateEq2 });
    const updateSpy = vi.fn().mockReturnValue({ eq: updateEq1 });
    const deleteUserEqMock = vi.fn().mockResolvedValue({ error: null });
    const deleteChainWithUser = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: deleteUserEqMock,
        }),
      }),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelf_items') {
        return {
          delete: deleteChainWithUser,
        };
      }
      return {
        update: updateSpy,
      };
    });

    state.outbox = [
      { id: 'u-del', timestamp: '', type: 'DELETE_BOOK', payload: { bookshelf_id: 's1', book_id: 84, user_id: 'u1' } },
      { id: 'u-name', timestamp: '', type: 'UPDATE_SHELF', payload: { shelf_id: 's1', user_id: 'u1', name: 'Philosophy' } },
      { id: 'u-pub', timestamp: '', type: 'UPDATE_SHELF', payload: { shelf_id: 's2', user_id: 'u1', is_public: true } },
      { id: 'u-unknown', timestamp: '', type: 'LEGACY_REMOVED_ACTION', payload: {} } as unknown as OutboxAction,
    ];

    await executeFlushOutbox('u1', get, set);

    expect(deleteUserEqMock).toHaveBeenCalledWith('user_id', 'u1');
    expect(updateSpy).toHaveBeenCalledWith({ name: 'Philosophy' });
    expect(updateSpy).toHaveBeenCalledWith({ is_public: true });
    expect(state.outbox).toEqual([]);

    // DELETE_BOOK without user_id settles on 2-eq chain
    const deleteBookOnlyMock = vi.fn().mockResolvedValue({ error: null });
    mockFrom.mockReturnValueOnce({
      delete: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: deleteBookOnlyMock,
        }),
      }),
    });
    state.outbox = [
      { id: 'u-del-no-uid', timestamp: '', type: 'DELETE_BOOK', payload: { bookshelf_id: 's1', book_id: 99 } },
    ];
    await executeFlushOutbox('u1', get, set);
    expect(deleteBookOnlyMock).toHaveBeenCalledWith('book_id', 99);
    expect(state.outbox).toEqual([]);
  });
});
