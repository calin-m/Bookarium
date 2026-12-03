/**
 * @module src/lib/bookshelf-shelf-crud
 * @scope Cloud custom-shelf CRUD executors, shelf-to-shelf moves, guest library migration, and unified `user_book_curation` upsert/delete synchronization.
 * @invariant Protect reserved default shelf names (`"general"` case-insensitive), fall back to `UPDATE_SHELF`/`MOVE_BOOK` outbox queueing when offline, reassign custom-shelf books safely to the default shelf on custom-shelf deletion, and delete/upsert `user_book_curation` uniformly when rating/status mutate.
 * @rationale Separating shelf CRUD and curation RPC/outbox dispatchers from multi-table full sync keeps `useBookshelfStore.ts` and `bookshelf-cloud-sync.ts` focused and free of duplicate curation persistence branches.
 * @adr ADR-005, ADR-069, ADR-071, ADR-080
 */

import type { ReadingStatus } from '@/types/book.types';
import { createClient } from '@/lib/supabase/client';
import type { Bookshelf, BookshelfItem } from '@/types/database.types';
import { toCloudBookInsert } from '@/lib/adapters/book.adapter';
import type {
  BookshelfGetState,
  BookshelfSetState,
  OutboxActionInput,
} from '@/lib/bookshelf-outbox';

/**
 * Migrates local guest books and favorites into Supabase when a guest authenticates.
 */
