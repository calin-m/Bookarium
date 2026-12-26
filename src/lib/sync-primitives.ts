/**
 * @module src/lib/sync-primitives
 * @scope Shared per-user cloud-sync coalescing (`coalesceInFlightByUser`), passive cooldown + dirty-rerun controller (`createUserSyncController`), bounded PostgREST pagination helper (`fetchPaginatedUserRows`), and cross-account-safe outbox flush engine (`flushTypedOutbox`).
 * @invariant Preserve identical Promise identity (`p1 === p2`) across overlapping per-user calls via `coalesceInFlightByUser`, export shared cycle-free `PASSIVE_VIEW_SYNC_COOLDOWN_MS` (`120_000ms`), bound trailing reruns via `MAX_DIRTY_RERUNS` when mutations arrive mid-flight (`dirtyUsers`) while notifying `onDirtyCapped` / invalidating passive cooldown whenever the cap interrupts pending work, bypass passive `minSyncIntervalMs` whenever pending local work exists, evict permanently failing SQLSTATE `22*`/`23*` poison-pill entries cleanly alongside cross-account outbox entries (`payload.user_id !== userId`) inside `flushTypedOutbox`, and retain transient/network failures for retry.
 * @rationale Consolidating the 7 identical store sync cooldown/in-flight controllers and 2 outbox flushers eliminates duplicated state machines, closes cross-account/concurrency gaps in `useAnnotationStore.flushOutbox`, and decouples sibling stores from importing `useAuthStore.ts` purely for coalescing primitives.
 * @adr ADR-005, ADR-069, ADR-080, ADR-086
 */

const MAX_DIRTY_RERUNS = 5;
export const PASSIVE_VIEW_SYNC_COOLDOWN_MS = 120_000;
const PERMANENT_POSTGRES_SQLSTATE_REGEX = /^(22|23)[0-9A-Z]{3}$/;

function isPermanentPostgrestError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' && PERMANENT_POSTGRES_SQLSTATE_REGEX.test(code.trim());
}

/**
 * Coalesces concurrent async operations keyed by `userId` into a single active promise.
 * When `dirtyRerunUsers` contains `userId` (set when a local mutation arrives mid-flight),
 * executes up to `MAX_DIRTY_RERUNS` total passes (1 initial + up to `MAX_DIRTY_RERUNS - 1` trailing reruns).
 */
export function coalesceInFlightByUser(
  inFlightMap: Map<string, Promise<void>>,
  userId: string,
  task: () => Promise<void>,
  dirtyRerunUsers?: Set<string>,
  onDirtyCapped?: (userId: string) => void
): Promise<void> {
  const existing = inFlightMap.get(userId);
  if (existing) {
    return existing;
  }

  let exitedDirtyAtCap = false;
  const run = (async () => {
    let passes = 0;
    do {
      dirtyRerunUsers?.delete(userId);
      await task();
      passes += 1;
    } while (dirtyRerunUsers?.has(userId) && passes < MAX_DIRTY_RERUNS);
    exitedDirtyAtCap = passes >= MAX_DIRTY_RERUNS && Boolean(dirtyRerunUsers?.has(userId));
  })().finally(() => {
    if (inFlightMap.get(userId) === run) {
      inFlightMap.delete(userId);
    }
    dirtyRerunUsers?.delete(userId);
    if (exitedDirtyAtCap) {
      onDirtyCapped?.(userId);
    }
  });

  inFlightMap.set(userId, run);
  return run;
}

export interface UserSyncRunOptions {
  /** Minimum ms elapsed since last completed sync before a passive sync runs again (default: 0). */
  minSyncIntervalMs?: number;
  /** When true, bypasses passive cooldown and (if `markDirtyOnPendingJoin` is true) queues a trailing pass when joining an active flight. */
  hasPendingWork?: boolean;
  /** When true, short-circuits while `navigator.onLine === false` (default: false). */
  checkOnline?: boolean;
  /** When true and `hasPendingWork` is true while already in flight, marks the user dirty for one trailing rerun (default: true). */
  markDirtyOnPendingJoin?: boolean;
}

