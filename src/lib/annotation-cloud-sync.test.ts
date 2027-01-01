import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setOrUpdateFellowMapEntry,
  mapRowToFellowAnnotation,
  buildFellowScholarsMap,
  toAnnotationDbRow,
  syncAnnotationMutation,
  ANNOTATION_OUTBOX_DISPATCHERS,
  resolveFellowIdentityMap,
  generateValidAnnotationUuid,
  getAnnotationLastSyncedAt,
  markAnnotationSyncDirtyIfInFlight,
  appendAnnotationOutboxItem,
  withUserOutboxDirty,
  executeFlushAnnotationOutbox,
  executeDeleteCloudAnnotation,
  executeAnnotationCloudSync,
  invalidateAnnotationSyncCooldown,
  type AnnotationSyncSlice,
} from './annotation-cloud-sync';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { createClient } from '@/lib/supabase/client';

describe('annotation-cloud-sync', () => {
  beforeEach(() => {
    useFellowshipStore.getState().clearFellowshipState();
  });

  it('retains real scholar handles over placeholder handles in setOrUpdateFellowMapEntry and buildFellowScholarsMap', () => {
    const map: Record<string, { username: string; display_name?: string | null }> = {};
    setOrUpdateFellowMapEntry(map, 'u1', 'jane_austen', 'Jane Austen');
    setOrUpdateFellowMapEntry(map, 'u1', 'scholar', null);
    expect(map.u1).toEqual({ username: 'jane_austen', display_name: 'Jane Austen' });

    useFellowshipStore.setState({
      circles: [
        {
          id: 'c1',
          requester_id: 'u1',
          requester_username: 'jane_austen',
          requester_display_name: 'Jane Austen',
          recipient_id: 'u2',
          recipient_username: 'melville',
          recipient_display_name: 'Herman Melville',
          status: 'accepted',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    });

    const built = buildFellowScholarsMap({ u3: { username: 'dostoevsky', display_name: 'Fyodor' } });
    expect(built.u1.username).toBe('jane_austen');
    expect(built.u2.username).toBe('melville');
    expect(built.u3.username).toBe('dostoevsky');
  });

  it('maps database rows to FellowAnnotation and converts Annotation to db row payload', async () => {
    const fellowAnn = mapRowToFellowAnnotation(
      {
        id: 'ann-1',
        user_id: 'u2',
        book_id: 1342,
        chapter_index: 1,
        chapter_page: 2,
        selected_text: 'Universally acknowledged',
        color: 'mint',
        note: 'Great line',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      { u2: { username: 'melville', display_name: 'Herman Melville' } },
      { title: 'Pride and Prejudice', author: 'Jane Austen' }
    );
    expect(fellowAnn.isFellow).toBe(true);
    expect(fellowAnn.fellowUsername).toBe('melville');
    expect(fellowAnn.fellowDisplayName).toBe('Herman Melville');
    expect(fellowAnn.bookTitle).toBe('Pride and Prejudice');

    const dbRow = toAnnotationDbRow(fellowAnn, 'u1');
    expect(dbRow.book_id).toBe(1342);
    expect(dbRow.user_id).toBe('u1');

    const queueOutboxAction = vi.fn();
    await syncAnnotationMutation(
      fellowAnn,
      'u1',
      async () => ({ error: new Error('Offline') }),
      queueOutboxAction
    );
    expect(queueOutboxAction).toHaveBeenCalledWith({
      type: 'UPSERT_ANNOTATION',
      payload: dbRow,
    });
  });

  it('dispatches DELETE_ANNOTATION and UPSERT_ANNOTATION with exact Supabase table, column, and conflict arguments', async () => {
    const innerDeleteEq = vi.fn().mockResolvedValue({ error: null });
    const outerDeleteEq = vi.fn(() => ({ eq: innerDeleteEq }));
    const deleteMock = vi.fn(() => ({ eq: outerDeleteEq }));
    const upsertMock = vi.fn().mockResolvedValue({ error: null });
    const fromMock = vi.fn(() => ({
      delete: deleteMock,
      upsert: upsertMock,
    }));
    const mockSupabase = { from: fromMock } as unknown as ReturnType<typeof createClient>;

    await ANNOTATION_OUTBOX_DISPATCHERS.DELETE_ANNOTATION(mockSupabase, 'u-scholar-1', {
      id: 'ann-del-99',
    });
    expect(fromMock).toHaveBeenCalledWith('user_annotations');
    expect(deleteMock).toHaveBeenCalled();
    expect(outerDeleteEq).toHaveBeenCalledWith('id', 'ann-del-99');
    expect(innerDeleteEq).toHaveBeenCalledWith('user_id', 'u-scholar-1');

    await ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION(mockSupabase, 'u-scholar-1', {
      id: 'ann-up-42',
      book_id: 84,
      selected_text: 'Beware; for I am fearless, and therefore powerful.',
      spoofed_role: 'admin',
      user_id: 'attacker-id',
    } as unknown as Parameters<typeof ANNOTATION_OUTBOX_DISPATCHERS.UPSERT_ANNOTATION>[2]);
    expect(upsertMock).toHaveBeenCalledWith(
      {
        id: 'ann-up-42',
        book_id: 84,
        selected_text: 'Beware; for I am fearless, and therefore powerful.',
        user_id: 'u-scholar-1',
      },
      { onConflict: 'id' }
    );
  });

  it('resolves missing and placeholder fellow scholar profiles via Supabase while skipping currentUserId and known handles', async () => {
    const inMock = vi.fn().mockResolvedValue({
      data: [
        { id: 'u-missing', username: 'mary_shelley', display_name: 'Mary Shelley', is_public: true },
        { id: 'u-placeholder', username: 'lord_byron', display_name: 'Lord Byron', is_public: false },
      ],
      error: null,
    });
    const selectMock = vi.fn(() => ({ in: inMock }));
    const fromMock = vi.fn(() => ({ select: selectMock }));
    const mockSupabase = { from: fromMock } as unknown as ReturnType<typeof createClient>;

    const resolved = await resolveFellowIdentityMap(
      [
        { user_id: 'u-current' },
        { user_id: 'u-known' },
        { user_id: 'u-missing' },
        { user_id: 'u-placeholder' },
      ],
      'u-current',
      {
        'u-known': { username: 'jane_austen', display_name: 'Jane Austen' },
        'u-placeholder': { username: 'fellow_scholar', display_name: null },
      },
      mockSupabase
    );

    expect(fromMock).toHaveBeenCalledWith('profiles');
    expect(selectMock).toHaveBeenCalledWith('id, username, display_name, is_public');
    expect(inMock).toHaveBeenCalledWith('id', ['u-missing', 'u-placeholder']);
    expect(resolved['u-known']).toEqual({
      username: 'jane_austen',
      display_name: 'Jane Austen',
    });
    expect(resolved['u-missing']).toEqual({
      username: 'mary_shelley',
      display_name: 'Mary Shelley',
      is_public: true,
    });
    expect(resolved['u-placeholder']).toEqual({
      username: 'lord_byron',
      display_name: 'Lord Byron',
      is_public: false,
    });
  });

  it('builds fellow scholars map from circles and symposiums, skips Supabase when all IDs resolve locally, and handles syncAnnotationMutation success and outbox fallback', async () => {
    const { buildFellowScholarsMap, resolveFellowIdentityMap, syncAnnotationMutation } = await import(
      './annotation-cloud-sync'
    );
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');

    useFellowshipStore.setState({
      circles: [
        {
          id: 'circle-1',
          requester_id: 'fellow-host',
          requester_username: 'fellow_scholar',
          requester_display_name: null,
          recipient_id: 'fellow-guest',
          recipient_username: 'mary_shelley',
          recipient_display_name: 'Mary Shelley',
          status: 'accepted',
          created_at: '',
          updated_at: '',
        } as never,
      ],
      symposiums: [
        {
          id: 'sym-1',
          book_id: 84,
          host_id: 'fellow-host',
          host_username: 'percy_shelley',
          host_display_name: 'Percy Bysshe Shelley',
          fellow_id: 'fellow-guest',
          fellow_username: 'mary_shelley',
          fellow_display_name: 'M. Shelley',
          status: 'active',
        } as never,
      ],
    });

    const mergedMap = buildFellowScholarsMap({
      'fellow-host': { username: 'scholar', display_name: null },
      'explicit-user': { username: 'keats', display_name: 'John Keats' },
    });
    expect(mergedMap['fellow-host']).toEqual({
      username: 'percy_shelley',
      display_name: 'Percy Bysshe Shelley',
    });
    expect(mergedMap['fellow-guest']).toEqual({
      username: 'mary_shelley',
      display_name: 'M. Shelley',
    });
    expect(mergedMap['explicit-user']).toEqual({
      username: 'keats',
      display_name: 'John Keats',
    });

    const supabaseSpy = vi.fn();
    const fullyResolved = await resolveFellowIdentityMap(
      [{ user_id: 'fellow-host' }, { user_id: 'fellow-guest' }],
      'viewer-id',
      mergedMap,
      { from: supabaseSpy } as never
    );
    expect(supabaseSpy).not.toHaveBeenCalled();
    expect(fullyResolved['fellow-host'].username).toBe('percy_shelley');

    const sampleAnn = {
      id: 'ann-sync-1',
      userId: 'u1',
      bookId: 1342,
      bookTitle: 'Pride and Prejudice',
      bookAuthor: 'Jane Austen',
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'It is a truth universally acknowledged',
      color: 'amber' as const,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    for (const extendedColor of ['sky', 'lavender', 'indigo'] as const) {
      expect(toAnnotationDbRow({ ...sampleAnn, color: extendedColor }, 'u1').color).toBe(
        extendedColor
      );
      expect(
        mapRowToFellowAnnotation(
          {
            id: `fellow-${extendedColor}`,
            user_id: 'fellow-host',
            book_id: 1342,
            chapter_index: 0,
            chapter_page: 1,
            selected_text: 'Quote',
            color: extendedColor,
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
          mergedMap
        ).color
      ).toBe(extendedColor);
    }

    const queued: unknown[] = [];
    const executeSpy = vi.fn().mockResolvedValue({ error: null });
    await syncAnnotationMutation(sampleAnn, 'u1', executeSpy, (action) => queued.push(action));
    expect(executeSpy).toHaveBeenCalledTimes(1);
    expect(queued).toHaveLength(0);

    const failingExecute = vi.fn().mockResolvedValue({ error: new Error('RLS timeout') });
    await syncAnnotationMutation(sampleAnn, 'u1', failingExecute, (action) => queued.push(action));
    expect(queued).toHaveLength(1);
  });

  describe('generateValidAnnotationUuid', () => {
    const RFC4122_V4_REGEX =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    it('generates valid RFC 4122 v4 UUID with native crypto.randomUUID', () => {
      const id = generateValidAnnotationUuid();
      expect(id).toMatch(RFC4122_V4_REGEX);
    });

    it('generates valid RFC 4122 v4 UUID when crypto.randomUUID is unavailable using getRandomValues', () => {
      const originalRandomUUID = crypto.randomUUID;
      try {
        // @ts-expect-error test fallback override
        delete crypto.randomUUID;
        const fallbackId = generateValidAnnotationUuid();
        expect(fallbackId).toMatch(RFC4122_V4_REGEX);
      } finally {
        crypto.randomUUID = originalRandomUUID;
      }
    });

    it('generates valid RFC 4122 v4 UUID when global crypto is completely unavailable', () => {
      const originalCrypto = globalThis.crypto;
      try {
        // @ts-expect-error test pure math PRNG fallback
        delete globalThis.crypto;
        const mathFallbackId = generateValidAnnotationUuid();
        expect(mathFallbackId).toMatch(RFC4122_V4_REGEX);
      } finally {
        globalThis.crypto = originalCrypto;
      }
    });
  });

  it('defers lastAnnotationSyncAt on guest upload failure without outbox queuing and queues UPSERT_ANNOTATION when available', async () => {
    invalidateAnnotationSyncCooldown();
    const supabaseClientModule = await import('@/lib/supabase/client');
    const upsertSpy = vi.fn().mockRejectedValue(new Error('Upload crash'));
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
        }),
        upsert: upsertSpy,
      }),
    } as never);

    const guestAnn = {
      id: generateValidAnnotationUuid(),
      bookId: 1342,
      chapterIndex: 0,
      chapterPage: 1,
      selectedText: 'Guest highlight',
      color: 'amber' as const,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    try {
      // 1. Without queueOutboxAction, failed guest upload leaves lastAnnotationSyncAt null for retry
      let stateNoOutbox: AnnotationSyncSlice = {
        annotations: [guestAnn],
        fellowAnnotations: [],
        outbox: [],
        tombstones: [],
        lastAnnotationSyncAt: null,
        isSyncing: false,
        queueOutboxAction: undefined as unknown as AnnotationSyncSlice['queueOutboxAction'],
        flushOutbox: async () => {},
        fetchAllFellowAnnotations: async () => [],
      };
      await executeAnnotationCloudSync(
        'u-ann-err-1',
        () => stateNoOutbox,
        (partial) => {
          const patch = typeof partial === 'function' ? partial(stateNoOutbox) : partial;
          stateNoOutbox = { ...stateNoOutbox, ...patch };
        },
        { skipFellowAnnotations: true }
      );
      expect(upsertSpy).toHaveBeenCalledTimes(1);
      expect(stateNoOutbox.lastAnnotationSyncAt).toBeNull();

      // 2. With queueOutboxAction, failed guest upload queues UPSERT_ANNOTATION into outbox
      invalidateAnnotationSyncCooldown();
      let stateWithOutbox: AnnotationSyncSlice = {
        ...stateNoOutbox,
        outbox: [],
        queueOutboxAction: (action) => {
          stateWithOutbox.outbox = [
            ...stateWithOutbox.outbox,
            { id: 'queued-1', timestamp: '2026-01-01T00:00:00Z', ...action },
          ];
        },
      };
      await executeAnnotationCloudSync(
        'u-ann-err-1',
        () => stateWithOutbox,
        (partial) => {
          const patch = typeof partial === 'function' ? partial(stateWithOutbox) : partial;
          stateWithOutbox = { ...stateWithOutbox, ...patch };
        },
        { skipFellowAnnotations: true }
      );
      expect(stateWithOutbox.outbox).toHaveLength(1);
      expect(stateWithOutbox.outbox[0].type).toBe('UPSERT_ANNOTATION');
    } finally {
      clientSpy.mockRestore();
      invalidateAnnotationSyncCooldown();
    }
  });

  it('handles unknown outbox actions, dirty marking while in flight, delete error fallback, and cloud fetch error propagation', async () => {
    invalidateAnnotationSyncCooldown();
    useAuthStore.setState({ user: { id: 'u-ann-dirty' } as never });

    let sliceState: AnnotationSyncSlice = {
      annotations: [],
      fellowAnnotations: [],
      outbox: [{ id: 'unk-1', type: 'UNKNOWN_ACTION' as never, timestamp: '2026-01-01T00:00:00Z', payload: {} }],
      tombstones: ['tomb-pending', 'tomb-orphan'],
      lastAnnotationSyncAt: null,
      isSyncing: false,
      queueOutboxAction: (action) => {
        appendAnnotationOutboxItem(
          (partial) => {
            const patch = typeof partial === 'function' ? partial(sliceState) : partial;
            sliceState = { ...sliceState, ...patch };
          },
          action,
          true
        );
      },
      flushOutbox: async (uid) => {
        await executeFlushAnnotationOutbox(
          uid,
          () => sliceState,
          (partial) => {
            const patch = typeof partial === 'function' ? partial(sliceState) : partial;
            sliceState = { ...sliceState, ...patch };
          }
        );
      },
      fetchAllFellowAnnotations: async () => [],
    };
    const get = () => sliceState;
    const set = (
      partial:
        | AnnotationSyncSlice
        | Partial<AnnotationSyncSlice>
        | ((prev: AnnotationSyncSlice) => AnnotationSyncSlice | Partial<AnnotationSyncSlice>)
    ) => {
      const patch = typeof partial === 'function' ? partial(sliceState) : partial;
      sliceState = { ...sliceState, ...patch };
    };

    const supabaseClientModule = await import('@/lib/supabase/client');
    const orderSpy = vi.fn().mockResolvedValue({ data: null, error: new Error('Query failed') });
    const deleteInnerEq = vi.fn().mockResolvedValue({ error: new Error('Delete failed') });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-ann-dirty' } }, error: null }) },
      from: vi.fn().mockReturnValue({
        delete: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ eq: deleteInnerEq }) }),
        select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ order: orderSpy }) }),
      }),
    } as never);

    try {
      // Unknown outbox item resolves cleanly without dropping unrelated items
      await executeFlushAnnotationOutbox('u-ann-dirty', get, set);
      expect(sliceState.outbox).toHaveLength(0);

      // Delete error queues DELETE_ANNOTATION via withUserOutboxDirty
      await executeDeleteCloudAnnotation('ann-del-fail', 'u-ann-dirty', get);
      expect(sliceState.outbox.some((a) => a.type === 'DELETE_ANNOTATION')).toBe(true);

      // Simulate in-flight sync rerun triggered by markAnnotationSyncDirtyIfInFlight & appendAnnotationOutboxItem
      let resolveFirstOrder!: (val: { data: unknown[]; error: null }) => void;
      orderSpy
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveFirstOrder = resolve;
            })
        )
        .mockResolvedValueOnce({ data: [], error: null });

      sliceState.outbox = [
        { id: 'del-item', type: 'DELETE_ANNOTATION', timestamp: '2026-01-01T00:00:00Z', payload: { id: 'tomb-pending' } },
        { id: 'ups-item', type: 'UPSERT_ANNOTATION', timestamp: '2026-01-01T00:00:00Z', payload: { id: 'ups-pending' } },
      ];
      sliceState.flushOutbox = vi.fn().mockResolvedValue(undefined);

      const syncPromise = executeAnnotationCloudSync('u-ann-dirty', get, set, {
        skipFellowAnnotations: true,
      });
      await vi.waitFor(() => expect(orderSpy).toHaveBeenCalledTimes(1));

      markAnnotationSyncDirtyIfInFlight('u-ann-dirty');
      withUserOutboxDirty(get, 'u-ann-dirty')({
        type: 'DELETE_ANNOTATION',
        payload: { id: 'ann-extra' },
      });

      resolveFirstOrder({ data: [], error: null });
      await syncPromise;

      expect(orderSpy).toHaveBeenCalledTimes(2);
      expect(sliceState.tombstones).toEqual(['tomb-pending']);

      // Cloud select error leaves isSyncing false without crashing
      invalidateAnnotationSyncCooldown();
      orderSpy.mockResolvedValueOnce({ data: null, error: new Error('Fetch exploded') });
      await executeAnnotationCloudSync('u-ann-dirty', get, set, { skipFellowAnnotations: true });
      expect(sliceState.isSyncing).toBe(false);
    } finally {
      useAuthStore.setState({ user: null });
      clientSpy.mockRestore();
      invalidateAnnotationSyncCooldown();
    }
  });

  it('Batch B (F-03.2 & F-08.2): drops stale offline UPSERT_ANNOTATION before flush and chains id ASC tie-breaker', async () => {
    invalidateAnnotationSyncCooldown();
    const supabaseClientModule = await import('@/lib/supabase/client');
    const secondaryOrderSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'ann-lww-1',
          user_id: 'u-ann-lww',
          book_id: 1342,
          chapter_index: 0,
          chapter_page: 2,
          selected_text: 'Remote newer text',
          color: 'mint',
          note: 'Remote note',
          created_at: '2026-10-01T00:00:00Z',
          updated_at: '2026-10-10T12:00:00Z',
        },
      ],
      error: null,
    });
    const firstOrderSpy = vi.fn().mockReturnValue({ order: secondaryOrderSpy });
    const upsertSpy = vi.fn().mockResolvedValue({ error: null });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({ order: firstOrderSpy }),
        }),
        upsert: upsertSpy,
      }),
    } as never);

    try {
      let sliceState: AnnotationSyncSlice = {
        annotations: [
          {
            id: 'ann-lww-1',
            userId: 'u-ann-lww',
            bookId: 1342,
            bookTitle: 'Pride and Prejudice',
            chapterIndex: 0,
            chapterPage: 2,
            selectedText: 'Stale offline text',
            color: 'yellow',
            createdAt: '2026-10-01T00:00:00Z',
            updatedAt: '2026-10-02T00:00:00Z',
          },
        ],
        fellowAnnotations: [],
        outbox: [
          {
            id: 'outbox-stale-1',
            type: 'UPSERT_ANNOTATION',
            timestamp: '2026-10-02T00:00:00Z',
            payload: {
              id: 'ann-lww-1',
              user_id: 'u-ann-lww',
              book_id: 1342,
              selected_text: 'Stale offline text',
              updated_at: '2026-10-02T00:00:00Z',
            },
          },
        ],
        tombstones: [],
        lastAnnotationSyncAt: '2026-10-01T00:00:00Z',
        isSyncing: false,
        queueOutboxAction: vi.fn(),
        flushOutbox: vi.fn().mockResolvedValue(undefined),
        fetchAllFellowAnnotations: vi.fn().mockResolvedValue([]),
      };

      await executeAnnotationCloudSync(
        'u-ann-lww',
        () => sliceState,
        (partial) => {
          const patch = typeof partial === 'function' ? partial(sliceState) : partial;
          sliceState = { ...sliceState, ...patch };
        },
        { skipFellowAnnotations: true }
      );

      expect(firstOrderSpy).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(secondaryOrderSpy).toHaveBeenCalledWith('id', { ascending: true });
      expect(secondaryOrderSpy).toHaveBeenCalledTimes(1); // Pre-fetched result reused!
      expect(sliceState.outbox).toHaveLength(0);
      expect(sliceState.annotations[0].selectedText).toBe('Remote newer text');
      expect(sliceState.annotations[0].bookTitle).toBe('Pride and Prejudice');
      expect(upsertSpy).not.toHaveBeenCalled();
      expect(typeof getAnnotationLastSyncedAt('u-ann-lww')).toBe('number');
      expect(getAnnotationLastSyncedAt('u-never-synced')).toBeUndefined();
    } finally {
      clientSpy.mockRestore();
      invalidateAnnotationSyncCooldown();
    }
  });
});

