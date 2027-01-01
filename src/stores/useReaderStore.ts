/**
 * @module src/stores/useReaderStore
 * @scope Focus Reader persisted typography/theme/page-turn/layout state (`pageTransition`, `isPageTransitionCustomized`, `pageLayout`), reflow-safe reading positions, silk row-bookmark persistence, and delegated `reading_progress` cloud reconciliation (`reader-cloud-sync.ts`) with pre-sign-out write flushing (`flushPendingPositions`).
 * @invariant Suppress and scrub synthetic `0%` Page-1 ghost coordinates (`isGhostReadingPosition`) from local dirty tracking and cloud writes while preserving explicit user `'finished'` statuses, resolve hardware-tier baseline transitions cleanly inside `useHydratedReader()` / `useHydratedReaderAppearance()` (`resolveDefaultPageTransition` when uncustomized), validate `pageLayout` strictly to `'single' | 'spread'` (defaulting to `'single'`), exclude transient `isOpen` / `isMobileTrayOpen` flags and multi-KB `currentBook.quotes` while capping `deletedPositionBookIds` at `MAX_PERSISTED_POSITION_TOMBSTONES` (`500`) in `partialize` / `onRehydrateStorage`, and normalize persisted `readingPositions[*].coverUrl` away from legacy Gutenberg URLs (`resolveBookCoverUrl`) during save, enrichment, and rehydration.
 * @invariant Track dirty edits via `dirtyPositionBookIds`, forward cloud sync (`executeReaderCloudSync`), debounced position uploads (`scheduleDebouncedPositionSync`), write-only pre-sign-out flushes (`flushPendingPositions` -> `executeFlushPendingPositions`), cloud clearing (`executeClearCloudReadingPosition`, `executeClearAllCloudVolumes`), and cold-device `fetchCatalogBooksByIds` hydration cleanly to `src/lib/reader-cloud-sync.ts`, and never erase authentic contributor lifespans (`hasEmbeddedLifespans` / `isPlaceholderAuthor`) or replace authentic titles with placeholders.
 * @invariant Cancel pending debounce timers (`clearPositionDebounceTimer`, `clearAllPositionDebounceTimers`) whenever newer cloud bookmarks are adopted or stores reset so stale tabs cannot overwrite or resurrect cleared positions.
 * @rationale Delegating multi-volume batching and conflict resolution to `reader-cloud-sync.ts` keeps `useReaderStore` concise while eliminating mount-reflow bookmark overwrites, runtime Gutenberg cover hotlinks, and sign-out position loss.
 * @adr ADR-003, ADR-014, ADR-068, ADR-080, ADR-086, ADR-087, ADR-096
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';
import type { CatalogBook, Book } from '@/types/book.types';
import { useThemeStore, applyThemeToDocument } from './useThemeStore';
import { useAuthStore } from './useAuthStore';
import { STORAGE_KEYS } from '@/config/site-config';
import {
  READER_FONT_CONFIG,
  READER_PAGE_LAYOUT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
  resolveDefaultReaderFontSize,
  resolveDefaultPageTransition,
  type ReaderPageLayout,
  type ReaderPageTransition,
} from '@/config/reader-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import { useHasMounted } from '@/hooks/useHasMounted';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { resolveBookCoverUrl } from '@/lib/utils';
import {
  isPlaceholderAuthor,
  isPlaceholderTitle,
} from '@/lib/book-metadata';
import {
  type ReaderTheme,
  type ReaderFontFamily,
  type BookReadingPosition,
  clearAllPositionDebounceTimers,
  clearPositionDebounceTimer,
  executeClearAllCloudVolumes,
  executeClearCloudReadingPosition,
  executeFlushPendingPositions,
  executeReaderCloudSync,
  executeRestoreReadingPositionFromCloud,
  executeSyncReadingPositionToCloud,
  hasEmbeddedLifespans,
  hasAuthenticPositionTitle,
  hasAuthenticPositionAuthors,
  extractBookPositionMetadata,
  isGhostReadingPosition,
  extractVerifiedAuthors,
  invalidateReaderSyncCooldown,
  scheduleDebouncedPositionSync,
} from '@/lib/reader-cloud-sync';

export {
  type ReaderTheme,
  type ReaderFontFamily,
  type BookReadingPosition,
  type ReaderPageLayout,
  type ReaderPageTransition,
};

export const MAX_PERSISTED_POSITION_TOMBSTONES = 500;

function stripPersistedReaderBook(
  book: CatalogBook | Book | null
): CatalogBook | Book | null {
  if (!book || !('quotes' in book) || !book.quotes || book.quotes.length === 0) {
    return book;
  }
  const rest = { ...book };
  delete rest.quotes;
  return rest;
}

export type ReaderReadingMode = 'paginated' | 'scroll';
export type ReaderColumnWidth = 'narrow' | 'normal' | 'wide';

export interface ReaderState {
  currentBook: CatalogBook | Book | null;
  isOpen: boolean;
  fontSize: number;
  isFontSizeCustomized: boolean;
  lineHeight: number;
  fontFamily: ReaderFontFamily;
  theme: ReaderTheme;
  brightness: number;
  readingMode: ReaderReadingMode;
  columnWidth: ReaderColumnWidth;
  pageTransition: ReaderPageTransition;
  isPageTransitionCustomized: boolean;
  pageLayout: ReaderPageLayout;
  readingProgress: Record<number, number>;
  readingPositions: Record<number, BookReadingPosition>;
  deletedPositionBookIds: number[];
  dirtyPositionBookIds: number[];
  lastReaderSyncAt: string | null;
  isMobileTrayOpen: boolean;

  /**
   * Sets the active book identity in memory prior to navigating to /read/[id].
   * Also sets isOpen: true for compatibility.
   */
  openReader: (book: CatalogBook | Book) => void;
  /**
   * Resets active reading state flag.
   */
  closeReader: () => void;
  setFontSize: (size: number) => void;
  setLineHeight: (height: number) => void;
  setFontFamily: (family: ReaderFontFamily) => void;
  setTheme: (theme: ReaderTheme) => void;
  setBrightness: (brightness: number) => void;
  setReadingMode: (mode: ReaderReadingMode) => void;
  setColumnWidth: (width: ReaderColumnWidth) => void;
  setPageTransition: (transition: ReaderPageTransition) => void;
  setPageLayout: (layout: ReaderPageLayout) => void;
  setMobileTrayOpen: (open: boolean) => void;
  toggleMobileTray: () => void;
  setProgress: (bookId: number, progress: number) => void;
  getProgress: (bookId: number) => number;
  saveReadingPosition: (
    bookId: number,
    position: BookReadingPosition,
    userId?: string,
    options?: { immediateCloudSync?: boolean }
  ) => void;
  enrichReadingPositions: (freshBooks: CatalogBook[]) => void;
  getReadingPosition: (bookId: number) => BookReadingPosition | null;
  clearReadingPosition: (bookId: number, userId?: string) => Promise<void>;
  clearAllVolumes: (userId?: string) => Promise<void>;
  resetReaderSession: () => void;
  syncReadingPositionToCloud: (bookId: number, position: BookReadingPosition, userId: string) => Promise<boolean>;
  restoreReadingPositionFromCloud: (bookId: number, userId: string) => Promise<BookReadingPosition | null>;
  syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) => Promise<void>;
  flushPendingPositions: (userId: string) => Promise<void>;
}