export interface UserSyncController {
  isInFlight: (userId: string) => boolean;
  hasSynced: (userId: string) => boolean;
  getLastSyncedAt: (userId: string) => number | undefined;
  markSynced: (userId: string, now?: number) => void;
  invalidateCooldown: (userId?: string) => void;
  markDirty: (userId: string) => void;
  markDirtyIfInFlight: (userId?: string) => void;
  canSkipPassiveSync: (
    userId: string,
    minSyncIntervalMs: number,
    hasPendingWork?: boolean,
    now?: number
  ) => boolean;
  run: (
    userId: string,
    options: UserSyncRunOptions,
    task: () => Promise<void>
  ) => Promise<void>;
  reset: () => void;
}

/**
 * Creates a per-user cloud-sync controller encapsulating in-flight coalescing,
 * passive mount/focus cooldown tracking, and mid-flight dirty-rerun scheduling.
 */
export function createUserSyncController(): UserSyncController {
  const inFlight = new Map<string, Promise<void>>();
  const dirtyUsers = new Set<string>();
  const lastSyncByUser = new Map<string, number>();

  const isInFlight = (userId: string): boolean => inFlight.has(userId);

  const hasSynced = (userId: string): boolean => Boolean(userId) && lastSyncByUser.has(userId);

  const getLastSyncedAt = (userId: string): number | undefined => lastSyncByUser.get(userId);

  const markSynced = (userId: string, now = Date.now()): void => {
    if (!userId) return;
    lastSyncByUser.set(userId, now);
  };

  const invalidateCooldown = (userId?: string): void => {
    if (userId) {
      lastSyncByUser.delete(userId);
    } else {
      lastSyncByUser.clear();
    }
  };

  const markDirty = (userId: string): void => {
    if (!userId) return;
    dirtyUsers.add(userId);
  };

  const markDirtyIfInFlight = (userId?: string): void => {
    if (userId) {
      lastSyncByUser.delete(userId);
      if (inFlight.has(userId)) {
        dirtyUsers.add(userId);
      }
      return;
    }
    lastSyncByUser.clear();
    inFlight.forEach((_promise, activeUserId) => {
      dirtyUsers.add(activeUserId);
    });
  };

  const canSkipPassiveSync = (
    userId: string,
    minSyncIntervalMs: number,
    hasPendingWork = false,
    now = Date.now()
  ): boolean => {
    if (minSyncIntervalMs <= 0 || hasPendingWork) return false;
    if (inFlight.has(userId) || dirtyUsers.has(userId)) return false;
    const lastSyncAt = lastSyncByUser.get(userId);
    return lastSyncAt !== undefined && now - lastSyncAt < minSyncIntervalMs;
  };

  const run = (
    userId: string,
    options: UserSyncRunOptions,
    task: () => Promise<void>
  ): Promise<void> => {
    if (!userId) return Promise.resolve();
    if (options.checkOnline && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return Promise.resolve();
    }

    const minSyncIntervalMs = options.minSyncIntervalMs ?? 0;
    const hasPendingWork = Boolean(options.hasPendingWork);
    if (canSkipPassiveSync(userId, minSyncIntervalMs, hasPendingWork)) {
      return Promise.resolve();
    }

    if (
      options.markDirtyOnPendingJoin !== false &&
      hasPendingWork &&
      inFlight.has(userId)
    ) {
      dirtyUsers.add(userId);
    }

    return coalesceInFlightByUser(inFlight, userId, task, dirtyUsers, (cappedUserId) => {
      lastSyncByUser.delete(cappedUserId);
    });
  };

  const reset = (): void => {
    lastSyncByUser.clear();
    dirtyUsers.clear();
  };

  return {
    isInFlight,
    hasSynced,
    getLastSyncedAt,
    markSynced,
    invalidateCooldown,
    markDirty,
    markDirtyIfInFlight,
    canSkipPassiveSync,
    run,
    reset,
  };
}

export interface PaginatedUserRowsOptions {
  pageSize?: number;
  maxRows?: number;
}

export interface PaginatedUserRowsResult<TRow> {
  data: TRow[];
  error: unknown;
  nonArrayFirstPage: boolean;
  rawNonArrayData?: unknown;
  unmocked?: boolean;
}

/**
 * Bounded PostgREST pagination loop (default `1,000`-row pages, `5,000`-row ceiling)
 * with mock-safe `.range()` duck-typing and explicit error/non-array/unmocked reporting.
 */
