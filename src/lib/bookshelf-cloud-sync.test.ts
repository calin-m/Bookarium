import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  applyDeterministicItemOrdering,
  enrichNonRegressiveCatalogBook,
  mergeCloudBookWithLocal,
  executeFlushOutbox,
  executeBookshelfCloudSync,
  executeCreateCloudBookshelf,
  executeUpdateCloudBookshelf,
  executeUpdateBookshelfPrivacy,
  executeDeleteCloudBookshelf,
  executeMoveBookToShelf,
  executeMigrateLocalBooksToCloud,
  invalidateBookshelfSyncCooldown,
  markBookshelfOutboxDirty,
  shouldTombstoneDeleteRemoteRow,
  type BookshelfSyncSlice,
} from './bookshelf-cloud-sync';

const mockFrom = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

describe('bookshelf-cloud-sync', () => {
  let state: BookshelfSyncSlice;
  const get = () => state;
  const set = (partial: Partial<BookshelfSyncSlice>) => {
    state = { ...state, ...partial };
  };

  beforeEach(() => {
    vi.clearAllMocks();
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

  it('applies deterministic item ordering when order method is single-level or chainable', () => {
    const secondOrder = vi.fn().mockReturnValue('ordered-twice');
    const firstOrder = vi.fn().mockReturnValue({ order: secondOrder });
    const res1 = applyDeterministicItemOrdering({ order: firstOrder });
    expect(firstOrder).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(secondOrder).toHaveBeenCalledWith('book_id', { ascending: true });
    expect(res1).toBe('ordered-twice');

    const singleOrder = vi.fn().mockReturnValue('ordered-once');
    expect(applyDeterministicItemOrdering({ order: singleOrder })).toBe('ordered-once');

    const noOrder = {};
    expect(applyDeterministicItemOrdering(noOrder)).toBe(noOrder);
  });

  it('flushes outbox actions and retains only actions that fail', async () => {
    const queuedDuringFlush = {
      id: '3',
      timestamp: '',
      type: 'DELETE_FAVORITE' as const,
      payload: { user_id: 'u1', book_id: 1342 },
    };
    state.outbox = [
      {
        id: '1',
        timestamp: '',
        type: 'DELETE_BOOK',
        payload: { bookshelf_id: 's1', book_id: 1342 },
      },
      {
        id: '2',
        timestamp: '',
        type: 'DELETE_CURATION',
        payload: { user_id: 'u1', book_id: 84 },
      },
    ];
    state.queueOutboxAction = (action) => {
      state.outbox = [...state.outbox, { ...action, id: queuedDuringFlush.id, timestamp: queuedDuringFlush.timestamp }];
    };

    const deleteBookEqBook = vi.fn().mockImplementation(() =>
      Promise.resolve().then(() => {
        state.queueOutboxAction?.(queuedDuringFlush);
        return { error: null };
      })
    );
    const deleteBookEqShelf = vi.fn().mockReturnValue({ eq: deleteBookEqBook });
    const deleteCurationEqBook = vi.fn().mockResolvedValue({ error: new Error('DB fail') });
    const deleteCurationEqUser = vi.fn().mockReturnValue({ eq: deleteCurationEqBook });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelf_items') {
        return {
          delete: () => ({
            eq: deleteBookEqShelf,
          }),
        };
      }
      return {
        delete: () => ({
          eq: deleteCurationEqUser,
        }),
      };
    });

    await executeFlushOutbox('u1', get, set);
    expect(deleteBookEqShelf).toHaveBeenCalledWith('bookshelf_id', 's1');
    expect(deleteBookEqBook).toHaveBeenCalledWith('book_id', 1342);
    expect(deleteCurationEqUser).toHaveBeenCalledWith('user_id', 'u1');
    expect(deleteCurationEqBook).toHaveBeenCalledWith('book_id', 84);
    expect(state.outbox.map((action) => action.id)).toEqual(['2', '3']);
  });

  it('discards stale cross-account outbox actions whose payload.user_id does not match the active userId without calling Supabase', async () => {
    state.outbox = [
      {
        id: 'stale-other-user',
        timestamp: '',
        type: 'UPSERT_CURATION',
        payload: { user_id: 'other-user-id', book_id: 1342, rating: 5 },
      },
    ];

    await executeFlushOutbox('active-user-id', get, set);
    expect(mockFrom).not.toHaveBeenCalled();
    expect(state.outbox).toHaveLength(0);
  });

  it('resets syncing state when flushing the outbox rejects', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    state.flushOutbox = vi.fn().mockRejectedValue(new Error('Outbox flush failed'));

    await executeBookshelfCloudSync('u1', get, set);

    expect(state.isSyncing).toBe(false);
    vi.unstubAllGlobals();
  });

  it('executes custom shelf creation, rename, privacy toggle, move, migration, and deletion', async () => {
    // Reject invalid shelf names
    expect(await executeCreateCloudBookshelf('  ', 'u1', true, get, set)).toBeNull();
    expect(await executeCreateCloudBookshelf('General', 'u1', true, get, set)).toBeNull();

    // Create shelf
    const insertSpy = vi.fn().mockReturnValue({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: { id: 'shelf-2', user_id: 'u1', name: 'Poetry', is_default: false, is_public: true },
            error: null,
          }),
      }),
    });
    const updateEq2Spy = vi.fn().mockResolvedValue({ error: null });
    const updateEq1Spy = vi.fn().mockReturnValue({ eq: updateEq2Spy });
    const updateSpy = vi.fn().mockReturnValue({ eq: updateEq1Spy });
    const deleteEq2Spy = vi.fn().mockResolvedValue({ error: null });
    const deleteEq1Spy = vi.fn().mockReturnValue({ eq: deleteEq2Spy });
    const deleteSpy = vi.fn().mockReturnValue({ eq: deleteEq1Spy });
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockReturnValue({
      insert: insertSpy,
      update: updateSpy,
      delete: deleteSpy,
      upsert: upsertSpy,
    });

    const created = await executeCreateCloudBookshelf('Poetry', 'u1', true, get, set);
    expect(created?.name).toBe('Poetry');
    expect(state.activeBookshelfId).toBe('shelf-2');
    expect(insertSpy).toHaveBeenCalledWith({
      user_id: 'u1',
      name: 'Poetry',
      is_default: false,
      is_public: true,
    });

    // Rename shelf
    const renamed = await executeUpdateCloudBookshelf('shelf-2', 'Epic Poetry', 'u1', false, get, set);
    expect(renamed).toBe(true);
    expect(state.cloudBookshelves[0].name).toBe('Epic Poetry');
    expect(state.cloudBookshelves[0].is_public).toBe(false);
    expect(updateSpy).toHaveBeenCalledWith({ name: 'Epic Poetry', is_public: false });
    expect(updateEq1Spy).toHaveBeenCalledWith('id', 'shelf-2');
    expect(updateEq2Spy).toHaveBeenCalledWith('user_id', 'u1');

    // Privacy toggle
    const privUpdated = await executeUpdateBookshelfPrivacy('shelf-2', true, 'u1', get, set);
    expect(privUpdated).toBe(true);
    expect(state.cloudBookshelves[0].is_public).toBe(true);
    expect(updateSpy).toHaveBeenCalledWith({ is_public: true });

    // Move book to shelf
    const moved = await executeMoveBookToShelf(1342, 'shelf-2', 'u1', get, set);
    expect(moved).toBe(true);
    expect(state.cloudBookshelfItems).toHaveLength(1);
    expect(updateSpy).toHaveBeenCalledWith({ bookshelf_id: 'shelf-2' });
    expect(updateEq1Spy).toHaveBeenCalledWith('book_id', 1342);
    expect(updateEq2Spy).toHaveBeenCalledWith('user_id', 'u1');

    // Migrate local books
    state.savedBooks = [{ id: 1342, title: 'Pride and Prejudice', authors: [], translators: [], subjects: [], bookshelves: [], languages: ['en'], copyright: false, media_type: 'Text', formats: {}, download_count: 1 }];
    state.favoriteBooks = state.savedBooks;
    await executeMigrateLocalBooksToCloud('u1', get, set);
    expect(state.lastFavoritesSyncAt).not.toBeNull();
    expect(upsertSpy).toHaveBeenCalledWith(expect.any(Array), { onConflict: 'bookshelf_id,book_id' });
    expect(upsertSpy).toHaveBeenCalledWith(expect.any(Array), { onConflict: 'user_id,book_id' });

    // Delete shelf
    const deleted = await executeDeleteCloudBookshelf('shelf-2', 'u1', get, set);
    expect(deleted).toBe(true);
    expect(state.cloudBookshelves).toHaveLength(0);
    expect(deleteEq1Spy).toHaveBeenCalledWith('id', 'shelf-2');
    expect(deleteEq2Spy).toHaveBeenCalledWith('user_id', 'u1');
  });

  it('dispatches all 6 outbox action types and handles empty outbox', async () => {
    await executeFlushOutbox('u1', get, set);
    expect(mockFrom).not.toHaveBeenCalled();

    state.outbox = [
      { id: 'a1', timestamp: '', type: 'DELETE_FAVORITE', payload: { user_id: 'u1', book_id: 1342 } },
      {
        id: 'a2',
        timestamp: '',
        type: 'INSERT_BOOK',
        payload: {
          bookshelf_id: 's1',
          user_id: 'u1',
          book_id: 1342,
          // Simulate legacy pre-Tier-2B persisted outbox metadata that must be stripped before upsert
          book_title: 'Pride',
          book_authors: ['Austen'],
          cover_url: null,
        } as unknown as { bookshelf_id: string; user_id: string; book_id: number },
      },
      {
        id: 'a3',
        timestamp: '',
        type: 'UPSERT_FAVORITE',
        payload: {
          user_id: 'u1',
          book_id: 1342,
          book_title: 'Pride',
          book_authors: ['Austen'],
          cover_url: null,
        } as unknown as { user_id: string; book_id: number },
      },
      {
        id: 'a4',
        timestamp: '',
        type: 'UPSERT_CURATION',
        payload: {
          user_id: 'u1',
          book_id: 1342,
          rating: 5,
          reading_status: 'finished',
        },
      },
    ];

    const delFavEqBook = vi.fn().mockResolvedValue({ error: null });
    const delFavEqUser = vi.fn().mockReturnValue({ eq: delFavEqBook });
    const outboxUpsertSpy = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockReturnValue({
      delete: () => ({
        eq: delFavEqUser,
      }),
      upsert: outboxUpsertSpy,
    });

    await executeFlushOutbox('u1', get, set);
    expect(state.outbox).toHaveLength(0);
    expect(delFavEqUser).toHaveBeenCalledWith('user_id', 'u1');
    expect(delFavEqBook).toHaveBeenCalledWith('book_id', 1342);
    expect(outboxUpsertSpy).toHaveBeenCalledWith(
      { bookshelf_id: 's1', user_id: 'u1', book_id: 1342 },
      { onConflict: 'bookshelf_id,book_id' }
    );
    expect(outboxUpsertSpy).toHaveBeenCalledWith(
      { user_id: 'u1', book_id: 1342 },
      { onConflict: 'user_id,book_id' }
    );
    expect(outboxUpsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: 'u1', book_id: 1342, rating: 5, reading_status: 'finished' }),
      { onConflict: 'user_id,book_id' }
    );
  });

  it('synchronizes shelves, tombstones, favorites, and LWW curation in executeBookshelfCloudSync', async () => {
    await executeBookshelfCloudSync('', get, set);
    expect(mockFrom).not.toHaveBeenCalled();

    // Case 1: User has existing shelves, tombstoned book & favorite, and mixed LWW curations
    state.savedBooks = [
      {
        id: 2701,
        title: 'Moby Dick',
        authors: [],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 10,
      },
    ];
    state.favoriteBooks = state.savedBooks;
    state.deletedBookIds = { 999: '2026-10-01T00:00:00Z' };
    state.deletedFavoriteBookIds = { 888: '2026-10-01T00:00:00Z' };
    state.bookRatings = { 1342: 5, 84: 4, 2701: 5 };
    state.bookStatuses = { 1342: 'finished', 84: 'currently_reading', 2701: 'want_to_read' };
    state.curationHistory = {
      1342: '2026-10-01T00:00:00Z', // Older than remote -> remote wins (clears rating/status)
      84: '2026-10-20T00:00:00Z',   // Newer than remote -> local wins (pushed to cloud)
    };

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { id: 's-def', user_id: 'u1', name: 'General', is_default: true },
                    { id: 's-def', user_id: 'u1', name: 'General', is_default: true }, // duplicate ID
                  ],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { id: 'bi-1', bookshelf_id: 's-def', user_id: 'u1', book_id: 1342, book_title: 'Pride', book_authors: ['Austen'] },
                    { id: 'bi-del', bookshelf_id: 's-def', user_id: 'u1', book_id: 999, book_title: 'Deleted', book_authors: [] },
                  ],
                  error: null,
                }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { user_id: 'u1', book_id: 1342, book_title: 'Pride', book_authors: ['Austen'] },
                    { user_id: 'u1', book_id: 888, book_title: 'Deleted Fav', book_authors: [] },
                  ],
                  error: null,
                }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  {
                    user_id: 'u1',
                    book_id: 1342,
                    rating: null,
                    reading_status: null,
                    updated_at: '2026-10-10T00:00:00Z',
                  },
                  {
                    user_id: 'u1',
                    book_id: 84,
                    rating: 2,
                    reading_status: 'want_to_read',
                    updated_at: '2026-10-05T00:00:00Z',
                  },
                ],
                error: null,
              }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u1', get, set);
    expect(state.cloudBookshelves).toHaveLength(1);
    expect(state.savedBooks.map((b) => b.id)).toEqual([1342, 2701]);
    expect(state.favoriteBookIds).toEqual([1342, 2701]);
    expect(state.bookRatings[1342]).toBeUndefined();
    expect(state.bookRatings[84]).toBe(4);
    expect(state.bookRatings[2701]).toBe(5);

    // Case 2: User has NO existing shelves (creates default 'General' shelf) and subsequent sync with lastBookshelfSyncAt set
    state.lastBookshelfSyncAt = null;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: { id: 's-new-def', user_id: 'u1', name: 'General', is_default: true },
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          upsert: () => Promise.resolve({ error: null }),
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'bi-1', bookshelf_id: 's-new-def', user_id: 'u1', book_id: 1342, book_title: 'Pride', book_authors: [] }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [], error: null }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u1', get, set);
    expect(state.activeBookshelfId).toBe('s-new-def');
  });

  it('covers shelf deletion reassignment to defaultShelf, moveBookToShelf existing item & error fallback, and validation guards', async () => {
    expect(await executeUpdateCloudBookshelf('', 'Name', 'u1', true, get, set)).toBe(false);
    expect(await executeUpdateBookshelfPrivacy('', true, 'u1', get, set)).toBe(false);
    expect(await executeDeleteCloudBookshelf('', 'u1', get, set)).toBe(false);
    expect(await executeMoveBookToShelf(0, '', 'u1', get, set)).toBe(false);

    state.cloudBookshelves = [
      { id: 's-def', user_id: 'u1', name: 'General', is_default: true, created_at: '', updated_at: '' },
      { id: 's-custom', user_id: 'u1', name: 'Custom', is_default: false, created_at: '', updated_at: '' },
    ];
    state.cloudBookshelfItems = [
      {
        bookshelf_id: 's-def',
        user_id: 'u1',
        book_id: 1342,
        created_at: '',
      },
    ];
    state.savedBooks = [
      {
        id: 84,
        title: 'Frankenstein',
        authors: [],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 1,
      },
    ];

    const insertSpy = vi.fn().mockResolvedValue({ error: null });
    const reassignUpdateEq2 = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Row missing') })
      .mockResolvedValue({ error: null });
    const reassignUpdateEq1 = vi.fn().mockReturnValue({ eq: reassignUpdateEq2 });
    const reassignUpdateSpy = vi.fn().mockReturnValue({ eq: reassignUpdateEq1 });
    mockFrom.mockReturnValue({
      update: reassignUpdateSpy,
      insert: insertSpy,
      delete: () => ({
        eq: () => ({
          eq: () => Promise.resolve({ error: null }),
        }),
      }),
    });

    // Move existing item (1342) to s-custom
    await executeMoveBookToShelf(1342, 's-custom', 'u1', get, set);
    expect(state.cloudBookshelfItems.find((i) => i.book_id === 1342)?.bookshelf_id).toBe('s-custom');

    // Move non-existing item (84) where update returns error -> falls back to insert
    await executeMoveBookToShelf(84, 's-custom', 'u1', get, set);
    expect(insertSpy).toHaveBeenCalled();

    // Delete s-custom -> reassigns items on s-custom to s-def
    await executeDeleteCloudBookshelf('s-custom', 'u1', get, set);
    expect(reassignUpdateSpy).toHaveBeenCalledWith({ bookshelf_id: 's-def' });
    expect(reassignUpdateEq1).toHaveBeenCalledWith('bookshelf_id', 's-custom');
    expect(reassignUpdateEq2).toHaveBeenCalledWith('user_id', 'u1');
    expect(state.cloudBookshelfItems.every((i) => i.bookshelf_id === 's-def')).toBe(true);
  });

  it('dispatches MOVE_BOOK and UPDATE_SHELF outbox actions and handles offline / error outbox queuing', async () => {
    const queued: unknown[] = [];
    state.queueOutboxAction = (action) => {
      queued.push(action);
    };
    state.cloudBookshelves = [
      { id: 's-1', user_id: 'u1', name: 'Poetry', is_default: false, is_public: true, created_at: '', updated_at: '' },
      { id: 's-2', user_id: 'u1', name: 'Drama', is_default: false, is_public: false, created_at: '', updated_at: '' },
    ];

    state.outbox = [
      {
        id: 'm1',
        timestamp: '',
        type: 'MOVE_BOOK',
        payload: { user_id: 'u1', book_id: 1342, bookshelf_id: 's-1' },
      },
      {
        id: 'u1',
        timestamp: '',
        type: 'UPDATE_SHELF',
        payload: { shelf_id: 's-1', user_id: 'u1', name: 'Modern Poetry', is_public: false },
      },
    ];

    const moveAndUpdateEq2 = vi.fn().mockResolvedValue({ error: null });
    const moveAndUpdateEq1 = vi.fn().mockReturnValue({ eq: moveAndUpdateEq2 });
    const moveAndUpdateSpy = vi.fn().mockReturnValue({ eq: moveAndUpdateEq1 });

    mockFrom.mockReturnValue({
      update: moveAndUpdateSpy,
    });

    await executeFlushOutbox('u1', get, set);
    expect(state.outbox).toHaveLength(0);
    expect(moveAndUpdateSpy).toHaveBeenCalledWith({ bookshelf_id: 's-1' });
    expect(moveAndUpdateEq1).toHaveBeenCalledWith('book_id', 1342);
    expect(moveAndUpdateEq2).toHaveBeenCalledWith('user_id', 'u1');
    expect(moveAndUpdateSpy).toHaveBeenCalledWith({ name: 'Modern Poetry', is_public: false });
    expect(moveAndUpdateEq1).toHaveBeenCalledWith('id', 's-1');

    // Offline queuing for executeBookshelfCloudSync, executeUpdateCloudBookshelf, executeUpdateBookshelfPrivacy, executeMoveBookToShelf
    vi.stubGlobal('navigator', { onLine: false });
    await executeBookshelfCloudSync('u1', get, set);
    expect(state.isSyncing).toBe(false);

    expect(await executeUpdateCloudBookshelf('s-1', 'Offline Poetry', 'u1', true, get, set)).toBe(true);
    expect(state.cloudBookshelves.find((s) => s.id === 's-1')?.name).toBe('Offline Poetry');
    expect(await executeUpdateBookshelfPrivacy('s-1', false, 'u1', get, set)).toBe(true);
    expect(state.cloudBookshelves.find((s) => s.id === 's-1')?.is_public).toBe(false);
    expect(await executeMoveBookToShelf(9999, 's-1', 'u1', get, set)).toBe(true);
    expect(queued).toHaveLength(3);

    vi.stubGlobal('navigator', { onLine: true });

    // Network exception catch blocks queuing outbox actions
    mockFrom.mockImplementation(() => {
      throw new Error('Network disconnected');
    });
    expect(await executeUpdateCloudBookshelf('s-1', 'Catch Poetry', 'u1', undefined, get, set)).toBe(true);
    expect(await executeUpdateBookshelfPrivacy('s-1', true, 'u1', get, set)).toBe(true);
    expect(await executeMoveBookToShelf(1342, 's-2', 'u1', get, set)).toBe(true);
    expect(queued).toHaveLength(6);

    vi.unstubAllGlobals();
  });

  it('handles subsequent cloud sync (authoritative mode), __downloaded__ active shelf preservation, and query error branches', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    state.activeBookshelfId = '__downloaded__';
    state.lastBookshelfSyncAt = '2026-10-01T00:00:00Z';
    state.lastFavoritesSyncAt = '2026-10-01T00:00:00Z';

    // First pass: trigger itemsError and favoritesError + remote curation with non-null rating & status
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 's-def', user_id: 'u1', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: null, error: new Error('Items query error') }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: null, error: new Error('Favorites query error') }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  {
                    user_id: 'u1',
                    book_id: 1342,
                    rating: 5,
                    reading_status: 'finished',
                    updated_at: '2026-10-15T00:00:00Z',
                  },
                ],
                error: null,
              }),
          }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u1', get, set);
    expect(state.activeBookshelfId).toBe('__downloaded__');
    expect(state.bookRatings[1342]).toBe(5);
    expect(state.bookStatuses[1342]).toBe('finished');
    expect(consoleErrorSpy).toHaveBeenCalledTimes(2);

    state.activeBookshelfId = '__favorites__';
    await executeBookshelfCloudSync('u1', get, set);
    expect(state.activeBookshelfId).toBe('__favorites__');
    state.activeBookshelfId = '__downloaded__';

    // Second pass: authoritative sync when lastBookshelfSyncAt & lastFavoritesSyncAt are set and queries succeed
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 's-def', user_id: 'u1', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'bi-1', bookshelf_id: 's-def', user_id: 'u1', book_id: 84, book_title: 'Frankenstein', book_authors: ['Shelley'] }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ user_id: 'u1', book_id: 84, book_title: 'Frankenstein', book_authors: ['Shelley'] }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [], error: null }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u1', get, set);
    expect(state.savedBooks.map((b) => b.id)).toEqual([84]);
    expect(state.favoriteBookIds).toEqual([84]);

    consoleErrorSpy.mockRestore();
  });

  it('preserves rich local metadata in mergeCloudBookWithLocal, deduplicates multi-shelf books, and coalesces concurrent syncs', async () => {
    const cloudBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Jane Austen', birth_year: null, death_year: null }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: { 'image/jpeg': 'https://cloud.example/cover.jpg' },
      download_count: 0,
    };
    const localBook = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [{ name: 'Translator', birth_year: 1800, death_year: 1870 }],
      subjects: ['Domestic fiction', 'Courtship -- Fiction'],
      bookshelves: ['Best Books Ever Listings'],
      languages: ['en', 'fr'],
      copyright: false,
      media_type: 'Text',
      formats: {
        'text/plain; charset=utf-8': 'https://www.gutenberg.org/ebooks/1342.txt.utf-8',
        'image/jpeg': 'https://local.example/cover.jpg',
      },
      download_count: 54210,
    };

    expect(mergeCloudBookWithLocal(cloudBook, undefined)).toBe(cloudBook);
    const merged = mergeCloudBookWithLocal(cloudBook, localBook);
    expect(merged.authors[0].birth_year).toBe(1775);
    expect(merged.subjects).toEqual(['Domestic fiction', 'Courtship -- Fiction']);
    expect(merged.bookshelves).toEqual(['Best Books Ever Listings']);
    expect(merged.translators).toHaveLength(1);
    expect(merged.languages).toEqual(['en', 'fr']);
    expect(merged.download_count).toBe(54210);
    expect(merged.formats['text/plain; charset=utf-8']).toBe('https://www.gutenberg.org/ebooks/1342.txt.utf-8');
    expect(merged.formats['image/jpeg']).toBe('https://cloud.example/cover.jpg');

    state.savedBooks = [localBook];
    state.lastBookshelfSyncAt = '2026-10-01T00:00:00Z';

    let selectCount = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () => {
                selectCount++;
                return Promise.resolve({
                  data: [
                    { id: 's-def', user_id: 'u1', name: 'General', is_default: true },
                    { id: 's-custom', user_id: 'u1', name: 'Classics', is_default: false },
                  ],
                  error: null,
                });
              },
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { id: 'bi-1', bookshelf_id: 's-def', user_id: 'u1', book_id: 1342, book_title: 'Pride and Prejudice', book_authors: ['Jane Austen'] },
                    { id: 'bi-2', bookshelf_id: 's-custom', user_id: 'u1', book_id: 1342, book_title: 'Pride and Prejudice', book_authors: ['Jane Austen'] },
                  ],
                  error: null,
                }),
            }),
          }),
        };
      }
      return {};
    });

    await Promise.all([
      executeBookshelfCloudSync('u1', get, set),
      executeBookshelfCloudSync('u1', get, set),
    ]);

    expect(selectCount).toBe(1);
    expect(state.savedBooks).toHaveLength(1);
    expect(state.savedBooks[0].subjects).toEqual(['Domestic fiction', 'Courtship -- Fiction']);
    expect(state.savedBooks[0].authors[0].birth_year).toBe(1775);
  });

  it('enforces minSyncIntervalMs cooldown on passive syncs and flushes mid-flight dirty outbox mutations cleanly', async () => {
    vi.useFakeTimers();
    try {
      invalidateBookshelfSyncCooldown();
      state.lastBookshelfSyncAt = '2026-10-01T00:00:00Z';

      let selectCalls = 0;
      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: () => ({
              eq: () => ({
                order: () => {
                  selectCalls++;
                  return Promise.resolve({
                    data: [{ id: 's-def', user_id: 'u-cd', name: 'General', is_default: true }],
                    error: null,
                  });
                },
              }),
            }),
          };
        }
        if (table === 'bookshelf_items' || table === 'user_favorites') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: [], error: null }),
          }),
          upsert: vi.fn().mockResolvedValue({ error: null }),
        };
      });

      await executeBookshelfCloudSync('u-cd', get, set, { minSyncIntervalMs: 15_000 });
      expect(selectCalls).toBe(1);

      // Immediate second passive sync within 15s is skipped
      await executeBookshelfCloudSync('u-cd', get, set, { minSyncIntervalMs: 15_000 });
      expect(selectCalls).toBe(1);

      // Queuing an outbox mutation invalidates cooldown and bypasses it
      let resolveUpsert!: (v: { error: null }) => void;
      const upsertSpy = vi
        .fn()
        .mockReturnValueOnce(
          new Promise<{ error: null }>((r) => {
            resolveUpsert = r;
          })
        )
        .mockResolvedValue({ error: null });

      mockFrom.mockImplementation(() => ({
        upsert: upsertSpy,
      }));

      state.outbox = [
        {
          id: 'ob-1',
          type: 'UPSERT_FAVORITE',
          payload: {
            user_id: 'u-cd',
            book_id: 11,
          },
          timestamp: new Date().toISOString(),
        },
      ];
      markBookshelfOutboxDirty('u-cd');

      const flushPromise = executeFlushOutbox('u-cd', get, set);
      await Promise.resolve();

      // Queue second outbox action mid-flight and mark dirty -> trailing flush processes it
      state.outbox = [
        ...state.outbox,
        {
          id: 'ob-2',
          type: 'UPSERT_FAVORITE',
          payload: {
            user_id: 'u-cd',
            book_id: 84,
          },
          timestamp: new Date().toISOString(),
        },
      ];
      markBookshelfOutboxDirty('u-cd');

      resolveUpsert({ error: null });
      await flushPromise;

      expect(upsertSpy).toHaveBeenCalledTimes(2);
      expect(state.outbox).toHaveLength(0);
    } finally {
      invalidateBookshelfSyncCooldown();
      vi.useRealTimers();
    }
  });

  it('exits offline cloud sync cleanly, skips flush/sync when session verification fails, and deletes orphaned shelf items when no default shelf remains', async () => {
    const authStoreModule = await import('@/stores/useAuthStore');
    const hasSessionSpy = vi.spyOn(authStoreModule, 'hasVerifiedCloudSyncSession');

    // 1. Offline early exit skips Supabase entirely
    vi.stubGlobal('navigator', { onLine: false });
    try {
      await executeBookshelfCloudSync('u-offline', get, set);
      expect(mockFrom).not.toHaveBeenCalled();
      expect(state.isSyncing).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }

    // 2. Active session check failing skips both flushOutbox and cloud sync writes
    state.outbox = [
      {
        id: 'pending-1',
        timestamp: '',
        type: 'DELETE_BOOK',
        payload: { bookshelf_id: 's-1', book_id: 1342 },
      },
    ];
    hasSessionSpy.mockResolvedValue(false);
    try {
      await executeFlushOutbox('u-expired', get, set);
      expect(mockFrom).not.toHaveBeenCalled();
      expect(state.outbox).toHaveLength(1);

      await executeBookshelfCloudSync('u-expired', get, set);
      expect(mockFrom).not.toHaveBeenCalled();
      expect(state.isSyncing).toBe(false);
    } finally {
      hasSessionSpy.mockRestore();
    }

    // 3. Deleting the sole shelf with no remaining defaultShelf deletes its bookshelf_items instead of reassigning
    state.cloudBookshelves = [
      { id: 's-sole', user_id: 'u-del', name: 'Temporary', is_default: false, created_at: '', updated_at: '' },
    ];
    state.activeBookshelfId = 's-sole';
    state.cloudBookshelfItems = [
      {
        bookshelf_id: 's-sole',
        user_id: 'u-del',
        book_id: 1342,
        created_at: '',
      },
    ];

    const deletedTables: string[] = [];
    const deleteFilters: Array<[string, string]> = [];
    const updateSpy = vi.fn();
    mockFrom.mockImplementation((table: string) => {
      deletedTables.push(table);
      return {
        update: updateSpy,
        delete: () => ({
          eq: (col1: string, val1: string) => ({
            eq: (col2: string, val2: string) => {
              deleteFilters.push([col1, val1], [col2, val2]);
              return Promise.resolve({ error: null });
            },
          }),
        }),
      };
    });

    const deleted = await executeDeleteCloudBookshelf('s-sole', 'u-del', get, set);
    expect(deleted).toBe(true);
    expect(updateSpy).not.toHaveBeenCalled();
    expect(deletedTables).toContain('bookshelf_items');
    expect(deletedTables).toContain('bookshelves');
    expect(deleteFilters).toEqual([
      ['bookshelf_id', 's-sole'],
      ['user_id', 'u-del'],
      ['id', 's-sole'],
      ['user_id', 'u-del'],
    ]);
    expect(state.cloudBookshelves).toHaveLength(0);
    expect(state.activeBookshelfId).toBeNull();
  });

  it('batch-hydrates cold-device lean bookshelf_items and user_favorites from public.books and falls back gracefully for withdrawn IDs', async () => {
    const { sanitizeBookshelfOutboxAction } = await import('./bookshelf-cloud-sync');
    const cleanInsert = sanitizeBookshelfOutboxAction({
      id: 's1',
      type: 'INSERT_BOOK',
      timestamp: '',
      payload: {
        bookshelf_id: 'shelf-1',
        user_id: 'u-cold',
        book_id: 84,
        book_title: 'Legacy Title',
        book_authors: ['Legacy Author'],
        cover_url: 'https://www.gutenberg.org/x.jpg',
      } as unknown as { bookshelf_id: string; user_id: string; book_id: number },
    });
    expect(cleanInsert.payload).toEqual({
      bookshelf_id: 'shelf-1',
      user_id: 'u-cold',
      book_id: 84,
    });

    const booksInSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 84,
          title: 'Frankenstein',
          authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
          translators: [],
          subjects: ['Gothic'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 15000,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-1', user_id: 'u-cold', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { bookshelf_id: 'shelf-1', user_id: 'u-cold', book_id: 84, created_at: '' },
                    { bookshelf_id: 'shelf-1', user_id: 'u-cold', book_id: 888888, created_at: '' },
                  ],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ user_id: 'u-cold', book_id: 84, created_at: '' }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
        };
      }
      if (table === 'books') {
        return {
          select: () => ({ in: booksInSpy }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-cold', get, set);

    expect(booksInSpy).toHaveBeenCalledTimes(1);
    expect(booksInSpy).toHaveBeenCalledWith('id', [84, 888888]);
    expect(state.savedBooks.find((b) => b.id === 84)?.title).toBe('Frankenstein');
    expect(state.savedBooks.find((b) => b.id === 84)?.authors[0].death_year).toBe(1851);
    expect(state.savedBooks.find((b) => b.id === 888888)?.title).toBe('Volume #888888');
    expect(state.favoriteBooks.find((b) => b.id === 84)?.title).toBe('Frankenstein');

    // Second warm sync: skips public.books for warm authentic ID (84), preserves authentic title/subjects/download_count,
    // and only re-checks placeholder-titled withdrawn ID (888888) without clobbering 84 to "Volume #84".
    booksInSpy.mockClear();
    await executeBookshelfCloudSync('u-cold', get, set);

    expect(booksInSpy).toHaveBeenCalledTimes(1);
    expect(booksInSpy).toHaveBeenCalledWith('id', [888888]);
    expect(state.savedBooks.find((b) => b.id === 84)?.title).toBe('Frankenstein');
    expect(state.savedBooks.find((b) => b.id === 84)?.subjects).toEqual(['Gothic']);
    expect(state.savedBooks.find((b) => b.id === 84)?.download_count).toBe(15000);
    expect(state.favoriteBooks.find((b) => b.id === 84)?.title).toBe('Frankenstein');
  });

  it('never lets placeholder Volume #<id> cloud stubs clobber authentic local titles and self-heals corrupted local titles on sync', async () => {
    const localAuthentic = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Romance'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: { 'image/jpeg': '/covers/1342.jpg' },
      download_count: 50000,
    };
    const merged = mergeCloudBookWithLocal(
      {
        id: 1342,
        title: 'Volume #1342',
        authors: [],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 1000,
      },
      localAuthentic
    );
    expect(merged.title).toBe('Pride and Prejudice');
    expect(merged.authors).toEqual(localAuthentic.authors);
    expect(merged.download_count).toBe(50000);

    // Pre-corrupted local state ("Volume #79835" with intact authors) triggers batched hydration and recovers real title
    state.savedBooks = [
      {
        ...localAuthentic,
        id: 79835,
        title: 'Volume #79835',
        authors: [{ name: 'Doe, Classic', birth_year: 1820, death_year: 1890 }],
      },
    ];
    state.favoriteBooks = [
      {
        ...localAuthentic,
        id: 79835,
        title: 'Volume #79835',
        authors: [{ name: 'Doe, Classic', birth_year: 1820, death_year: 1890 }],
      },
    ];
    state.favoriteBookIds = [79835];

    const booksInSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 79835,
          title: 'The Recovered Classic',
          authors: [{ name: 'Doe, Classic', birth_year: 1820, death_year: 1890 }],
          translators: [],
          subjects: ['History'],
          bookshelves: [],
          languages: ['en'],
          copyright: false,
          download_count: 420,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-heal', user_id: 'u-heal', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ bookshelf_id: 'shelf-heal', user_id: 'u-heal', book_id: 79835, created_at: '' }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ user_id: 'u-heal', book_id: 79835, created_at: '' }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
        };
      }
      if (table === 'books') {
        return {
          select: () => ({ in: booksInSpy }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-heal', get, set);

    expect(booksInSpy).toHaveBeenCalledWith('id', [79835]);
    expect(state.savedBooks[0]?.title).toBe('The Recovered Classic');
    expect(state.favoriteBooks[0]?.title).toBe('The Recovered Classic');
  });

  it('reconciles initial guest bookshelf_items upload in a single .upsert().select() roundtrip without a duplicate SELECT', async () => {
    state.savedBooks = [
      {
        id: 42,
        title: 'Guest Volume',
        authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
        translators: [],
        subjects: ['Fiction'],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 100,
      },
    ];
    state.lastBookshelfSyncAt = null;

    let itemsSelectCalls = 0;
    const upsertSelectSpy = vi.fn().mockResolvedValue({
      data: [
        {
          bookshelf_id: 'shelf-def-1',
          user_id: 'u-single-rt',
          book_id: 42,
          created_at: '2026-12-02T10:00:00Z',
        },
      ],
      error: null,
    });
    const upsertSpy = vi.fn().mockReturnValue({ select: upsertSelectSpy });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-def-1', user_id: 'u-single-rt', name: 'General', is_default: true, is_public: false }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => {
            itemsSelectCalls += 1;
            return {
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [
                      {
                        bookshelf_id: 'shelf-def-1',
                        user_id: 'u-single-rt',
                        book_id: 1342,
                        created_at: '2026-12-01T10:00:00Z',
                      },
                    ],
                    error: null,
                  }),
              }),
            };
          },
          upsert: upsertSpy,
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-single-rt', get, set);

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(upsertSelectSpy).toHaveBeenCalledTimes(1);
    expect(itemsSelectCalls).toBe(1);
    expect(state.cloudBookshelfItems.map((i) => i.book_id)).toEqual([42, 1342]);
  });

  it('skips lastFavoritesSyncAt and bookshelfSyncController.markSynced when guest curation or favorites upserts fail', async () => {
    invalidateBookshelfSyncCooldown('u-partial-err');
    state.favoriteBooks = [
      {
        id: 84,
        title: 'Frankenstein',
        authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 25000,
      },
    ];
    state.favoriteBookIds = [84];
    state.bookRatings = { 84: 5 };
    state.lastFavoritesSyncAt = null;
    state.lastBookshelfSyncAt = null;

    let shelvesSelectCount = 0;
    const favUpsertSpy = vi.fn().mockResolvedValue({ error: { message: 'Favorites RLS error' } });
    const curationUpsertSpy = vi.fn().mockResolvedValue({ error: { message: 'Curation RLS error' } });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        shelvesSelectCount += 1;
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-def', user_id: 'u-partial-err', name: 'General', is_default: true, is_public: false }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
          upsert: favUpsertSpy,
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
          upsert: curationUpsertSpy,
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-partial-err', get, set, { minSyncIntervalMs: 15_000 });
    expect(favUpsertSpy).toHaveBeenCalledTimes(1);
    expect(curationUpsertSpy).toHaveBeenCalledTimes(1);
    expect(state.lastFavoritesSyncAt).toBeNull();
    expect(state.lastBookshelfSyncAt).not.toBeNull();
    expect(shelvesSelectCount).toBe(1);

    // Passive sync within minSyncIntervalMs still executes because markSynced was skipped on upload errors
    await executeBookshelfCloudSync('u-partial-err', get, set, { minSyncIntervalMs: 15_000 });
    expect(shelvesSelectCount).toBe(2);
  });

  it('enrichNonRegressiveCatalogBook short-circuits when unchanged and preserves authentic local metadata', () => {
    const base = {
      id: 1342,
      title: 'Pride and Prejudice',
      authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
      translators: [],
      subjects: ['Romance'],
      bookshelves: ['Classics'],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      content_format: 'txt' as const,
      formats: { 'text/plain; charset=utf-8': '/api/books/content?id=1342' },
      download_count: 1000,
    };
    const identity = <T,>(b: T): T => b;

    const unchanged = enrichNonRegressiveCatalogBook(base, base, identity);
    expect(unchanged.changed).toBe(false);
    expect(unchanged.book).toBe(base);

    const enriched = enrichNonRegressiveCatalogBook(
      { ...base, title: 'Volume #1342', authors: [{ name: 'Anonymous' }] },
      { ...base, content_format: 'epub', formats: { 'application/epub+zip': '/api/books/content?id=1342&type=epub' } },
      identity
    );
    expect(enriched.changed).toBe(true);
    expect(enriched.book.title).toBe('Pride and Prejudice');
    expect(enriched.book.authors).toEqual([{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }]);
    expect(enriched.book.content_format).toBe('epub');
    expect(enriched.book.formats['application/epub+zip']).toBe(
      '/api/books/content?id=1342&type=epub'
    );
  });

  it('preserves unsynced bookshelf state when upsertBookshelfItemsAndReconcile fails via select error, non-select fallback, or thrown exception', async () => {
    const localBook = {
      id: 4242,
      title: 'Unsynced Classic',
      authors: [{ name: 'Author, Test', birth_year: 1800, death_year: 1850 }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10,
    };

    const makeMock = (upsertImpl: () => unknown) => {
      mockFrom.mockImplementation((table: string) => {
        if (table === 'bookshelves') {
          return {
            select: () => ({
              eq: () => ({
                order: () =>
                  Promise.resolve({
                    data: [{ id: 's-def', user_id: 'u-up-err', name: 'General', is_default: true }],
                    error: null,
                  }),
              }),
            }),
          };
        }
        if (table === 'bookshelf_items') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
            upsert: upsertImpl,
          };
        }
        if (table === 'user_favorites') {
          return {
            select: () => ({
              eq: () => ({
                order: () => Promise.resolve({ data: [], error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
        };
      });
    };

    // 1. .upsert().select() returning error skips advancing lastBookshelfSyncAt
    state.savedBooks = [localBook];
    state.lastBookshelfSyncAt = null;
    makeMock(() => ({
      select: () => Promise.resolve({ data: null, error: { message: 'insert denied' } }),
    }));
    await executeBookshelfCloudSync('u-up-err', get, set);
    expect(state.lastBookshelfSyncAt).toBeNull();
    expect(state.savedBooks.map((b) => b.id)).toEqual([4242]);

    // 2. Non-select() upsert throwing an exception skips advancing lastBookshelfSyncAt
    state.savedBooks = [localBook];
    state.lastBookshelfSyncAt = null;
    makeMock(() => Promise.reject(new Error('network reset')));
    await executeBookshelfCloudSync('u-up-err', get, set);
    expect(state.lastBookshelfSyncAt).toBeNull();

    // 3. Non-select() upsert returning { error: null } falls back to safeSelectByUser and advances sync timestamp
    state.savedBooks = [localBook];
    state.lastBookshelfSyncAt = null;
    makeMock(() => Promise.resolve({ error: null }));
    await executeBookshelfCloudSync('u-up-err', get, set);
    expect(state.lastBookshelfSyncAt).not.toBeNull();
  });

  it('Batch B (F-03.1): preserves newer remote re-saves over stale tombstones and prunes confirmed tombstones', async () => {
    const deleteFavEq2 = vi.fn().mockResolvedValue({ error: null });
    state.deletedBookIds = {
      10: '2026-10-10T10:00:00.000Z', // Older than remote created_at -> resurrected
      20: '2026-10-10T12:00:00.000Z', // Newer than remote created_at -> deleted & pruned
    };
    state.deletedFavoriteBookIds = {
      30: '2026-10-10T10:00:00.000Z', // Older than remote created_at -> resurrected
      40: '2026-10-10T12:00:00.000Z', // Newer than remote created_at -> deleted & pruned
      50: '2026-10-10T12:00:00.000Z', // Still pending in outbox -> retained
    };
    state.outbox = [
      {
        id: 'pending-del-fav',
        timestamp: '2026-10-10T12:00:00.000Z',
        type: 'DELETE_FAVORITE',
        payload: { user_id: 'u-tomb', book_id: 50 },
      },
    ];
    state.flushOutbox = vi.fn().mockResolvedValue(undefined);
    state.lastBookshelfSyncAt = '2026-10-01T00:00:00.000Z';
    state.lastFavoritesSyncAt = '2026-10-01T00:00:00.000Z';

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-1', user_id: 'u-tomb', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    {
                      bookshelf_id: 'shelf-1',
                      user_id: 'u-tomb',
                      book_id: 10,
                      created_at: '2026-10-10T11:00:00.000Z',
                    },
                    {
                      bookshelf_id: 'shelf-1',
                      user_id: 'u-tomb',
                      book_id: 20,
                      created_at: '2026-10-10T11:00:00.000Z',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: () => Promise.resolve({ error: null }),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    { user_id: 'u-tomb', book_id: 30, created_at: '2026-10-10T11:00:00.000Z' },
                    { user_id: 'u-tomb', book_id: 40, created_at: '2026-10-10T11:00:00.000Z' },
                  ],
                  error: null,
                }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: deleteFavEq2,
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
        };
      }
      return {
        select: () => ({ in: () => Promise.resolve({ data: [], error: null }) }),
      };
    });

    await executeBookshelfCloudSync('u-tomb', get, set);
    expect(state.savedBooks.map((b) => b.id)).toEqual([10]);
    expect(state.deletedBookIds).toEqual({});
    expect(state.favoriteBookIds).toEqual([30]);
    expect(deleteFavEq2).toHaveBeenCalledTimes(1);
    expect(state.deletedFavoriteBookIds).toEqual({ 50: '2026-10-10T12:00:00.000Z' });
  });

  it('Batch B (F-03.2 & F-03.3): drops stale offline UPSERT_CURATION before flush and prunes cleared remote curations', async () => {
    const curationUpsertSpy = vi.fn().mockResolvedValue({ error: null });
    state.lastBookshelfSyncAt = '2026-10-05T00:00:00.000Z';
    state.lastCurationSyncAt = '2026-10-05T00:00:00.000Z';
    state.bookRatings = { 100: 2, 200: 5 };
    state.curationHistory = {
      100: '2026-10-01T00:00:00.000Z', // Older than remote rating=4
      200: '2026-10-02T00:00:00.000Z', // Older than lastCurationSyncAt & absent remotely -> pruned
    };
    state.outbox = [
      {
        id: 'stale-cur',
        timestamp: '2026-10-01T00:00:00.000Z',
        type: 'UPSERT_CURATION',
        payload: {
          user_id: 'u-cur',
          book_id: 100,
          rating: 2,
          updated_at: '2026-10-01T00:00:00.000Z',
        },
      },
    ];
    state.flushOutbox = vi.fn().mockResolvedValue(undefined);

    const curationSelectOrderSpy = vi.fn().mockResolvedValue({
      data: [
        {
          user_id: 'u-cur',
          book_id: 100,
          rating: 4,
          reading_status: 'reading',
          created_at: '2026-10-01T00:00:00.000Z',
          updated_at: '2026-10-06T00:00:00.000Z',
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
        };
      }
      if (table === 'bookshelf_items' || table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () => ({ order: curationSelectOrderSpy }),
          }),
          upsert: curationUpsertSpy,
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-cur', get, set);
    expect(state.outbox).toHaveLength(0);
    expect(curationSelectOrderSpy).toHaveBeenCalledTimes(1); // Pre-fetched result reused!
    expect(state.bookRatings[100]).toBe(4);
    expect(state.bookRatings[200]).toBeUndefined(); // Cleared remotely, not resurrected
    expect(curationUpsertSpy).not.toHaveBeenCalled();
    expect(state.lastCurationSyncAt).not.toBeNull();
  });

  it('Batch B (F-08.1): chunks >500 bookshelf item upserts cleanly', async () => {
    const upsertSpy = vi.fn().mockImplementation((rows: unknown[]) => ({
      select: () => Promise.resolve({ data: rows, error: null }),
    }));
    state.savedBooks = Array.from({ length: 550 }, (_, idx) => ({
      id: idx + 1,
      title: `Book ${idx + 1}`,
      authors: [{ name: 'Author' }],
      translators: [],
      media_type: 'Text',
      formats: {},
      download_count: 10,
      languages: ['en'],
      subjects: [],
      bookshelves: [],
      copyright: false,
    }));
    state.lastBookshelfSyncAt = null;

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 'shelf-chunk', user_id: 'u-chunk', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }),
          }),
          upsert: upsertSpy,
        };
      }
      return {
        select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
      };
    });

    await executeBookshelfCloudSync('u-chunk', get, set);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy.mock.calls[0][0]).toHaveLength(500);
    expect(upsertSpy.mock.calls[1][0]).toHaveLength(50);
  });

  it('handles tombstone timestamp comparisons, cold-device book hydration, and un-synced curation upload errors', async () => {
    // 1. Tombstone edge cases: falsy, non-string, missing remote, invalid date, newer remote
    expect(shouldTombstoneDeleteRemoteRow(undefined, '2026-01-01T00:00:00Z')).toBe(false);
    expect(shouldTombstoneDeleteRemoteRow(true, '2026-01-01T00:00:00Z')).toBe(true);
    expect(shouldTombstoneDeleteRemoteRow('2026-01-02T00:00:00Z', null)).toBe(true);
    expect(shouldTombstoneDeleteRemoteRow('not-a-date', '2026-01-01T00:00:00Z')).toBe(true);
    expect(shouldTombstoneDeleteRemoteRow('2026-01-01T00:00:00Z', '2026-01-05T00:00:00Z')).toBe(false);
    expect(shouldTombstoneDeleteRemoteRow('2026-01-05T00:00:00Z', '2026-01-01T00:00:00Z')).toBe(true);

    // 2. Empty shelves creates default General shelf, and curation upsert error preserves lastCurationSyncAt
    state.cloudBookshelves = [];
    state.savedBooks = [];
    state.lastBookshelfSyncAt = null;
    state.lastFavoritesSyncAt = null;
    state.lastCurationSyncAt = null;
    state.bookRatings = { 777: 4 };
    state.curationHistory = { 777: '2026-05-01T00:00:00Z' };
    state.outbox = [];

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
          insert: () => ({
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: { id: 's-new-def', user_id: 'u-cold', name: 'General', is_default: true },
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items' || table === 'user_favorites') {
        return {
          select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
          upsert: () => Promise.resolve({ error: new Error('Curation upsert failed') }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-cold', get, set);
    expect(state.cloudBookshelves[0].id).toBe('s-new-def');
    expect(state.lastCurationSyncAt).toBeNull();

    // 3. Offline early return does not call Supabase
    mockFrom.mockClear();
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    await executeBookshelfCloudSync('u-cold', get, set);
    expect(mockFrom).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
  });

  it('hits exact 0-hit delete-error retention, mixed pre-fetch outbox pruning, and recentBooks local fallback', async () => {
    const localBook = {
      id: 2701,
      title: 'Moby-Dick',
      authors: [{ name: 'Melville, Herman', birth_year: 1819, death_year: 1891 }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text' as const,
      formats: {},
      download_count: 1000,
    };
    state.recentBooks = [localBook];
    state.savedBooks = [];
    state.favoriteBooks = [];
    state.deletedBookIds = { 2701: '2026-10-10T00:00:00Z' };
    state.lastBookshelfSyncAt = '2026-10-01T00:00:00Z';
    state.lastFavoritesSyncAt = '2026-10-01T00:00:00Z';
    state.lastCurationSyncAt = '2026-10-01T00:00:00Z';
    state.outbox = [
      {
        id: 'ob-fav-del',
        type: 'DELETE_FAVORITE',
        timestamp: '2026-10-05T00:00:00Z',
        payload: { user_id: 'u-err', book_id: 999 },
      },
      {
        id: 'ob-cur-del',
        type: 'DELETE_CURATION',
        timestamp: '2026-10-05T00:00:00Z',
        payload: { user_id: 'u-err', book_id: 888 },
      },
      {
        id: 'ob-cur-up-new',
        type: 'UPSERT_CURATION',
        timestamp: '2026-10-12T00:00:00Z',
        payload: {
          user_id: 'u-err',
          book_id: 2701,
          rating: 5,
          reading_status: 'finished',
          updated_at: '2026-10-12T00:00:00Z',
        },
      },
    ];
    state.flushOutbox = vi.fn().mockResolvedValue(undefined);

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 's-def', user_id: 'u-err', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [
                    {
                      bookshelf_id: 's-def',
                      user_id: 'u-err',
                      book_id: 2701,
                      created_at: '2026-10-01T00:00:00Z',
                    },
                  ],
                  error: null,
                }),
            }),
          }),
          delete: () => ({
            eq: () => ({
              eq: vi.fn().mockRejectedValue(new Error('Delete rejected')),
            }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () =>
              Promise.resolve({
                data: [
                  {
                    user_id: 'u-err',
                    book_id: 2701,
                    rating: 3,
                    reading_status: 'currently_reading',
                    updated_at: '2026-10-05T00:00:00Z',
                  },
                ],
                error: null,
              }),
          }),
          upsert: () => Promise.resolve({ error: null }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-err', get, set);
    // L503-504: failed delete retains tombstone for retry
    expect(state.deletedBookIds[2701]).toBe('2026-10-10T00:00:00Z');
  });

  it('covers non-array upsert.select(), non-select upsert errors, safeSelectByUser throw/non-array, outbox DELETE_BOOK/DELETE_CURATION pruning, and guest favorites upload failure', async () => {
    const sampleBook = {
      id: 1661,
      title: 'The Adventures of Sherlock Holmes',
      authors: [{ name: 'Doyle, Arthur Conan', birth_year: 1859, death_year: 1930 }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text' as const,
      formats: {},
      download_count: 5000,
    };
    const favBook = { ...sampleBook, id: 1342, title: 'Pride and Prejudice' };

    // Scenario A: existing default shelf, non-array upsert.select(), DELETE_BOOK + DELETE_CURATION in outbox,
    // user_favorites upload throw, user_book_curation non-array response, and local rating pruned by DELETE_CURATION.
    state.savedBooks = [sampleBook];
    state.favoriteBooks = [favBook];
    state.bookRatings = { 888: 4 };
    state.bookStatuses = { 888: 'finished' };
    state.curationHistory = { 888: '2026-10-01T00:00:00Z' };
    state.lastBookshelfSyncAt = null;
    state.lastFavoritesSyncAt = null;
    state.lastCurationSyncAt = null;
    state.outbox = [
      {
        id: 'ob-del-book',
        type: 'DELETE_BOOK',
        timestamp: '2026-10-05T00:00:00Z',
        payload: { bookshelf_id: 's-def', book_id: 42 },
      },
      {
        id: 'ob-del-cur',
        type: 'DELETE_CURATION',
        timestamp: '2026-10-05T00:00:00Z',
        payload: { user_id: 'u-micro', book_id: 888 },
      },
    ];
    state.flushOutbox = vi.fn().mockResolvedValue(undefined);
    invalidateBookshelfSyncCooldown();

    let bookshelfItemsSelectCount = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () =>
                Promise.resolve({
                  data: [{ id: 's-def', user_id: 'u-micro', name: 'General', is_default: true }],
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () => {
                bookshelfItemsSelectCount += 1;
                if (bookshelfItemsSelectCount === 1) {
                  return Promise.resolve({ data: [], error: null });
                }
                return Promise.resolve({
                  data: [{ bookshelf_id: 's-def', user_id: 'u-micro', book_id: 1661, created_at: '' }],
                  error: null,
                });
              },
            }),
          }),
          upsert: () => ({
            select: () => Promise.resolve({ data: null, error: null }),
          }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
          upsert: () => Promise.reject(new Error('favorites upload boom')),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => ({
            eq: () => Promise.resolve({ data: null, error: null }),
          }),
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-micro', get, set);
    expect(state.lastFavoritesSyncAt).toBeNull();
    expect(state.bookRatings[888]).toBeUndefined();
    expect(state.bookStatuses[888]).toBeUndefined();
    expect(state.curationHistory[888]).toBeUndefined();

    // Scenario B: no existing shelf -> creates default shelf -> non-select upsert returns error (L121 & L854);
    // user_book_curation select throws synchronously (L444).
    state.cloudBookshelves = [];
    state.savedBooks = [sampleBook];
    state.favoriteBooks = [];
    state.outbox = [];
    state.lastBookshelfSyncAt = null;
    state.lastFavoritesSyncAt = null;
    invalidateBookshelfSyncCooldown();

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: () =>
                Promise.resolve({
                  data: { id: 's-created', user_id: 'u-micro-2', name: 'General', is_default: true },
                  error: null,
                }),
            }),
          }),
        };
      }
      if (table === 'bookshelf_items') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
          upsert: () => Promise.resolve({ error: { message: 'chunk upsert failed' } }),
        };
      }
      if (table === 'user_favorites') {
        return {
          select: () => ({
            eq: () => ({
              order: () => Promise.resolve({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'user_book_curation') {
        return {
          select: () => {
            throw new Error('sync select threw');
          },
        };
      }
      return {};
    });

    await executeBookshelfCloudSync('u-micro-2', get, set);
    expect(state.cloudBookshelves[0]?.id).toBe('s-created');
    expect(state.lastBookshelfSyncAt).toBeNull();
  });
});
