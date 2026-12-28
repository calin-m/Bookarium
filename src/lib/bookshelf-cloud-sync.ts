/**
 * Bookshelf Cloud Synchronization Engine - Bookarium
 *
 * Coordinates tombstone-aware multi-device shelf & favorite reconciliation,
 * Last-Write-Wins (LWW) curation merging, and facade re-exports for `bookshelf-outbox`
 * and `bookshelf-shelf-crud`.
 *
 * @module src/lib/bookshelf-cloud-sync
 * @scope Supabase bi-directional synchronization facade for `bookshelves`, `bookshelf_items`, `user_favorites`, and `user_book_curation`.
 * @invariant Coalesce outbox flushes via `bookshelf-outbox` (`executeFlushOutbox`), select explicit slim column projections per user table (no `select('*')`), guard reads/writes behind `verifyActiveCloudSession`, reconcile initial guest shelf uploads in `BOOKSHELF_WRITE_CHUNK_SIZE` (`500`) chunks (`upsertBookshelfItemsAndReconcile`), gate `lastBookshelfSyncAt`, `lastFavoritesSyncAt`, `lastCurationSyncAt`, and `bookshelfSyncController.markSynced()` strictly on zero-error uploads, and honor caller-supplied `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) unless dirty outboxes exist.
 * @invariant Hydrate missing or placeholder-titled (`isPlaceholderTitle`) cold-device book metadata from `public.books` in one batched primary-key query (`fetchCatalogBooksByIds`) while preserving authentic local `CatalogBook` titles, lifespans, and subjects non-regressively on warm syncs (`mergeCloudBookWithLocal`, `sanitizeCatalogBookCover`), delete tombstoned shelf items via composite `(bookshelf_id, book_id)` keys using timestamp-aware LWW comparison (`shouldTombstoneDeleteRemoteRow`) so newer remote re-saves win and confirmed tombstones prune cleanly, pre-fetch `user_book_curation` before `flushOutbox` when timestamped `UPSERT_CURATION` actions exist so stale offline edits never clobber newer remote rows, and prevent cleared-curation resurrection using `lastCurationSyncAt` (`lastCurationSyncAt ?? lastBookshelfSyncAt`).
 * @rationale Single-commit atomic state reconciliation, batched `public.books` hydration, shared tombstone collection merging, and modular outbox/CRUD submodules keep multi-device shelf sync maintainable without breaking public facade imports.
 * @adr ADR-005, ADR-069, ADR-080, ADR-087
 */

import type { CatalogBook, ReadingStatus } from '@/types/book.types';
import { createClient } from '@/lib/supabase/client';
import { DOWNLOADED_SHELF_ID, FAVORITES_SHELF_ID } from '@/lib/book-sorting';
import { hasVerifiedCloudSyncSession } from '@/stores/useAuthStore';
import { fetchPaginatedUserRows } from '@/lib/sync-primitives';
import type { Bookshelf, BookshelfItem, UserFavorite, Database } from '@/types/database.types';
import {
  toCatalogBookFromCloudRow,
  toCloudBookInsert,
  normalizeCloudCoverUrl,
  sanitizeCatalogBookCover,
  type CloudBookRow,
} from '@/lib/adapters/book.adapter';
import { fetchCatalogBooksByIds } from '@/lib/catalog/book-hydrator';
import { isPlaceholderAuthor, isPlaceholderTitle } from '@/lib/book-metadata';
import { buildR2CoverUrl, resolveBookCoverUrl } from '@/lib/utils';
import {
  bookshelfSyncController,
  type BookshelfGetState,
  type BookshelfSetState,
  type BookshelfSyncSlice,
} from '@/lib/bookshelf-outbox';

export {
  bookshelfSyncController,
  executeFlushOutbox,
  invalidateBookshelfSyncCooldown,
  markBookshelfOutboxDirty,
  sanitizeBookshelfOutboxAction,
  type BookshelfGetState,
  type BookshelfSetState,
  type BookshelfSyncSlice,
  type OutboxAction,
  type OutboxActionInput,
} from '@/lib/bookshelf-outbox';

export {
  executeCreateCloudBookshelf,
  executeDeleteCloudBookshelf,
  executeMigrateLocalBooksToCloud,
  executeMoveBookToShelf,
  executeSyncCurationMutation,
  executeUpdateBookshelfPrivacy,
  executeUpdateCloudBookshelf,
} from '@/lib/bookshelf-shelf-crud';

export const BOOKSHELF_WRITE_CHUNK_SIZE = 500;

/**
 * Compares a local deletion tombstone timestamp against a remote row's `created_at`.
 * Returns `false` when a valid remote timestamp is strictly newer than the tombstone
 * (meaning the user re-saved/re-favorited the book on another device after the delete).
 * Treats missing/unparseable remote timestamps or legacy boolean tombstones as active (`true`).
 */
export function shouldTombstoneDeleteRemoteRow(
  tombstoneValue: boolean | string | undefined,
  remoteCreatedAt?: string | null
): boolean {
  if (!tombstoneValue) return false;
  if (typeof tombstoneValue !== 'string' || !remoteCreatedAt) return true;
  const tombstoneMs = Date.parse(tombstoneValue);
  const remoteMs = Date.parse(remoteCreatedAt);
  if (!Number.isFinite(tombstoneMs) || !Number.isFinite(remoteMs)) return true;
  return tombstoneMs >= remoteMs;
}

