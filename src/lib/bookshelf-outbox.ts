/**
 * @module src/lib/bookshelf-outbox
 * @scope Offline bookshelf outbox queue types, legacy payload sanitization, PostgREST action dispatchers, and per-user sync controllers.
 * @invariant Sanitize every persisted outbox action payload through an explicit per-action column allowlist via `sanitizeBookshelfOutboxAction` before PostgREST `.upsert()`, project explicit allowlisted columns in `OUTBOX_DISPATCHERS.UPSERT_CURATION`, flush mutations coalesced per `userId` via `outboxFlushController` and `flushTypedOutbox` (scoping `DELETE_BOOK` by optional `user_id` when present while preserving legacy queued items), and invalidate passive mount cooldowns on local writes (`invalidateBookshelfSyncCooldown`, `markBookshelfOutboxDirty`).
 * @rationale Isolating the relational outbox mechanics from multi-table cloud reconciliation keeps returning offline PWAs compatible with slim normalized schemas without bloating `bookshelf-cloud-sync.ts`.
 * @adr ADR-005, ADR-069, ADR-071, ADR-080, ADR-087
 */

import type { CatalogBook, ReadingStatus } from '@/types/book.types';
import { createClient } from '@/lib/supabase/client';
import {
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from '@/stores/useAuthStore';
import {
  createUserSyncController,
  flushTypedOutbox,
} from '@/lib/sync-primitives';
import type { Bookshelf, BookshelfItem, Database } from '@/types/database.types';

export type OutboxActionInput =
  | {
      type: 'DELETE_BOOK';
      payload: { bookshelf_id: string; book_id: number; user_id?: string };
    }
  | {
      type: 'INSERT_BOOK';
      payload: {
        bookshelf_id: string;
        user_id: string;
        book_id: number;
      };
    }
  | {
      type: 'DELETE_FAVORITE';
      payload: { user_id: string; book_id: number };
    }
  | {
      type: 'UPSERT_FAVORITE';
      payload: {
        user_id: string;
        book_id: number;
      };
    }
  | {
      type: 'UPSERT_CURATION';
      payload: {
        user_id: string;
        book_id: number;
        rating?: number | null;
        reading_status?: ReadingStatus | null;
        updated_at?: string;
      };
    }
  | {
      type: 'DELETE_CURATION';
      payload: { user_id: string; book_id: number };
    }
  | {
      type: 'MOVE_BOOK';
      payload: {
        user_id: string;
        book_id: number;
        bookshelf_id: string;
      };
    }
  | {
      type: 'UPDATE_SHELF';
      payload: {
        shelf_id: string;
        user_id: string;
        name?: string;
        is_public?: boolean;
      };
    };

export type OutboxAction = OutboxActionInput & {
  id: string;
  timestamp: string;
};

export interface BookshelfSyncSlice {
  savedBooks: CatalogBook[];
  favoriteBooks: CatalogBook[];
  recentBooks?: CatalogBook[];
  favoriteBookIds: number[];
  bookRatings: Record<number, number>;
  bookStatuses: Record<number, ReadingStatus>;
  curationHistory: Record<number, string>;
  deletedBookIds: Record<number, string>;
  deletedFavoriteBookIds: Record<number, string>;
  lastFavoritesSyncAt: string | null;
  lastBookshelfSyncAt: string | null;
  cloudBookshelves: Bookshelf[];
  cloudBookshelfItems: BookshelfItem[];
  activeBookshelfId: string | null;
  isSyncing: boolean;
  outbox: OutboxAction[];
  queueOutboxAction?: (action: OutboxActionInput) => void;
  flushOutbox: (userId: string) => Promise<void>;
}

export type BookshelfGetState = () => BookshelfSyncSlice;
export type BookshelfSetState = (partial: Partial<BookshelfSyncSlice>) => void;

type OutboxDispatcher = (
  supabase: ReturnType<typeof createClient>,
  payload: Record<string, unknown>
) => PromiseLike<{ error: unknown }>;

/**
 * Strips retired bibliographic snapshot fields (`book_title`, `book_authors`, `cover_url`)
 * from persisted offline outbox mutations so returning PWAs never fail with `PGRST204`.
 */
const ALLOWED_OUTBOX_PAYLOAD_KEYS: Record<OutboxAction['type'], readonly string[]> = {
  INSERT_BOOK: ['bookshelf_id', 'user_id', 'book_id'],
  DELETE_BOOK: ['bookshelf_id', 'book_id', 'user_id'],
  UPSERT_FAVORITE: ['user_id', 'book_id'],
  DELETE_FAVORITE: ['user_id', 'book_id'],
  UPSERT_CURATION: ['user_id', 'book_id', 'rating', 'reading_status', 'updated_at'],
  DELETE_CURATION: ['user_id', 'book_id'],
  MOVE_BOOK: ['user_id', 'book_id', 'bookshelf_id'],
  UPDATE_SHELF: ['shelf_id', 'user_id', 'name', 'is_public'],
};

export function sanitizeBookshelfOutboxAction(action: OutboxAction): OutboxAction {
  const allowedKeys = ALLOWED_OUTBOX_PAYLOAD_KEYS[action.type];
  const raw = action.payload as Record<string, unknown>;
  const hasDisallowedKey = Object.keys(raw).some((key) => !allowedKeys.includes(key));
  if (!hasDisallowedKey) {
    return action;
  }

  if (action.type === 'INSERT_BOOK') {
    return {
      ...action,
      payload: {
        bookshelf_id: String(raw.bookshelf_id),
        user_id: String(raw.user_id),
        book_id: Number(raw.book_id),
      },
    };
  }
  if (action.type === 'UPSERT_FAVORITE') {
    return {
      ...action,
      payload: {
        user_id: String(raw.user_id),
        book_id: Number(raw.book_id),
      },
    };
  }

  const sanitizedPayload = Object.fromEntries(
    allowedKeys
      .filter((key) => Object.hasOwn(raw, key) && raw[key] !== undefined)
      .map((key) => [key, raw[key]])
  );

  return {
    ...action,
    payload: sanitizedPayload,
  } as OutboxAction;
}

const OUTBOX_DISPATCHERS: Record<OutboxAction['type'], OutboxDispatcher> = {
  DELETE_BOOK: (sb, p) => {
    const query = sb
      .from('bookshelf_items')
      .delete()
      .eq('bookshelf_id', String(p.bookshelf_id))
      .eq('book_id', Number(p.book_id));
    if (
      typeof p.user_id === 'string' &&
      p.user_id &&
      query &&
      typeof (query as { eq?: unknown }).eq === 'function'
    ) {
      return (
        query as { eq: (col: string, val: string) => PromiseLike<{ error: unknown }> }
      ).eq('user_id', p.user_id);
    }
    return query;
  },
  DELETE_FAVORITE: (sb, p) =>
    sb
      .from('user_favorites')
      .delete()
      .eq('user_id', String(p.user_id))
      .eq('book_id', Number(p.book_id)),
  INSERT_BOOK: (sb, p) =>
    sb
      .from('bookshelf_items')
      .upsert(
        {
          bookshelf_id: String(p.bookshelf_id),
          user_id: String(p.user_id),
          book_id: Number(p.book_id),
        } satisfies Database['public']['Tables']['bookshelf_items']['Insert'],
        {
          onConflict: 'bookshelf_id,book_id',
        }
      ),
  UPSERT_FAVORITE: (sb, p) =>
    sb
      .from('user_favorites')
      .upsert(
        {
          user_id: String(p.user_id),
          book_id: Number(p.book_id),
        } satisfies Database['public']['Tables']['user_favorites']['Insert'],
        {
          onConflict: 'user_id,book_id',
        }
      ),
  UPSERT_CURATION: (sb, p) => {
    const row: Database['public']['Tables']['user_book_curation']['Insert'] = {
      user_id: String(p.user_id),
      book_id: Number(p.book_id),
      ...(p.rating !== undefined ? { rating: p.rating as number | null } : {}),
      ...(p.reading_status !== undefined
        ? {
            reading_status:
              p.reading_status as Database['public']['Tables']['user_book_curation']['Insert']['reading_status'],
          }
        : {}),
      ...(p.updated_at !== undefined ? { updated_at: String(p.updated_at) } : {}),
    };
    return sb.from('user_book_curation').upsert(row, {
      onConflict: 'user_id,book_id',
    });
  },
  DELETE_CURATION: (sb, p) =>
    sb
      .from('user_book_curation')
      .delete()
      .eq('user_id', String(p.user_id))
      .eq('book_id', Number(p.book_id)),
  MOVE_BOOK: (sb, p) =>
    sb
      .from('bookshelf_items')
      .update({ bookshelf_id: String(p.bookshelf_id) })
      .eq('book_id', Number(p.book_id))
      .eq('user_id', String(p.user_id)),
  UPDATE_SHELF: (sb, p) => {
    const updateFields: { name?: string; is_public?: boolean } = {};
    if (typeof p.name === 'string') updateFields.name = p.name;
    if (typeof p.is_public === 'boolean') updateFields.is_public = p.is_public;
    return sb
      .from('bookshelves')
      .update(updateFields)
      .eq('id', String(p.shelf_id))
      .eq('user_id', String(p.user_id));
  },
};

export const outboxFlushController = createUserSyncController();
export const bookshelfSyncController = createUserSyncController();

/**
 * Invalidates passive bookshelf sync cooldown for a user (or all users) without wiping cloud cursors.
 */
export function invalidateBookshelfSyncCooldown(userId?: string): void {
  bookshelfSyncController.invalidateCooldown(userId);
}

/**
 * Marks active in-flight bookshelf sync/outbox passes dirty and clears passive sync cooldown
 * when mutations are queued offline or during an active network round-trip.
 */
export function markBookshelfOutboxDirty(userId?: string): void {
  outboxFlushController.markDirtyIfInFlight(userId);
  bookshelfSyncController.markDirtyIfInFlight(userId);
}

/**
 * Flushes pending offline outbox actions to Supabase, retaining only failed mutations.
 * Deduplicates concurrent flushes per userId.
 */
export function executeFlushOutbox(
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState
): Promise<void> {
  const supabase = createClient();
  return flushTypedOutbox({
    userId,
    controller: outboxFlushController,
    getOutbox: () => get().outbox,
    setOutbox: (nextOutbox) => set({ outbox: nextOutbox }),
    verifySession: async () =>
      !shouldVerifyCloudSession(supabase) || (await verifyActiveCloudSession(supabase, userId)),
    dispatch: async (action) => {
      const dispatcher = OUTBOX_DISPATCHERS[action.type];
      if (!dispatcher) return;
      return dispatcher(supabase, action.payload);
    },
  });
}
