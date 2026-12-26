import { describe, it, expect, vi } from 'vitest';
import {
  coalesceInFlightByUser,
  createUserSyncController,
  fetchPaginatedUserRows,
  flushTypedOutbox,
  type TypedOutboxAction,
} from './sync-primitives';

describe('sync-primitives', () => {
  it('coalesces overlapping calls per userId with identical promise identity and runs one trailing pass when marked dirty', async () => {
    const inFlight = new Map<string, Promise<void>>();
    const dirty = new Set<string>();
    let releaseFirst!: () => void;
    let calls = 0;

    const task = vi.fn(async () => {
      calls++;
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
    });

    const p1 = coalesceInFlightByUser(inFlight, 'user-1', task, dirty);
    const p2 = coalesceInFlightByUser(inFlight, 'user-1', task, dirty);
    expect(p1).toBe(p2);

    dirty.add('user-1');
    releaseFirst();
    await p1;

    expect(task).toHaveBeenCalledTimes(2);
    expect(inFlight.size).toBe(0);
    expect(dirty.size).toBe(0);
  });

  it('enforces passive cooldowns, bypasses cooldown when pending work exists, and schedules dirty rerun on mid-flight mutations', async () => {
    const controller = createUserSyncController();
    const task = vi.fn(async () => {
      controller.markSynced('u1');
    });

    await controller.run('u1', { minSyncIntervalMs: 15_000 }, task);
    expect(task).toHaveBeenCalledTimes(1);
    expect(controller.hasSynced('u1')).toBe(true);

    // Passive sync within cooldown window is skipped
    await controller.run('u1', { minSyncIntervalMs: 15_000 }, task);
    expect(task).toHaveBeenCalledTimes(1);

    // Pending work bypasses passive cooldown
    await controller.run('u1', { minSyncIntervalMs: 15_000, hasPendingWork: true }, task);
    expect(task).toHaveBeenCalledTimes(2);

    // Invalidating cooldown allows passive sync immediately
    controller.invalidateCooldown('u1');
    expect(controller.hasSynced('u1')).toBe(false);
    await controller.run('u1', { minSyncIntervalMs: 15_000 }, task);
    expect(task).toHaveBeenCalledTimes(3);

    // Mid-flight mutation triggers one trailing pass
    let release!: () => void;
    let passCount = 0;
    const inflightTask = vi.fn(async () => {
      passCount++;
      if (passCount === 1) {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
    });

    const runPromise = controller.run('u1', {}, inflightTask);
    expect(controller.isInFlight('u1')).toBe(true);
    controller.markDirtyIfInFlight('u1');
    release();
    await runPromise;
    expect(inflightTask).toHaveBeenCalledTimes(2);

    controller.reset();
    expect(controller.hasSynced('u1')).toBe(false);
  });

  it('flushes typed outbox with in-flight deduplication, drops cross-account items, and retains failed mutations', async () => {
    const controller = createUserSyncController();
    let outbox: TypedOutboxAction[] = [
      { id: '1', type: 'UPSERT', payload: { user_id: 'user-a', value: 1 } },
      { id: '2', type: 'UPSERT', payload: { user_id: 'user-b', value: 2 } }, // cross-account -> drop without dispatch
      { id: '3', type: 'UPSERT', payload: { user_id: 'user-a', value: 3 } }, // fails -> retain
    ];

    const verifySession = vi.fn(async () => true);
    const dispatch = vi.fn(async (action: TypedOutboxAction) => {
      if (action.id === '3') {
        return { error: new Error('temporary network error') };
      }
      return { error: null };
    });

    const p1 = flushTypedOutbox({
      userId: 'user-a',
      controller,
      getOutbox: () => outbox,
      setOutbox: (next) => {
        outbox = next;
      },
      verifySession,
      dispatch,
    });
    const p2 = flushTypedOutbox({
      userId: 'user-a',
      controller,
      getOutbox: () => outbox,
      setOutbox: (next) => {
        outbox = next;
      },
      verifySession,
      dispatch,
    });

    expect(p1).toBe(p2);
    await p1;

    expect(verifySession).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledTimes(2); // skipped cross-account id '2'
    expect(outbox.map((item) => item.id)).toEqual(['3']);
  });

  it('aborts outbox flush cleanly when session verification fails', async () => {
    const controller = createUserSyncController();
    let outbox: TypedOutboxAction[] = [
      { id: '1', type: 'UPSERT', payload: { user_id: 'user-a' } },
    ];
    const dispatch = vi.fn(async () => ({ error: null }));

    await flushTypedOutbox({
      userId: 'user-a',
      controller,
      getOutbox: () => outbox,
      setOutbox: (next) => {
        outbox = next;
      },
      verifySession: async () => false,
      dispatch,
    });

    expect(dispatch).not.toHaveBeenCalled();
    expect(outbox).toHaveLength(1);
  });

  it('bounds continuous dirty reruns with MAX_DIRTY_RERUNS in coalesceInFlightByUser', async () => {
    const inFlight = new Map<string, Promise<void>>();
    const dirty = new Set<string>();
    const task = vi.fn(async () => {
      dirty.add('user-loop');
    });

    await coalesceInFlightByUser(inFlight, 'user-loop', task, dirty);
    expect(task).toHaveBeenCalledTimes(5);
    expect(inFlight.size).toBe(0);
    expect(dirty.size).toBe(0);
  });

  it('evicts permanent SQLSTATE 22*/23* poison-pill outbox entries while retaining transient failures', async () => {
    const controller = createUserSyncController();
    let outbox: TypedOutboxAction[] = [
      { id: 'fk-poison', type: 'UPSERT', payload: { user_id: 'user-a' } },
      { id: 'syntax-poison', type: 'UPSERT', payload: { user_id: 'user-a' } },
      { id: 'transient-rls', type: 'UPSERT', payload: { user_id: 'user-a' } },
    ];
    const dispatch = vi.fn(async (action: TypedOutboxAction) => {
      if (action.id === 'fk-poison') {
        return { error: { code: '23503', message: 'violates foreign key constraint' } };
      }
      if (action.id === 'syntax-poison') {
        return { error: { code: '22P02', message: 'invalid input syntax' } };
      }
      return { error: { code: '42501', message: 'temporary policy check failure' } };
    });

    await flushTypedOutbox({
      userId: 'user-a',
      controller,
      getOutbox: () => outbox,
      setOutbox: (next) => {
        outbox = next;
      },
      verifySession: async () => true,
      dispatch,
    });

    expect(outbox.map((a) => a.id)).toEqual(['transient-rls']);
  });

  it('invokes onDirtyCapped and resets user cooldown when maxDirtyRetries is exhausted', async () => {
    const controller = createUserSyncController();
    let calls = 0;

    const firstTask = vi.fn(async () => {
      calls++;
      controller.markDirty('user-cap');
    });

    await controller.run('user-cap', { minSyncIntervalMs: 0 }, firstTask);
    // 1 initial run + 4 dirty trailing runs = MAX_DIRTY_RERUNS (5) before cap interrupts
    expect(calls).toBe(5);

    // Since MAX_DIRTY_RERUNS exhausted and onDirtyCapped cleared lastSyncByUser, immediate passive retry is NOT cooldown-suppressed
    const immediateRetry = vi.fn(async () => {
      calls++;
    });
    await controller.run('user-cap', { minSyncIntervalMs: 60_000 }, immediateRetry);
    expect(immediateRetry).toHaveBeenCalledTimes(1);
    expect(calls).toBe(6);
  });

  it('fetchPaginatedUserRows handles multi-page accumulation, maxRows cap, unmocked nulls, non-range mocks, non-arrays, and errors', async () => {
    const pages = [
      Array.from({ length: 2 }, (_, i) => ({ id: i + 1 })),
      [{ id: 3 }],
    ];
    let idx = 0;
    const multi = await fetchPaginatedUserRows<{ id: number }>(
      () => ({
        range: () => Promise.resolve({ data: pages[idx++], error: null }),
      }),
      { pageSize: 2, maxRows: 10 }
    );
    expect(multi).toEqual({
      data: [{ id: 1 }, { id: 2 }, { id: 3 }],
      error: null,
      nonArrayFirstPage: false,
    });

    const unmocked = await fetchPaginatedUserRows(() => null);
    expect(unmocked.unmocked).toBe(true);
    expect(unmocked.data).toEqual([]);

    const nonRange = await fetchPaginatedUserRows<{ id: number }>(() =>
      Promise.resolve({ data: [{ id: 9 }], error: null })
    );
    expect(nonRange.data).toEqual([{ id: 9 }]);

    const nonArray = await fetchPaginatedUserRows(() =>
      Promise.resolve({ data: null, error: null })
    );
    expect(nonArray.nonArrayFirstPage).toBe(true);
    expect(nonArray.rawNonArrayData).toBeNull();

    const erred = await fetchPaginatedUserRows<{ id: number }>(
      () => ({ range: () => Promise.resolve({ data: null, error: { message: 'boom' } }) }),
      { pageSize: 2, maxRows: 4 }
    );
    expect(erred.error).toEqual({ message: 'boom' });
  });
});
