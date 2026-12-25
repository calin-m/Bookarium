/**
 * @module src/lib/fellow-marginalia-sync
 * @scope Symposium fellow identity resolution, batched scholar profile lookup hydration, passive cooldown caches, and fellow marginalia query/prune executors for `useAnnotationStore`.
 * @invariant Never overwrite verified companion handles with placeholder usernames (`isPlaceholderUsername`) in `setOrUpdateFellowMapEntry`, propagate `fellowIsPublic` cleanly from `get_fellow_profiles` / hydrated circle & symposium rows, verify active cloud sessions (`verifyActiveCloudSession`) ahead of remote reads so expired cookies never wipe cached marginalia, preserve `bookMetaMap` titles/authors across both `executeFetchAllFellowAnnotations` and `executeFetchFellowAnnotationsForBook`, select explicit slim `user_annotations` columns (no `select('*')`), scope queries to active/completed symposium `(book_id, user_id)` pairs via `.in()` when `options.scope` is supplied (short-circuiting to `[]` with zero queries when empty) with bounded `.range()` pagination (`PAGE_SIZE = 1000`, cap `5000`), pass `getLastUserSyncAt` from `annotationSyncController` to enforce zero-cycle `minSyncIntervalMs` (`PASSIVE_SYNC_COOLDOWN_MS`) gating alongside per-user and per-book cooldown maps (`lastAllFellowSyncByUser`, `lastFellowBookSyncByKey`), and coalesce full-feed and per-book fetches via `coalesceInFlight`.
 * @rationale Separating fellow marginalia feed/resolution logic from personal highlight mutations keeps `useAnnotationStore` and `annotation-cloud-sync` modular with zero static circularity between `@/lib/annotation-cloud-sync` and `@/lib/fellow-marginalia-sync`.
 * @adr ADR-019, ADR-055, ADR-068, ADR-080
 */

import { createClient } from '@/lib/supabase/client';
import { coalesceInFlight } from '@/lib/bounded-lru';
import type { SymposiumSessionRow } from '@/types/database.types';
import {
  shouldVerifyCloudSession,
  verifyActiveCloudSession,
} from '@/stores/useAuthStore';
import {
  useFellowshipStore,
  isPlaceholderUsername,
  fetchScholarProfilesMap,
} from '@/stores/useFellowshipStore';
import type {
  Annotation,
  FellowAnnotation,
  HighlightColor,
} from '@/lib/annotation-cloud-sync';

export interface FellowMarginaliaSlice {
  annotations: Annotation[];
  fellowAnnotations: FellowAnnotation[];
}

export type FellowMarginaliaGetState = () => FellowMarginaliaSlice;
export type FellowMarginaliaSetState = (
  partial:
    | Partial<FellowMarginaliaSlice>
    | ((state: FellowMarginaliaSlice) => Partial<FellowMarginaliaSlice>)
) => void;

const FELLOW_ANNOTATIONS_SELECT_COLUMNS =
  'id, user_id, book_id, chapter_index, chapter_page, selected_text, color, note, created_at, updated_at';

const inFlightAllFellowAnnotationSyncs = new Map<string, Promise<FellowAnnotation[]>>();
const inFlightBookFellowAnnotationSyncs = new Map<string, Promise<FellowAnnotation[]>>();
const lastAllFellowSyncByUser = new Map<string, number>();
const lastFellowBookSyncByKey = new Map<string, number>();

function buildAnnotationBookMetaMap(
  currentOwn: Annotation[],
  currentFellow: FellowAnnotation[]
): Map<number, { title?: string; author?: string }> {
  const bookMetaMap = new Map<number, { title?: string; author?: string }>();
  for (const a of currentOwn) {
    if (a.bookTitle || a.bookAuthor) {
      bookMetaMap.set(a.bookId, { title: a.bookTitle, author: a.bookAuthor });
    }
  }
  for (const fa of currentFellow) {
    if ((fa.bookTitle || fa.bookAuthor) && !bookMetaMap.has(fa.bookId)) {
      bookMetaMap.set(fa.bookId, { title: fa.bookTitle, author: fa.bookAuthor });
    }
  }
  return bookMetaMap;
}

/**
 * Clears fellow marginalia cooldown timestamps for a scholar (or all scholars).
 */