export async function fetchPaginatedUserRows<TRow = Record<string, unknown>>(
  buildQuery: () => unknown,
  options: PaginatedUserRowsOptions = {}
): Promise<PaginatedUserRowsResult<TRow>> {
  const pageSize = options.pageSize ?? 1000;
  const maxRows = options.maxRows ?? 5000;
  const aggregated: TRow[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const query = buildQuery();
    if (!query) {
      return {
        data: aggregated,
        error: null,
        nonArrayFirstPage: false,
        unmocked: true,
      };
    }

    const rangeFn = (query as { range?: unknown }).range;
    const isPaginated = typeof rangeFn === 'function';
    const res = (
      isPaginated
        ? await (
            query as {
              range: (from: number, to: number) => PromiseLike<{ data?: unknown; error?: unknown }>;
            }
          ).range(offset, offset + pageSize - 1)
        : await (query as PromiseLike<{ data?: unknown; error?: unknown }>)
    ) as { data?: unknown; error?: unknown } | null | undefined;

    if (res?.error) {
      return {
        data: aggregated,
        error: res.error,
        nonArrayFirstPage: false,
      };
    }

    if (!Array.isArray(res?.data)) {
      return {
        data: aggregated,
        error: null,
        nonArrayFirstPage: offset === 0,
        rawNonArrayData: res?.data,
      };
    }

    aggregated.push(...(res.data as TRow[]));
    if (!isPaginated || res.data.length < pageSize) {
      break;
    }
  }

  return {
    data: aggregated,
    error: null,
    nonArrayFirstPage: false,
  };
}

export interface TypedOutboxAction {
  id: string;
  type: string;
  payload: unknown;
}

export interface FlushTypedOutboxOptions<TAction extends TypedOutboxAction> {
  userId: string;
  controller: Pick<UserSyncController, 'isInFlight' | 'run'>;
  getOutbox: () => TAction[];
  setOutbox: (nextOutbox: TAction[]) => void;
  verifySession: () => Promise<boolean>;
  dispatch: (action: TAction) => Promise<{ error?: unknown } | void>;
  shouldDropCrossAccount?: (action: TAction, userId: string) => boolean;
}

function defaultShouldDropCrossAccount(action: TypedOutboxAction, userId: string): boolean {
  const payload = action.payload;
  if (!payload || typeof payload !== 'object') return false;
  if (!('user_id' in payload)) return false;
  const payloadUserId = (payload as { user_id?: unknown }).user_id;
  return Boolean(payloadUserId) && String(payloadUserId) !== userId;
}

/**
 * Flushes pending offline outbox actions for `userId` inside a coalesced per-user flight,
 * verifying the active session first, dropping cross-account items safely, and retaining
 * failed mutations for subsequent retries.
 */
export function flushTypedOutbox<TAction extends TypedOutboxAction>({
  userId,
  controller,
  getOutbox,
  setOutbox,
  verifySession,
  dispatch,
  shouldDropCrossAccount = defaultShouldDropCrossAccount,
}: FlushTypedOutboxOptions<TAction>): Promise<void> {
  if (!userId) return Promise.resolve();
  if (getOutbox().length === 0 && !controller.isInFlight(userId)) {
    return Promise.resolve();
  }

  return controller.run(userId, {}, async () => {
    const snapshot = [...getOutbox()];
    if (snapshot.length === 0) return;

    if (!(await verifySession())) {
      return;
    }

    const completedActionIds = new Set<string>();

    for (const action of snapshot) {
      try {
        if (shouldDropCrossAccount(action, userId)) {
          completedActionIds.add(action.id);
          continue;
        }
        const result = await dispatch(action);
        if (result && result.error) {
          throw result.error;
        }
        completedActionIds.add(action.id);
      } catch (err) {
        if (isPermanentPostgrestError(err)) {
          // Evict permanent SQLSTATE 22*/23* poison-pill mutations so they never block cooldowns indefinitely
          completedActionIds.add(action.id);
        }
        continue;
      }
    }

    if (completedActionIds.size > 0) {
      setOutbox(getOutbox().filter((action) => !completedActionIds.has(action.id)));
    }
  });
}
