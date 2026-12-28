/**
 * @module src/lib/reader-cloud-sync
 * @scope Complete Supabase `reading_progress` synchronization, coalescing (`readerSyncController` via `createUserSyncController`), debounce scheduler (`scheduleDebouncedPositionSync`), write-only pre-sign-out batch flush (`executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), fractional row-bookmark decoding, synthetic Page-1 ghost detection (`isGhostReadingPosition`, `isGhostCloudRow`), stored-resume (`hasMeaningfulReadingPosition`) vs. session-engagement (`isEngagedReadingPosition`) thresholds, cycle-free local pool lookup (`registerLocalBookPoolResolver`, `resolveLocalCachedBook`), and lifespan-preserving reconciliation for `public.reading_progress`.
 * @invariant Encode row bookmark offsets fractionally on `scroll_offset` (`page + row / 1000`) alongside reflow-anchored `bookmark_text`, coerce malformed numeric fields safely via `toFiniteNumber`, identify and purge empty Page-1 ghost rows cleanly via `isGhostReadingPosition` / `isGhostCloudRow` (preserving non-null `bookmark_text` rows via `.is('bookmark_text', null)`), paginate `reading_progress` pulls up to `READING_PROGRESS_MAX_ROWS` (`5000`) with duck-typed secondary `.order('book_id', { ascending: true })` tie-breaking while skipping destructive local-only pruning whenever the `5,000`-row cap truncates results, cancel pending `progressDebounceTimers` when a newer cloud bookmark is adopted (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`), debounce routine position writes by `POSITION_SYNC_DEBOUNCE_MS` (`12_000ms`), select explicit slim `reading_progress` columns (no `select('*')`), clear uploaded IDs cleanly via `clearUploadedDirtyPositions`, record `deletedPositionBookIds` tombstones when `executeClearAllCloudVolumes` fails or runs offline, and flush pending dirty/debounced coordinates in one batch (`upsertReadingProgressBatch`) inside `executeFlushPendingPositions` without emitting writes when clean or offline.
 * @invariant Reject placeholder titles/authors (`hasAuthenticPositionTitle`, `hasAuthenticPositionAuthors`), coalesce reads via `readerSyncController` (`invalidateReaderSyncCooldown`), coalesce and guard single-book `executeRestoreReadingPositionFromCloud` behind offline/session/warm-controller checks (`PASSIVE_VIEW_SYNC_COOLDOWN_MS`), verify active cloud sessions ahead of mutations, reuse authentic local bookshelf/favorite/recent or `FEATURED_HERO_BOOKS` metadata in memory (`resolveLocalCachedBook`) before hydrating lean `public.reading_progress` rows from `public.books` (`fetchCatalogBooksByIds`), and keep embedded contributor lifespans (`hasEmbeddedLifespans`) during cloud merges (`extractVerifiedAuthors`).
 * @rationale Extracting batched cloud sync, debounce timers, and zero-cycle metadata hydration into `reader-cloud-sync.ts` protects reading coordinates across reloads and clean logouts while preventing `HTTP 451` lifespan regressions and redundant metadata writes.
 * @adr ADR-014, ADR-068, ADR-070, ADR-080, ADR-086, ADR-087
 */

import type { CatalogBook, Book, Author } from '@/types/book.types';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';
import { createClient } from '@/lib/supabase/client';
import { hasVerifiedCloudSyncSession } from '@/stores/useAuthStore';
import {
  createUserSyncController,
  fetchPaginatedUserRows,
  PASSIVE_VIEW_SYNC_COOLDOWN_MS,
} from '@/lib/sync-primitives';
import { coalesceInFlight } from '@/lib/bounded-lru';
import { fetchCatalogBooksByIds } from '@/lib/catalog/book-hydrator';
import { parseLifespansFromName } from '@/lib/copyright-engine';
import {
  cleanBookTitle,
  featuredHeroToCatalogBook,
  hasAuthenticAuthors,
  hasAuthorLifespans,
  isPlaceholderAuthor,
  isPlaceholderTitle,
  normalizeAuthorWithLifespans,
  selectRicherCatalogBook,
} from '@/lib/book-metadata';
import { formatAuthorWithLifespan } from '@/lib/adapters/book.adapter';
import { resolveBookCoverUrl } from '@/lib/utils';

export const READING_PROGRESS_MAX_ROWS = 5000;

export type LocalBookPoolResolver = (bookId: number) => CatalogBook | undefined;

let localBookPoolResolver: LocalBookPoolResolver | null = null;

/**
 * Registers a cycle-free in-memory book metadata resolver (backed by `useBookshelfStore`)
 * so `useReaderStore` cloud hydration can reuse already-cached local shelf/favorite/recent
 * books without importing `useBookshelfStore` or querying `public.books`.
 */
export function registerLocalBookPoolResolver(resolver: LocalBookPoolResolver | null): void {
  localBookPoolResolver = resolver;
}

/**
 * Resolves authentic cached book metadata in memory from the registered local shelf/favorite/recent
 * pool or bundled `FEATURED_HERO_BOOKS` (`0` DB queries, `0` circular imports).
 */