export function clearFellowMarginaliaCooldowns(userId?: string): void {
  if (userId) {
    lastAllFellowSyncByUser.delete(userId);
    const prefix = `${userId}:`;
    lastFellowBookSyncByKey.forEach((_ts, key) => {
      if (key.startsWith(prefix)) {
        lastFellowBookSyncByKey.delete(key);
      }
    });
  } else {
    lastAllFellowSyncByUser.clear();
    lastFellowBookSyncByKey.clear();
  }
}

export interface FellowScholarIdentityEntry {
  username: string;
  display_name?: string | null;
  is_public?: boolean | null;
}

export function setOrUpdateFellowMapEntry(
  map: Record<string, FellowScholarIdentityEntry>,
  userId: string,
  username: string,
  displayName?: string | null,
  isPublic?: boolean | null
) {
  const existing = map[userId];
  if (!existing) {
    map[userId] = {
      username,
      display_name: displayName || undefined,
      ...(typeof isPublic === 'boolean' ? { is_public: isPublic } : {}),
    };
    return;
  }

  const existingIsPlaceholder = isPlaceholderUsername(existing.username);
  const nextIsPlaceholder = isPlaceholderUsername(username);

  // If existing already has a real handle and incoming is a placeholder, retain existing real handle
  const resolvedUsername =
    !existingIsPlaceholder && nextIsPlaceholder ? existing.username : username;
  const displayNameIsPlaceholder =
    !displayName || isPlaceholderUsername(displayName);
  const existingDisplayNameIsPlaceholder =
    !existing.display_name || isPlaceholderUsername(existing.display_name);

  const resolvedDisplayName = !displayNameIsPlaceholder
    ? displayName
    : !existingDisplayNameIsPlaceholder
    ? existing.display_name
    : displayName || existing.display_name;

  const resolvedIsPublic =
    typeof isPublic === 'boolean' ? isPublic : existing.is_public;

  map[userId] = {
    username: resolvedUsername,
    display_name: resolvedDisplayName || undefined,
    ...(typeof resolvedIsPublic === 'boolean' ? { is_public: resolvedIsPublic } : {}),
  };
}

export function mapRowToFellowAnnotation(
  row: Record<string, unknown>,
  resolvedMap: Record<string, FellowScholarIdentityEntry>,
  cachedMeta?: { title?: string; author?: string }
): FellowAnnotation {
  const fellowUserId = String(row.user_id);
  const fellowInfo = resolvedMap[fellowUserId];
  return {
    id: String(row.id),
    userId: fellowUserId,
    bookId: Number(row.book_id),
    bookTitle: cachedMeta?.title,
    bookAuthor: cachedMeta?.author,
    chapterIndex: Number(row.chapter_index),
    chapterPage: Number(row.chapter_page),
    selectedText: String(row.selected_text),
    color: (row.color as HighlightColor) || 'amber',
    note: (row.note as string) || undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    isFellow: true,
    fellowUsername: fellowInfo?.username || 'fellow_scholar',
    fellowDisplayName: fellowInfo?.display_name || undefined,
    fellowIsPublic: Boolean(fellowInfo?.is_public),
  };
}

/**
 * Builds a lookup map of scholar identities (`user_id -> { username, display_name, is_public }`)
 * from `useFellowshipStore` (`symposiums` and `circles`) merged with any explicit caller map.
 */
export function buildFellowScholarsMap(
  explicitMap?: Record<string, FellowScholarIdentityEntry>
): Record<string, FellowScholarIdentityEntry> {
  const map: Record<string, FellowScholarIdentityEntry> = {};
  const fellowshipState = useFellowshipStore.getState();

  for (const circle of fellowshipState.circles) {
    if (circle.requester_id && circle.requester_username) {
      setOrUpdateFellowMapEntry(
        map,
        circle.requester_id,
        circle.requester_username,
        circle.requester_display_name,
        circle.requester_is_public
      );
    }
    if (circle.recipient_id && circle.recipient_username) {
      setOrUpdateFellowMapEntry(
        map,
        circle.recipient_id,
        circle.recipient_username,
        circle.recipient_display_name,
        circle.recipient_is_public
      );
    }
  }

  for (const sym of fellowshipState.symposiums) {
    if (sym.host_id && sym.host_username) {
      setOrUpdateFellowMapEntry(
        map,
        sym.host_id,
        sym.host_username,
        sym.host_display_name,
        sym.host_is_public
      );
    }
    if (sym.fellow_id && sym.fellow_username) {
      setOrUpdateFellowMapEntry(
        map,
        sym.fellow_id,
        sym.fellow_username,
        sym.fellow_display_name,
        sym.fellow_is_public
      );
    }
  }

  if (explicitMap) {
    for (const [uid, info] of Object.entries(explicitMap)) {
      if (info && info.username) {
        setOrUpdateFellowMapEntry(map, uid, info.username, info.display_name, info.is_public);
      }
    }
  }

  return map;
}

