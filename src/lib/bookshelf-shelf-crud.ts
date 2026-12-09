/**
 * @module src/lib/bookshelf-shelf-crud
 * @scope Cloud custom-shelf CRUD executors, shelf-to-shelf moves, guest library migration, and unified `user_book_curation` upsert/delete synchronization.
 * @invariant Protect reserved default shelf names (`"general"` case-insensitive), fall back to `UPDATE_SHELF`/`MOVE_BOOK` outbox queueing when offline or on upload failure/0-row update misses (`executeMoveBookToShelf`), remove overlapping `defaultShelf` `book_id`s before reassigning items and check `{ error }` ahead of `ON DELETE CASCADE` shelf deletion (`executeDeleteCloudBookshelf`), gate `lastFavoritesSyncAt` on successful guest migration upserts (`executeMigrateLocalBooksToCloud`), and delete/upsert `user_book_curation` uniformly when rating/status mutate.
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

      const favRes = await supabase.from('user_favorites').upsert(favoriteInserts, {
        onConflict: 'user_id,book_id',
      });
      if (!favRes?.error) {
        set({ lastFavoritesSyncAt: new Date().toISOString() });
      }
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
      // Remove overlapping book_ids already present on defaultShelf before reassigning
      // so composite PK (bookshelf_id, book_id) collisions cannot fail UPDATE prior to ON DELETE CASCADE.
      const defaultBookIds = new Set<number>(
        get()
          .cloudBookshelfItems.filter((item) => item.bookshelf_id === defaultShelf.id)
          .map((item) => item.book_id)
      );
      const shelfBookIds = new Set<number>(
        get()
          .cloudBookshelfItems.filter((item) => item.bookshelf_id === shelfId)
          .map((item) => item.book_id)
      );

      const itemsSelectTable = supabase.from('bookshelf_items');
      if (typeof itemsSelectTable?.select === 'function') {
        const [defaultRowsRes, shelfRowsRes] = await Promise.all([
          supabase
            .from('bookshelf_items')
            .select('book_id')
            .eq('bookshelf_id', defaultShelf.id)
            .eq('user_id', userId),
          supabase
            .from('bookshelf_items')
            .select('book_id')
            .eq('bookshelf_id', shelfId)
            .eq('user_id', userId),
        ]);
        if (defaultRowsRes?.error || shelfRowsRes?.error) {
          return false;
        }
        for (const row of (defaultRowsRes?.data as Array<{ book_id?: number }> | null) ?? []) {
          if (typeof row?.book_id === 'number') defaultBookIds.add(row.book_id);
        }
        for (const row of (shelfRowsRes?.data as Array<{ book_id?: number }> | null) ?? []) {
          if (typeof row?.book_id === 'number') shelfBookIds.add(row.book_id);
        }
      }

      const overlappingIds = Array.from(shelfBookIds).filter((id) => defaultBookIds.has(id));
      if (overlappingIds.length > 0) {
        const overlapChain = supabase
          .from('bookshelf_items')
          .delete()
          .eq('bookshelf_id', shelfId)
          .eq('user_id', userId);
        if (typeof (overlapChain as { in?: unknown })?.in === 'function') {
          const overlapRes = await (
            overlapChain as { in: (col: string, vals: number[]) => PromiseLike<{ error?: unknown }> }
          ).in('book_id', overlappingIds);
          if (overlapRes?.error) {
            return false;
          }
        } else if (typeof (overlapChain as { eq?: unknown })?.eq === 'function') {
          for (const dupId of overlappingIds) {
            const perRowChain = supabase
              .from('bookshelf_items')
              .delete()
              .eq('bookshelf_id', shelfId)
              .eq('user_id', userId);
            const rowRes = await (
              perRowChain as { eq: (col: string, val: number) => PromiseLike<{ error?: unknown }> }
            ).eq('book_id', dupId);
            if (rowRes?.error) {
              return false;
            }
          }
        }
      }

      const reassignRes = await supabase
        .from('bookshelf_items')
        .update({ bookshelf_id: defaultShelf.id })
        .eq('bookshelf_id', shelfId)
        .eq('user_id', userId);
      if (reassignRes?.error) {
        return false;
      }
    } else {
      const clearItemsRes = await supabase
        .from('bookshelf_items')
        .delete()
        .eq('bookshelf_id', shelfId)
        .eq('user_id', userId);
      if (clearItemsRes?.error) {
        return false;
      }
    }

    const { error } = await supabase
      .from('bookshelves')
      .delete()
      .eq('id', shelfId)
      .eq('user_id', userId);

    if (!error) {
      const seenKeys = new Set<string>();
      const nextItems: BookshelfItem[] = [];
      for (const item of get().cloudBookshelfItems) {
        if (!defaultShelf && item.bookshelf_id === shelfId) continue;
        const mapped =
          item.bookshelf_id === shelfId && defaultShelf
            ? { ...item, bookshelf_id: defaultShelf.id }
            : item;
        const compositeKey = `${mapped.bookshelf_id}:${mapped.book_id}`;
        if (!seenKeys.has(compositeKey)) {
          seenKeys.add(compositeKey);
          nextItems.push(mapped);
        }
      }
      set({
        cloudBookshelves: nextShelves,
        activeBookshelfId: defaultShelf?.id || null,
        cloudBookshelfItems: nextItems,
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
      const updateQuery = supabase
        .from('bookshelf_items')
        .update({ bookshelf_id: targetShelfId })
        .eq('book_id', bookId)
        .eq('user_id', userId);

      let updateError: unknown = null;
      let matchedZeroRows = false;
      if (updateQuery && typeof (updateQuery as { select?: unknown }).select === 'function') {
        const updateRes = await (
          updateQuery as unknown as {
            select: (cols: string) => PromiseLike<{ data?: unknown[] | null; error?: unknown }>;
          }
        ).select('book_id');
        updateError = updateRes?.error ?? null;
        matchedZeroRows =
          !updateError && Array.isArray(updateRes?.data) && updateRes.data.length === 0;
      } else {
        const updateRes = await updateQuery;
        updateError = updateRes?.error ?? null;
      }

      if (updateError || matchedZeroRows) {
        if (bookObj) {
          const insertPayload = toCloudBookInsert(bookObj, userId, targetShelfId);
          const itemsTable = supabase.from('bookshelf_items');
          const upsertOrInsertRes =
            typeof itemsTable?.upsert === 'function'
              ? await itemsTable.upsert(insertPayload, { onConflict: 'bookshelf_id,book_id' })
              : await itemsTable.insert(insertPayload);
          if (upsertOrInsertRes?.error) {
            throw upsertOrInsertRes.error;
          }
        } else if (updateError) {
          throw updateError;
        }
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