export function resolveLocalCachedBook(bookId: number): CatalogBook | undefined {
  if (!Number.isInteger(bookId) || bookId <= 0) return undefined;
  const localCandidate = localBookPoolResolver?.(bookId);
  const featured = FEATURED_HERO_BOOKS.find((h) => h.id === bookId);
  const featuredBook = featured ? featuredHeroToCatalogBook(featured) : undefined;
  const best =
    localCandidate && featuredBook
      ? selectRicherCatalogBook(localCandidate, featuredBook)
      : localCandidate ?? featuredBook;
  if (!best) return undefined;
  return !isPlaceholderTitle(best.title) && hasAuthenticAuthors(best.authors)
    ? best
    : undefined;
}

export type ReaderTheme = 'light' | 'dark' | 'sepia';
export type ReaderFontFamily = 'serif' | 'sans' | 'mono';

export interface BookReadingPosition {
  chapterIndex: number;
  chapterPage: number;
  globalPage: number;
  bookmarkRow?: number;
  bookmarkText?: string;
  lastReadAt: string;
  bookTitle?: string;
  bookAuthors?: string[];
  coverUrl?: string | null;
}

export interface BookPositionMetadata {
  bookTitle?: string;
  bookAuthors?: string[];
  coverUrl?: string | null;
}

export function hasEmbeddedLifespans(authors?: string[]): boolean {
  return hasAuthorLifespans(authors);
}

export function hasAuthenticPositionTitle(title?: string | null): boolean {
  return Boolean(title && !isPlaceholderTitle(cleanBookTitle(title)));
}

export function hasAuthenticPositionAuthors(authors?: string[] | null): boolean {
  return Boolean(
    Array.isArray(authors) && authors.length > 0 && !authors.every(isPlaceholderAuthor)
  );
}

export function extractBookPositionMetadata(
  bookId: number,
  book:
    | (Pick<CatalogBook | Book, 'id' | 'title' | 'authors'> & {
        authorDetails?: Author[];
        formats?: Record<string, string>;
        coverUrl?: string | null;
      })
    | null
    | undefined
): BookPositionMetadata {
  if (!book || bookId <= 0) return {};

  const cleanedTitle = cleanBookTitle(book.title);
  const resolvedTitle = hasAuthenticPositionTitle(cleanedTitle) ? cleanedTitle : undefined;
  const rawAuthorSources: (string | Author)[] =
    'authorDetails' in book && Array.isArray(book.authorDetails) && book.authorDetails.length > 0
      ? book.authorDetails
      : book.authors || [];
  const resolvedAuthors = rawAuthorSources
    .map((author) => formatAuthorWithLifespan(author))
    .filter((name) => Boolean(name && !isPlaceholderAuthor(name)));
  const rawCover =
    ('formats' in book && book.formats?.['image/jpeg']) ||
    ('coverUrl' in book ? book.coverUrl : null) ||
    null;
  const resolvedCover = resolveBookCoverUrl(bookId, rawCover);

  return {
    ...(resolvedTitle ? { bookTitle: resolvedTitle } : {}),
    ...(resolvedAuthors.length > 0 ? { bookAuthors: resolvedAuthors } : {}),
    ...(resolvedCover ? { coverUrl: resolvedCover } : {}),
  };
}

export function isGhostReadingPosition(
  pos: BookReadingPosition,
  progress: number
): boolean {
  return (
    progress === 0 &&
    pos.chapterIndex === 0 &&
    pos.chapterPage <= 1 &&
    pos.globalPage <= 1 &&
    (pos.bookmarkRow ?? 0) <= 0 &&
    !pos.bookmarkText
  );
}

/**
 * Checks whether a persisted reading position represents a meaningful resume target beyond page 1.
 */
export function hasMeaningfulReadingPosition(
  pos?: Pick<
    BookReadingPosition,
    'chapterIndex' | 'chapterPage' | 'bookmarkRow' | 'bookmarkText'
  > | null
): boolean {
  if (!pos) return false;
  return (
    pos.chapterIndex > 0 ||
    pos.chapterPage > 1 ||
    (pos.bookmarkRow ?? 0) > 0 ||
    Boolean(pos.bookmarkText)
  );
}

/**
 * Checks whether the current reader session meets the Page-3+ / bookmark / saved-position engagement threshold.
 */
export function isEngagedReadingPosition(params: {
  currentGlobalPage: number;
  currentChapterPage: number;
  activeChapterIndex: number;
  hasBookmark: boolean;
  hasSavedPosition: boolean;
}): boolean {
  return (
    params.currentGlobalPage >= 3 ||
    params.currentChapterPage >= 3 ||
    params.activeChapterIndex > 0 ||
    params.hasBookmark ||
    params.hasSavedPosition
  );
}

export function isGhostCloudRow(row: Record<string, unknown>): boolean {
  return (
    Number(row.progress_percent) === 0 &&
    Number(row.current_chapter_index) === 0 &&
    Number(row.scroll_offset) <= 1 &&
    !row.bookmark_text
  );
}