export async function resolveFellowIdentityMap(
  rows: Record<string, unknown>[],
  currentUserId: string,
  fellowScholarsMap: Record<string, FellowScholarIdentityEntry> | undefined,
  supabase: ReturnType<typeof createClient>
): Promise<Record<string, FellowScholarIdentityEntry>> {
  const resolvedMap = buildFellowScholarsMap(fellowScholarsMap);

  const missingIds = Array.from(
    new Set(
      rows
        .map((r) => String(r.user_id || ''))
        .filter(
          (uid) =>
            uid &&
            uid !== currentUserId &&
            (!resolvedMap[uid]?.username ||
              isPlaceholderUsername(resolvedMap[uid]?.username))
        )
    )
  );

  if (missingIds.length > 0) {
    const profileMap = await fetchScholarProfilesMap(supabase, missingIds);
    for (const [id, prof] of profileMap.entries()) {
      if (prof.username || prof.display_name || typeof prof.is_public === 'boolean') {
        const existing = resolvedMap[id];
        const nextIsPublic =
          typeof prof.is_public === 'boolean' ? prof.is_public : existing?.is_public;
        resolvedMap[id] = {
          username: prof.username || prof.display_name || existing?.username || 'fellow_scholar',
          display_name: prof.display_name || existing?.display_name || undefined,
          ...(typeof nextIsPublic === 'boolean' ? { is_public: nextIsPublic } : {}),
        };
      }
    }
  }

  return resolvedMap;
}

export function executeEnrichFellowAnnotations(
  set: FellowMarginaliaSetState,
  fellowScholarsMap?: Record<string, FellowScholarIdentityEntry>
): void {
  const resolvedMap = buildFellowScholarsMap(fellowScholarsMap);
  const fellowshipSymposiums = useFellowshipStore.getState().symposiums;

  set((state) => {
    let modified = false;
    const nextFellowAnnotations = state.fellowAnnotations.map((fa) => {
      const directInfo = fa.userId ? resolvedMap[fa.userId] : undefined;
      let resolvedUsername = directInfo?.username;
      let resolvedDisplayName = directInfo?.display_name || undefined;
      let resolvedIsPublic = directInfo?.is_public;

      if (!resolvedUsername && !fa.userId && fa.bookId) {
        const matchingSym = fellowshipSymposiums.find(
          (s) =>
            s.book_id === fa.bookId &&
            (s.status === 'active' || s.status === 'completed')
        );
        if (matchingSym) {
          resolvedUsername = matchingSym.fellow_username;
          resolvedDisplayName = matchingSym.fellow_display_name || undefined;
          resolvedIsPublic = matchingSym.fellow_is_public;
        }
      }

      const currentIsPlaceholder = isPlaceholderUsername(fa.fellowUsername);
      const resolvedIsPlaceholder = isPlaceholderUsername(resolvedUsername);
      const shouldUpdatePublicFlag =
        typeof resolvedIsPublic === 'boolean' &&
        Boolean(fa.fellowIsPublic) !== resolvedIsPublic;

      if (
        (resolvedUsername &&
          (currentIsPlaceholder ||
            (!resolvedIsPlaceholder && fa.fellowUsername !== resolvedUsername) ||
            (!fa.fellowDisplayName && resolvedDisplayName))) ||
        shouldUpdatePublicFlag
      ) {
        modified = true;
        return {
          ...fa,
          fellowUsername: resolvedUsername || fa.fellowUsername,
          fellowDisplayName: resolvedDisplayName || fa.fellowDisplayName,
          fellowIsPublic:
            typeof resolvedIsPublic === 'boolean' ? resolvedIsPublic : fa.fellowIsPublic,
        };
      }
      return fa;
    });

    return modified ? { fellowAnnotations: nextFellowAnnotations } : state;
  });
}

export function executePruneFellowAnnotationsByFellow(
  set: FellowMarginaliaSetState,
  fellowUserId: string
): void {
  if (!fellowUserId) return;
  set((state) => {
    const filtered = state.fellowAnnotations.filter((fa) => fa.userId !== fellowUserId);
    return filtered.length !== state.fellowAnnotations.length
      ? { fellowAnnotations: filtered }
      : state;
  });
}

