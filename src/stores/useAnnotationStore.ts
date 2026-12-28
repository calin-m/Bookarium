/**
 * @module src/stores/useAnnotationStore
 * @scope Personal Commonplace highlights/notes, Fellow Marginalia feed, chapter Spoiler Shield state, and delegated `user_annotations` outbox sync (`annotation-cloud-sync.ts`, `fellow-marginalia-sync.ts`).
 * @invariant Prune flushed deletion `tombstones` after cloud delete confirmation while advancing `lastAnnotationSyncAt` so stale local tombstones never block restored annotations or resurrect remotely deleted highlights; persist strictly `{ annotations, outbox, tombstones (capped at MAX_PERSISTED_ANNOTATION_TOMBSTONES = 500), spoilerShieldEnabled }` via `partialize` and clear transient `fellowAnnotations`, `isFellowMarginaliaTruncated`, and `isSyncing` in `onRehydrateStorage` so synchronous `localStorage` never bloats past browser quota.
 * @invariant Enforce `MAX_ANNOTATION_TEXT_LENGTH` / `MAX_ANNOTATION_NOTE_LENGTH` bounds (plus `>= 2`-char trimmed selection minimum and no-op parity on `updateAnnotationSelection`), and delegate coalesced sync (`annotationSyncController` / `executeAnnotationCloudSync`), cross-account-safe outbox flushing (`annotationOutboxController` / `executeFlushAnnotationOutbox`), and `hasReadableSymposiums`-gated fellow marginalia fetches (`fellow-marginalia-sync.ts`) cleanly without circular dependencies.
 * @rationale Separating persisted LWW `lastAnnotationSyncAt` anchors and delegating cloud/marginalia engines to dedicated modules prevents multi-device highlight divergence and redundant queries without bloating store code.
 * @adr ADR-019, ADR-055, ADR-080, ADR-086
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { STORAGE_KEYS } from '@/config/site-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import type { SymposiumSessionRow } from '@/types/database.types';
import { useHasMounted } from '@/hooks/useHasMounted';
import { cleanBookTitle, isPlaceholderTitle, isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorNames } from '@/lib/utils';
import {
  type HighlightColor,
  type MarginaliaSourceFilter,
  type Annotation,
  type FellowAnnotation,
  type AnnotationOutboxAction,
  type FellowMarginaliaFetchOptions,
  MAX_ANNOTATION_TEXT_LENGTH,
  MAX_ANNOTATION_NOTE_LENGTH,
  appendAnnotationOutboxItem,
  buildFellowMarginaliaScope,
  buildFellowScholarsMap,
  executeAnnotationCloudSync,
  executeDeleteCloudAnnotation,
  executeEnrichFellowAnnotations,
  executeFetchAllFellowAnnotations,
  executeFetchFellowAnnotationsForBook,
  executeFlushAnnotationOutbox,
  executePruneFellowAnnotationsByFellow,
  executePruneFellowAnnotationsForSymposium,
  executeReconcileFellowAnnotationsWithSymposiums,
  executeResolveStaleFellowProfiles,
  generateValidAnnotationUuid,
  getAnnotationLastSyncedAt,
  invalidateAnnotationSyncCooldown,
  markAnnotationSyncDirtyIfInFlight,
  syncAnnotationMutation,
  withUserOutboxDirty,
} from '@/lib/annotation-cloud-sync';

export {
  type HighlightColor,
  type MarginaliaSourceFilter,
  type Annotation,
  type FellowAnnotation,
  type AnnotationOutboxAction,
  MAX_ANNOTATION_TEXT_LENGTH,
  MAX_ANNOTATION_NOTE_LENGTH,
  buildFellowScholarsMap,
  invalidateAnnotationSyncCooldown,
};

export const MAX_PERSISTED_ANNOTATION_TOMBSTONES = 500;

export interface AnnotationState {
  annotations: Annotation[];
  fellowAnnotations: FellowAnnotation[];
  isFellowMarginaliaTruncated: boolean;
  marginaliaSourceFilter: MarginaliaSourceFilter;
  spoilerShieldEnabled: boolean;
  outbox: AnnotationOutboxAction[];
  tombstones: string[];
  lastAnnotationSyncAt: string | null;
  isSyncing: boolean;

  setMarginaliaSourceFilter: (filter: MarginaliaSourceFilter) => void;
  setSpoilerShieldEnabled: (enabled: boolean) => void;
  setFellowMarginaliaTruncated: (truncated: boolean) => void;
  fetchAllFellowAnnotations: (
    currentUserId?: string,
    fellowScholarsMap?: Record<
      string,
      { username: string; display_name?: string | null; is_public?: boolean | null }
    >,
    options?: FellowMarginaliaFetchOptions
  ) => Promise<FellowAnnotation[]>;
  fetchFellowAnnotationsForBook: (
    bookId: number,
    currentUserId?: string,
    fellowScholarsMap?: Record<
      string,
      { username: string; display_name?: string | null; is_public?: boolean | null }
    >,
    options?: FellowMarginaliaFetchOptions
  ) => Promise<FellowAnnotation[]>;
  enrichFellowAnnotations: (
    fellowScholarsMap?: Record<
      string,
      { username: string; display_name?: string | null; is_public?: boolean | null }
    >
  ) => void;
  pruneFellowAnnotationsByFellow: (fellowUserId: string) => void;
  pruneFellowAnnotationsForSymposium: (bookId: number, fellowUserId?: string) => void;
  reconcileFellowAnnotationsWithSymposiums: (
    symposiums: SymposiumSessionRow[],
    currentUserId: string
  ) => void;
  resolveStaleFellowProfiles: () => Promise<void>;
  getFellowAnnotationsForBook: (bookId: number) => FellowAnnotation[];

  queueOutboxAction: (action: Omit<AnnotationOutboxAction, 'id' | 'timestamp'>) => void;
  flushOutbox: (userId: string) => Promise<void>;

  addAnnotation: (
    data: {
      bookId: number;
      bookTitle?: string;
      bookAuthor?: string;
      language?: string;
      chapterIndex: number;
      chapterPage: number;
      selectedText: string;
      color: HighlightColor;
      note?: string;
    },
    userId?: string
  ) => Promise<Annotation>;

  updateAnnotationColor: (id: string, color: HighlightColor, userId?: string) => Promise<boolean>;
  updateAnnotationNote: (id: string, note: string, userId?: string) => Promise<boolean>;
  updateAnnotationSelection: (
    id: string,
    selectedText: string,
    chapterPage?: number,
    userId?: string
  ) => Promise<boolean>;
  deleteAnnotation: (id: string, userId?: string) => Promise<boolean>;

  getAnnotationsForBook: (bookId: number) => Annotation[];
  getAnnotationsForPage: (bookId: number, chapterIndex: number, chapterPage: number) => Annotation[];

  syncWithCloud: (
    userId: string,
    options?: { minSyncIntervalMs?: number; skipFellowAnnotations?: boolean }
  ) => Promise<void>;
  updateBookMetadata: (bookId: number, title: string, author?: string) => void;
  clearAllAnnotations: () => void;
}

function generateId(): string {
  return generateValidAnnotationUuid();
}

export const useAnnotationStore = create<AnnotationState>()(
  persist(
    (set, get) => ({
      annotations: [],
      fellowAnnotations: [],
      isFellowMarginaliaTruncated: false,
      marginaliaSourceFilter: 'all',
      spoilerShieldEnabled: true,
      outbox: [],
      tombstones: [],
      lastAnnotationSyncAt: null,
      isSyncing: false,

      setMarginaliaSourceFilter: (filter) => {
        set({ marginaliaSourceFilter: filter });
      },

      setSpoilerShieldEnabled: (enabled) => {
        set({ spoilerShieldEnabled: enabled });
      },

      setFellowMarginaliaTruncated: (truncated) => {
        set({ isFellowMarginaliaTruncated: truncated });
      },

      getFellowAnnotationsForBook: (bookId) => {
        return get().fellowAnnotations.filter((a) => a.bookId === bookId);
      },

      enrichFellowAnnotations: (fellowScholarsMap) => {
        executeEnrichFellowAnnotations(set, fellowScholarsMap);
      },

      pruneFellowAnnotationsByFellow: (fellowUserId) => {
        executePruneFellowAnnotationsByFellow(set, fellowUserId);
      },

      pruneFellowAnnotationsForSymposium: (bookId, fellowUserId) => {
        executePruneFellowAnnotationsForSymposium(set, bookId, fellowUserId);
      },

      reconcileFellowAnnotationsWithSymposiums: (symposiums, currentUserId) => {
        executeReconcileFellowAnnotationsWithSymposiums(set, symposiums, currentUserId);
      },

      resolveStaleFellowProfiles: async () => {
        await executeResolveStaleFellowProfiles(get, set);
      },

      fetchAllFellowAnnotations: (currentUserId, fellowScholarsMap, options) =>
        executeFetchAllFellowAnnotations(
          currentUserId,
          fellowScholarsMap,
          options,
          get,
          set,
          getAnnotationLastSyncedAt
        ),

      fetchFellowAnnotationsForBook: (bookId, currentUserId, fellowScholarsMap, options) => {
        const effectiveOptions =
          options?.scope || !currentUserId
            ? options
            : (() => {
                const symposiums = useFellowshipStore.getState().symposiums;
                return symposiums.length > 0
                  ? {
                      ...options,
                      scope: buildFellowMarginaliaScope(symposiums, currentUserId, bookId),
                    }
                  : options;
              })();
        return executeFetchFellowAnnotationsForBook(
          bookId,
          currentUserId,
          fellowScholarsMap,
          effectiveOptions,
          get,
          set,
          getAnnotationLastSyncedAt
        );
      },

      queueOutboxAction: (action) => {
        appendAnnotationOutboxItem(set, action, true);
      },

      flushOutbox: (userId: string) =>
        executeFlushAnnotationOutbox(userId, get, set),

      addAnnotation: async (data, userId) => {
        const trimmedText = data.selectedText.trim().slice(0, MAX_ANNOTATION_TEXT_LENGTH);
        const trimmedNote = data.note ? data.note.trim().slice(0, MAX_ANNOTATION_NOTE_LENGTH) : undefined;
        // Check if an annotation for the same or overlapping passage already exists in this book and chapter
        const existing = get().annotations.find(
          (a) =>
            a.bookId === data.bookId &&
            a.chapterIndex === data.chapterIndex &&
            (a.selectedText.trim() === trimmedText ||
              a.selectedText.trim().includes(trimmedText) ||
              trimmedText.includes(a.selectedText.trim()))
        );
        if (existing) {
          if (data.color !== existing.color) {
            await get().updateAnnotationColor(existing.id, data.color, userId);
          }
          if (trimmedNote !== undefined && trimmedNote !== (existing.note || '')) {
            await get().updateAnnotationNote(existing.id, trimmedNote, userId);
          }
          if (trimmedText.length > existing.selectedText.length) {
            const now = new Date().toISOString();
            const expanded: Annotation = {
              ...existing,
              selectedText: trimmedText,
              updatedAt: now,
            };
            set((state) => ({
              annotations: state.annotations.map((a) =>
                a.id === existing.id ? expanded : a
              ),
            }));
            if (userId) {
              await syncAnnotationMutation(
                expanded,
                userId,
                (sb) =>
                  sb
                    .from('user_annotations')
                    .update({ selected_text: trimmedText, updated_at: now })
                    .eq('id', existing.id)
                    .eq('user_id', userId),
                withUserOutboxDirty(get, userId)
              );
            }
          }
          return get().annotations.find((a) => a.id === existing.id) || existing;
        }

        const now = new Date().toISOString();
        const newAnnotation: Annotation = {
          id: generateId(),
          userId,
          bookId: data.bookId,
          bookTitle: data.bookTitle?.trim() || undefined,
          bookAuthor: data.bookAuthor?.trim() || undefined,
          language: data.language?.trim() || undefined,
          chapterIndex: data.chapterIndex,
          chapterPage: data.chapterPage,
          selectedText: trimmedText,
          color: data.color,
          note: trimmedNote,
          createdAt: now,
          updatedAt: now,
        };

        // 1. Optimistic local update
        set((state) => ({
          annotations: [newAnnotation, ...state.annotations],
        }));

        // 2. Cloud synchronization if logged in
        if (userId) {
          await syncAnnotationMutation(
            newAnnotation,
            userId,
            (sb, dbPayload) => sb.from('user_annotations').insert(dbPayload),
            withUserOutboxDirty(get, userId)
          );
        }

        return newAnnotation;
      },

      updateAnnotationColor: async (id, color, userId) => {
        const now = new Date().toISOString();

        // 1. Optimistic local update
        set((state) => ({
          annotations: state.annotations.map((a) =>
            a.id === id ? { ...a, color, updatedAt: now } : a
          ),
        }));

        // 2. Cloud synchronization if logged in
        const target = userId ? get().annotations.find((a) => a.id === id) : undefined;
        if (userId && target) {
          await syncAnnotationMutation(
            target,
            userId,
            (sb) =>
              sb
                .from('user_annotations')
                .update({ color, updated_at: now })
                .eq('id', id)
                .eq('user_id', userId),
            withUserOutboxDirty(get, userId)
          );
        }

        return true;
      },

      updateAnnotationNote: async (id, note, userId) => {
        const now = new Date().toISOString();
        const trimmedNote = note.trim().slice(0, MAX_ANNOTATION_NOTE_LENGTH);

        // 1. Optimistic local update
        set((state) => ({
          annotations: state.annotations.map((a) =>
            a.id === id ? { ...a, note: trimmedNote || undefined, updatedAt: now } : a
          ),
        }));

        // 2. Cloud synchronization if logged in
        const target = userId ? get().annotations.find((a) => a.id === id) : undefined;
        if (userId && target) {
          await syncAnnotationMutation(
            target,
            userId,
            (sb) =>
              sb
                .from('user_annotations')
                .update({ note: trimmedNote || null, updated_at: now })
                .eq('id', id)
                .eq('user_id', userId),
            withUserOutboxDirty(get, userId)
          );
        }

        return true;
      },

      updateAnnotationSelection: async (id, selectedText, chapterPage, userId) => {
        const normalizedText = selectedText.trim();
        if (normalizedText.length < 2 || normalizedText.length > MAX_ANNOTATION_TEXT_LENGTH) {
          return false;
        }

        const existing = get().annotations.find((a) => a.id === id);
        if (!existing) {
          return false;
        }

        const nextChapterPage = chapterPage ?? existing.chapterPage;
        if (
          existing.selectedText === normalizedText &&
          existing.chapterPage === nextChapterPage
        ) {
          return true;
        }

        const now = new Date().toISOString();

        // 1. Optimistic local update
        set((state) => ({
          annotations: state.annotations.map((a) =>
            a.id === id
              ? {
                  ...a,
                  selectedText: normalizedText,
                  chapterPage: nextChapterPage,
                  updatedAt: now,
                }
              : a
          ),
        }));

        // 2. Cloud synchronization if logged in
        const target = userId ? get().annotations.find((a) => a.id === id) : undefined;
        if (userId && target) {
          await syncAnnotationMutation(
            target,
            userId,
            (sb) =>
              sb
                .from('user_annotations')
                .update({
                  selected_text: normalizedText,
                  chapter_page: nextChapterPage,
                  updated_at: now,
                })
                .eq('id', id)
                .eq('user_id', userId),
            withUserOutboxDirty(get, userId)
          );
        }

        return true;
      },

      deleteAnnotation: async (id, userId) => {
        // 1. Optimistic local update & tombstone record to prevent zombie resurrection
        set((state) => ({
          annotations: state.annotations.filter((a) => a.id !== id),
          tombstones: state.tombstones.includes(id) ? state.tombstones : [...state.tombstones, id],
        }));

        if (userId) {
          markAnnotationSyncDirtyIfInFlight(userId);
          // 2. Cloud synchronization if logged in
          await executeDeleteCloudAnnotation(id, userId, get);
        }

        return true;
      },

      getAnnotationsForBook: (bookId) => {
        return get().annotations.filter((a) => a.bookId === bookId);
      },

      getAnnotationsForPage: (bookId, chapterIndex, chapterPage) => {
        return get().annotations.filter(
          (a) =>
            a.bookId === bookId &&
            a.chapterIndex === chapterIndex &&
            a.chapterPage === chapterPage
        );
      },

      updateBookMetadata: (bookId, title, author) => {
        if (!bookId || bookId <= 0 || !title) return;
        const cleanedTitle = cleanBookTitle(title);
        if (!cleanedTitle || isPlaceholderTitle(cleanedTitle)) return;

        const formattedAuthor = author ? formatAuthorNames(author).replace(/^by\s+/i, '').trim() : '';
        const cleanedAuthor = formattedAuthor && !isPlaceholderAuthor(formattedAuthor) ? formattedAuthor : undefined;

        set((state) => {
          let modified = false;
          const enrichItem = <T extends Annotation>(ann: T): T => {
            if (ann.bookId !== bookId) return ann;

            const missingOrPlaceholderTitle = !ann.bookTitle || isPlaceholderTitle(cleanBookTitle(ann.bookTitle));
            const missingOrPlaceholderAuthor = !ann.bookAuthor || isPlaceholderAuthor(ann.bookAuthor);

            const shouldUpdateTitle = missingOrPlaceholderTitle;
            const shouldUpdateAuthor = missingOrPlaceholderAuthor && Boolean(cleanedAuthor);

            if (shouldUpdateTitle || shouldUpdateAuthor) {
              modified = true;
              return {
                ...ann,
                bookTitle: shouldUpdateTitle ? cleanedTitle : ann.bookTitle,
                bookAuthor: shouldUpdateAuthor && cleanedAuthor ? cleanedAuthor : ann.bookAuthor,
              };
            }
            return ann;
          };

          const nextAnnotations = state.annotations.map(enrichItem);
          const nextFellowAnnotations = state.fellowAnnotations.map(enrichItem);

          return modified
            ? { annotations: nextAnnotations, fellowAnnotations: nextFellowAnnotations }
            : state;
        });
      },

      syncWithCloud: (userId, options) =>
        executeAnnotationCloudSync(userId, get, set, options),

      clearAllAnnotations: () => {
        invalidateAnnotationSyncCooldown();
        set({
          annotations: [],
          fellowAnnotations: [],
          isFellowMarginaliaTruncated: false,
          marginaliaSourceFilter: 'all',
          spoilerShieldEnabled: true,
          outbox: [],
          tombstones: [],
          lastAnnotationSyncAt: null,
        });
      },
    }),
    {
      name: STORAGE_KEYS.ANNOTATIONS,
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        annotations: state.annotations,
        outbox: state.outbox,
        tombstones: state.tombstones.slice(-MAX_PERSISTED_ANNOTATION_TOMBSTONES),
        spoilerShieldEnabled: state.spoilerShieldEnabled,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.isSyncing = false;
        state.fellowAnnotations = [];
        state.isFellowMarginaliaTruncated = false;
        if (
          Array.isArray(state.tombstones) &&
          state.tombstones.length > MAX_PERSISTED_ANNOTATION_TOMBSTONES
        ) {
          state.tombstones = state.tombstones.slice(-MAX_PERSISTED_ANNOTATION_TOMBSTONES);
        }
      },
    }
  )
);

/**
 * SSR-safe selector hook for accessing annotations state with hydration guard.
 */