function toFiniteNumber(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(num) ? num : fallback;
}

export function decodeRemoteReadingPosition(
  row: Record<string, unknown>,
  localPos?: BookReadingPosition,
  hydratedBook?: CatalogBook
): {
  position: BookReadingPosition;
  progress: number;
  shouldKeepLocalAuthors: boolean;
} {
  const bookId = toFiniteNumber(row.book_id, 0);
  const hydratedMeta = hydratedBook ? extractBookPositionMetadata(bookId, hydratedBook) : {};
  const remoteTitle = typeof row.book_title === 'string' ? row.book_title : null;
  const hasExplicitRemoteAuthorArray = Array.isArray(row.book_authors);
  const remoteAuthors = hasExplicitRemoteAuthorArray
    ? (row.book_authors as string[])
    : null;
  const hasRemoteTitle = hasAuthenticPositionTitle(remoteTitle);
  const hasHydratedTitle = hasAuthenticPositionTitle(hydratedMeta.bookTitle);
  const hasRemoteAuthors = hasAuthenticPositionAuthors(remoteAuthors);
  const hasHydratedAuthors = hasAuthenticPositionAuthors(hydratedMeta.bookAuthors);
  const hasLocalAuthors = hasAuthenticPositionAuthors(localPos?.bookAuthors);
  const safeRemoteAuthors = hasRemoteAuthors && remoteAuthors ? remoteAuthors : undefined;
  const safeRemoteTitle = hasRemoteTitle && remoteTitle ? remoteTitle : undefined;

  const authoritativeAuthors =
    hasHydratedAuthors && hasEmbeddedLifespans(hydratedMeta.bookAuthors)
      ? hydratedMeta.bookAuthors
      : safeRemoteAuthors && hasEmbeddedLifespans(safeRemoteAuthors)
        ? safeRemoteAuthors
        : hasHydratedAuthors
          ? hydratedMeta.bookAuthors
          : safeRemoteAuthors;

  const shouldKeepLocalAuthors =
    !hasEmbeddedLifespans(authoritativeAuthors) &&
    hasEmbeddedLifespans(localPos?.bookAuthors);
  const resolvedAuthors =
    shouldKeepLocalAuthors
      ? localPos?.bookAuthors
      : authoritativeAuthors || (hasLocalAuthors ? localPos?.bookAuthors : remoteAuthors || undefined);

  const rawOffset = Math.max(1, toFiniteNumber(row.scroll_offset, 1));
  const decodedPage = Math.max(1, Math.floor(rawOffset));
  const decodedRow = Math.round((rawOffset - decodedPage) * 1000);
  const chapterIndex = Math.max(0, Math.floor(toFiniteNumber(row.current_chapter_index, 0)));
  const remoteBookmarkText =
    typeof row.bookmark_text === 'string' && row.bookmark_text.trim().length > 0
      ? row.bookmark_text.trim()
      : undefined;
  const fallbackBookmarkText =
    !remoteBookmarkText &&
    decodedRow > 0 &&
    localPos?.chapterIndex === chapterIndex &&
    localPos?.chapterPage === decodedPage &&
    localPos?.bookmarkRow === decodedRow
      ? localPos?.bookmarkText
      : undefined;
  const resolvedBookmarkText =
    decodedRow > 0 || remoteBookmarkText
      ? remoteBookmarkText || fallbackBookmarkText
      : undefined;
  const lastReadAt =
    typeof row.last_read_at === 'string' && row.last_read_at.trim().length > 0
      ? row.last_read_at
      : new Date(0).toISOString();
  const position: BookReadingPosition = {
    chapterIndex,
    chapterPage: decodedPage,
    globalPage: decodedPage,
    ...(decodedRow > 0 ? { bookmarkRow: decodedRow } : {}),
    ...(resolvedBookmarkText ? { bookmarkText: resolvedBookmarkText } : {}),
    lastReadAt,
    bookTitle:
      (hasHydratedTitle ? hydratedMeta.bookTitle : undefined) ||
      safeRemoteTitle ||
      localPos?.bookTitle ||
      remoteTitle ||
      undefined,
    bookAuthors: resolvedAuthors,
    coverUrl: resolveBookCoverUrl(
      bookId,
      (row.cover_url as string | null) || hydratedMeta.coverUrl || localPos?.coverUrl
    ),
  };
  const progress = Math.min(
    Math.max(Math.round(toFiniteNumber(row.progress_percent, 0)), 0),
    100
  );
  return {
    position,
    progress,
    shouldKeepLocalAuthors,
  };
}