export function executePruneFellowAnnotationsForSymposium(
  set: FellowMarginaliaSetState,
  bookId: number,
  fellowUserId?: string
): void {
  if (!bookId) return;
  set((state) => {
    const filtered = state.fellowAnnotations.filter((fa) => {
      if (fa.bookId !== bookId) return true;
      if (fellowUserId && fa.userId && fa.userId !== fellowUserId) return true;
      return false;
    });
    return filtered.length !== state.fellowAnnotations.length
      ? { fellowAnnotations: filtered }
      : state;
  });
}

export function executeReconcileFellowAnnotationsWithSymposiums(
  set: FellowMarginaliaSetState,
  symposiums: SymposiumSessionRow[],
  currentUserId: string
): void {
  if (!currentUserId || !Array.isArray(symposiums)) return;
  const activeBookFellowPairs = new Map<number, Set<string>>();
  for (const sym of symposiums) {
    if (sym.status !== 'active' && sym.status !== 'completed') continue;
    const partnerId =
      sym.host_id === currentUserId
        ? sym.fellow_id
        : sym.fellow_id === currentUserId
          ? sym.host_id
          : null;
    if (!partnerId) continue;
    if (!activeBookFellowPairs.has(sym.book_id)) {
      activeBookFellowPairs.set(sym.book_id, new Set());
    }
    activeBookFellowPairs.get(sym.book_id)!.add(partnerId);
  }

  set((state) => {
    const filtered = state.fellowAnnotations.filter((fa) => {
      const allowedPartners = activeBookFellowPairs.get(fa.bookId);
      if (!allowedPartners || allowedPartners.size === 0) return false;
      if (fa.userId) return allowedPartners.has(fa.userId);
      return true;
    });
    return filtered.length !== state.fellowAnnotations.length
      ? { fellowAnnotations: filtered }
      : state;
  });
}

export async function executeResolveStaleFellowProfiles(
  get: FellowMarginaliaGetState,
  set: FellowMarginaliaSetState
): Promise<void> {
  const { fellowAnnotations } = get();
  const placeholderAnnotations = fellowAnnotations.filter(
    (fa) => fa.userId && isPlaceholderUsername(fa.fellowUsername)
  );
  if (placeholderAnnotations.length === 0) return;

  const missingUids = Array.from(
    new Set(placeholderAnnotations.map((fa) => fa.userId as string))
  );
  const supabase = createClient();
  if (!supabase) return;

  const profileMap = await fetchScholarProfilesMap(supabase, missingUids);
  if (profileMap.size > 0) {
    set((state) => {
      let modified = false;
      const nextFellowAnnotations = state.fellowAnnotations.map((fa) => {
        if (fa.userId && profileMap.has(fa.userId)) {
          const p = profileMap.get(fa.userId)!;
          if (p.username && isPlaceholderUsername(fa.fellowUsername)) {
            modified = true;
            return {
              ...fa,
              fellowUsername: p.username,
              fellowDisplayName: p.display_name || fa.fellowDisplayName,
              fellowIsPublic:
                typeof p.is_public === 'boolean' ? p.is_public : fa.fellowIsPublic,
            };
          }
          if (typeof p.is_public === 'boolean' && Boolean(fa.fellowIsPublic) !== p.is_public) {
            modified = true;
            return {
              ...fa,
              fellowIsPublic: p.is_public,
            };
          }
        }
        return fa;
      });
      return modified ? { fellowAnnotations: nextFellowAnnotations } : state;
    });
  }
}

export interface FellowMarginaliaQueryScope {
  bookIds?: number[];
  partnerIds?: string[];
}

export interface FellowMarginaliaFetchOptions {
  minSyncIntervalMs?: number;
  scope?: FellowMarginaliaQueryScope;
}

const FELLOW_MARGINALIA_PAGE_SIZE = 1000;
const FELLOW_MARGINALIA_MAX_ROWS = 5000;

/**
 * Extracts deduplicated active/completed symposium `bookIds` and partner `userIds`
 * so fellow marginalia queries drive `idx_user_annotations_user_book` / `idx_user_annotations_book_user`
 * instead of scanning the full `public.user_annotations` table.
 */
