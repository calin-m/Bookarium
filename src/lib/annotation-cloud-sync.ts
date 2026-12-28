/**
 * @module src/lib/annotation-cloud-sync
 * @scope Personal `user_annotations` cloud synchronization, outbox queueing/flushing, RFC 4122 UUID generation, and facade re-exports for `fellow-marginalia-sync`.
 * @invariant Enforce `MAX_ANNOTATION_TEXT_LENGTH` (`5000`) and `MAX_ANNOTATION_NOTE_LENGTH` (`2000`) bounds, generate valid v4 UUIDs even over non-HTTPS LAN contexts, select explicit slim `user_annotations` columns (no `select('*')`), project explicit allowlisted columns in `ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION`, pre-fetch `user_annotations` before `flushOutbox` when timestamped `UPSERT_ANNOTATION` actions exist so stale offline edits never clobber newer remote rows, paginate with duck-typed secondary `.order('id', { ascending: true })` tie-breaking, prune flushed deletion `tombstones` once cloud deletes confirm, advance `lastAnnotationSyncAt` only after guest `user_annotations` uploads succeed or fail cleanly over to `outbox`, coalesce syncs via `annotationSyncController`/`annotationOutboxController`, and gate trailing `fetchAllFellowAnnotations` calls inside `executeAnnotationCloudSync` behind `skipFellowAnnotations` / `hasSyncedFellowshipForUser` / `hasReadableSymposiums`.
 * @rationale Isolating personal annotation outbox/sync mechanics and fellow marginalia orchestration keeps `useAnnotationStore.ts` concise while preserving all existing public imports and spy boundaries.
 * @adr ADR-019, ADR-055, ADR-068, ADR-080, ADR-087
 */

import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/types/database.types';
import {
  useAuthStore,
  hasVerifiedCloudSyncSession,
} from '@/stores/useAuthStore';
import {
  createUserSyncController,
  fetchPaginatedUserRows,
  flushTypedOutbox,
} from '@/lib/sync-primitives';
import {
  useFellowshipStore,
  hasReadableSymposiums,
  hasSyncedFellowshipForUser,
} from '@/stores/useFellowshipStore';
import {
  buildFellowMarginaliaScope,
  clearFellowMarginaliaCooldowns,
  type FellowMarginaliaFetchOptions,
} from '@/lib/fellow-marginalia-sync';

export {
  buildFellowMarginaliaScope,
  buildFellowScholarsMap,
  executeEnrichFellowAnnotations,
  executeFetchAllFellowAnnotations,
  executeFetchFellowAnnotationsForBook,
  executePruneFellowAnnotationsByFellow,
  executePruneFellowAnnotationsForSymposium,
  executeReconcileFellowAnnotationsWithSymposiums,
  executeResolveStaleFellowProfiles,
  mapRowToFellowAnnotation,
  resolveFellowIdentityMap,
  setOrUpdateFellowMapEntry,
  type FellowMarginaliaFetchOptions,
} from '@/lib/fellow-marginalia-sync';

export type HighlightColor = 'yellow' | 'amber' | 'mint' | 'rose' | 'sky' | 'lavender' | 'indigo';
export type MarginaliaSourceFilter = 'all' | 'mine' | 'fellows';

