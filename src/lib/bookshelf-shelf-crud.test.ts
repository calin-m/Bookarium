import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CatalogBook } from '@/types/book.types';
import type { BookshelfSyncSlice, OutboxActionInput } from './bookshelf-outbox';
import {
  executeCreateCloudBookshelf,
  executeDeleteCloudBookshelf,
  executeMigrateLocalBooksToCloud,
  executeMoveBookToShelf,
  executeSyncCurationMutation,
  executeUpdateBookshelfPrivacy,
  executeUpdateCloudBookshelf,
} from './bookshelf-shelf-crud';

const mockFrom = vi.fn();

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
  }),
}));

describe('bookshelf-shelf-crud', () => {
  let state: BookshelfSyncSlice;
  const queuedActions: OutboxActionInput[] = [];
  const get = () => state;
  const set = (partial: Partial<BookshelfSyncSlice>) => {
    state = { ...state, ...partial };
  };

  const sampleBook: CatalogBook = {
    id: 1342,
    title: 'Pride and Prejudice',
    authors: [{ name: 'Jane Austen', birth_year: 1775, death_year: 1817 }],
    translators: [],
    subjects: [],
    bookshelves: [],
    languages: ['en'],
    copyright: false,
    media_type: 'Text',
    formats: {},
    download_count: 1000,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queuedActions.length = 0;
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
      writable: true,
    });
    state = {
      savedBooks: [sampleBook],
      favoriteBooks: [sampleBook],
      favoriteBookIds: [1342],
      bookRatings: {},
      bookStatuses: {},
      curationHistory: {},
      deletedBookIds: {},
      deletedFavoriteBookIds: {},
      lastFavoritesSyncAt: null,
      lastBookshelfSyncAt: null,
      cloudBookshelves: [
        {
          id: 'shelf-default',
          user_id: 'u1',
          name: 'General',
          is_default: true,
          is_public: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
      cloudBookshelfItems: [
        {
          bookshelf_id: 'shelf-default',
          user_id: 'u1',
          book_id: 1342,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      activeBookshelfId: 'shelf-default',
      isSyncing: false,
      outbox: [],
      queueOutboxAction: (action) => queuedActions.push(action),
      flushOutbox: async () => {},
    };
  });

  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', {
      value: true,
      configurable: true,
      writable: true,
    });
  });

  it('blocks reserved General name and creates new custom shelves', async () => {
    expect(await executeCreateCloudBookshelf('  General ', 'u1', true, get, set)).toBeNull();
    expect(mockFrom).not.toHaveBeenCalled();

    const createdShelf = {
      id: 'shelf-poetry',
      user_id: 'u1',
      name: 'Poetry',
      is_default: false,
      is_public: false,
      created_at: '2026-01-02T00:00:00Z',
    };
    mockFrom.mockReturnValue({
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: createdShelf, error: null }),
        }),
      }),
    });

    const result = await executeCreateCloudBookshelf(' Poetry ', 'u1', false, get, set);
    expect(result).toEqual(createdShelf);
    expect(state.cloudBookshelves).toHaveLength(2);
    expect(state.activeBookshelfId).toBe('shelf-poetry');
  });

  it('updates shelf title & privacy online and queues UPDATE_SHELF when offline', async () => {
    const eq2 = vi.fn().mockResolvedValue({ error: null });
    const eq1 = vi.fn().mockReturnValue({ eq: eq2 });
    const updateSpy = vi.fn().mockReturnValue({ eq: eq1 });
    mockFrom.mockReturnValue({ update: updateSpy });

    expect(
      await executeUpdateCloudBookshelf('shelf-default', 'Renamed Shelf', 'u1', false, get, set)
    ).toBe(true);
    expect(updateSpy).toHaveBeenCalledWith({ name: 'Renamed Shelf', is_public: false });
    expect(state.cloudBookshelves[0].name).toBe('Renamed Shelf');

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    expect(await executeUpdateBookshelfPrivacy('shelf-default', true, 'u1', get, set)).toBe(true);
    expect(queuedActions).toContainEqual({
      type: 'UPDATE_SHELF',
      payload: { shelf_id: 'shelf-default', user_id: 'u1', is_public: true },
    });
  });

  it('reassigns items to default shelf on custom shelf delete and moves books cleanly', async () => {
    state.cloudBookshelves.push({
      id: 'shelf-2',
      user_id: 'u1',
      name: 'Essays',
      is_default: false,
      is_public: true,
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    });

    const eq2 = vi.fn().mockResolvedValue({ error: null });
    const eq1 = vi.fn().mockReturnValue({ eq: eq2 });
    mockFrom.mockReturnValue({
      update: vi.fn().mockReturnValue({ eq: eq1 }),
      delete: vi.fn().mockReturnValue({ eq: eq1 }),
      insert: vi.fn().mockResolvedValue({ error: null }),
    });

    expect(await executeMoveBookToShelf(1342, 'shelf-2', 'u1', get, set)).toBe(true);
    expect(state.cloudBookshelfItems[0].bookshelf_id).toBe('shelf-2');

    expect(await executeDeleteCloudBookshelf('shelf-2', 'u1', get, set)).toBe(true);
    expect(state.cloudBookshelves).toHaveLength(1);
    expect(state.cloudBookshelfItems[0].bookshelf_id).toBe('shelf-default');
    expect(state.activeBookshelfId).toBe('shelf-default');
  });

  it('migrates local guest books and favorites via relational upserts', async () => {
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    mockFrom.mockReturnValue({ upsert: upsertSpy });

    await executeMigrateLocalBooksToCloud('u1', get, set);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(state.lastFavoritesSyncAt).not.toBeNull();
  });

  it('handles executeSyncCurationMutation upsert, null-delete, and offline outbox fallback', async () => {
    const queueOutbox = vi.fn();
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const deleteEq2 = vi.fn().mockResolvedValue({ error: null });
    const deleteEq1 = vi.fn().mockReturnValue({ eq: deleteEq2 });
    const deleteSpy = vi.fn().mockReturnValue({ eq: deleteEq1 });

    mockFrom.mockReturnValue({ upsert: upsertSpy, delete: deleteSpy });

    await executeSyncCurationMutation(
      {
        userId: 'u1',
        bookId: 1342,
        rating: 5,
        readingStatus: 'currently_reading',
        updatedAt: '2026-02-01T00:00:00Z',
      },
      queueOutbox
    );
    expect(upsertSpy).toHaveBeenCalledWith(
      {
        user_id: 'u1',
        book_id: 1342,
        rating: 5,
        reading_status: 'currently_reading',
        updated_at: '2026-02-01T00:00:00Z',
      },
      { onConflict: 'user_id,book_id' }
    );
    expect(queueOutbox).not.toHaveBeenCalled();

    // Clears cloud row when both rating and readingStatus are null
    await executeSyncCurationMutation(
      {
        userId: 'u1',
        bookId: 1342,
        rating: null,
        readingStatus: null,
        updatedAt: '2026-02-01T00:01:00Z',
      },
      queueOutbox
    );
    expect(deleteSpy).toHaveBeenCalled();
    expect(deleteEq1).toHaveBeenCalledWith('user_id', 'u1');
    expect(deleteEq2).toHaveBeenCalledWith('book_id', 1342);

    // Queues to outbox on DB failure
    upsertSpy.mockResolvedValueOnce({ error: new Error('Offline') });
    await executeSyncCurationMutation(
      {
        userId: 'u1',
        bookId: 84,
        rating: 4,
        readingStatus: null,
        updatedAt: '2026-02-01T00:02:00Z',
      },
      queueOutbox
    );
    expect(queueOutbox).toHaveBeenCalledWith({
      type: 'UPSERT_CURATION',
      payload: {
        user_id: 'u1',
        book_id: 84,
        rating: 4,
        reading_status: null,
        updated_at: '2026-02-01T00:02:00Z',
      },
    });
  });

  it('removes overlapping defaultShelf items before reassignment and aborts shelf deletion on error', async () => {
    state.cloudBookshelves.push({
      id: 'shelf-2',
      user_id: 'u1',
      name: 'Essays',
      is_default: false,
      is_public: true,
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    });
    state.cloudBookshelfItems = [
      { bookshelf_id: 'shelf-default', user_id: 'u1', book_id: 1342, created_at: '2026-01-01T00:00:00Z' },
      { bookshelf_id: 'shelf-2', user_id: 'u1', book_id: 1342, created_at: '2026-01-02T00:00:00Z' },
      { bookshelf_id: 'shelf-2', user_id: 'u1', book_id: 84, created_at: '2026-01-02T00:00:00Z' },
    ];

    const overlapInSpy = vi.fn().mockResolvedValue({ error: { message: 'Overlap delete blocked' } });
    const deleteShelfEq2 = vi.fn().mockResolvedValue({ error: null });
    const updateItemsEq2 = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ eq: deleteShelfEq2 }),
          }),
        };
      }
      return {
        select: vi.fn().mockImplementation(() => ({
          eq: vi.fn().mockImplementation((_col: string, val: string) => ({
            eq: vi.fn().mockResolvedValue({
              data: val === 'shelf-default' ? [{ book_id: 1342 }] : [{ book_id: 1342 }, { book_id: 84 }],
              error: null,
            }),
          })),
        })),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({ in: overlapInSpy }),
          }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ eq: updateItemsEq2 }),
        }),
      };
    });

    // 1. Aborts before UPDATE or deleting bookshelf when overlap delete errors
    expect(await executeDeleteCloudBookshelf('shelf-2', 'u1', get, set)).toBe(false);
    expect(overlapInSpy).toHaveBeenCalledWith('book_id', [1342]);
    expect(updateItemsEq2).not.toHaveBeenCalled();
    expect(deleteShelfEq2).not.toHaveBeenCalled();

    // 2. Aborts before deleting bookshelf when reassignment UPDATE errors
    overlapInSpy.mockResolvedValueOnce({ error: null });
    updateItemsEq2.mockResolvedValueOnce({ error: { message: 'Update failed' } });
    expect(await executeDeleteCloudBookshelf('shelf-2', 'u1', get, set)).toBe(false);
    expect(deleteShelfEq2).not.toHaveBeenCalled();

    // 3. Succeeds and deduplicates local defaultShelf book_ids cleanly
    overlapInSpy.mockResolvedValueOnce({ error: null });
    updateItemsEq2.mockResolvedValueOnce({ error: null });
    expect(await executeDeleteCloudBookshelf('shelf-2', 'u1', get, set)).toBe(true);
    expect(deleteShelfEq2).toHaveBeenCalledTimes(1);
    expect(state.cloudBookshelfItems.filter((i) => i.bookshelf_id === 'shelf-default')).toHaveLength(2);
  });

  it('does not set lastFavoritesSyncAt if migration favorites upsert fails, and falls back on 0-row move updates', async () => {
    mockFrom.mockReturnValue({
      upsert: vi.fn().mockResolvedValue({ error: new Error('Favorites upsert failed') }),
    });
    await executeMigrateLocalBooksToCloud('u1', get, set);
    expect(state.lastFavoritesSyncAt).toBeNull();

    // 0-row UPDATE triggers .upsert() fallback; upsert failure queues MOVE_BOOK to outbox
    const upsertFallback = vi.fn().mockResolvedValue({ error: new Error('Upsert failed') });
    mockFrom.mockReturnValue({
      update: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            select: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
      }),
      upsert: upsertFallback,
    });

    expect(await executeMoveBookToShelf(1342, 'shelf-2', 'u1', get, set)).toBe(true);
    expect(upsertFallback).toHaveBeenCalled();
    expect(queuedActions).toContainEqual({
      type: 'MOVE_BOOK',
      payload: { user_id: 'u1', book_id: 1342, bookshelf_id: 'shelf-2' },
    });
  });

  it('Batch B (F-08.1): paginates >1000 rows in executeDeleteCloudBookshelf and chunks overlapping deletes & guest migrations by 500', async () => {
    state.cloudBookshelves.push({
      id: 'shelf-large',
      user_id: 'u1',
      name: 'Large Shelf',
      is_default: false,
      is_public: true,
      created_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
    });
    const allIds = Array.from({ length: 1050 }, (_, i) => i + 1);
    const overlapInSpy = vi.fn().mockResolvedValue({ error: null });
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return {
          delete: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                range: (from: number, to: number) =>
                  Promise.resolve({
                    data: allIds.slice(from, to + 1).map((book_id) => ({ book_id })),
                    error: null,
                  }),
              }),
            }),
          }),
        }),
        delete: () => ({
          eq: () => ({
            eq: () => ({ in: overlapInSpy }),
          }),
        }),
        update: () => ({
          eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        }),
        upsert: upsertSpy,
      };
    });

    expect(await executeDeleteCloudBookshelf('shelf-large', 'u1', get, set)).toBe(true);
    expect(overlapInSpy).toHaveBeenCalledTimes(3); // 500 + 500 + 50
    expect(overlapInSpy.mock.calls[0][1]).toHaveLength(500);
    expect(overlapInSpy.mock.calls[1][1]).toHaveLength(500);
    expect(overlapInSpy.mock.calls[2][1]).toHaveLength(50);

    state.favoriteBooks = [];
    state.savedBooks = Array.from({ length: 550 }, (_, i) => ({
      id: i + 1,
      title: `Book ${i + 1}`,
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
    await executeMigrateLocalBooksToCloud('u1', get, set);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy.mock.calls[0][0]).toHaveLength(500);
    expect(upsertSpy.mock.calls[1][0]).toHaveLength(50);
  });

  it('handles guard returns, delete fallback without defaultShelf, per-row overlap delete, update error, and curation delete catch', async () => {
    // 1. Empty guard returns
    await executeMigrateLocalBooksToCloud('', get, set);
    expect(await executeUpdateCloudBookshelf('', 'Name', 'u1', undefined, get, set)).toBe(false);
    expect(await executeUpdateBookshelfPrivacy('', true, 'u1', get, set)).toBe(false);
    expect(await executeDeleteCloudBookshelf('', 'u1', get, set)).toBe(false);
    expect(await executeMoveBookToShelf(0, 'shelf-default', 'u1', get, set)).toBe(false);
    await executeSyncCurationMutation(
      { userId: '', bookId: 1, rating: 5, readingStatus: null, updatedAt: '2026-01-01T00:00:00Z' },
      vi.fn()
    );

    // 2. Create shelf DB failure returns null
    mockFrom.mockReturnValueOnce({
      insert: () => ({
        select: () => ({ single: vi.fn().mockRejectedValue(new Error('DB down')) }),
      }),
    });
    expect(await executeCreateCloudBookshelf('New', 'u1', true, get, set)).toBeNull();

    // 3. Update shelf DB error returns false
    mockFrom.mockReturnValueOnce({
      update: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: { message: 'nope' } }) }) }),
    });
    expect(await executeUpdateCloudBookshelf('shelf-default', 'Bad', 'u1', undefined, get, set)).toBe(false);

    // 4. Delete only remaining shelf (no defaultShelf) clears items then deletes shelf
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return { delete: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }) };
      }
      return { delete: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }) };
    });
    expect(await executeDeleteCloudBookshelf('shelf-default', 'u1', get, set)).toBe(true);
    expect(state.cloudBookshelves).toHaveLength(0);
    expect(state.cloudBookshelfItems).toHaveLength(0);

    // 5. Delete custom shelf when overlap delete uses eq fallback (no .in())
    state.cloudBookshelves = [
      { id: 's-def', user_id: 'u1', name: 'General', is_default: true, is_public: true, created_at: '', updated_at: '' },
      { id: 's-2', user_id: 'u1', name: 'Two', is_default: false, is_public: true, created_at: '', updated_at: '' },
    ];
    state.cloudBookshelfItems = [
      { bookshelf_id: 's-def', user_id: 'u1', book_id: 1342, created_at: '' },
      { bookshelf_id: 's-2', user_id: 'u1', book_id: 1342, created_at: '' },
    ];
    const perRowEqSpy = vi.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'bookshelves') {
        return { delete: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }) };
      }
      return {
        select: () => ({
          eq: (_c: string, val: string) => ({
            eq: vi.fn().mockResolvedValue({ data: [{ book_id: val === 's-def' ? 1342 : 1342 }], error: null }),
          }),
        }),
        delete: () => ({ eq: () => ({ eq: () => ({ eq: perRowEqSpy }) }) }),
        update: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }),
      };
    });
    expect(await executeDeleteCloudBookshelf('s-2', 'u1', get, set)).toBe(true);

    // 6. Move book not previously in cloudBookshelfItems appends it and queues offline when !onLine
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
    expect(await executeMoveBookToShelf(999, 's-def', 'u1', get, set)).toBe(true);
    expect(queuedActions.some((a) => a.type === 'MOVE_BOOK' && a.payload.book_id === 999)).toBe(true);

    // 7. executeSyncCurationMutation delete failure queues DELETE_CURATION
    const queueOutbox = vi.fn();
    mockFrom.mockReturnValueOnce({
      delete: () => ({ eq: () => ({ eq: vi.fn().mockResolvedValue({ error: new Error('fail') }) }) }),
    });
    await executeSyncCurationMutation(
      { userId: 'u1', bookId: 1342, rating: null, readingStatus: null, updatedAt: '2026-02-01T00:00:00Z' },
      queueOutbox
    );
    expect(queueOutbox).toHaveBeenCalledWith({
      type: 'DELETE_CURATION',
      payload: { user_id: 'u1', book_id: 1342 },
    });
  });
});