export function buildFellowMarginaliaScope(
  symposiums: SymposiumSessionRow[],
  currentUserId: string,
  bookId?: number
): { bookIds: number[]; partnerIds: string[] } {
  const bookIdSet = new Set<number>();
  const partnerIdSet = new Set<string>();
  for (const symp of symposiums) {
    if (symp.status !== 'active' && symp.status !== 'completed') continue;
    if (bookId !== undefined && symp.book_id !== bookId) continue;
    if (symp.host_id !== currentUserId && symp.fellow_id !== currentUserId) continue;
    if (Number.isInteger(symp.book_id) && symp.book_id > 0) {
      bookIdSet.add(symp.book_id);
    }
    const partnerId = symp.host_id === currentUserId ? symp.fellow_id : symp.host_id;
    if (partnerId && partnerId !== currentUserId) {
      partnerIdSet.add(partnerId);
    }
  }
  return {
    bookIds: Array.from(bookIdSet),
    partnerIds: Array.from(partnerIdSet),
  };
}

async function fetchPaginatedFellowRows(
  buildBaseQuery: () => unknown
): Promise<{ data: Record<string, unknown>[]; error: unknown }> {
  const aggregated: Record<string, unknown>[] = [];
  for (let offset = 0; offset < FELLOW_MARGINALIA_MAX_ROWS; offset += FELLOW_MARGINALIA_PAGE_SIZE) {
    const query = buildBaseQuery() as {
      range?: (from: number, to: number) => PromiseLike<{ data?: unknown; error?: unknown }>;
    };
    const isPaginated = typeof query?.range === 'function';
    const res = isPaginated
      ? await query.range!(offset, offset + FELLOW_MARGINALIA_PAGE_SIZE - 1)
      : await (query as unknown as PromiseLike<{ data?: unknown; error?: unknown }>);
    if (res?.error) {
      return { data: aggregated, error: res.error };
    }
    const page = Array.isArray(res?.data) ? (res.data as Record<string, unknown>[]) : [];
    aggregated.push(...page);
    if (!isPaginated || page.length < FELLOW_MARGINALIA_PAGE_SIZE) {
      break;
    }
  }
  return { data: aggregated, error: null };
}

export function executeFetchAllFellowAnnotations(
  currentUserId: string | undefined,
  fellowScholarsMap: Record<string, FellowScholarIdentityEntry> | undefined,
  options: FellowMarginaliaFetchOptions | undefined,
  get: FellowMarginaliaGetState,
  set: FellowMarginaliaSetState,
  getLastUserSyncAt: (userId: string) => number | undefined
): Promise<FellowAnnotation[]> {
  if (!currentUserId) return Promise.resolve([]);
  const scopeBookIds = options?.scope?.bookIds;
  const scopePartnerIds = options?.scope?.partnerIds;
  if (
    (Array.isArray(scopeBookIds) && scopeBookIds.length === 0) ||
    (Array.isArray(scopePartnerIds) && scopePartnerIds.length === 0)
  ) {
    if (get().fellowAnnotations.length > 0) {
      set({ fellowAnnotations: [] });
    }
    lastAllFellowSyncByUser.set(currentUserId, Date.now());
    return Promise.resolve([]);
  }
  const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;
  if (minSyncIntervalMs > 0 && !inFlightAllFellowAnnotationSyncs.has(currentUserId)) {
    const now = Date.now();
    const lastUserSyncAt = getLastUserSyncAt(currentUserId);
    const lastAllFellowAt = lastAllFellowSyncByUser.get(currentUserId);
    if (
      (lastUserSyncAt !== undefined && now - lastUserSyncAt < minSyncIntervalMs) ||
      (lastAllFellowAt !== undefined && now - lastAllFellowAt < minSyncIntervalMs)
    ) {
      return Promise.resolve(get().fellowAnnotations);
    }
  }

  return coalesceInFlight(
    inFlightAllFellowAnnotationSyncs,
    currentUserId,
    async (): Promise<FellowAnnotation[]> => {
      try {
        const supabase = createClient();
        if (
          shouldVerifyCloudSession(supabase) &&
          !(await verifyActiveCloudSession(supabase, currentUserId))
        ) {
          return get().fellowAnnotations;
        }
        const { data: rows, error } = await fetchPaginatedFellowRows(() => {
          let query = supabase
            .from('user_annotations')
            .select(FELLOW_ANNOTATIONS_SELECT_COLUMNS)
            .neq('user_id', currentUserId);
          if (
            Array.isArray(scopeBookIds) &&
            scopeBookIds.length > 0 &&
            typeof (query as { in?: unknown }).in === 'function'
          ) {
            query = query.in('book_id', scopeBookIds);
          }
          if (
            Array.isArray(scopePartnerIds) &&
            scopePartnerIds.length > 0 &&
            typeof (query as { in?: unknown }).in === 'function'
          ) {
            query = query.in('user_id', scopePartnerIds);
          }
          return query.order('created_at', { ascending: false });
        });

        if (error) throw error;

        const resolvedMap = await resolveFellowIdentityMap(
          rows,
          currentUserId,
          fellowScholarsMap,
          supabase
        );

        const bookMetaMap = buildAnnotationBookMetaMap(
          get().annotations,
          get().fellowAnnotations
        );

        const mapped: FellowAnnotation[] = rows.map((row: Record<string, unknown>) =>
          mapRowToFellowAnnotation(row, resolvedMap, bookMetaMap.get(Number(row.book_id)))
        );

        lastAllFellowSyncByUser.set(currentUserId, Date.now());
        set({ fellowAnnotations: mapped });
        return mapped;
      } catch {
        return get().fellowAnnotations;
      }
    }
  );
}