export function extractVerifiedAuthors(
  book: CatalogBook | Book | null | undefined,
  pos?: BookReadingPosition
): Author[] | undefined {
  if (book) {
    if ('authorDetails' in book && Array.isArray(book.authorDetails)) {
      const withDates = book.authorDetails.filter(
        (a) => a.birth_year != null || a.death_year != null
      );
      if (withDates.length > 0) return book.authorDetails;
    }
    if (Array.isArray(book.authors) && book.authors.length > 0) {
      const parsedAuthors: Author[] = [];
      let hasDates = false;
      for (const a of book.authors) {
        if (typeof a === 'string') {
          const parsed = parseLifespansFromName(a);
          if (parsed.birthYear != null || parsed.deathYear != null) {
            hasDates = true;
          }
          parsedAuthors.push({
            name: a,
            birth_year: parsed.birthYear,
            death_year: parsed.deathYear,
          });
        } else if (a && typeof a === 'object' && 'name' in a) {
          const normalized = normalizeAuthorWithLifespans(a);
          if (normalized.birth_year != null || normalized.death_year != null) {
            hasDates = true;
          }
          parsedAuthors.push(normalized);
        }
      }
      if (hasDates) return parsedAuthors;
    }
  }
  if (pos?.bookAuthors && hasEmbeddedLifespans(pos.bookAuthors)) {
    return pos.bookAuthors.map((raw) => {
      const parsed = parseLifespansFromName(raw);
      return {
        name: raw,
        birth_year: parsed.birthYear,
        death_year: parsed.deathYear,
      };
    });
  }
  return undefined;
}

export interface ReaderSyncSlice {
  readingProgress: Record<number, number>;
  readingPositions: Record<number, BookReadingPosition>;
  deletedPositionBookIds: number[];
  dirtyPositionBookIds: number[];
  lastReaderSyncAt: string | null;
  currentBook: CatalogBook | Book | null;
  syncReadingPositionToCloud: (
    bookId: number,
    position: BookReadingPosition,
    userId: string
  ) => Promise<boolean>;
}

export type ReaderGetState = () => ReaderSyncSlice;
export type ReaderSetState = (
  partial: Partial<ReaderSyncSlice> | ((state: ReaderSyncSlice) => Partial<ReaderSyncSlice>)
) => void;

export const POSITION_SYNC_DEBOUNCE_MS = 12_000;
const READING_PROGRESS_SELECT_COLUMNS =
  'user_id, book_id, current_chapter_index, progress_percent, scroll_offset, bookmark_text, last_read_at';

const progressDebounceTimers = new Map<number, ReturnType<typeof setTimeout>>();
const readerSyncController = createUserSyncController();

export function invalidateReaderSyncCooldown(userId?: string): void {
  readerSyncController.invalidateCooldown(userId);
}

export function clearPositionDebounceTimer(bookId: number): void {
  const existingTimer = progressDebounceTimers.get(bookId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    progressDebounceTimers.delete(bookId);
  }
}

export function scheduleDebouncedPositionSync(
  bookId: number,
  onFlush: () => void,
  delayMs = POSITION_SYNC_DEBOUNCE_MS
): void {
  clearPositionDebounceTimer(bookId);
  const timer = setTimeout(() => {
    progressDebounceTimers.delete(bookId);
    onFlush();
  }, delayMs);
  progressDebounceTimers.set(bookId, timer);
}

const inFlightBookPositionRestores = new Map<string, Promise<BookReadingPosition | null>>();

export function clearAllPositionDebounceTimers(): void {
  progressDebounceTimers.forEach((timer) => clearTimeout(timer));
  progressDebounceTimers.clear();
  inFlightBookPositionRestores.clear();
}

export function markReaderSyncDirtyIfInFlight(userId: string): void {
  if (readerSyncController.isInFlight(userId)) {
    readerSyncController.markDirty(userId);
  }
}

export interface ReadingProgressCloudRowPair {
  basePayload: {
    user_id: string;
    book_id: number;
    current_chapter_index: number;
    progress_percent: number;
    scroll_offset: number;
    last_read_at: string;
  };
  fullPayload: {
    user_id: string;
    book_id: number;
    current_chapter_index: number;
    progress_percent: number;
    scroll_offset: number;
    last_read_at: string;
    bookmark_text: string | null;
  };
}

export function buildReadingProgressCloudRow(
  bookId: number,
  position: BookReadingPosition,
  progress: number,
  userId: string
): ReadingProgressCloudRowPair | null {
  if (!userId || !bookId || isGhostReadingPosition(position, progress)) {
    return null;
  }
  const encodedScrollOffset =
    position.chapterPage +
    (position.bookmarkRow && position.bookmarkRow > 0
      ? Math.min(Math.round(position.bookmarkRow), 999) / 1000
      : 0);
  const basePayload = {
    user_id: userId,
    book_id: bookId,
    current_chapter_index: position.chapterIndex,
    progress_percent: progress,
    scroll_offset: encodedScrollOffset,
    last_read_at: position.lastReadAt,
  };
  const resolvedBookmarkText =
    position.bookmarkRow && position.bookmarkRow > 0 && position.bookmarkText?.trim()
      ? position.bookmarkText.trim()
      : null;
  return {
    basePayload,
    fullPayload: {
      ...basePayload,
      bookmark_text: resolvedBookmarkText,
    },
  };
}