async function upsertBookshelfItemsAndReconcile(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  inserts: Array<Database['public']['Tables']['bookshelf_items']['Insert']>,
  existingCloudItems: BookshelfItem[]
): Promise<{ items: BookshelfItem[] | null; error: unknown | null }> {
  try {
    const collectedReturned: BookshelfItem[] = [];
    let allChunksReturnedArrays = true;

    for (let i = 0; i < inserts.length; i += BOOKSHELF_WRITE_CHUNK_SIZE) {
      const chunk = inserts.slice(i, i + BOOKSHELF_WRITE_CHUNK_SIZE);
      const upsertQuery = supabase.from('bookshelf_items').upsert(chunk, {
        onConflict: 'bookshelf_id,book_id',
      });

      if (
        upsertQuery &&
        typeof (upsertQuery as unknown as { select?: unknown }).select === 'function'
      ) {
        const { data: returnedItems, error } = await (
          upsertQuery as unknown as {
            select: () => Promise<{ data?: BookshelfItem[] | null; error?: unknown }>;
          }
        ).select();

        if (error) {
          return { items: null, error };
        }

        if (Array.isArray(returnedItems)) {
          collectedReturned.push(...returnedItems);
        } else {
          allChunksReturnedArrays = false;
        }
      } else {
        allChunksReturnedArrays = false;
        const upsertRes = (await upsertQuery) as { error?: unknown } | undefined;
        if (upsertRes?.error) {
          return { items: null, error: upsertRes.error };
        }
      }
    }

    if (allChunksReturnedArrays) {
      const mergedByKey = new Map<string, BookshelfItem>();
      for (const item of existingCloudItems) {
        mergedByKey.set(`${item.bookshelf_id}:${item.book_id}`, item);
      }
      for (const item of collectedReturned) {
        mergedByKey.set(`${item.bookshelf_id}:${item.book_id}`, item);
      }
      return {
        items: Array.from(mergedByKey.values()).sort((a, b) => {
          const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
          const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
          if (timeB !== timeA) return timeB - timeA;
          return a.book_id - b.book_id;
        }),
        error: null,
      };
    }

    const { data: updatedItems, error: selectErr } = await safeSelectByUser<BookshelfItem>(
      supabase,
      'bookshelf_items',
      userId,
      'deterministic_items'
    );
    return { items: updatedItems, error: selectErr ?? null };
  } catch (err) {
    return { items: null, error: err };
  }
}

/**
 * Defensively applies primary created_at ordering and deterministic secondary book_id tie-breaking.
 * Resilient against single-order unit test mocks.
 */
export function applyDeterministicItemOrdering<
  T extends { order?: (col: string, opts?: { ascending?: boolean }) => T }
>(query: T): T {
  if (typeof query?.order === 'function') {
    const firstOrdered = query.order('created_at', { ascending: false });
    if (typeof firstOrdered?.order === 'function') {
      return firstOrdered.order('book_id', { ascending: true });
    }
    return firstOrdered;
  }
  return query;
}

/**
 * Merges a cloud-reconstructed CatalogBook stub with an existing rich local CatalogBook
 * so subjects, bookshelves, translators, languages, authentic download_count, and formats
 * are never wiped during authoritative cloud synchronization.
 */
function hasBookAuthorLifespans(book: CatalogBook): boolean {
  return Boolean(book.authors?.some((a) => a.birth_year != null || a.death_year != null));
}

function hasAuthenticBookAuthors(book: CatalogBook): boolean {
  return Boolean(book.authors?.some((a) => a.name && !isPlaceholderAuthor(a.name)));
}

/**
 * Non-regressively enriches a local `CatalogBook` with richer metadata from a fresh cloud/catalog
 * fetch while reporting whether any field or cover normalization changed.
 */