export async function executeFetchFellowAnnotationsForBook(
  bookId: number,
  currentUserId: string | undefined,
  fellowScholarsMap: Record<string, FellowScholarIdentityEntry> | undefined,
  options: FellowMarginaliaFetchOptions | undefined,
  get: FellowMarginaliaGetState,
  set: FellowMarginaliaSetState,
  getLastUserSyncAt: (userId: string) => number | undefined
): Promise<FellowAnnotation[]> {
  if (!currentUserId || !bookId) return [];
  const scopePartnerIds = options?.scope?.partnerIds;
  if (Array.isArray(scopePartnerIds) && scopePartnerIds.length === 0) {
    return [];
  }
  const minSyncIntervalMs = options?.minSyncIntervalMs ?? 0;
  const fellowKey = `${currentUserId}:${bookId}`;
  if (minSyncIntervalMs > 0) {
    const now = Date.now();
    const lastUserSyncAt = getLastUserSyncAt(currentUserId);
    const lastBookSyncAt = lastFellowBookSyncByKey.get(fellowKey);
    if (
      (lastUserSyncAt !== undefined && now - lastUserSyncAt < minSyncIntervalMs) ||
      (lastBookSyncAt !== undefined && now - lastBookSyncAt < minSyncIntervalMs)
    ) {
      return get().fellowAnnotations.filter((fa) => fa.bookId === bookId);
    }
  }
  return coalesceInFlight(
    inFlightBookFellowAnnotationSyncs,
    fellowKey,
    async (): Promise<FellowAnnotation[]> => {
      try {
        const supabase = createClient();
        if (
          shouldVerifyCloudSession(supabase) &&
          !(await verifyActiveCloudSession(supabase, currentUserId))
        ) {
          return get().fellowAnnotations.filter((fa) => fa.bookId === bookId);
        }
        const { data: rows, error } = await fetchPaginatedFellowRows(() => {
          let query = supabase
            .from('user_annotations')
            .select(FELLOW_ANNOTATIONS_SELECT_COLUMNS)
            .eq('book_id', bookId)
            .neq('user_id', currentUserId);
          if (
            Array.isArray(scopePartnerIds) &&
            scopePartnerIds.length > 0 &&
            typeof (query as { in?: unknown }).in === 'function'
          ) {
            query = query.in('user_id', scopePartnerIds);
          }
          return query.order('created_at', { ascending: false });
        });

        if (error) throw error;

        const resolvedMap = await resolveFellowIdentityMap(
          rows,
          currentUserId,
          fellowScholarsMap,
          supabase
        );

        const bookMetaMap = buildAnnotationBookMetaMap(
          get().annotations,
          get().fellowAnnotations
        );

        const mapped: FellowAnnotation[] = rows.map((row: Record<string, unknown>) =>
          mapRowToFellowAnnotation(row, resolvedMap, bookMetaMap.get(Number(row.book_id)))
        );

        set((state) => ({
          fellowAnnotations: [
            ...state.fellowAnnotations.filter((fa) => fa.bookId !== bookId),
            ...mapped,
          ],
        }));
        lastFellowBookSyncByKey.set(fellowKey, Date.now());

        return mapped;
      } catch {
        return get().fellowAnnotations.filter((fa) => fa.bookId === bookId);
      }
    }
  );
}