export const useReaderStore = create<ReaderState>()(
  persist(
    (set, get) => ({
      currentBook: null,
      isOpen: false,
      fontSize: READER_FONT_CONFIG.DEFAULT_SIZE,
      isFontSizeCustomized: false,
      lineHeight: READER_FONT_CONFIG.DEFAULT_LINE_HEIGHT,
      fontFamily: 'serif',
      theme: 'light',
      brightness: READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
      readingMode: 'paginated',
      columnWidth: 'wide',
      pageTransition: READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
      isPageTransitionCustomized: false,
      pageLayout: READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
      readingProgress: {},
      readingPositions: {},
      deletedPositionBookIds: [],
      dirtyPositionBookIds: [],
      lastReaderSyncAt: null,
      isMobileTrayOpen: false,

      openReader: (book) => {
        set((state) => {
          if (!book) return { currentBook: book, isOpen: true };
          const incomingVerified = extractVerifiedAuthors(book);
          if (incomingVerified) {
            if (
              Array.isArray(book.authors) &&
              (book.authors.length === 0 || typeof book.authors[0] === 'string') &&
              !('authorDetails' in book && book.authorDetails?.some((a) => a.birth_year != null || a.death_year != null))
            ) {
              return {
                currentBook: { ...book, authorDetails: incomingVerified },
                isOpen: true,
              };
            }
            return { currentBook: book, isOpen: true };
          }

          const existingBook = state.currentBook?.id === book.id ? state.currentBook : null;
          const preservedAuthors = extractVerifiedAuthors(
            existingBook,
            state.readingPositions[book.id]
          );

          if (preservedAuthors) {
            const isCanonical =
              Array.isArray(book.authors) &&
              (book.authors.length === 0 || typeof book.authors[0] === 'string');
            if (isCanonical) {
              return {
                currentBook: { ...(book as Book), authorDetails: preservedAuthors },
                isOpen: true,
              };
            }
            return {
              currentBook: { ...(book as CatalogBook), authors: preservedAuthors },
              isOpen: true,
            };
          }

          return { currentBook: book, isOpen: true };
        });
      },

      closeReader: () => {
        set({ isOpen: false });
      },

      setMobileTrayOpen: (open) => {
        set({ isMobileTrayOpen: open });
      },

      toggleMobileTray: () => {
        set((state) => ({ isMobileTrayOpen: !state.isMobileTrayOpen }));
      },

      setFontSize: (size) => {
        const clamped = Math.min(Math.max(size, 12), 36);
        set({ fontSize: clamped, isFontSizeCustomized: true });
      },

      setLineHeight: (height) => {
        const clamped = Math.min(Math.max(height, 1.2), 2.6);
        set({ lineHeight: clamped });
      },

      setFontFamily: (fontFamily) => {
        set({ fontFamily });
      },

      setTheme: (theme) => {
        set({ theme });
        useThemeStore.getState().setTheme(theme);
        applyThemeToDocument(theme);
      },

      setBrightness: (brightness) => {
        const clamped = Math.min(
          Math.max(Math.round(brightness), READER_FONT_CONFIG.MIN_BRIGHTNESS),
          READER_FONT_CONFIG.MAX_BRIGHTNESS
        );
        set({ brightness: clamped });
      },

      setReadingMode: (readingMode) => {
        set({ readingMode: readingMode === 'scroll' ? 'scroll' : 'paginated' });
      },

      setColumnWidth: (columnWidth) => {
        const validWidth: ReaderColumnWidth =
          columnWidth === 'narrow' || columnWidth === 'normal' ? columnWidth : 'wide';
        set({ columnWidth: validWidth });
      },

      setPageTransition: (pageTransition) => {
        const validTransition: ReaderPageTransition =
          pageTransition === 'fade' || pageTransition === 'off' ? pageTransition : '3d';
        set({ pageTransition: validTransition, isPageTransitionCustomized: true });
      },

      setPageLayout: (pageLayout) => {
        set({ pageLayout: pageLayout === 'spread' ? 'spread' : 'single' });
      },

      setProgress: (bookId, progress) => {
        const clamped = Math.min(Math.max(Math.round(progress), 0), 100);
        set((state) => ({
          readingProgress: {
            ...state.readingProgress,
            [bookId]: clamped,
          },
        }));
      },

      getProgress: (bookId) => {
        return get().readingProgress[bookId] ?? 0;
      },

      saveReadingPosition: (bookId, position, userId, options) => {
        const currentBook = get().currentBook;
        const existingPos = get().readingPositions[bookId];
        const posHasAuthenticTitle = hasAuthenticPositionTitle(position.bookTitle);
        const existingHasAuthenticTitle = hasAuthenticPositionTitle(existingPos?.bookTitle);
        const posHasAuthenticAuthors = hasAuthenticPositionAuthors(position.bookAuthors);
        const existingHasAuthenticAuthors = hasAuthenticPositionAuthors(existingPos?.bookAuthors);

        let enrichedPosition: BookReadingPosition = position;

        if (currentBook && currentBook.id === bookId) {
          const currentMeta = extractBookPositionMetadata(bookId, currentBook);
          const resolvedAuthors =
            currentMeta.bookAuthors && currentMeta.bookAuthors.length > 0
              ? currentMeta.bookAuthors
              : existingHasAuthenticAuthors
              ? existingPos!.bookAuthors!
              : [];
          const resolvedCoverUrl = resolveBookCoverUrl(
            bookId,
            position.coverUrl ?? currentMeta.coverUrl ?? existingPos?.coverUrl ?? null
          );
          const resolvedTitle = posHasAuthenticTitle
            ? position.bookTitle
            : currentMeta.bookTitle ||
              (existingHasAuthenticTitle ? existingPos!.bookTitle : undefined) ||
              (!isPlaceholderTitle(currentBook.title) ? currentBook.title : undefined) ||
              position.bookTitle ||
              currentBook.title ||
              existingPos?.bookTitle;

          if (!posHasAuthenticTitle && resolvedTitle) {
            enrichedPosition = {
              ...position,
              bookTitle: resolvedTitle,
              bookAuthors: resolvedAuthors,
              coverUrl: resolvedCoverUrl,
            };
          } else if (!posHasAuthenticAuthors && resolvedAuthors.length > 0) {
            enrichedPosition = {
              ...position,
              ...(posHasAuthenticTitle || !resolvedTitle ? {} : { bookTitle: resolvedTitle }),
              bookAuthors: resolvedAuthors,
              coverUrl: resolvedCoverUrl,
            };
          } else if (
            !hasEmbeddedLifespans(position.bookAuthors) &&
            hasEmbeddedLifespans(resolvedAuthors)
          ) {
            enrichedPosition = {
              ...position,
              bookAuthors: resolvedAuthors,
              coverUrl: resolveBookCoverUrl(
                bookId,
                position.coverUrl ?? currentMeta.coverUrl ?? existingPos?.coverUrl
              ),
            };
          }
        } else if (
          (!posHasAuthenticTitle && existingPos?.bookTitle) ||
          (!posHasAuthenticAuthors && existingHasAuthenticAuthors)
        ) {
          enrichedPosition = {
            ...position,
            ...(posHasAuthenticTitle
              ? {}
              : existingHasAuthenticTitle || !position.bookTitle
              ? { bookTitle: existingPos?.bookTitle ?? position.bookTitle }
              : {}),
            ...(posHasAuthenticAuthors
              ? {}
              : existingHasAuthenticAuthors
              ? { bookAuthors: existingPos?.bookAuthors }
              : {}),
            coverUrl: resolveBookCoverUrl(
              bookId,
              position.coverUrl ?? existingPos?.coverUrl
            ),
          };
        }

        if (
          !hasEmbeddedLifespans(enrichedPosition.bookAuthors) &&
          hasEmbeddedLifespans(existingPos?.bookAuthors)
        ) {
          enrichedPosition = {
            ...enrichedPosition,
            bookAuthors: existingPos!.bookAuthors,
          };
        } else if (
          (!enrichedPosition.bookAuthors ||
            enrichedPosition.bookAuthors.length === 0 ||
            enrichedPosition.bookAuthors.every(isPlaceholderAuthor)) &&
          existingPos?.bookAuthors &&
          existingPos.bookAuthors.length > 0 &&
          !existingPos.bookAuthors.every(isPlaceholderAuthor)
        ) {
          enrichedPosition = {
            ...enrichedPosition,
            bookAuthors: existingPos.bookAuthors,
          };
        }

        const currentUserId = userId || useAuthStore.getState().user?.id;
        set((state) => {
          const isGhost = isGhostReadingPosition(
            enrichedPosition,
            state.readingProgress[bookId] ?? 0
          );
          const nextDirty = !currentUserId
            ? state.dirtyPositionBookIds
            : isGhost
              ? state.dirtyPositionBookIds.filter((id) => id !== bookId)
              : state.dirtyPositionBookIds.includes(bookId)
                ? state.dirtyPositionBookIds
                : [...state.dirtyPositionBookIds, bookId];

          return {
            readingPositions: {
              ...state.readingPositions,
              [bookId]: enrichedPosition,
            },
            deletedPositionBookIds: state.deletedPositionBookIds.filter((id) => id !== bookId),
            dirtyPositionBookIds: nextDirty,
          };
        });

        if (!currentUserId) return;

        clearPositionDebounceTimer(bookId);

        if (options?.immediateCloudSync) {
          void get().syncReadingPositionToCloud(bookId, enrichedPosition, currentUserId);
          return;
        }

        scheduleDebouncedPositionSync(bookId, () => {
          get().syncReadingPositionToCloud(bookId, enrichedPosition, currentUserId);
        });
      },

      enrichReadingPositions: (freshBooks) => {
        if (!freshBooks || freshBooks.length === 0) return;
        const { readingPositions } = get();
        let hasChanges = false;
        const nextPositions = { ...readingPositions };

        for (const fresh of freshBooks) {
          if (!fresh || typeof fresh.id !== 'number') continue;
          const pos = nextPositions[fresh.id];
          if (!pos) continue;

          const freshMeta = extractBookPositionMetadata(fresh.id, fresh);
          const freshAuthors = freshMeta.bookAuthors || [];
          const posHasLifespans = hasEmbeddedLifespans(pos.bookAuthors);
          const freshHasLifespans = hasEmbeddedLifespans(freshAuthors);
          const posHasAuthenticTitle = hasAuthenticPositionTitle(pos.bookTitle);
          const freshHasAuthenticTitle = Boolean(freshMeta.bookTitle);
          const needsTitleEnrichment = !posHasAuthenticTitle && freshHasAuthenticTitle;
          const posHasAuthenticAuthors = hasAuthenticPositionAuthors(pos.bookAuthors);
          const freshHasAuthenticAuthors = freshAuthors.length > 0;
          const needsAuthorEnrichment = !posHasAuthenticAuthors && freshHasAuthenticAuthors;
          const freshCover = resolveBookCoverUrl(
            fresh.id,
            pos.coverUrl || freshMeta.coverUrl || fresh.formats?.['image/jpeg'] || null
          );
          const needsCoverUpdate =
            Boolean(freshCover) && freshCover !== (pos.coverUrl ?? null);

          if (
            needsTitleEnrichment ||
            (!posHasLifespans && freshHasLifespans) ||
            needsAuthorEnrichment ||
            needsCoverUpdate
          ) {
            hasChanges = true;
            nextPositions[fresh.id] = {
              ...pos,
              bookTitle: needsTitleEnrichment
                ? freshMeta.bookTitle
                : pos.bookTitle || fresh.title,
              bookAuthors: freshHasLifespans || needsAuthorEnrichment ? freshAuthors : pos.bookAuthors,
              coverUrl: freshCover,
            };
          }
        }

        if (hasChanges) {
          set({ readingPositions: nextPositions });
        }
      },

      syncReadingPositionToCloud: async (bookId, position, userId) =>
        executeSyncReadingPositionToCloud(bookId, position, userId, get, set),

      restoreReadingPositionFromCloud: async (bookId, userId) =>
        executeRestoreReadingPositionFromCloud(bookId, userId, get, set),

      syncWithCloud: (userId: string, options?: { minSyncIntervalMs?: number }) =>
        executeReaderCloudSync(userId, get, set, options),

      flushPendingPositions: (userId: string) =>
        executeFlushPendingPositions(userId, get, set),

      getReadingPosition: (bookId) => {
        return get().readingPositions[bookId] ?? null;
      },

      clearReadingPosition: async (bookId, userId) => {
        clearPositionDebounceTimer(bookId);
        set((state) => {
          const nextPositions = { ...state.readingPositions };
          delete nextPositions[bookId];
          return {
            readingPositions: nextPositions,
            dirtyPositionBookIds: state.dirtyPositionBookIds.filter((id) => id !== bookId),
          };
        });

        const currentUserId = userId || useAuthStore.getState().user?.id;
        if (currentUserId) {
          await executeClearCloudReadingPosition(bookId, currentUserId, set);
        }
      },

      resetReaderSession: () => {
        invalidateReaderSyncCooldown();
        clearAllPositionDebounceTimers();

        set({
          readingProgress: {},
          readingPositions: {},
          deletedPositionBookIds: [],
          dirtyPositionBookIds: [],
          lastReaderSyncAt: null,
          currentBook: null,
        });
      },

      clearAllVolumes: async (userId) => {
        const snapshot = get();
        const clearedBookIds = Array.from(
          new Set([
            ...Object.keys(snapshot.readingPositions).map(Number),
            ...Object.keys(snapshot.readingProgress).map(Number),
          ])
        ).filter((id) => Number.isInteger(id) && id > 0);

        get().resetReaderSession();

        const currentUserId = userId || useAuthStore.getState().user?.id;
        if (currentUserId) {
          await executeClearAllCloudVolumes(currentUserId, { clearedBookIds, set });
        }
      },
    }),
    {
      name: STORAGE_KEYS.READER_SETTINGS,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        currentBook: stripPersistedReaderBook(state.currentBook),
        fontSize: state.fontSize,
        isFontSizeCustomized: state.isFontSizeCustomized,
        lineHeight: state.lineHeight,
        fontFamily: state.fontFamily,
        theme: state.theme,
        brightness: state.brightness,
        readingMode: state.readingMode,
        columnWidth: state.columnWidth,
        pageTransition: state.pageTransition,
        isPageTransitionCustomized: state.isPageTransitionCustomized,
        pageLayout: state.pageLayout,
        readingProgress: state.readingProgress,
        readingPositions: state.readingPositions,
        deletedPositionBookIds: state.deletedPositionBookIds.slice(
          -MAX_PERSISTED_POSITION_TOMBSTONES
        ),
        dirtyPositionBookIds: state.dirtyPositionBookIds,
        lastReaderSyncAt: state.lastReaderSyncAt,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.isOpen = false;
        state.isMobileTrayOpen = false;
        const strippedBook = stripPersistedReaderBook(state.currentBook);
        if (strippedBook !== state.currentBook) {
          state.currentBook = strippedBook;
        }
        if (
          Array.isArray(state.deletedPositionBookIds) &&
          state.deletedPositionBookIds.length > MAX_PERSISTED_POSITION_TOMBSTONES
        ) {
          state.deletedPositionBookIds = state.deletedPositionBookIds.slice(
            -MAX_PERSISTED_POSITION_TOMBSTONES
          );
        }
        if (!state.readingPositions) return;
        let changed = false;
        const nextPositions: Record<number, BookReadingPosition> = { ...state.readingPositions };
        for (const [idStr, pos] of Object.entries(state.readingPositions)) {
          const numericId = Number(idStr);
          if (!pos || !Number.isInteger(numericId) || numericId <= 0 || !pos.coverUrl) {
            continue;
          }
          const normalized = resolveBookCoverUrl(numericId, pos.coverUrl);
          if (normalized && normalized !== pos.coverUrl) {
            nextPositions[numericId] = { ...pos, coverUrl: normalized };
            changed = true;
          }
        }
        if (changed) {
          state.readingPositions = nextPositions;
        }
      },
    }
  )
);