export function enrichNonRegressiveCatalogBook(
  existing: CatalogBook,
  fresh: CatalogBook,
  sanitizeCover: (book: CatalogBook) => CatalogBook
): { book: CatalogBook; changed: boolean } {
  const sanitizedExisting = sanitizeCover(existing);
  const hasNormalizedCover = sanitizedExisting !== existing;
  const sanitizedFresh = sanitizeCover(fresh);

  const hasNewTitle =
    isPlaceholderTitle(sanitizedExisting.title) &&
    !isPlaceholderTitle(sanitizedFresh.title);
  const hasNewLifespans =
    hasBookAuthorLifespans(sanitizedFresh) && !hasBookAuthorLifespans(existing);
  const hasNewAuthors =
    !hasAuthenticBookAuthors(existing) && hasAuthenticBookAuthors(sanitizedFresh);
  const hasNewFormats =
    Boolean(sanitizedFresh.formats) &&
    Object.keys(sanitizedFresh.formats).some((key) => !sanitizedExisting.formats?.[key]);
  const hasNewTranslators = Boolean(
    sanitizedFresh.translators &&
      sanitizedFresh.translators.length > 0 &&
      (!existing.translators || existing.translators.length === 0)
  );
  const hasNewSubjects =
    (!existing.subjects || existing.subjects.length === 0) &&
    Boolean(sanitizedFresh.subjects && sanitizedFresh.subjects.length > 0);
  const hasNewContentFormat = Boolean(
    sanitizedFresh.content_format &&
      sanitizedExisting.content_format !== sanitizedFresh.content_format
  );

  if (
    !hasNormalizedCover &&
    !hasNewTitle &&
    !hasNewLifespans &&
    !hasNewAuthors &&
    !hasNewFormats &&
    !hasNewTranslators &&
    !hasNewSubjects &&
    !hasNewContentFormat
  ) {
    return { book: existing, changed: false };
  }

  const isNonTxtFresh =
    sanitizedFresh.content_format && sanitizedFresh.content_format !== 'txt';
  const mergedFormats = isNonTxtFresh
    ? {
        ...(sanitizedExisting.formats?.['image/jpeg']
          ? { 'image/jpeg': sanitizedExisting.formats['image/jpeg'] }
          : {}),
        ...sanitizedFresh.formats,
      }
    : { ...sanitizedExisting.formats, ...sanitizedFresh.formats };

  return {
    changed: true,
    book: {
      ...sanitizedExisting,
      title: hasNewTitle ? sanitizedFresh.title : sanitizedExisting.title,
      authors:
        (hasNewLifespans || hasNewAuthors) && sanitizedFresh.authors
          ? sanitizedFresh.authors
          : sanitizedExisting.authors,
      translators:
        hasNewTranslators && sanitizedFresh.translators
          ? sanitizedFresh.translators
          : sanitizedExisting.translators,
      subjects:
        hasNewSubjects && sanitizedFresh.subjects
          ? sanitizedFresh.subjects
          : sanitizedExisting.subjects,
      bookshelves:
        (!sanitizedExisting.bookshelves || sanitizedExisting.bookshelves.length === 0) &&
        sanitizedFresh.bookshelves
          ? sanitizedFresh.bookshelves
          : sanitizedExisting.bookshelves,
      languages:
        (!sanitizedExisting.languages || sanitizedExisting.languages.length === 0) &&
        sanitizedFresh.languages
          ? sanitizedFresh.languages
          : sanitizedExisting.languages,
      download_count: sanitizedExisting.download_count || sanitizedFresh.download_count || 0,
      ...(sanitizedFresh.content_format
        ? { content_format: sanitizedFresh.content_format }
        : {}),
      formats: mergedFormats,
    },
  };
}

/**
 * Merges a reconstructed cloud `CatalogBook` with an existing local `CatalogBook` non-regressively
 * so richer local metadata (author lifespans, authentic titles, subjects, languages, cover art)
 * are never wiped during authoritative cloud synchronization.
 */
export function mergeCloudBookWithLocal(
  cloudBook: CatalogBook,
  localBook?: CatalogBook
): CatalogBook {
  if (!localBook) return cloudBook;

  const cloudHasLifespans = hasBookAuthorLifespans(cloudBook);
  const localHasLifespans = hasBookAuthorLifespans(localBook);
  const cloudHasAuthenticAuthors = hasAuthenticBookAuthors(cloudBook);
  const localHasAuthenticAuthors = hasAuthenticBookAuthors(localBook);

  const authors = cloudHasLifespans
    ? cloudBook.authors
    : localHasLifespans
      ? localBook.authors
      : cloudHasAuthenticAuthors
        ? cloudBook.authors
        : localHasAuthenticAuthors
          ? localBook.authors
          : cloudBook.authors?.length
            ? cloudBook.authors
            : localBook.authors;

  const cloudHasAuthenticTitle = Boolean(
    cloudBook.title && !isPlaceholderTitle(cloudBook.title)
  );
  const localHasAuthenticTitle = Boolean(
    localBook.title && !isPlaceholderTitle(localBook.title)
  );
  const resolvedTitle = cloudHasAuthenticTitle
    ? cloudBook.title
    : localHasAuthenticTitle
      ? localBook.title
      : cloudBook.title || localBook.title;

  const hasRichLocalLanguages =
    Array.isArray(localBook.languages) &&
    localBook.languages.length > 0 &&
    !(
      localBook.languages.length === 1 &&
      localBook.languages[0] === 'en' &&
      cloudBook.languages?.some((l) => l !== 'en')
    );

  const cloudCover = cloudBook.formats?.['image/jpeg'];
  const localCover = localBook.formats?.['image/jpeg'];
  const defaultR2Cover = buildR2CoverUrl(cloudBook.id);
  const hasExplicitCustomCloudCover = Boolean(
    cloudCover &&
      cloudCover !== defaultR2Cover &&
      normalizeCloudCoverUrl(cloudCover) !== null
  );
  const resolvedCover = hasExplicitCustomCloudCover
    ? cloudCover
    : resolveBookCoverUrl(cloudBook.id, localCover || cloudCover);

  const effectiveContentFormat = cloudBook.content_format ?? localBook.content_format;
  const mergedFormats =
    cloudBook.content_format && cloudBook.content_format !== 'txt'
      ? {
          ...cloudBook.formats,
          ...(resolvedCover ? { 'image/jpeg': resolvedCover } : {}),
        }
      : {
          ...cloudBook.formats,
          ...localBook.formats,
          ...(resolvedCover ? { 'image/jpeg': resolvedCover } : {}),
        };

  return {
    ...localBook,
    ...cloudBook,
    ...(effectiveContentFormat ? { content_format: effectiveContentFormat } : {}),
    title: resolvedTitle,
    authors,
    translators:
      localBook.translators && localBook.translators.length > 0
        ? localBook.translators
        : cloudBook.translators,
    subjects:
      localBook.subjects && localBook.subjects.length > 0
        ? localBook.subjects
        : cloudBook.subjects,
    bookshelves:
      localBook.bookshelves && localBook.bookshelves.length > 0
        ? localBook.bookshelves
        : cloudBook.bookshelves,
    languages: hasRichLocalLanguages ? localBook.languages : cloudBook.languages,
    copyright: localBook.copyright ?? cloudBook.copyright,
    formats: mergedFormats,
    download_count:
      typeof localBook.download_count === 'number' &&
      localBook.download_count > 0 &&
      localBook.download_count !== 1000
        ? localBook.download_count
        : cloudBook.download_count,
  };
}