export function clearUploadedDirtyPositions(
  state: Pick<ReaderSyncSlice, 'dirtyPositionBookIds' | 'readingPositions'>,
  uploadedSnapshots: ReadonlyArray<{ bookId: number; lastReadAt?: string }>
): number[] {
  if (uploadedSnapshots.length === 0 || state.dirtyPositionBookIds.length === 0) {
    return state.dirtyPositionBookIds;
  }
  const snapshotMap = new Map<number, string | undefined>();
  for (const entry of uploadedSnapshots) {
    snapshotMap.set(entry.bookId, entry.lastReadAt);
  }
  return state.dirtyPositionBookIds.filter((id) => {
    if (!snapshotMap.has(id)) return true;
    const currentPos = state.readingPositions[id];
    const uploadedAt = snapshotMap.get(id);
    // Keep dirty if a newer local save arrived while the upload was in flight
    return Boolean(currentPos && uploadedAt && currentPos.lastReadAt !== uploadedAt);
  });
}

export async function upsertReadingProgressBatch(
  supabase: ReturnType<typeof createClient>,
  rows: ReadingProgressCloudRowPair[]
): Promise<boolean> {
  if (rows.length === 0) return true;
  const fullArg = rows.length === 1 ? rows[0].fullPayload : rows.map((r) => r.fullPayload);
  const upsertResult = await supabase
    .from('reading_progress')
    .upsert(fullArg, { onConflict: 'user_id,book_id' });
  if (!upsertResult?.error) {
    return true;
  }
  if (/bookmark_text/i.test(String(upsertResult.error.message || ''))) {
    const baseArg = rows.length === 1 ? rows[0].basePayload : rows.map((r) => r.basePayload);
    const fallbackResult = await supabase.from('reading_progress').upsert(baseArg, {
      onConflict: 'user_id,book_id',
    });
    return !fallbackResult?.error;
  }
  return false;
}

export async function executeSyncReadingPositionToCloud(
  bookId: number,
  position: BookReadingPosition,
  userId: string,
  get: ReaderGetState,
  set: ReaderSetState
): Promise<boolean> {
  if (!userId || !bookId) return false;
  const progress = get().readingProgress[bookId] ?? 0;
  const row = buildReadingProgressCloudRow(bookId, position, progress, userId);
  if (!row) {
    if (get().dirtyPositionBookIds.includes(bookId)) {
      set((state) => ({
        dirtyPositionBookIds: clearUploadedDirtyPositions(state, [
          { bookId, lastReadAt: position.lastReadAt },
        ]),
      }));
    }
    return false;
  }

  try {
    const supabase = createClient();
    if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
      return false;
    }
    const uploaded = await upsertReadingProgressBatch(supabase, [row]);
    if (uploaded) {
      set((state) => ({
        dirtyPositionBookIds: clearUploadedDirtyPositions(state, [
          { bookId, lastReadAt: position.lastReadAt },
        ]),
      }));
    }
    return uploaded;
  } catch {
    // Silent non-blocking fallback for offline/network loss
    return false;
  }
}

export async function executeRestoreReadingPositionFromCloud(
  bookId: number,
  userId: string,
  get: ReaderGetState,
  set: ReaderSetState
): Promise<BookReadingPosition | null> {
  if (!userId || !bookId) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  if (
    readerSyncController.isInFlight(userId) ||
    readerSyncController.canSkipPassiveSync(userId, PASSIVE_VIEW_SYNC_COOLDOWN_MS)
  ) {
    return get().readingPositions[bookId] ?? null;
  }
  return coalesceInFlight(
    inFlightBookPositionRestores,
    `${userId}:${bookId}`,
    async (): Promise<BookReadingPosition | null> => {
      try {
        const supabase = createClient();
        if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
          return null;
        }
        const { data, error } = await supabase
          .from('reading_progress')
          .select(READING_PROGRESS_SELECT_COLUMNS)
          .eq('user_id', userId)
          .eq('book_id', bookId)
          .maybeSingle();

        if (data && !error) {
      if (isGhostCloudRow(data)) return null;

      const existingLocal = get().readingPositions[bookId];
      const rowRecord = data as unknown as Record<string, unknown>;
      const hasLegacyRowTitle = hasAuthenticPositionTitle(
        typeof rowRecord.book_title === 'string' ? rowRecord.book_title : null
      );
      const hasAuthenticLocal = Boolean(
        existingLocal &&
          hasAuthenticPositionTitle(existingLocal.bookTitle) &&
          hasAuthenticPositionAuthors(existingLocal.bookAuthors)
      );
      const localPoolBook =
        !hasLegacyRowTitle && !hasAuthenticLocal ? resolveLocalCachedBook(bookId) : undefined;
      const needsRemoteHydration =
        !hasLegacyRowTitle &&
        !hasAuthenticLocal &&
        (!localPoolBook || !hasAuthorLifespans(localPoolBook.authors));
      const hydratedMap = needsRemoteHydration
        ? await fetchCatalogBooksByIds(supabase, [bookId])
        : new Map<number, CatalogBook>();
      const { position: remotePosition, progress } = decodeRemoteReadingPosition(
        rowRecord,
        existingLocal,
        hydratedMap.get(bookId) ?? localPoolBook
      );
      const remoteTime = remotePosition.lastReadAt
        ? new Date(remotePosition.lastReadAt).getTime()
        : 0;
      const localTime = existingLocal?.lastReadAt
        ? new Date(existingLocal.lastReadAt).getTime()
        : 0;
      const shouldAdoptRemote =
        !existingLocal ||
        remoteTime >= localTime ||
        (!existingLocal.bookmarkText && Boolean(remotePosition.bookmarkText));

      if (shouldAdoptRemote) {
        clearPositionDebounceTimer(bookId);
        set((state) => ({
          readingPositions: {
            ...state.readingPositions,
            [bookId]: remotePosition,
          },
          readingProgress: {
            ...state.readingProgress,
            [bookId]: progress,
          },
        }));
      }
          return remotePosition;
        }
      } catch {
        // Non-blocking fallback
      }
      return null;
    }
  );
}