export function useHydratedAnnotations() {
  const hasMounted = useHasMounted();
  const annotations = useAnnotationStore((s) => s.annotations);
  const fellowAnnotations = useAnnotationStore((s) => s.fellowAnnotations);
  const isFellowMarginaliaTruncated = useAnnotationStore((s) => s.isFellowMarginaliaTruncated);
  const marginaliaSourceFilter = useAnnotationStore((s) => s.marginaliaSourceFilter);
  const spoilerShieldEnabled = useAnnotationStore((s) => s.spoilerShieldEnabled);
  const isSyncing = useAnnotationStore((s) => s.isSyncing);
  const setMarginaliaSourceFilter = useAnnotationStore((s) => s.setMarginaliaSourceFilter);
  const setSpoilerShieldEnabled = useAnnotationStore((s) => s.setSpoilerShieldEnabled);
  const fetchAllFellowAnnotations = useAnnotationStore((s) => s.fetchAllFellowAnnotations);
  const fetchFellowAnnotationsForBook = useAnnotationStore((s) => s.fetchFellowAnnotationsForBook);
  const enrichFellowAnnotations = useAnnotationStore((s) => s.enrichFellowAnnotations);
  const getFellowAnnotationsForBook = useAnnotationStore((s) => s.getFellowAnnotationsForBook);
  const addAnnotation = useAnnotationStore((s) => s.addAnnotation);
  const updateAnnotationColor = useAnnotationStore((s) => s.updateAnnotationColor);
  const updateAnnotationNote = useAnnotationStore((s) => s.updateAnnotationNote);
  const updateAnnotationSelection = useAnnotationStore((s) => s.updateAnnotationSelection);
  const deleteAnnotation = useAnnotationStore((s) => s.deleteAnnotation);
  const getAnnotationsForBook = useAnnotationStore((s) => s.getAnnotationsForBook);
  const getAnnotationsForPage = useAnnotationStore((s) => s.getAnnotationsForPage);
  const syncWithCloud = useAnnotationStore((s) => s.syncWithCloud);
  const updateBookMetadata = useAnnotationStore((s) => s.updateBookMetadata);
  const clearAllAnnotations = useAnnotationStore((s) => s.clearAllAnnotations);

  const hydratedState = hasMounted
    ? {
        annotations,
        fellowAnnotations,
        isFellowMarginaliaTruncated,
        marginaliaSourceFilter,
        spoilerShieldEnabled,
        isSyncing,
      }
    : {
        annotations: [] as Annotation[],
        fellowAnnotations: [] as FellowAnnotation[],
        isFellowMarginaliaTruncated: false,
        marginaliaSourceFilter: 'all' as MarginaliaSourceFilter,
        spoilerShieldEnabled: true,
        isSyncing: false,
      };

  return {
    hasMounted,
    ...hydratedState,
    setMarginaliaSourceFilter,
    setSpoilerShieldEnabled,
    fetchAllFellowAnnotations,
    fetchFellowAnnotationsForBook,
    enrichFellowAnnotations,
    getFellowAnnotationsForBook,
    addAnnotation,
    updateAnnotationColor,
    updateAnnotationNote,
    updateAnnotationSelection,
    deleteAnnotation,
    getAnnotationsForBook,
    getAnnotationsForPage,
    syncWithCloud,
    updateBookMetadata,
    clearAllAnnotations,
  };
}

/**
 * Lightweight primitive selector hook for the personal annotation count in navigation badges.
 */
export function useHydratedAnnotationCount(): { annotationCount: number; hasMounted: boolean } {
  const hasMounted = useHasMounted();
  const count = useAnnotationStore((s) => s.annotations.length);
  return {
    annotationCount: hasMounted ? count : 0,
    hasMounted,
  };
}