/**
 * Computes the count of distinct active reading volumes across positions and progress.
 */
export function getActiveReadingCount(
  state: Pick<ReaderState, 'readingPositions' | 'readingProgress'> | null | undefined
): number {
  if (!state) return 0;
  const activeIds = new Set<number>();
  Object.keys(state.readingPositions || {}).forEach((id) => {
    const num = Number(id);
    if (!Number.isNaN(num)) activeIds.add(num);
  });
  Object.entries(state.readingProgress || {}).forEach(([id, progress]) => {
    const num = Number(id);
    if (!Number.isNaN(num) && progress > 0) activeIds.add(num);
  });
  return activeIds.size;
}

/**
 * SSR-safe, hydration-guarded hook for accessing reader state without hydration mismatches.
 */
export function useHydratedReader() {
  const hasMounted = useHasMounted();
  const { tier } = usePerformanceTier();
  const currentBook = useReaderStore((s) => s.currentBook);
  const isOpen = useReaderStore((s) => s.isOpen);
  const fontSize = useReaderStore((s) => s.fontSize);
  const isFontSizeCustomized = useReaderStore((s) => s.isFontSizeCustomized);
  const lineHeight = useReaderStore((s) => s.lineHeight);
  const fontFamily = useReaderStore((s) => s.fontFamily);
  const theme = useReaderStore((s) => s.theme);
  const brightness = useReaderStore((s) => s.brightness);
  const readingMode = useReaderStore((s) => s.readingMode);
  const columnWidth = useReaderStore((s) => s.columnWidth);
  const pageTransition = useReaderStore((s) => s.pageTransition);
  const isPageTransitionCustomized = useReaderStore((s) => s.isPageTransitionCustomized);
  const pageLayout = useReaderStore((s) => s.pageLayout);
  const readingProgress = useReaderStore((s) => s.readingProgress);
  const readingPositions = useReaderStore((s) => s.readingPositions);
  const isMobileTrayOpen = useReaderStore((s) => s.isMobileTrayOpen);

  const openReader = useReaderStore((s) => s.openReader);
  const closeReader = useReaderStore((s) => s.closeReader);
  const setFontSize = useReaderStore((s) => s.setFontSize);
  const setLineHeight = useReaderStore((s) => s.setLineHeight);
  const setFontFamily = useReaderStore((s) => s.setFontFamily);
  const setTheme = useReaderStore((s) => s.setTheme);
  const setBrightness = useReaderStore((s) => s.setBrightness);
  const setReadingMode = useReaderStore((s) => s.setReadingMode);
  const setColumnWidth = useReaderStore((s) => s.setColumnWidth);
  const setPageTransition = useReaderStore((s) => s.setPageTransition);
  const setPageLayout = useReaderStore((s) => s.setPageLayout);
  const setMobileTrayOpen = useReaderStore((s) => s.setMobileTrayOpen);
  const toggleMobileTray = useReaderStore((s) => s.toggleMobileTray);
  const setProgress = useReaderStore((s) => s.setProgress);
  const getProgress = useReaderStore((s) => s.getProgress);
  const saveReadingPosition = useReaderStore((s) => s.saveReadingPosition);
  const getReadingPosition = useReaderStore((s) => s.getReadingPosition);
  const clearReadingPosition = useReaderStore((s) => s.clearReadingPosition);
  const clearAllVolumes = useReaderStore((s) => s.clearAllVolumes);
  const syncWithCloud = useReaderStore((s) => s.syncWithCloud);

  const effectiveFontSize =
    hasMounted && !isFontSizeCustomized ? resolveDefaultReaderFontSize() : fontSize;
  const effectivePageTransition =
    hasMounted &&
    !isPageTransitionCustomized &&
    pageTransition === READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION
      ? resolveDefaultPageTransition(tier)
      : pageTransition;

  const hydratedState = hasMounted
    ? {
        currentBook,
        isOpen,
        fontSize: effectiveFontSize,
        lineHeight,
        fontFamily,
        theme,
        brightness,
        readingMode,
        columnWidth,
        pageTransition: effectivePageTransition,
        isPageTransitionCustomized,
        pageLayout,
        readingProgress,
        readingPositions,
        isMobileTrayOpen,
        activeReadingCount: getActiveReadingCount({ readingPositions, readingProgress }),
      }
    : {
        currentBook: null as CatalogBook | Book | null,
        isOpen: false,
        fontSize: 18,
        lineHeight: 1.75,
        fontFamily: 'serif' as ReaderFontFamily,
        theme: 'light' as ReaderTheme,
        brightness: READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
        readingMode: 'paginated' as ReaderReadingMode,
        columnWidth: 'wide' as ReaderColumnWidth,
        pageTransition: READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
        isPageTransitionCustomized: false,
        pageLayout: READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
        readingProgress: {} as Record<number, number>,
        readingPositions: {} as Record<number, BookReadingPosition>,
        isMobileTrayOpen: false,
        activeReadingCount: 0,
      };

  return {
    hasMounted,
    ...hydratedState,

    openReader,
    closeReader,
    setFontSize,
    setLineHeight,
    setFontFamily,
    setTheme,
    setBrightness,
    setReadingMode,
    setColumnWidth,
    setPageTransition,
    setPageLayout,
    setMobileTrayOpen,
    toggleMobileTray,
    setProgress,
    getProgress,
    saveReadingPosition,
    getReadingPosition,
    clearReadingPosition,
    clearAllVolumes,
    syncWithCloud,
  };
}