export function executeReaderCloudSync(
  userId: string,
  get: ReaderGetState,
  set: ReaderSetState,
  options?: { minSyncIntervalMs?: number }
): Promise<void> {
  const hasPendingWork =
    get().deletedPositionBookIds.length > 0 || get().dirtyPositionBookIds.length > 0;

  return readerSyncController.run(
    userId,
    {
      minSyncIntervalMs: options?.minSyncIntervalMs,
      hasPendingWork,
      checkOnline: true,
    },
    async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const supabase = createClient();
        if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
          return;
        }

        const pendingDeletes = [...get().deletedPositionBookIds];
        if (pendingDeletes.length > 0) {
          const flushedDeleteIds = new Set<number>();
          for (const delBookId of pendingDeletes) {
            const delResult = await supabase
              .from('reading_progress')
              .delete()
              .eq('user_id', userId)
              .eq('book_id', delBookId);
            if (!delResult?.error) {
              flushedDeleteIds.add(delBookId);
            }
          }
          if (flushedDeleteIds.size > 0) {
            set((state) => ({
              deletedPositionBookIds: state.deletedPositionBookIds.filter(
                (id) => !flushedDeleteIds.has(id)
              ),
            }));
          }
        }

        const syncSnapshotStartedAtMs = Date.now();
        const {
          data: rawRows,
          error,
          nonArrayFirstPage,
        } = await fetchPaginatedUserRows<Record<string, unknown>>(
          () => {
            const ordered = supabase
              .from('reading_progress')
              .select(READING_PROGRESS_SELECT_COLUMNS)
              .eq('user_id', userId)
              .order('last_read_at', { ascending: false });
            const orderFn = (ordered as { order?: unknown }).order;
            return typeof orderFn === 'function'
              ? (
                  ordered as {
                    order: (col: string, opts: { ascending: boolean }) => unknown;
                  }
                ).order('book_id', { ascending: true })
              : ordered;
          },
          { maxRows: READING_PROGRESS_MAX_ROWS }
        );

        if (error || nonArrayFirstPage) return;
        const data = rawRows as unknown as Array<
          import('@/types/database.types').Database['public']['Tables']['reading_progress']['Row']
        >;
        const isRemoteTruncated = data.length >= READING_PROGRESS_MAX_ROWS;

        // Cloud sanitization: purge legacy 0% Page-1 orphaned records only when present (never deleting bookmarked rows)
        if (data.some((row) => isGhostCloudRow(row))) {
          const ghostDeleteQuery = supabase
            .from('reading_progress')
            .delete()
            .eq('user_id', userId)
            .eq('progress_percent', 0)
            .eq('current_chapter_index', 0)
            .lte('scroll_offset', 1);
          await (typeof (ghostDeleteQuery as { is?: unknown })?.is === 'function'
            ? (
                ghostDeleteQuery as {
                  is: (col: string, val: null) => PromiseLike<{ error?: unknown }>;
                }
              ).is('bookmark_text', null)
            : ghostDeleteQuery);
        }

        // Batch-hydrate cold-device book metadata (reusing in-memory bookshelf/featured cache first, then one PK query)
        const preSyncPositions = get().readingPositions;
        const preSyncTombstones = new Set(get().deletedPositionBookIds);
        const localHydratedBooksMap = new Map<number, CatalogBook>();
        const idsToHydrate = new Set<number>();
        for (const row of data) {
          if (isGhostCloudRow(row) || preSyncTombstones.has(row.book_id)) continue;
          const rowRecord = row as unknown as Record<string, unknown>;
          const hasLegacyRowTitle = hasAuthenticPositionTitle(
            typeof rowRecord.book_title === 'string' ? rowRecord.book_title : null
          );
          if (hasLegacyRowTitle) continue;
          const localPos = preSyncPositions[row.book_id];
          const hasAuthenticLocal = Boolean(
            localPos &&
              hasAuthenticPositionTitle(localPos.bookTitle) &&
              hasAuthenticPositionAuthors(localPos.bookAuthors)
          );
          if (!hasAuthenticLocal) {
            const localPoolBook = resolveLocalCachedBook(row.book_id);
            if (localPoolBook) {
              localHydratedBooksMap.set(row.book_id, localPoolBook);
              if (hasAuthorLifespans(localPoolBook.authors)) {
                continue;
              }
            }
            idsToHydrate.add(row.book_id);
          }
        }
        const hydratedBooksMap =
          idsToHydrate.size > 0
            ? await fetchCatalogBooksByIds(supabase, idsToHydrate)
            : new Map<number, CatalogBook>();

        const healedInCloud: Array<{ bookId: number; position: BookReadingPosition }> = [];
        const remoteBookIds = new Set<number>();
        let maxRemoteTimeMs = 0;

        set((state) => {
          const nextPositions = { ...state.readingPositions };
          const nextProgress = { ...state.readingProgress };

          const prunedGhostSnapshots: Array<{ bookId: number; lastReadAt?: string }> = [];

          // Prune local ghost entries
          Object.entries(nextPositions).forEach(([idStr, pos]) => {
            const id = Number(idStr);
            const prog = nextProgress[id] ?? 0;
            if (isGhostReadingPosition(pos, prog)) {
              clearPositionDebounceTimer(id);
              delete nextPositions[id];
              delete nextProgress[id];
              prunedGhostSnapshots.push({ bookId: id, lastReadAt: pos.lastReadAt });
            }
          });

          const currentTombstones = new Set(state.deletedPositionBookIds);
          const dirtySet = new Set(state.dirtyPositionBookIds);
          const parsedSyncTime = state.lastReaderSyncAt
            ? new Date(state.lastReaderSyncAt).getTime()
            : 0;
          const lastSyncTime = Number.isFinite(parsedSyncTime) ? parsedSyncTime : 0;
          const hasAuthoritativeSync = lastSyncTime > 0;
          const syncedRemoteSnapshots: Array<{ bookId: number; lastReadAt?: string }> = [];

          data.forEach((row) => {
            if (isGhostCloudRow(row)) return;

            const bookId = row.book_id;
            if (currentTombstones.has(bookId)) return;
            remoteBookIds.add(bookId);
            const localPos = nextPositions[bookId];
            const rawRemoteTime = row.last_read_at ? new Date(row.last_read_at).getTime() : 0;
            const remoteTime = Number.isFinite(rawRemoteTime) ? rawRemoteTime : 0;
            if (remoteTime > maxRemoteTimeMs) {
              maxRemoteTimeMs = remoteTime;
            }
            const rawLocalTime = localPos?.lastReadAt
              ? new Date(localPos.lastReadAt).getTime()
              : 0;
            const localTime = Number.isFinite(rawLocalTime) ? rawLocalTime : 0;

            // Reconcile via Last-Write-Wins (LWW) while hydrating authoritative metadata from public.books
            if (!localPos || remoteTime >= localTime) {
              clearPositionDebounceTimer(bookId);
              const { position: mergedPosition, progress } = decodeRemoteReadingPosition(
                row,
                localPos,
                hydratedBooksMap.get(bookId) ?? localHydratedBooksMap.get(bookId)
              );
              nextPositions[bookId] = mergedPosition;
              nextProgress[bookId] = progress;
              syncedRemoteSnapshots.push({ bookId, lastReadAt: localPos?.lastReadAt });
            } else {
              // Local position is newer than remote (e.g. read offline) -> push local to cloud
              healedInCloud.push({ bookId, position: localPos });
            }
          });

          // Reconcile local-only positions: upload on initial sync or when unsynced local edits exist,
          // otherwise prune bookmarks deleted on another device since the last authoritative sync.
          Object.entries(nextPositions).forEach(([idStr, pos]) => {
            const id = Number(idStr);
            if (!remoteBookIds.has(id)) {
              const rawLocalTime = pos.lastReadAt ? new Date(pos.lastReadAt).getTime() : 0;
              const localTime = Number.isFinite(rawLocalTime) ? rawLocalTime : 0;
              const hasUnsyncedLocalEdit =
                !hasAuthoritativeSync ||
                dirtySet.has(id) ||
                progressDebounceTimers.has(id) ||
                localTime > lastSyncTime;

              if (hasUnsyncedLocalEdit) {
                healedInCloud.push({ bookId: id, position: pos });
              } else if (!isRemoteTruncated) {
                delete nextPositions[id];
                delete nextProgress[id];
              }
            }
          });

          return {
            readingPositions: nextPositions,
            readingProgress: nextProgress,
            dirtyPositionBookIds: clearUploadedDirtyPositions(state, [
              ...syncedRemoteSnapshots,
              ...prunedGhostSnapshots,
            ]),
          };
        });

        let healedUploadSucceeded = true;
        if (healedInCloud.length === 1) {
          const single = healedInCloud[0];
          healedUploadSucceeded = await get().syncReadingPositionToCloud(
            single.bookId,
            single.position,
            userId
          );
        } else if (healedInCloud.length > 1) {
          const progressMap = get().readingProgress;
          const uploadedSnapshots: Array<{ bookId: number; lastReadAt?: string }> = [];
          const batchRows = healedInCloud
            .map((item) => {
              const built = buildReadingProgressCloudRow(
                item.bookId,
                item.position,
                progressMap[item.bookId] ?? 0,
                userId
              );
              if (built) {
                uploadedSnapshots.push({
                  bookId: item.bookId,
                  lastReadAt: item.position.lastReadAt,
                });
              }
              return built;
            })
            .filter((row): row is ReadingProgressCloudRowPair => row !== null);
          if (batchRows.length > 0) {
            healedUploadSucceeded = await upsertReadingProgressBatch(supabase, batchRows);
            if (healedUploadSucceeded) {
              set((state) => ({
                dirtyPositionBookIds: clearUploadedDirtyPositions(state, uploadedSnapshots),
              }));
            }
          }
        }

        if (healedUploadSucceeded) {
          const syncAnchorIso = new Date(
            Math.max(syncSnapshotStartedAtMs, maxRemoteTimeMs)
          ).toISOString();
          set((state) => ({
            lastReaderSyncAt:
              !state.lastReaderSyncAt || syncAnchorIso > state.lastReaderSyncAt
                ? syncAnchorIso
                : state.lastReaderSyncAt,
          }));
          readerSyncController.markSynced(userId);
        }
      } catch {
        // Silent non-blocking fallback for offline/network loss
      }
    }
  );
}