export interface Annotation {
  id: string;
  userId?: string;
  bookId: number;
  bookTitle?: string;
  bookAuthor?: string;
  language?: string;
  chapterIndex: number;
  chapterPage: number;
  selectedText: string;
  color: HighlightColor;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FellowAnnotation extends Annotation {
  isFellow: true;
  fellowUsername: string;
  fellowDisplayName?: string;
  fellowIsPublic?: boolean;
}

export interface AnnotationOutboxAction {
  id: string;
  type: 'UPSERT_ANNOTATION' | 'DELETE_ANNOTATION';
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface AnnotationSyncSlice {
  annotations: Annotation[];
  fellowAnnotations: FellowAnnotation[];
  isFellowMarginaliaTruncated?: boolean;
  outbox: AnnotationOutboxAction[];
  tombstones: string[];
  lastAnnotationSyncAt: string | null;
  isSyncing: boolean;
  queueOutboxAction: (action: Omit<AnnotationOutboxAction, 'id' | 'timestamp'>) => void;
  flushOutbox: (userId: string) => Promise<void>;
  fetchAllFellowAnnotations: (
    currentUserId?: string,
    fellowScholarsMap?: Record<
      string,
      { username: string; display_name?: string | null; is_public?: boolean | null }
    >,
    options?: FellowMarginaliaFetchOptions
  ) => Promise<FellowAnnotation[]>;
}

export type AnnotationGetState = () => AnnotationSyncSlice;
export type AnnotationSetState = (
  partial:
    | Partial<AnnotationSyncSlice>
    | ((state: AnnotationSyncSlice) => Partial<AnnotationSyncSlice>)
) => void;

export const MAX_ANNOTATION_TEXT_LENGTH = 5000;
export const MAX_ANNOTATION_NOTE_LENGTH = 2000;

/**
 * Generates an RFC 4122 v4 compliant UUID (`xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`).
 * Prefers native `crypto.randomUUID()` in secure contexts, with an RFC-compliant
 * fallback using `crypto.getRandomValues()` or high-entropy Math PRNG for non-secure
 * contexts (e.g. tablet accessing local development server over HTTP LAN).
 */
export function generateValidAnnotationUuid(): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40; // Version 4
      bytes[8] = (bytes[8] & 0x3f) | 0x80; // Variant RFC 4122
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
    }
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export type AnnotationOutboxDispatcher = (
  supabase: ReturnType<typeof createClient>,
  userId: string,
  payload: Record<string, unknown>
) => PromiseLike<{ error: unknown }>;

export const ANNOTATION_OUTBOX_DISPATCHERS: Record<
  AnnotationOutboxAction['type'],
  AnnotationOutboxDispatcher
> = {
  DELETE_ANNOTATION: (sb, userId, p) =>
    sb.from('user_annotations').delete().eq('id', String(p.id)).eq('user_id', userId),
  UPSERT_ANNOTATION: (sb, userId, p) => {
    const raw = p as Partial<Database['public']['Tables']['user_annotations']['Insert']>;
    const row = {
      user_id: userId,
      ...(raw.id !== undefined ? { id: raw.id } : {}),
      ...(raw.book_id !== undefined ? { book_id: raw.book_id } : {}),
      ...(raw.chapter_index !== undefined ? { chapter_index: raw.chapter_index } : {}),
      ...(raw.chapter_page !== undefined ? { chapter_page: raw.chapter_page } : {}),
      ...(raw.selected_text !== undefined ? { selected_text: raw.selected_text } : {}),
      ...(raw.color !== undefined ? { color: raw.color } : {}),
      ...(raw.note !== undefined ? { note: raw.note } : {}),
      ...(raw.created_at !== undefined ? { created_at: raw.created_at } : {}),
      ...(raw.updated_at !== undefined ? { updated_at: raw.updated_at } : {}),
    } as Database['public']['Tables']['user_annotations']['Insert'];
    return sb.from('user_annotations').upsert(row, { onConflict: 'id' });
  },
};

export function toAnnotationDbRow(a: Annotation, userId: string) {
  return {
    id: a.id,
    user_id: userId,
    book_id: a.bookId,
    chapter_index: a.chapterIndex,
    chapter_page: a.chapterPage,
    selected_text: a.selectedText,
    color: a.color,
    note: a.note ?? null,
    created_at: a.createdAt,
    updated_at: a.updatedAt,
  };
}

export async function syncAnnotationMutation(
  target: Annotation,
  userId: string,
  mutateCloud: (
    supabase: ReturnType<typeof createClient>,
    dbPayload: ReturnType<typeof toAnnotationDbRow>
  ) => PromiseLike<{ error: unknown }>,
  queueOutboxAction: (action: Omit<AnnotationOutboxAction, 'id' | 'timestamp'>) => void
) {
  const dbPayload = toAnnotationDbRow(target, userId);
  try {
    const supabase = createClient();
    const { error } = await mutateCloud(supabase, dbPayload);
    if (error) throw error;
  } catch {
    queueOutboxAction({
      type: 'UPSERT_ANNOTATION',
      payload: dbPayload,
    });
  }
}

const annotationSyncController = createUserSyncController();
const annotationOutboxController = createUserSyncController();

export function getAnnotationLastSyncedAt(userId: string): number | undefined {
  return annotationSyncController.getLastSyncedAt(userId);
}

/**
 * Invalidates the passive mount/drawer sync cooldown for a scholar (or all scholars)
 * without clearing the persisted `lastAnnotationSyncAt` LWW deletion watermark.
 */
export function invalidateAnnotationSyncCooldown(userId?: string): void {
  annotationSyncController.invalidateCooldown(userId);
  clearFellowMarginaliaCooldowns(userId);
}

export function markAnnotationSyncDirtyIfInFlight(userId: string): void {
  if (annotationSyncController.isInFlight(userId)) {
    annotationSyncController.markDirty(userId);
  }
}

export function appendAnnotationOutboxItem(
  set: AnnotationSetState,
  action: Omit<AnnotationOutboxAction, 'id' | 'timestamp'>,
  markDirtyIfSyncing: boolean
): void {
  const item: AnnotationOutboxAction = {
    ...action,
    id: generateValidAnnotationUuid(),
    timestamp: new Date().toISOString(),
  };
  set((state) => ({ outbox: [...state.outbox, item] }));
  if (markDirtyIfSyncing) {
    const activeUserId = useAuthStore.getState().user?.id;
    if (activeUserId) {
      if (annotationSyncController.isInFlight(activeUserId)) {
        annotationSyncController.markDirty(activeUserId);
      }
      if (annotationOutboxController.isInFlight(activeUserId)) {
        annotationOutboxController.markDirty(activeUserId);
      }
    }
  }
}

export function withUserOutboxDirty(
  getState: () => Pick<AnnotationSyncSlice, 'queueOutboxAction'>,
  userId: string
): (action: Omit<AnnotationOutboxAction, 'id' | 'timestamp'>) => void {
  return (action) => {
    getState().queueOutboxAction(action);
    if (annotationSyncController.isInFlight(userId)) {
      annotationSyncController.markDirty(userId);
    }
    if (annotationOutboxController.isInFlight(userId)) {
      annotationOutboxController.markDirty(userId);
    }
  };
}

export function executeFlushAnnotationOutbox(
  userId: string,
  get: AnnotationGetState,
  set: AnnotationSetState
): Promise<void> {
  const supabase = createClient();
  return flushTypedOutbox({
    userId,
    controller: annotationOutboxController,
    getOutbox: () => get().outbox,
    setOutbox: (nextOutbox) => set({ outbox: nextOutbox }),
    verifySession: () => hasVerifiedCloudSyncSession(supabase, userId),
    dispatch: async (action) => {
      const dispatcher = ANNOTATION_OUTBOX_DISPATCHERS[action.type];
      if (!dispatcher) return;
      return dispatcher(supabase, userId, action.payload);
    },
  });
}

export async function executeDeleteCloudAnnotation(
  id: string,
  userId: string,
  get: AnnotationGetState
): Promise<void> {
  try {
    const supabase = createClient();
    const { error } = await supabase
      .from('user_annotations')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw error;
  } catch {
    withUserOutboxDirty(get, userId)({
      type: 'DELETE_ANNOTATION',
      payload: { id },
    });
  }
}

export function executeAnnotationCloudSync(
  userId: string,
  get: AnnotationGetState,
  set: AnnotationSetState,
  options?: { minSyncIntervalMs?: number; skipFellowAnnotations?: boolean }
): Promise<void> {
  const hasPendingWork = get().outbox.length > 0 || get().tombstones.length > 0;

  return annotationSyncController.run(
    userId,
    {
      minSyncIntervalMs: options?.minSyncIntervalMs,
      hasPendingWork,
    },
    async () => {
      set({ isSyncing: true });

      try {
        const supabase = createClient();
        if (!(await hasVerifiedCloudSyncSession(supabase, userId))) {
          return;
        }

        const selectUserAnnotations = () =>
          fetchPaginatedUserRows<Record<string, unknown>>(() => {
            const ordered = supabase
              .from('user_annotations')
              .select(
                'id, user_id, book_id, chapter_index, chapter_page, selected_text, color, note, created_at, updated_at'
              )
              .eq('user_id', userId)
              .order('created_at', { ascending: false });
            const orderFn = (ordered as { order?: unknown }).order;
            return typeof orderFn === 'function'
              ? (
                  ordered as {
                    order: (col: string, opts: { ascending: boolean }) => unknown;
                  }
                ).order('id', { ascending: true })
              : ordered;
          });

        const mapRemoteRow = (
          row: Record<string, unknown>,
          localMetaMap: Map<
            string,
            { bookTitle?: string; bookAuthor?: string; language?: string }
          >
        ): Annotation => {
          const id = String(row.id);
          const meta = localMetaMap.get(id);
          return {
            id,
            userId: String(row.user_id),
            bookId: Number(row.book_id),
            bookTitle: meta?.bookTitle,
            bookAuthor: meta?.bookAuthor,
            language: meta?.language,
            chapterIndex: Number(row.chapter_index),
            chapterPage: Number(row.chapter_page),
            selectedText: String(row.selected_text),
            color: row.color as HighlightColor,
            note: (row.note as string) || undefined,
            createdAt: String(row.created_at),
            updatedAt: String(row.updated_at),
          };
        };

        // Pre-fetch user_annotations ONLY when outbox contains timestamped UPSERT_ANNOTATION actions
        // so stale offline edits never clobber newer remote annotations during flushOutbox.
        const preOutbox = get().outbox;
        const hasTimestampedAnnotationUpsert = preOutbox.some(
          (a) =>
            a.type === 'UPSERT_ANNOTATION' &&
            typeof a.payload.updated_at === 'string' &&
            Number.isFinite(Date.parse(a.payload.updated_at))
        );
        let preFetchedAnnotationsRes: { data: Record<string, unknown>[] | null; error: unknown } | null = null;
        if (hasTimestampedAnnotationUpsert) {
          preFetchedAnnotationsRes = await selectUserAnnotations();
          if (!preFetchedAnnotationsRes.error && Array.isArray(preFetchedAnnotationsRes.data)) {
            const preLocalMetaMap = new Map<
              string,
              { bookTitle?: string; bookAuthor?: string; language?: string }
            >();
            for (const la of get().annotations) {
              preLocalMetaMap.set(la.id, {
                bookTitle: la.bookTitle,
                bookAuthor: la.bookAuthor,
                language: la.language,
              });
            }
            const remoteById = new Map<string, Record<string, unknown>>();
            for (const row of preFetchedAnnotationsRes.data) {
              remoteById.set(String(row.id), row);
            }
            const droppedIds = new Set<string>();
            const prunedOutbox = preOutbox.filter((action) => {
              if (action.type !== 'UPSERT_ANNOTATION') return true;
              const actionId = String(action.payload.id);
              const remoteRow = remoteById.get(actionId);
              if (!remoteRow) return true;
              const remoteMs = Date.parse(String(remoteRow.updated_at || remoteRow.created_at || ''));
              const localMs =
                typeof action.payload.updated_at === 'string'
                  ? Date.parse(action.payload.updated_at)
                  : NaN;
              if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && localMs < remoteMs) {
                droppedIds.add(actionId);
                return false;
              }
              return true;
            });
            if (droppedIds.size > 0) {
              const updatedLocal = get().annotations.map((la) => {
                if (!droppedIds.has(la.id)) return la;
                const remoteRow = remoteById.get(la.id);
                return remoteRow ? mapRemoteRow(remoteRow, preLocalMetaMap) : la;
              });
              set({ outbox: prunedOutbox, annotations: updatedLocal });
            }
          }
        }

        const hadAnnotationMutationsToFlush = get().outbox.length > 0;

        // Flush any pending offline mutations first
        await get().flushOutbox(userId);

        // Fetch cloud annotations (bounded pagination past PostgREST 1,000-row cap)
        const { data, error } =
          preFetchedAnnotationsRes && !preFetchedAnnotationsRes.error && !hadAnnotationMutationsToFlush
            ? preFetchedAnnotationsRes
            : await selectUserAnnotations();
        if (error) throw error;

        const pendingDeleteIds = new Set(
          get()
            .outbox.filter((action) => action.type === 'DELETE_ANNOTATION')
            .map((action) => String(action.payload.id))
        );
        const pendingUpsertIds = new Set(
          get()
            .outbox.filter((action) => action.type === 'UPSERT_ANNOTATION')
            .map((action) => String(action.payload.id))
        );
        const currentTombstones = get().tombstones;
        const activeTombstones = currentTombstones.filter((id) => pendingDeleteIds.has(id));
        const lastSyncTime = get().lastAnnotationSyncAt
          ? new Date(get().lastAnnotationSyncAt!).getTime()
          : 0;

        const localAnnotations = get().annotations.filter(
          (la) => !currentTombstones.includes(la.id)
        );
        const localMetaMap = new Map<
          string,
          { bookTitle?: string; bookAuthor?: string; language?: string }
        >();
        for (const la of localAnnotations) {
          localMetaMap.set(la.id, {
            bookTitle: la.bookTitle,
            bookAuthor: la.bookAuthor,
            language: la.language,
          });
        }

        const remoteAnnotations: Annotation[] = (data || [])
          .map((row: Record<string, unknown>) => mapRemoteRow(row, localMetaMap))
          .filter((r) => !currentTombstones.includes(r.id));

        // Merge: Preserve any local guest annotations or pending local edits that don't exist remotely and apply LWW when local is newer
        const merged = [...remoteAnnotations];
        const unSyncedGuestAnnotations: Annotation[] = [];

        for (const la of localAnnotations) {
          const remoteIdx = merged.findIndex((r) => r.id === la.id);
          if (remoteIdx === -1) {
            const localTime = new Date(la.updatedAt).getTime();
            const isGuestOrPendingOrNewer =
              !la.userId ||
              !lastSyncTime ||
              pendingUpsertIds.has(la.id) ||
              localTime > lastSyncTime;
            if (isGuestOrPendingOrNewer) {
              merged.push(la);
              unSyncedGuestAnnotations.push(la);
            }
          } else {
            const remoteItem = merged[remoteIdx];
            const localTime = new Date(la.updatedAt).getTime();
            const remoteTime = new Date(remoteItem.updatedAt).getTime();
            if (localTime > remoteTime) {
              merged[remoteIdx] = la;
              unSyncedGuestAnnotations.push(la);
            }
          }
        }

        set({
          annotations: merged,
          tombstones: activeTombstones,
        });

        // Bidirectional sync: upload guest annotations to Supabase (queueing on both { error } and throws)
        let shouldAdvanceSyncTimestamp = true;
        if (unSyncedGuestAnnotations.length > 0) {
          const inserts = unSyncedGuestAnnotations.map((a) => toAnnotationDbRow(a, userId));
          let uploadFailed = false;
          try {
            const { error: upsertError } = await supabase
              .from('user_annotations')
              .upsert(inserts, { onConflict: 'id' });
            if (upsertError) {
              uploadFailed = true;
            }
          } catch {
            uploadFailed = true;
          }

          if (uploadFailed) {
            if (typeof get().queueOutboxAction === 'function') {
              for (const insert of inserts) {
                appendAnnotationOutboxItem(
                  set,
                  {
                    type: 'UPSERT_ANNOTATION',
                    payload: insert as Record<string, unknown>,
                  },
                  false
                );
              }
            } else {
              shouldAdvanceSyncTimestamp = false;
            }
          }
        }

        if (shouldAdvanceSyncTimestamp) {
          set({ lastAnnotationSyncAt: new Date().toISOString() });
        }

        // Automatically fetch all Fellow annotations across active/completed symposiums unless
        // caller orchestrates fellow marginalia explicitly or synced fellowship confirmed none exist
        if (!options?.skipFellowAnnotations) {
          const fellowshipSynced = hasSyncedFellowshipForUser(userId);
          const symposiums = useFellowshipStore.getState().symposiums;
          const canReadFellowMarginalia =
            !fellowshipSynced || hasReadableSymposiums(symposiums, userId);
          if (canReadFellowMarginalia) {
            const scope =
              fellowshipSynced || symposiums.length > 0
                ? buildFellowMarginaliaScope(symposiums, userId)
                : undefined;
            await get().fetchAllFellowAnnotations(
              userId,
              undefined,
              scope ? { ...options, scope } : options
            );
          } else if (get().fellowAnnotations.length > 0) {
            set({ fellowAnnotations: [] });
          }
        }
        annotationSyncController.markSynced(userId);
      } catch {
        // Graceful non-blocking fallback for offline or unmigrated instances
      } finally {
        set({ isSyncing: false });
      }
    }
  );
}