export async function executeMigrateLocalBooksToCloud(
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<void> {
  const { savedBooks, favoriteBooks, cloudBookshelves } = get();
  if (!userId) return;

  try {
    const supabase = createClient();

    if (savedBooks.length > 0) {
      const targetShelfId =
        cloudBookshelves.find((s) => s.is_default)?.id || cloudBookshelves[0]?.id;
      if (targetShelfId) {
        const inserts = savedBooks.map((b) => toCloudBookInsert(b, userId, targetShelfId));

        await supabase.from('bookshelf_items').upsert(inserts, {
          onConflict: 'bookshelf_id,book_id',
        });
      }
    }

    if (favoriteBooks.length > 0) {
      const favoriteInserts = favoriteBooks.map((b) => toCloudBookInsert(b, userId));

      await supabase.from('user_favorites').upsert(favoriteInserts, {
        onConflict: 'user_id,book_id',
      });
      set({ lastFavoritesSyncAt: new Date().toISOString() });
    }
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Creates a new custom named shelf in Supabase and activates it locally.
 */
export async function executeCreateCloudBookshelf(
  name: string,
  userId: string,
  isPublic = true,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<Bookshelf | null> {
  const trimmed = name.trim();
  if (!trimmed || !userId || trimmed.toLowerCase() === 'general') return null;

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('bookshelves')
      .insert({
        user_id: userId,
        name: name.trim(),
        is_default: false,
        is_public: isPublic,
      })
      .select()
      .single();

    if (!error && data) {
      const newShelf = data as Bookshelf;
      set({
        cloudBookshelves: [...get().cloudBookshelves, newShelf],
        activeBookshelfId: newShelf.id,
      });
      return newShelf;
    }
  } catch {
    // Non-blocking fallback
  }
  return null;
}

async function mutateCloudBookshelfRow(
  shelfId: string,
  userId: string,
  patch: { name?: string; is_public?: boolean },
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<boolean> {
  const applyLocal = () => {
    set({
      cloudBookshelves: get().cloudBookshelves.map((s) =>
        s.id === shelfId ? { ...s, ...patch } : s
      ),
    });
  };
  const queueOffline = () => {
    applyLocal();
    get().queueOutboxAction?.({
      type: 'UPDATE_SHELF',
      payload: {
        shelf_id: shelfId,
        user_id: userId,
        ...patch,
      },
    });
    return true;
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return queueOffline();
  }

  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('bookshelves')
      .update(patch)
      .eq('id', shelfId)
      .eq('user_id', userId);

    if (!error) {
      applyLocal();
      return true;
    }
  } catch {
    return queueOffline();
  }
  return false;
}

/**
 * Renames a custom shelf and optionally updates its public visibility in Supabase.
 */
export async function executeUpdateCloudBookshelf(
  shelfId: string,
  name: string,
  userId: string,
  isPublic: boolean | undefined,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<boolean> {
  const trimmedName = name.trim();
  if (!shelfId || !trimmedName || !userId) return false;

  const patch: { name: string; is_public?: boolean } = {
    name: trimmedName,
    ...(isPublic !== undefined ? { is_public: isPublic } : {}),
  };
  return mutateCloudBookshelfRow(shelfId, userId, patch, get, set);
}

/**
 * Updates only the public/private visibility flag of a bookshelf.
 */
export async function executeUpdateBookshelfPrivacy(
  shelfId: string,
  isPublic: boolean,
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<boolean> {
  if (!shelfId || !userId) return false;
  return mutateCloudBookshelfRow(shelfId, userId, { is_public: isPublic }, get, set);
}

/**
 * Deletes a custom shelf and safely reassigns its books to the default General shelf.
 */
export async function executeDeleteCloudBookshelf(
  shelfId: string,
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<boolean> {
  if (!shelfId || !userId) return false;

  try {
    const supabase = createClient();
    const nextShelves = get().cloudBookshelves.filter((s) => s.id !== shelfId);
    const defaultShelf = nextShelves.find((s) => s.is_default) || nextShelves[0];

    if (defaultShelf) {
      await supabase
        .from('bookshelf_items')
        .update({ bookshelf_id: defaultShelf.id })
        .eq('bookshelf_id', shelfId)
        .eq('user_id', userId);
    } else {
      await supabase
        .from('bookshelf_items')
        .delete()
        .eq('bookshelf_id', shelfId)
        .eq('user_id', userId);
    }

    const { error } = await supabase
      .from('bookshelves')
      .delete()
      .eq('id', shelfId)
      .eq('user_id', userId);

    if (!error) {
      set({
        cloudBookshelves: nextShelves,
        activeBookshelfId: defaultShelf?.id || null,
        cloudBookshelfItems: get().cloudBookshelfItems.map((item) =>
          item.bookshelf_id === shelfId && defaultShelf
            ? { ...item, bookshelf_id: defaultShelf.id }
            : item
        ),
      });
      return true;
    }
  } catch {
    // Non-blocking fallback
  }
  return false;
}

/**
 * Moves a book between shelves locally and persists the change to Supabase.
 */
export async function executeMoveBookToShelf(
  bookId: number,
  targetShelfId: string,
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<boolean> {
  if (!bookId || !targetShelfId) return false;

  const { cloudBookshelfItems, savedBooks } = get();
  const existingItem = cloudBookshelfItems.find((i) => i.book_id === bookId);
  const bookObj = savedBooks.find((b) => b.id === bookId);

  let nextItems: BookshelfItem[];
  if (existingItem) {
    nextItems = cloudBookshelfItems.map((item) =>
      item.book_id === bookId ? { ...item, bookshelf_id: targetShelfId } : item
    );
  } else {
    nextItems = [
      ...cloudBookshelfItems,
      {
        bookshelf_id: targetShelfId,
        user_id: userId || '',
        book_id: bookId,
        created_at: new Date().toISOString(),
      },
    ];
  }

  // Instant local update
  set({ cloudBookshelfItems: nextItems });

  if (userId) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      get().queueOutboxAction?.({
        type: 'MOVE_BOOK',
        payload: {
          user_id: userId,
          book_id: bookId,
          bookshelf_id: targetShelfId,
        },
      });
      return true;
    }
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('bookshelf_items')
        .update({ bookshelf_id: targetShelfId })
        .eq('book_id', bookId)
        .eq('user_id', userId);

      if (error && bookObj) {
        const insertPayload = toCloudBookInsert(bookObj, userId, targetShelfId);
        await supabase.from('bookshelf_items').insert(insertPayload);
      }
    } catch {
      get().queueOutboxAction?.({
        type: 'MOVE_BOOK',
        payload: {
          user_id: userId,
          book_id: bookId,
          bookshelf_id: targetShelfId,
        },
      });
    }
  }
  return true;
}

/**
 * Synchronizes a user's star-rating and reading-status curation row to `user_book_curation`,
 * deleting the cloud row when both fields are cleared and queueing failed mutations to outbox.
 */
export async function executeSyncCurationMutation(
  params: {
    userId: string;
    bookId: number;
    rating: number | null;
    readingStatus: ReadingStatus | null;
    updatedAt: string;
  },
  queueOutboxAction: (action: OutboxActionInput) => void
): Promise<void> {
  const { userId, bookId, rating, readingStatus, updatedAt } = params;
  if (!userId) return;

  if (rating === null && readingStatus === null) {
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('user_book_curation')
        .delete()
        .eq('user_id', userId)
        .eq('book_id', bookId);
      if (error) throw error;
    } catch {
      queueOutboxAction({
        type: 'DELETE_CURATION',
        payload: { user_id: userId, book_id: bookId },
      });
    }
    return;
  }

  const payload = {
    user_id: userId,
    book_id: bookId,
    rating,
    reading_status: readingStatus,
    updated_at: updatedAt,
  };
  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('user_book_curation')
      .upsert(payload, { onConflict: 'user_id,book_id' });
    if (error) throw error;
  } catch {
    queueOutboxAction({
      type: 'UPSERT_CURATION',
      payload,
    });
  }
}