const USER_TABLE_SELECT_COLUMNS = {
  bookshelves: 'id, user_id, name, is_default, is_public, created_at, updated_at',
  bookshelf_items: 'bookshelf_id, user_id, book_id, created_at',
  user_favorites: 'user_id, book_id, created_at',
  user_book_curation: 'user_id, book_id, rating, reading_status, created_at, updated_at',
} as const;

async function safeSelectByUser<T>(
  supabase: ReturnType<typeof createClient>,
  table: 'bookshelves' | 'bookshelf_items' | 'user_favorites' | 'user_book_curation',
  userId: string,
  orderMode?: 'created_asc' | 'deterministic_items' | 'book_id_asc'
): Promise<{ data: T[] | null; error: unknown; unmocked?: boolean }> {
  try {
    const columns = USER_TABLE_SELECT_COLUMNS[table];
    const result = await fetchPaginatedUserRows<T>(() => {
      const tableRef = supabase.from(table);
      if (!tableRef || typeof tableRef.select !== 'function') {
        return null;
      }
      const eqQuery = tableRef.select(columns).eq('user_id', userId);
      if (orderMode === 'created_asc') {
        const orderFn = (eqQuery as { order?: unknown }).order;
        return typeof orderFn === 'function'
          ? (
              eqQuery as {
                order: (col: string, opts: { ascending: boolean }) => unknown;
              }
            ).order('created_at', { ascending: true })
          : eqQuery;
      }
      if (orderMode === 'book_id_asc') {
        const orderFn = (eqQuery as { order?: unknown }).order;
        return typeof orderFn === 'function'
          ? (
              eqQuery as {
                order: (col: string, opts: { ascending: boolean }) => unknown;
              }
            ).order('book_id', { ascending: true })
          : eqQuery;
      }
      if (orderMode === 'deterministic_items') {
        return applyDeterministicItemOrdering(eqQuery);
      }
      return eqQuery;
    });
    if (result.unmocked) {
      return { data: null, error: null, unmocked: true };
    }
    if (result.error) {
      return { data: null, error: result.error };
    }
    if (result.nonArrayFirstPage) {
      return { data: (result.rawNonArrayData as T[] | null | undefined) ?? null, error: null };
    }
    return { data: result.data, error: null };
  } catch (err) {
    return { data: null, error: err };
  }
}

async function reconcileTombstonedBookCollection<
  TRow extends { book_id: number; created_at?: string | null }
>(params: {
  reconstructed: CatalogBook[];
  remoteRows: TRow[];
  localCollection: CatalogBook[];
  deletedIds: Record<number, string>;
  pendingDeleteBookIds: Set<number>;
  lastSyncAt: string | null;
  deleteRemoteRow: (row: TRow) => PromiseLike<{ error?: unknown } | unknown>;
  uploadUnSyncedLocal: (books: CatalogBook[]) => Promise<void>;
}): Promise<{
  books: CatalogBook[];
  nextDeletedIds: Record<number, string>;
  hadDeleteError: boolean;
}> {
  const {
    reconstructed,
    remoteRows,
    localCollection,
    deletedIds,
    pendingDeleteBookIds,
    lastSyncAt,
    deleteRemoteRow,
    uploadUnSyncedLocal,
  } = params;

  const nextDeletedIds: Record<number, string> = { ...deletedIds };
  const resurrectedIds = new Set<number>();
  const rowsToDelete: TRow[] = [];

  for (const row of remoteRows) {
    const tombstoneValue = deletedIds[row.book_id];
    if (!tombstoneValue) continue;
    if (shouldTombstoneDeleteRemoteRow(tombstoneValue, row.created_at)) {
      rowsToDelete.push(row);
    } else {
      resurrectedIds.add(row.book_id);
      delete nextDeletedIds[row.book_id];
    }
  }

  const activeReconstructed = reconstructed.filter((b) => !nextDeletedIds[b.id]);

  let hadDeleteError = false;
  const failedDeleteIds = new Set<number>();
  if (rowsToDelete.length > 0) {
    for (let i = 0; i < rowsToDelete.length; i += BOOKSHELF_WRITE_CHUNK_SIZE) {
      const batch = rowsToDelete.slice(i, i + BOOKSHELF_WRITE_CHUNK_SIZE);
      const results = await Promise.allSettled(batch.map((row) => deleteRemoteRow(row)));
      results.forEach((res, idx) => {
        if (
          res.status === 'rejected' ||
          (res.value && typeof res.value === 'object' && 'error' in res.value && res.value.error)
        ) {
          hadDeleteError = true;
          failedDeleteIds.add(batch[idx].book_id);
        }
      });
    }
  }

  // Prune confirmed tombstones (absent remotely or deleted cleanly) unless still pending in outbox or delete failed
  for (const rawId of Object.keys(nextDeletedIds)) {
    const bookId = Number(rawId);
    if (pendingDeleteBookIds.has(bookId) || failedDeleteIds.has(bookId)) {
      continue;
    }
    delete nextDeletedIds[bookId];
  }

  if (lastSyncAt) {
    return { books: activeReconstructed, nextDeletedIds, hadDeleteError };
  }

  const merged = [...activeReconstructed];
  const unSyncedLocal: CatalogBook[] = [];
  for (const lb of localCollection) {
    if (!nextDeletedIds[lb.id] && !resurrectedIds.has(lb.id) && !merged.some((b) => b.id === lb.id)) {
      merged.push(lb);
      unSyncedLocal.push(lb);
    }
  }

  if (unSyncedLocal.length > 0) {
    await uploadUnSyncedLocal(unSyncedLocal);
  }

  return { books: merged, nextDeletedIds, hadDeleteError };
}