/**
 * Narrow SSR-safe reader appearance hook omitting high-frequency `readingPositions`,
 * `readingProgress`, and tray flags so page turns and scroll settles never re-render the
 * outer reader shell.
 */
export function useHydratedReaderAppearance() {
  const hasMounted = useHasMounted();
  const { tier } = usePerformanceTier();
  const state = useReaderStore(
    useShallow((s) => ({
      currentBook: s.currentBook,
      fontSize: s.fontSize,
      isFontSizeCustomized: s.isFontSizeCustomized,
      lineHeight: s.lineHeight,
      fontFamily: s.fontFamily,
      theme: s.theme,
      brightness: s.brightness,
      readingMode: s.readingMode,
      columnWidth: s.columnWidth,
      pageTransition: s.pageTransition,
      isPageTransitionCustomized: s.isPageTransitionCustomized,
      pageLayout: s.pageLayout,
      setFontSize: s.setFontSize,
      setLineHeight: s.setLineHeight,
      setFontFamily: s.setFontFamily,
      setTheme: s.setTheme,
      setBrightness: s.setBrightness,
      setReadingMode: s.setReadingMode,
      setColumnWidth: s.setColumnWidth,
      setPageTransition: s.setPageTransition,
      setPageLayout: s.setPageLayout,
    }))
  );

  const effectiveFontSize =
    hasMounted && !state.isFontSizeCustomized ? resolveDefaultReaderFontSize() : state.fontSize;
  const effectivePageTransition =
    hasMounted &&
    !state.isPageTransitionCustomized &&
    state.pageTransition === READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION
      ? resolveDefaultPageTransition(tier)
      : state.pageTransition;

  return {
    hasMounted,
    currentBook: hasMounted ? state.currentBook : (null as CatalogBook | Book | null),
    fontSize: hasMounted ? effectiveFontSize : 18,
    lineHeight: hasMounted ? state.lineHeight : 1.75,
    fontFamily: hasMounted ? state.fontFamily : ('serif' as ReaderFontFamily),
    theme: hasMounted ? state.theme : ('light' as ReaderTheme),
    brightness: hasMounted ? state.brightness : READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
    readingMode: hasMounted ? state.readingMode : ('paginated' as ReaderReadingMode),
    columnWidth: hasMounted ? state.columnWidth : ('wide' as ReaderColumnWidth),
    pageTransition: hasMounted
      ? effectivePageTransition
      : READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
    pageLayout: hasMounted ? state.pageLayout : READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
    setFontSize: state.setFontSize,
    setLineHeight: state.setLineHeight,
    setFontFamily: state.setFontFamily,
    setTheme: state.setTheme,
    setBrightness: state.setBrightness,
    setReadingMode: state.setReadingMode,
    setColumnWidth: state.setColumnWidth,
    setPageTransition: state.setPageTransition,
    setPageLayout: state.setPageLayout,
  };
}