/**
 * Flushes dirty or still-debounced reading positions in a write-only batch before sign-out.
 * Short-circuits with zero Supabase calls when no pending positions or timers exist or offline.
 */
export async function executeFlushPendingPositions(
  userId: string,
  get: ReaderGetState,
  set: ReaderSetState
): Promise<void> {
  if (!userId) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const pendingBookIds = new Set<number>([
    ...get().dirtyPositionBookIds,
    ...progressDebounceTimers.keys(),
  ]);
  if (pendingBookIds.size === 0) return;

  pendingBookIds.forEach((bookId) => clearPositionDebounceTimer(bookId));

  const state = get();
  const batchRows: ReadingProgressCloudRowPair[] = [];
  const uploadedSnapshots: Array<{ bookId: number; lastReadAt?: string }> = [];
  const staleSnapshots: Array<{ bookId: number; lastReadAt?: string }> = [];

  pendingBookIds.forEach((bookId) => {
    const pos = state.readingPositions[bookId];
    if (!pos) {
      staleSnapshots.push({ bookId });
      return;
    }
    const built = buildReadingProgressCloudRow(
      bookId,
      pos,
      state.readingProgress[bookId] ?? 0,
      userId
    );
    if (built) {
      batchRows.push(built);
      uploadedSnapshots.push({ bookId, lastReadAt: pos.lastReadAt });
    } else {
      staleSnapshots.push({ bookId, lastReadAt: pos.lastReadAt });
    }
  });

  if (batchRows.length === 0) {
    if (staleSnapshots.length > 0 && state.dirtyPositionBookIds.length > 0) {
      set((s) => ({
        dirtyPositionBookIds: clearUploadedDirtyPositions(s, staleSnapshots),
      }));
    }
    return;
  }

  try {
    const supabase = createClient();
    if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
      return;
    }
    const uploaded = await upsertReadingProgressBatch(supabase, batchRows);
    if (uploaded) {
      invalidateReaderSyncCooldown(userId);
      set((s) => ({
        dirtyPositionBookIds: clearUploadedDirtyPositions(s, [
          ...uploadedSnapshots,
          ...staleSnapshots,
        ]),
      }));
    }
  } catch {
    // Non-blocking pre-sign-out fallback
  }
}