/**
 * Synchronizes shelves, saved items, favorites, and LWW curation state with Supabase.
 * Coalesces concurrent calls per userId, executes table reads in parallel, and commits
 * reconciled state in a single atomic Zustand update.
 */
export function executeBookshelfCloudSync(
  userId: string,
  get: BookshelfGetState,
  set: BookshelfSetState,
  options?: { minSyncIntervalMs?: number }
): Promise<void> {
  return bookshelfSyncController.run(
    userId,
    {
      minSyncIntervalMs: options?.minSyncIntervalMs,
      hasPendingWork: get().outbox.length > 0,
      checkOnline: true,
      markDirtyOnPendingJoin: false,
    },
    async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      set({ isSyncing: true });

      const nextState: Partial<BookshelfSyncSlice> = { isSyncing: false };

      try {
        const supabase = createClient();
        if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
          set(nextState);
          return;
        }

        // Pre-fetch user_book_curation ONLY when outbox contains timestamped UPSERT_CURATION items
        // so stale offline edits never clobber newer remote curations during flushOutbox.
        const preOutbox = get().outbox;
        const hasTimestampedCurationUpsert = preOutbox.some(
          (a) =>
            a.type === 'UPSERT_CURATION' &&
            typeof a.payload.updated_at === 'string' &&
            Number.isFinite(Date.parse(a.payload.updated_at))
        );
        let preFetchedCurationsRes: {
          data: Database['public']['Tables']['user_book_curation']['Row'][] | null;
          error: unknown;
          unmocked?: boolean;
        } | null = null;
        if (hasTimestampedCurationUpsert) {
          preFetchedCurationsRes = await safeSelectByUser<
            Database['public']['Tables']['user_book_curation']['Row']
          >(supabase, 'user_book_curation', userId, 'book_id_asc');
          if (
            !preFetchedCurationsRes.error &&
            !preFetchedCurationsRes.unmocked &&
            Array.isArray(preFetchedCurationsRes.data)
          ) {
            const remoteCurationTimes = new Map<number, number>();
            for (const row of preFetchedCurationsRes.data) {
              const rawTs = row.updated_at || row.created_at;
              const ms = rawTs ? Date.parse(rawTs) : NaN;
              if (Number.isFinite(ms)) {
                remoteCurationTimes.set(row.book_id, ms);
              }
            }
            const prunedOutbox = preOutbox.filter((action) => {
              if (action.type !== 'UPSERT_CURATION') return true;
              const remoteMs = remoteCurationTimes.get(action.payload.book_id);
              const localMs =
                typeof action.payload.updated_at === 'string'
                  ? Date.parse(action.payload.updated_at)
                  : NaN;
              if (remoteMs !== undefined && Number.isFinite(localMs) && localMs < remoteMs) {
                return false;
              }
              return true;
            });
            if (prunedOutbox.length !== preOutbox.length) {
              set({ outbox: prunedOutbox });
            }
          }
        }

        const hadCurationMutationsToFlush = get().outbox.some(
          (a) => a.type === 'UPSERT_CURATION' || a.type === 'DELETE_CURATION'
        );

        // Flush any pending offline mutations first
        await get().flushOutbox(userId);

        // Build lookup map of existing rich local books by id to prevent metadata loss on cloud sync
        const initialState = get();
        const effectiveLastCurationSyncAt =
          initialState.lastCurationSyncAt ?? initialState.lastBookshelfSyncAt;
        const pendingDeleteBookIds = new Set(
          initialState.outbox
            .filter((a) => a.type === 'DELETE_BOOK')
            .map((a) => Number(a.payload.book_id))
        );
        const pendingDeleteFavoriteIds = new Set(
          initialState.outbox
            .filter((a) => a.type === 'DELETE_FAVORITE')
            .map((a) => Number(a.payload.book_id))
        );
        const pendingCurationUpsertBookIds = new Set(
          initialState.outbox
            .filter((a) => a.type === 'UPSERT_CURATION')
            .map((a) => Number(a.payload.book_id))
        );
        const pendingCurationDeleteBookIds = new Set(
          initialState.outbox
            .filter((a) => a.type === 'DELETE_CURATION')
            .map((a) => Number(a.payload.book_id))
        );
        const localBookLookup = new Map<number, CatalogBook>();
        for (const b of initialState.recentBooks || []) {
          localBookLookup.set(b.id, b);
        }
        for (const b of initialState.favoriteBooks) {
          localBookLookup.set(b.id, b);
        }
        for (const b of initialState.savedBooks) {
          localBookLookup.set(b.id, b);
        }

        const canReusePreFetchedCurations = Boolean(
          preFetchedCurationsRes &&
            !preFetchedCurationsRes.error &&
            !preFetchedCurationsRes.unmocked &&
            !hadCurationMutationsToFlush
        );

        // Parallelize initial SELECT queries across all 4 tables
        const [shelvesRes, itemsRes, favoritesRes, curationsRes] = await Promise.all([
          safeSelectByUser<Bookshelf>(supabase, 'bookshelves', userId, 'created_asc'),
          safeSelectByUser<BookshelfItem>(supabase, 'bookshelf_items', userId, 'deterministic_items'),
          safeSelectByUser<UserFavorite>(supabase, 'user_favorites', userId, 'deterministic_items'),
          canReusePreFetchedCurations && preFetchedCurationsRes
            ? Promise.resolve(preFetchedCurationsRes)
            : safeSelectByUser<Database['public']['Tables']['user_book_curation']['Row']>(
                supabase,
                'user_book_curation',
                userId,
                'book_id_asc'
              ),
        ]);

        // Batch-hydrate cold-device book metadata from public.books in one PK query (0 extra queries when warm)
        const idsToHydrate = new Set<number>();
        const checkRowNeedsHydration = (row: CloudBookRow) => {
          const hasLegacyRowTitle =
            typeof row.book_title === 'string' &&
            row.book_title.trim().length > 0 &&
            !isPlaceholderTitle(row.book_title);
          if (hasLegacyRowTitle) return;
          const local = localBookLookup.get(row.book_id);
          const hasAuthenticLocal = Boolean(
            local &&
              !isPlaceholderTitle(local.title) &&
              local.authors?.some((a) => a.name && !isPlaceholderAuthor(a.name))
          );
          if (!hasAuthenticLocal) {
            idsToHydrate.add(row.book_id);
          }
        };
        if (!itemsRes.error && !itemsRes.unmocked) {
          for (const row of itemsRes.data || []) checkRowNeedsHydration(row as CloudBookRow);
        }
        if (!favoritesRes.error && !favoritesRes.unmocked) {
          for (const row of favoritesRes.data || []) checkRowNeedsHydration(row as CloudBookRow);
        }
        const hydratedBooksMap =
          idsToHydrate.size > 0
            ? await fetchCatalogBooksByIds(supabase, idsToHydrate)
            : new Map<number, CatalogBook>();

        const reconstructCloudBook = (row: CloudBookRow): CatalogBook => {
          const local = localBookLookup.get(row.book_id);
          const hydrated = hydratedBooksMap.get(row.book_id);
          if (hydrated) {
            return mergeCloudBookWithLocal(hydrated, local);
          }
          const hasLegacyRowTitle =
            typeof row.book_title === 'string' &&
            row.book_title.trim().length > 0 &&
            !isPlaceholderTitle(row.book_title);
          if (!hasLegacyRowTitle && !row.cover_url && local && !isPlaceholderTitle(local.title)) {
            return sanitizeCatalogBookCover(local);
          }
          return mergeCloudBookWithLocal(toCatalogBookFromCloudRow(row), local);
        };

        const { data: shelves, error: shelvesError } = shelvesRes;
        let currentDefaultShelf: Bookshelf | undefined;
        let bookshelfUploadFailed = false;
        let favoritesUploadFailed = false;
        let curationsUploadFailed = false;

        if (shelves && shelves.length > 0) {
          const uniqueMap = new Map<string, Bookshelf>();
          for (const s of shelves) {
            if (!uniqueMap.has(s.id)) {
              uniqueMap.set(s.id, s);
            }
          }
          const dedupedShelves = Array.from(uniqueMap.values());
          nextState.cloudBookshelves = dedupedShelves;
          currentDefaultShelf = dedupedShelves.find((s) => s.is_default) || dedupedShelves[0];
          const currentActive = get().activeBookshelfId;
          const shouldPreserveActive =
            currentActive === DOWNLOADED_SHELF_ID ||
            currentActive === FAVORITES_SHELF_ID ||
            Boolean(currentActive && dedupedShelves.some((s) => s.id === currentActive));
          nextState.activeBookshelfId = shouldPreserveActive ? currentActive : currentDefaultShelf.id;

          const { data: items, error: itemsError } = itemsRes;

          if (itemsError) {
            console.error('Failed to sync bookshelf items from cloud:', itemsError);
          } else if (!itemsRes.unmocked) {
            nextState.cloudBookshelfItems = (items || []) as BookshelfItem[];

            // Deduplicate reconstructed books by book_id and merge with rich local metadata
            const seenBookIds = new Set<number>();
            const reconstructedBooks: CatalogBook[] = [];
            for (const row of items || []) {
              if (!seenBookIds.has(row.book_id)) {
                seenBookIds.add(row.book_id);
                reconstructedBooks.push(reconstructCloudBook(row as CloudBookRow));
              }
            }

            const { lastBookshelfSyncAt, deletedBookIds } = get();
            const savedResult = await reconcileTombstonedBookCollection({
              reconstructed: reconstructedBooks,
              remoteRows: (items || []) as BookshelfItem[],
              localCollection: get().savedBooks,
              deletedIds: deletedBookIds,
              pendingDeleteBookIds,
              lastSyncAt: lastBookshelfSyncAt,
              deleteRemoteRow: (delItem) =>
                supabase
                  .from('bookshelf_items')
                  .delete()
                  .eq('bookshelf_id', delItem.bookshelf_id)
                  .eq('book_id', delItem.book_id),
              uploadUnSyncedLocal: async (unSyncedLocalBooks) => {
                if (!currentDefaultShelf?.id) {
                  bookshelfUploadFailed = true;
                  return;
                }
                const inserts = unSyncedLocalBooks.map((b) =>
                  toCloudBookInsert(b, userId, currentDefaultShelf!.id)
                );
                const { items: updatedItems, error: uploadError } =
                  await upsertBookshelfItemsAndReconcile(
                    supabase,
                    userId,
                    inserts,
                    nextState.cloudBookshelfItems ?? []
                  );
                if (uploadError) {
                  bookshelfUploadFailed = true;
                  return;
                }
                if (updatedItems) {
                  nextState.cloudBookshelfItems = updatedItems;
                }
              },
            });
            nextState.savedBooks = savedResult.books;
            nextState.deletedBookIds = savedResult.nextDeletedIds;
            if (!bookshelfUploadFailed) {
              nextState.lastBookshelfSyncAt = new Date().toISOString();
            }
          }
        } else if (!shelvesError && !shelvesRes.unmocked) {
          // Create default 'General' shelf for user
          const bookshelvesTable = supabase.from('bookshelves');
          const { data: newDefault } =
            typeof bookshelvesTable?.insert === 'function'
              ? await bookshelvesTable
                  .insert({
                    user_id: userId,
                    name: 'General',
                    is_default: true,
                  })
                  .select()
                  .single()
              : { data: null };

          if (newDefault) {
            currentDefaultShelf = newDefault as Bookshelf;
            nextState.cloudBookshelves = [currentDefaultShelf];
            const currentActive = get().activeBookshelfId;
            nextState.activeBookshelfId =
              currentActive === DOWNLOADED_SHELF_ID || currentActive === FAVORITES_SHELF_ID
                ? currentActive
                : currentDefaultShelf.id;
            nextState.cloudBookshelfItems = [];

            const { lastBookshelfSyncAt, deletedBookIds = {} } = get();
            if (!lastBookshelfSyncAt) {
              const localSaved = get().savedBooks.filter((b) => !deletedBookIds[b.id]);
              if (localSaved.length > 0) {
                const inserts = localSaved.map((b) =>
                  toCloudBookInsert(b, userId, currentDefaultShelf!.id)
                );

                const { items: updatedItems, error: uploadError } =
                  await upsertBookshelfItemsAndReconcile(
                    supabase,
                    userId,
                    inserts,
                    nextState.cloudBookshelfItems ?? []
                  );
                if (uploadError) {
                  bookshelfUploadFailed = true;
                } else if (updatedItems) {
                  nextState.cloudBookshelfItems = updatedItems;
                }
              }
            }
            if (!bookshelfUploadFailed) {
              nextState.lastBookshelfSyncAt = new Date().toISOString();
            }
          }
        }

        // 3. Reconcile user favorites
        const { data: favorites, error: favoritesError } = favoritesRes;

        if (favoritesError) {
          console.error('Failed to sync favorites from cloud:', favoritesError);
        } else if (!favoritesRes.unmocked) {
          const seenFavIds = new Set<number>();
          const reconstructedFavorites: CatalogBook[] = [];
          for (const row of favorites || []) {
            if (!seenFavIds.has(row.book_id)) {
              seenFavIds.add(row.book_id);
              reconstructedFavorites.push(reconstructCloudBook(row as CloudBookRow));
            }
          }

          const { lastFavoritesSyncAt, deletedFavoriteBookIds } = get();
          const favoritesResult = await reconcileTombstonedBookCollection({
            reconstructed: reconstructedFavorites,
            remoteRows: favorites || [],
            localCollection: get().favoriteBooks,
            deletedIds: deletedFavoriteBookIds,
            pendingDeleteBookIds: pendingDeleteFavoriteIds,
            lastSyncAt: lastFavoritesSyncAt,
            deleteRemoteRow: (delFav) =>
              supabase
                .from('user_favorites')
                .delete()
                .eq('user_id', userId)
                .eq('book_id', delFav.book_id),
            uploadUnSyncedLocal: async (unSyncedFavorites) => {
              const favoriteInserts = unSyncedFavorites.map((b) => toCloudBookInsert(b, userId));
              try {
                for (let i = 0; i < favoriteInserts.length; i += BOOKSHELF_WRITE_CHUNK_SIZE) {
                  const chunk = favoriteInserts.slice(i, i + BOOKSHELF_WRITE_CHUNK_SIZE);
                  const favRes = await supabase.from('user_favorites').upsert(chunk, {
                    onConflict: 'user_id,book_id',
                  });
                  if (favRes?.error) {
                    favoritesUploadFailed = true;
                    break;
                  }
                }
              } catch {
                favoritesUploadFailed = true;
              }
            },
          });

          nextState.favoriteBooks = favoritesResult.books;
          nextState.favoriteBookIds = favoritesResult.books.map((b) => b.id);
          nextState.deletedFavoriteBookIds = favoritesResult.nextDeletedIds;
          if (!favoritesUploadFailed) {
            nextState.lastFavoritesSyncAt = new Date().toISOString();
          }
        }

        // 4. Reconcile user curation (ratings & statuses)
        if (!curationsRes.unmocked && !curationsRes.error) {
          const curations = curationsRes.data;
          const localRatings = { ...get().bookRatings };
          const localStatuses = { ...get().bookStatuses };
          const localHistory = { ...get().curationHistory };

          const remoteMap = new Map<
            number,
            Database['public']['Tables']['user_book_curation']['Row']
          >();
          for (const item of curations || []) {
            remoteMap.set(item.book_id, item);
          }

          const unSyncedCurations: Array<{
            user_id: string;
            book_id: number;
            rating: number | null;
            reading_status: ReadingStatus | null;
            updated_at: string;
          }> = [];

          const toCurationUpsertRow = (bId: number, updatedAt: string) => ({
            user_id: userId,
            book_id: bId,
            rating: localRatings[bId] ?? null,
            reading_status: localStatuses[bId] ?? null,
            updated_at: updatedAt,
          });

          // 4a. Reconcile remote items using Last-Write-Wins (LWW)
          for (const item of curations || []) {
            const bId = item.book_id;
            const localTimestamp = localHistory[bId];
            const remoteTimestamp = item.updated_at || item.created_at;

            const isRemoteNewer =
              !localTimestamp ||
              (remoteTimestamp &&
                new Date(remoteTimestamp).getTime() >= new Date(localTimestamp).getTime());

            if (isRemoteNewer) {
              if (item.rating !== null && item.rating !== undefined) {
                localRatings[bId] = item.rating;
              } else {
                delete localRatings[bId];
              }
              if (item.reading_status) {
                localStatuses[bId] = item.reading_status as ReadingStatus;
              } else {
                delete localStatuses[bId];
              }
              localHistory[bId] = remoteTimestamp || new Date().toISOString();
            } else {
              unSyncedCurations.push(toCurationUpsertRow(bId, localTimestamp));
            }
          }

          // 4b. Push local guest curations or newer offline curations that do not exist remotely;
          // prune stale local curations cleared on another device after `effectiveLastCurationSyncAt`.
          const hasAuthoritativeCurationSync = Boolean(effectiveLastCurationSyncAt);
          const lastCurationSyncMs = effectiveLastCurationSyncAt
            ? Date.parse(effectiveLastCurationSyncAt)
            : 0;
          const allLocalCurationBookIds = Array.from(
            new Set([...Object.keys(localRatings), ...Object.keys(localStatuses)]).values()
          ).map(Number);

          for (const bId of allLocalCurationBookIds) {
            if (remoteMap.has(bId)) continue;
            if (pendingCurationDeleteBookIds.has(bId)) {
              delete localRatings[bId];
              delete localStatuses[bId];
              delete localHistory[bId];
              continue;
            }
            const rawLocalTs = localHistory[bId];
            const localMs = rawLocalTs ? Date.parse(rawLocalTs) : NaN;
            const isNewerThanLastSync =
              Number.isFinite(localMs) &&
              Number.isFinite(lastCurationSyncMs) &&
              localMs > lastCurationSyncMs;

            if (
              !hasAuthoritativeCurationSync ||
              pendingCurationUpsertBookIds.has(bId) ||
              isNewerThanLastSync
            ) {
              const localTimestamp = rawLocalTs || new Date().toISOString();
              localHistory[bId] = localTimestamp;
              unSyncedCurations.push(toCurationUpsertRow(bId, localTimestamp));
            } else {
              delete localRatings[bId];
              delete localStatuses[bId];
              delete localHistory[bId];
            }
          }

          nextState.bookRatings = localRatings;
          nextState.bookStatuses = localStatuses;
          nextState.curationHistory = localHistory;

          if (unSyncedCurations.length > 0) {
            const curationTable = supabase.from('user_book_curation');
            if (typeof curationTable?.upsert === 'function') {
              try {
                for (let i = 0; i < unSyncedCurations.length; i += BOOKSHELF_WRITE_CHUNK_SIZE) {
                  const chunk = unSyncedCurations.slice(i, i + BOOKSHELF_WRITE_CHUNK_SIZE);
                  const curationUpsertRes = await curationTable.upsert(chunk, {
                    onConflict: 'user_id,book_id',
                  });
                  if (curationUpsertRes?.error) {
                    curationsUploadFailed = true;
                    break;
                  }
                }
              } catch {
                curationsUploadFailed = true;
              }
            }
          }
          if (!curationsUploadFailed) {
            nextState.lastCurationSyncAt = new Date().toISOString();
          }
        }

        if (
          !shelvesRes.error &&
          !itemsRes.error &&
          !favoritesRes.error &&
          !curationsRes.error &&
          !bookshelfUploadFailed &&
          !favoritesUploadFailed &&
          !curationsUploadFailed &&
          !shelvesRes.unmocked &&
          !itemsRes.unmocked &&
          !favoritesRes.unmocked &&
          !curationsRes.unmocked
        ) {
          bookshelfSyncController.markSynced(userId);
        }
      } catch {
        // Graceful offline fallback
      } finally {
        set(nextState);
      }
    }
  );
}
