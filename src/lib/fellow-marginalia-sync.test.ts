import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import {
  buildFellowMarginaliaScope,
  buildFellowScholarsMap,
  clearFellowMarginaliaCooldowns,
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
  type FellowMarginaliaSlice,
} from './fellow-marginalia-sync';
import type { SymposiumSessionRow } from '@/types/database.types';

const { mockFrom, mockRpc } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: mockFrom,
    rpc: mockRpc,
  }),
}));

describe('fellow-marginalia-sync', () => {
  let state: FellowMarginaliaSlice;
  const get = () => state;
  const set = (
    partial:
      | Partial<FellowMarginaliaSlice>
      | ((prev: FellowMarginaliaSlice) => Partial<FellowMarginaliaSlice>)
  ) => {
    const patch = typeof partial === 'function' ? partial(state) : partial;
    state = { ...state, ...patch };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearFellowMarginaliaCooldowns();
    useFellowshipStore.getState().clearFellowshipState();
    state = {
      annotations: [],
      fellowAnnotations: [],
    };
  });

  it('protects authentic handles over placeholders and builds combined scholar maps', () => {
    const map: Record<string, { username: string; display_name?: string | null }> = {};
    setOrUpdateFellowMapEntry(map, 'u2', 'austen', 'Jane Austen');
    setOrUpdateFellowMapEntry(map, 'u2', 'fellow_scholar', null);
    expect(map.u2).toEqual({ username: 'austen', display_name: 'Jane Austen' });

    useFellowshipStore.setState({
      symposiums: [
        {
          id: 'sym-1',
          book_id: 1342,
          book_title: 'Pride and Prejudice',
          host_id: 'u1',
          host_username: 'host_u',
          host_display_name: 'Host',
          fellow_id: 'u2',
          fellow_username: 'austen',
          fellow_display_name: 'Jane Austen',
          status: 'active',
          host_chapter: 1,
          host_progress: 10,
          fellow_chapter: 1,
          fellow_progress: 20,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
    });

    const combined = buildFellowScholarsMap({
      u3: { username: 'shelley', display_name: 'Mary', is_public: true },
    });
    expect(combined.u2.username).toBe('austen');
    expect(combined.u3.username).toBe('shelley');
    expect(combined.u3.is_public).toBe(true);

    const mapped = mapRowToFellowAnnotation(
      {
        id: 'ann-f1',
        user_id: 'u2',
        book_id: 1342,
        chapter_index: 0,
        chapter_page: 2,
        selected_text: 'Universally acknowledged',
        color: 'sky',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      combined,
      { title: 'Pride and Prejudice', author: 'Jane Austen' }
    );
    expect(mapped.fellowUsername).toBe('austen');
    expect(mapped.bookTitle).toBe('Pride and Prejudice');
    expect(mapped.fellowIsPublic).toBe(false);

    const mappedPublic = mapRowToFellowAnnotation(
      {
        id: 'ann-f3',
        user_id: 'u3',
        book_id: 84,
        chapter_index: 0,
        chapter_page: 1,
        selected_text: 'I beheld the wretch',
        color: 'amber',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      combined
    );
    expect(mappedPublic.fellowIsPublic).toBe(true);
  });

  it('resolves missing fellow profiles via get_fellow_profiles RPC and updates stale placeholders', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ id: 'u9', username: 'bronte', display_name: 'Charlotte Bronte', is_public: true }],
      error: null,
    });

    const resolved = await resolveFellowIdentityMap(
      [{ user_id: 'u9' }],
      'u1',
      undefined,
      { rpc: mockRpc, from: mockFrom } as unknown as Parameters<typeof resolveFellowIdentityMap>[3]
    );
    expect(resolved.u9).toEqual({
      username: 'bronte',
      display_name: 'Charlotte Bronte',
      is_public: true,
    });

    state.fellowAnnotations = [
      {
        id: 'fa-1',
        userId: 'u9',
        bookId: 1260,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Jane Eyre passage',
        color: 'amber',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        isFellow: true,
        fellowUsername: 'fellow_scholar',
      },
    ];
    mockRpc.mockResolvedValueOnce({
      data: [{ id: 'u9', username: 'bronte', display_name: 'Charlotte Bronte', is_public: true }],
      error: null,
    });

    await executeResolveStaleFellowProfiles(get, set);
    expect(state.fellowAnnotations[0].fellowUsername).toBe('bronte');
    expect(state.fellowAnnotations[0].fellowDisplayName).toBe('Charlotte Bronte');
    expect(state.fellowAnnotations[0].fellowIsPublic).toBe(true);
  });

  it('enriches, prunes by fellow or symposium, and reconciles fellow marginalia against symposiums', () => {
    state.fellowAnnotations = [
      {
        id: 'fa-1',
        userId: 'u2',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Text 1',
        color: 'amber',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        isFellow: true,
        fellowUsername: 'scholar',
      },
      {
        id: 'fa-2',
        userId: 'u3',
        bookId: 84,
        chapterIndex: 1,
        chapterPage: 4,
        selectedText: 'Text 2',
        color: 'mint',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        isFellow: true,
        fellowUsername: 'shelley',
      },
    ];

    executeEnrichFellowAnnotations(set, {
      u2: { username: 'austen', display_name: 'Jane Austen', is_public: true },
    });
    expect(state.fellowAnnotations[0].fellowUsername).toBe('austen');
    expect(state.fellowAnnotations[0].fellowIsPublic).toBe(true);

    const activeSymposiums: SymposiumSessionRow[] = [
      {
        id: 'sym-1',
        book_id: 1342,
        book_title: 'Pride and Prejudice',
        host_id: 'u1',
        host_username: 'me',
        host_display_name: 'Me',
        fellow_id: 'u2',
        fellow_username: 'austen',
        fellow_display_name: 'Jane Austen',
        status: 'active',
        host_chapter: 0,
        host_progress: 0,
        fellow_chapter: 0,
        fellow_progress: 0,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];
    executeReconcileFellowAnnotationsWithSymposiums(set, activeSymposiums, 'u1');
    expect(state.fellowAnnotations.map((fa) => fa.id)).toEqual(['fa-1']);

    executePruneFellowAnnotationsForSymposium(set, 1342, 'u2');
    expect(state.fellowAnnotations).toEqual([]);

    state.fellowAnnotations = [
      {
        id: 'fa-3',
        userId: 'u4',
        bookId: 11,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Rabbit hole',
        color: 'yellow',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        isFellow: true,
        fellowUsername: 'carroll',
      },
    ];
    executePruneFellowAnnotationsByFellow(set, 'u4');
    expect(state.fellowAnnotations).toEqual([]);
  });

  it('fetches global and per-book fellow annotations with minSyncIntervalMs cooldown checks', async () => {
    const orderMock = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'fa-remote-1',
          user_id: 'u2',
          book_id: 1342,
          chapter_index: 2,
          chapter_page: 5,
          selected_text: 'Mr. Darcy',
          color: 'rose',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
      ],
      error: null,
    });
    const neqMock = vi.fn().mockReturnValue({ order: orderMock });
    const eqMock = vi.fn().mockReturnValue({ neq: neqMock });
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        neq: neqMock,
        eq: eqMock,
      }),
    });
    mockRpc.mockResolvedValue({
      data: [{ id: 'u2', username: 'austen', display_name: 'Jane Austen' }],
      error: null,
    });

    const allResult = await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => undefined
    );
    expect(allResult).toHaveLength(1);
    expect(allResult[0].fellowUsername).toBe('austen');

    // Cooldown skips repeated global fetch
    await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => undefined
    );
    expect(mockFrom).toHaveBeenCalledTimes(1);

    // Per-book fetch also respects recent global fellow cooldown (lastAllFellowSyncByUser)
    const cachedBookResult = await executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => Date.now()
    );
    expect(cachedBookResult).toHaveLength(1);
    expect(mockFrom).toHaveBeenCalledTimes(1);

    // After resetting fellow cooldowns, personal lastUserSyncAt must NOT block fellow fetches (F-9)
    clearFellowMarginaliaCooldowns();
    const freshAllResult = await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { minSyncIntervalMs: 300_000 },
      get,
      set,
      () => Date.now()
    );
    expect(freshAllResult).toHaveLength(1);
    expect(mockFrom).toHaveBeenCalledTimes(2);

    // Reset again and verify per-book fetch runs independently and honors its own cooldown
    clearFellowMarginaliaCooldowns();
    const bookResult = await executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => Date.now()
    );
    expect(bookResult).toHaveLength(1);
    expect(mockFrom).toHaveBeenCalledTimes(3);

    await executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => undefined
    );
    expect(mockFrom).toHaveBeenCalledTimes(3);
  });

  it('preserves bookMetaMap metadata and coalesces overlapping executeFetchFellowAnnotationsForBook calls', async () => {
    state.fellowAnnotations = [
      {
        id: 'fa-existing',
        userId: 'u2',
        isFellow: true,
        bookId: 1342,
        bookTitle: 'Pride and Prejudice',
        bookAuthor: 'Jane Austen',
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Existing highlight',
        color: 'amber',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        fellowUsername: 'austen',
        fellowDisplayName: 'Jane Austen',
      },
    ];

    let releaseQuery!: (value: { data: unknown[]; error: null }) => void;
    const orderMock = vi.fn(
      () =>
        new Promise<{ data: unknown[]; error: null }>((resolve) => {
          releaseQuery = resolve;
        })
    );
    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          neq: vi.fn().mockReturnValue({ order: orderMock }),
        }),
      }),
    });
    mockRpc.mockResolvedValue({
      data: [{ id: 'u2', username: 'austen', display_name: 'Jane Austen' }],
      error: null,
    });

    const p1 = executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => undefined
    );
    const p2 = executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { minSyncIntervalMs: 15_000 },
      get,
      set,
      () => undefined
    );
    await Promise.resolve();
    await Promise.resolve();

    releaseQuery({
      data: [
        {
          id: 'ann-f2',
          user_id: 'u2',
          book_id: 1342,
          chapter_index: 1,
          chapter_page: 2,
          selected_text: 'Mr. Bennet',
          color: 'sky',
          created_at: '2026-01-02T00:00:00Z',
          updated_at: '2026-01-02T00:00:00Z',
        },
      ],
      error: null,
    });

    const [res, res2] = await Promise.all([p1, p2]);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(res).toEqual(res2);
    expect(res[0].bookTitle).toBe('Pride and Prejudice');
    expect(res[0].bookAuthor).toBe('Jane Austen');
  });

  it('buildFellowMarginaliaScope dedupes active/completed symposiums and short-circuits empty scopes with 0 queries', async () => {
    const scope = buildFellowMarginaliaScope(
      [
        {
          id: 's1',
          book_id: 1342,
          host_id: 'u1',
          fellow_id: 'u2',
          status: 'active',
        },
        {
          id: 's2',
          book_id: 84,
          host_id: 'u3',
          fellow_id: 'u1',
          status: 'completed',
        },
        {
          id: 's3',
          book_id: 2701,
          host_id: 'u1',
          fellow_id: 'u4',
          status: 'pending',
        },
      ] as unknown as SymposiumSessionRow[],
      'u1'
    );
    expect(scope).toEqual({
      bookIds: [1342, 84],
      partnerIds: ['u2', 'u3'],
    });

    mockFrom.mockClear();
    const set = vi.fn();
    const res = await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { scope: { bookIds: [], partnerIds: [] } },
      () => ({ annotations: [], fellowAnnotations: [] }),
      set,
      () => undefined
    );
    expect(res).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();

    const bookRes = await executeFetchFellowAnnotationsForBook(
      1342,
      'u1',
      undefined,
      { scope: { partnerIds: [] } },
      () => ({ annotations: [], fellowAnnotations: [] }),
      set,
      () => undefined
    );
    expect(bookRes).toEqual([]);
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('Batch B (F-08.2 & F-08.3): chains id ASC tie-breaker and flags isFellowMarginaliaTruncated at 5000 rows', async () => {
    clearFellowMarginaliaCooldowns();
    const rows = Array.from({ length: 5000 }, (_, i) => ({
      id: `fa-${i + 1}`,
      user_id: 'u2',
      book_id: 1342,
      chapter_index: 0,
      chapter_page: 1,
      selected_text: `Quote ${i + 1}`,
      color: 'amber',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    }));
    const secondaryOrderSpy = vi.fn().mockReturnValue({
      range: (from: number, to: number) =>
        Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
    });
    const firstOrderSpy = vi.fn().mockReturnValue({ order: secondaryOrderSpy });
    mockFrom.mockReturnValue({
      select: () => ({ neq: () => ({ order: firstOrderSpy }) }),
    });
    mockRpc.mockResolvedValue({
      data: [{ id: 'u2', username: 'austen', display_name: 'Jane Austen' }],
      error: null,
    });

    const set = vi.fn();
    await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      undefined,
      () => ({ annotations: [], fellowAnnotations: [] }),
      set,
      () => undefined
    );
    expect(firstOrderSpy).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(secondaryOrderSpy).toHaveBeenCalledWith('id', { ascending: true });
    expect(set).toHaveBeenCalledWith(
      expect.objectContaining({ isFellowMarginaliaTruncated: true })
    );
  });

  it('handles unauthenticated/empty scope cleanup, fetch errors, stale profile is_public updates, and scoped in() filters', async () => {
    // 1. No userId returns [] without calling Supabase
    mockFrom.mockClear();
    expect(
      await executeFetchAllFellowAnnotations(undefined, undefined, undefined, get, set)
    ).toEqual([]);
    expect(
      await executeFetchFellowAnnotationsForBook(1342, undefined, undefined, undefined, get, set)
    ).toEqual([]);

    // 2. Empty scope clears existing fellowAnnotations & truncation flag
    state.fellowAnnotations = [
      {
        id: 'old-1',
        userId: 'u2',
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Old',
        color: 'amber',
        createdAt: '',
        updatedAt: '',
        isFellow: true,
        fellowUsername: 'austen',
      },
    ];
    state.isFellowMarginaliaTruncated = true;
    await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { scope: { bookIds: [], partnerIds: [] } },
      get,
      set
    );
    expect(state.fellowAnnotations).toEqual([]);
    expect(state.isFellowMarginaliaTruncated).toBe(false);

    // 3. Stale profile resolution updates is_public when username is already authentic
    state.fellowAnnotations = [
      {
        id: 'fa-pub',
        userId: 'u9',
        bookId: 1260,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Check',
        color: 'amber',
        createdAt: '',
        updatedAt: '',
        isFellow: true,
        fellowUsername: 'fellow_scholar',
        fellowIsPublic: false,
      },
    ];
    mockRpc.mockResolvedValueOnce({
      data: [{ id: 'u9', username: 'bronte', display_name: 'Charlotte', is_public: true }],
      error: null,
    });
    await executeResolveStaleFellowProfiles(get, set);
    expect(state.fellowAnnotations[0].fellowIsPublic).toBe(true);

    // 4. Scoped fetch calls .in('book_id', ...) and .in('user_id', ...), and errors return cached fellowAnnotations
    clearFellowMarginaliaCooldowns();
    const inSpy = vi.fn().mockReturnThis();
    const errOrderSpy = vi.fn().mockResolvedValue({ data: null, error: new Error('Query failed') });
    mockFrom.mockReturnValue({
      select: () => ({
        neq: () => ({ in: inSpy, order: errOrderSpy }),
        eq: () => ({ neq: () => ({ in: inSpy, order: errOrderSpy }) }),
      }),
    });
    const fallbackAll = await executeFetchAllFellowAnnotations(
      'u1',
      undefined,
      { scope: { bookIds: [1260], partnerIds: ['u9'] } },
      get,
      set
    );
    expect(inSpy).toHaveBeenCalledWith('book_id', [1260]);
    expect(inSpy).toHaveBeenCalledWith('user_id', ['u9']);
    expect(fallbackAll).toHaveLength(1);

    clearFellowMarginaliaCooldowns();
    const fallbackBook = await executeFetchFellowAnnotationsForBook(
      1260,
      'u1',
      undefined,
      { scope: { partnerIds: ['u9'] } },
      get,
      set
    );
    expect(fallbackBook).toHaveLength(1);
  });
});