export async function executeClearCloudReadingPosition(
  bookId: number,
  userId: string,
  set: ReaderSetState
): Promise<void> {
  invalidateReaderSyncCooldown(userId);
  const recordTombstone = () => {
    set((state) => ({
      deletedPositionBookIds: Array.from(new Set([...state.deletedPositionBookIds, bookId])),
    }));
    markReaderSyncDirtyIfInFlight(userId);
  };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    recordTombstone();
    return;
  }
  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('reading_progress')
      .delete()
      .eq('user_id', userId)
      .eq('book_id', bookId);
    if (error) {
      recordTombstone();
    }
  } catch {
    recordTombstone();
  }
}

export async function executeClearAllCloudVolumes(
  userId: string,
  options?: {
    clearedBookIds?: number[];
    set?: ReaderSetState;
  }
): Promise<boolean> {
  if (!userId) return false;
  const clearedIds = (options?.clearedBookIds || []).filter(
    (id) => Number.isInteger(id) && id > 0
  );
  const recordTombstones = () => {
    if (!options?.set || clearedIds.length === 0) return;
    options.set((state) => ({
      deletedPositionBookIds: Array.from(
        new Set([...state.deletedPositionBookIds, ...clearedIds])
      ),
    }));
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    recordTombstones();
    return false;
  }

  try {
    const supabase = createClient();
    const { error } = await supabase.from('reading_progress').delete().eq('user_id', userId);
    if (error) {
      recordTombstones();
      return false;
    }
    return true;
  } catch {
    recordTombstones();
    return false;
  }
}

