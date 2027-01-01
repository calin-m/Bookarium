import { describe, it, expect, vi } from 'vitest';
import {
  hasEmbeddedLifespans,
  hasAuthenticPositionTitle,
  hasAuthenticPositionAuthors,
  extractBookPositionMetadata,
  isGhostReadingPosition,
  isGhostCloudRow,
  decodeRemoteReadingPosition,
  extractVerifiedAuthors,
  registerLocalBookPoolResolver,
  resolveLocalCachedBook,
  hasMeaningfulReadingPosition,
  isEngagedReadingPosition,
  clearUploadedDirtyPositions,
  upsertReadingProgressBatch,
  executeSyncReadingPositionToCloud,
  POSITION_SYNC_DEBOUNCE_MS,
} from './reader-cloud-sync';

describe('reader-cloud-sync', () => {
  it('identifies ghost reading positions and ghost cloud rows', () => {
    expect(POSITION_SYNC_DEBOUNCE_MS).toBe(12_000);
    expect(
      isGhostReadingPosition(
        { chapterIndex: 0, chapterPage: 1, globalPage: 1, lastReadAt: '2026-01-01' },
        0
      )
    ).toBe(true);
    expect(
      isGhostReadingPosition(
        {
          chapterIndex: 0,
          chapterPage: 1,
          globalPage: 1,
          bookmarkRow: 3,
          lastReadAt: '2026-01-01',
        },
        0
      )
    ).toBe(false);

    expect(
      isGhostCloudRow({
        progress_percent: 0,
        current_chapter_index: 0,
        scroll_offset: 1,
        bookmark_text: null,
      })
    ).toBe(true);
  });

  it('decodes remote reading positions and preserves local lifespans when remote lacks them', () => {
    expect(hasEmbeddedLifespans(['Jane Austen (1775-1817)'])).toBe(true);
    expect(hasEmbeddedLifespans(['Jane Austen'])).toBe(false);

    const decoded = decodeRemoteReadingPosition(
      {
        current_chapter_index: 2,
        scroll_offset: 3.005,
        progress_percent: 45,
        bookmark_text: 'Call me Ishmael',
        last_read_at: '2026-02-01T00:00:00Z',
        book_title: 'Moby-Dick',
        book_authors: ['Herman Melville'],
      },
      {
        chapterIndex: 2,
        chapterPage: 3,
        globalPage: 3,
        lastReadAt: '2026-01-01T00:00:00Z',
        bookAuthors: ['Herman Melville (1819-1891)'],
      }
    );

    expect(decoded.position.chapterPage).toBe(3);
    expect(decoded.position.bookmarkRow).toBe(5);
    expect(decoded.position.bookmarkText).toBe('Call me Ishmael');
    expect(decoded.shouldKeepLocalAuthors).toBe(true);
    expect(decoded.position.bookAuthors).toEqual(['Herman Melville (1819-1891)']);

    const verified = extractVerifiedAuthors(undefined, decoded.position);
    expect(verified).toEqual([
      { name: 'Herman Melville (1819-1891)', birth_year: 1819, death_year: 1891 },
    ]);

    // Sanitizes NaN / non-finite remote numbers cleanly instead of propagating NaN into reader coordinates
    const malformedDecoded = decodeRemoteReadingPosition({
      current_chapter_index: Number.NaN,
      scroll_offset: 'not-a-number' as unknown as number,
      progress_percent: Number.POSITIVE_INFINITY,
      last_read_at: '2026-02-02T00:00:00Z',
    });
    expect(malformedDecoded.position.chapterIndex).toBe(0);
    expect(malformedDecoded.position.chapterPage).toBe(1);
    expect(malformedDecoded.position.bookmarkRow).toBeUndefined();
    expect(malformedDecoded.position.globalPage).toBe(1);
  });

  it('extracts position metadata cleanly and hydrates lean cloud rows from public.books or local fallbacks', () => {
    expect(hasAuthenticPositionTitle(null)).toBe(false);
    expect(hasAuthenticPositionTitle('Gutenberg Volume #84')).toBe(false);
    expect(hasAuthenticPositionTitle('Pride and Prejudice')).toBe(true);
    expect(hasAuthenticPositionAuthors([])).toBe(false);
    expect(hasAuthenticPositionAuthors(['Anonymous'])).toBe(false);
    expect(hasAuthenticPositionAuthors(['Jane Austen'])).toBe(true);

    expect(extractBookPositionMetadata(0, null)).toEqual({});
    expect(
      extractBookPositionMetadata(84, {
        id: 84,
        title: 'The Project Gutenberg eBook of Frankenstein',
        authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
        formats: {
          'image/jpeg': 'https://www.gutenberg.org/cache/epub/84/pg84.cover.medium.jpg',
        },
      })
    ).toEqual({
      bookTitle: 'Frankenstein',
      bookAuthors: ['Shelley, Mary, 1797-1851'],
      coverUrl: '/covers/84.jpg',
    });

    const decodedWithLocalFallback = decodeRemoteReadingPosition(
      {
        book_id: 901,
        current_chapter_index: 3,
        scroll_offset: 7,
        progress_percent: 55,
        last_read_at: '2026-11-27T12:00:00Z',
      },
      {
        chapterIndex: 1,
        chapterPage: 2,
        globalPage: 2,
        lastReadAt: '2026-11-26T12:00:00Z',
        bookTitle: 'Persuasion',
        bookAuthors: ['Jane Austen'],
        coverUrl: '/api/books/content?id=901&type=cover',
      }
    );

    expect(decodedWithLocalFallback.shouldKeepLocalAuthors).toBe(false);
    expect(decodedWithLocalFallback.position.bookTitle).toBe('Persuasion');
    expect(decodedWithLocalFallback.position.bookAuthors).toEqual(['Jane Austen']);

    const decodedFromCatalog = decodeRemoteReadingPosition(
      {
        book_id: 84,
        current_chapter_index: 2,
        scroll_offset: 4,
        progress_percent: 25,
        last_read_at: '2026-11-28T12:00:00Z',
      },
      undefined,
      {
        id: 84,
        title: 'Frankenstein',
        authors: [{ name: 'Shelley, Mary', birth_year: 1797, death_year: 1851 }],
        translators: [],
        subjects: [],
        bookshelves: [],
        languages: ['en'],
        copyright: false,
        media_type: 'Text',
        formats: {},
        download_count: 500,
      }
    );
    expect(decodedFromCatalog.position.bookTitle).toBe('Frankenstein');
    expect(decodedFromCatalog.position.bookAuthors).toEqual(['Shelley, Mary, 1797-1851']);
    expect(decodedFromCatalog.position.coverUrl).toBe('/covers/84.jpg');
  });

  it('resolves cached book metadata in memory via registered local pool or FEATURED_HERO_BOOKS while rejecting placeholders', () => {
    try {
      expect(resolveLocalCachedBook(0)).toBeUndefined();
      expect(resolveLocalCachedBook(-5)).toBeUndefined();

      // Bundled featured classic resolves with lifespans even without a registered pool
      registerLocalBookPoolResolver(null);
      const hero = resolveLocalCachedBook(1342);
      expect(hero?.title).toBe('Pride and Prejudice');
      expect(hero?.authors[0]?.death_year).toBe(1817);
      expect(resolveLocalCachedBook(79835)).toBeUndefined();

      // Registered pool serves authentic books with lifespans and ignores placeholder-titled entries
      registerLocalBookPoolResolver((bookId) => {
        if (bookId === 79835) {
          return {
            id: 79835,
            title: 'Cached Monograph',
            authors: [{ name: 'Scholar, Classic', birth_year: 1810, death_year: 1880 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 250,
          };
        }
        if (bookId === 79836) {
          return {
            id: 79836,
            title: 'Volume #79836',
            authors: [{ name: 'Scholar, Classic', birth_year: 1810, death_year: 1880 }],
            translators: [],
            subjects: [],
            bookshelves: [],
            languages: ['en'],
            copyright: false,
            media_type: 'Text',
            formats: {},
            download_count: 100,
          };
        }
        return undefined;
      });

      expect(resolveLocalCachedBook(79835)?.title).toBe('Cached Monograph');
      expect(resolveLocalCachedBook(79836)).toBeUndefined();
    } finally {
      registerLocalBookPoolResolver(null);
    }
  });

  it('distinguishes >1 meaningful resume coordinates from >=3 page/bookmark engaged sessions', () => {
    expect(hasMeaningfulReadingPosition(null)).toBe(false);
    expect(
      hasMeaningfulReadingPosition({ chapterIndex: 0, chapterPage: 1, bookmarkRow: 0 })
    ).toBe(false);
    expect(
      hasMeaningfulReadingPosition({ chapterIndex: 0, chapterPage: 2, bookmarkRow: 0 })
    ).toBe(true);
    expect(
      hasMeaningfulReadingPosition({ chapterIndex: 0, chapterPage: 1, bookmarkRow: 3 })
    ).toBe(true);
    expect(
      hasMeaningfulReadingPosition({
        chapterIndex: 1,
        chapterPage: 1,
        bookmarkText: 'Call me Ishmael',
      })
    ).toBe(true);

    expect(
      isEngagedReadingPosition({
        currentGlobalPage: 2,
        currentChapterPage: 2,
        activeChapterIndex: 0,
        hasBookmark: false,
        hasSavedPosition: false,
      })
    ).toBe(false);
    expect(
      isEngagedReadingPosition({
        currentGlobalPage: 3,
        currentChapterPage: 2,
        activeChapterIndex: 0,
        hasBookmark: false,
        hasSavedPosition: false,
      })
    ).toBe(true);
    expect(
      isEngagedReadingPosition({
        currentGlobalPage: 1,
        currentChapterPage: 1,
        activeChapterIndex: 0,
        hasBookmark: true,
        hasSavedPosition: false,
      })
    ).toBe(true);
    expect(
      isEngagedReadingPosition({
        currentGlobalPage: 1,
        currentChapterPage: 1,
        activeChapterIndex: 0,
        hasBookmark: false,
        hasSavedPosition: true,
      })
    ).toBe(true);
  });

  it('preserves mid-flight newer dirty IDs, retries bookmark_text schema errors, and clears ghost positions', async () => {
    const remainingDirty = clearUploadedDirtyPositions(
      {
        dirtyPositionBookIds: [10, 20, 30],
        readingPositions: {
          10: { chapterIndex: 0, chapterPage: 2, globalPage: 2, lastReadAt: '2026-01-01T00:00:00Z' },
          20: { chapterIndex: 0, chapterPage: 5, globalPage: 5, lastReadAt: '2026-01-01T00:05:00Z' },
          30: { chapterIndex: 1, chapterPage: 1, globalPage: 10, lastReadAt: '2026-01-01T00:00:00Z' },
        },
      },
      [
        { bookId: 10, lastReadAt: '2026-01-01T00:00:00Z' }, // matched -> cleared
        { bookId: 20, lastReadAt: '2026-01-01T00:00:00Z' }, // newer save mid-flight -> kept dirty
      ]
    );
    expect(remainingDirty).toEqual([20, 30]);

    // upsertReadingProgressBatch retries with basePayload when bookmark_text column is absent
    const upsertSpy = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'column "bookmark_text" does not exist' } })
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'permission denied' } });
    const fakeClient = { from: () => ({ upsert: upsertSpy }) } as never;
    const row = {
      basePayload: {
        user_id: 'u1',
        book_id: 1342,
        current_chapter_index: 1,
        progress_percent: 25,
        scroll_offset: 3,
        last_read_at: '2026-01-01T00:00:00Z',
      },
      fullPayload: {
        user_id: 'u1',
        book_id: 1342,
        current_chapter_index: 1,
        progress_percent: 25,
        scroll_offset: 3,
        last_read_at: '2026-01-01T00:00:00Z',
        bookmark_text: 'Quote',
      },
    };
    expect(await upsertReadingProgressBatch(fakeClient, [])).toBe(true);
    expect(await upsertReadingProgressBatch(fakeClient, [row])).toBe(true);
    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy.mock.calls[1][0]).not.toHaveProperty('bookmark_text');

    expect(await upsertReadingProgressBatch(fakeClient, [row])).toBe(false);

    // executeSyncReadingPositionToCloud clears ghost position from dirtyPositionBookIds
    const state = {
      readingProgress: { 84: 0 },
      readingPositions: {},
      dirtyPositionBookIds: [84, 99],
    };
    const synced = await executeSyncReadingPositionToCloud(
      84,
      { chapterIndex: 0, chapterPage: 1, globalPage: 1, lastReadAt: '2026-01-01T00:00:00Z' },
      'u1',
      () => state as never,
      (updater) => {
        const next = typeof updater === 'function' ? updater(state as never) : updater;
        Object.assign(state, next);
      }
    );
    expect(synced).toBe(false);
    expect(state.dirtyPositionBookIds).toEqual([99]);
  });

  it('Batch B (F-08.2): chains book_id ASC tie-breaker and skips local-only pruning when capped at 5000 rows', async () => {
    const supabaseClientModule = await import('@/lib/supabase/client');
    const authModule = await import('@/stores/useAuthStore');
    const sessionSpy = vi.spyOn(authModule, 'hasVerifiedCloudSyncSession').mockResolvedValue(true);

    const rows = Array.from({ length: 5000 }, (_, i) => ({
      user_id: 'u-cap',
      book_id: i + 1,
      current_chapter_index: 1,
      progress_percent: 25,
      scroll_offset: 2,
      last_read_at: '2026-10-05T00:00:00.000Z',
    }));
    const secondaryOrderSpy = vi.fn().mockReturnValue({
      range: (from: number, to: number) =>
        Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
    });
    const firstOrderSpy = vi.fn().mockReturnValue({ order: secondaryOrderSpy });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: vi.fn().mockReturnValue({
        select: () => ({ eq: () => ({ order: firstOrderSpy }) }),
      }),
    } as never);

    try {
      const { executeReaderCloudSync, invalidateReaderSyncCooldown } = await import(
        './reader-cloud-sync'
      );
      invalidateReaderSyncCooldown();
      let state: {
        readingPositions: Record<number, { chapterIndex: number; chapterPage: number; globalPage: number; lastReadAt: string }>;
        readingProgress: Record<number, number>;
        deletedPositionBookIds: number[];
        dirtyPositionBookIds: number[];
        lastReaderSyncAt: string | null;
        syncReadingPositionToCloud: (bookId: number, position: never, userId: string) => Promise<boolean>;
      } = {
        readingPositions: {
          99999: {
            chapterIndex: 3,
            chapterPage: 5,
            globalPage: 40,
            lastReadAt: '2026-09-01T00:00:00.000Z', // Older than lastReaderSyncAt
          },
        },
        readingProgress: { 99999: 40 },
        deletedPositionBookIds: [],
        dirtyPositionBookIds: [],
        lastReaderSyncAt: '2026-10-01T00:00:00.000Z',
        syncReadingPositionToCloud: vi.fn().mockResolvedValue(true),
      };

      await executeReaderCloudSync(
        'u-cap',
        () => state as never,
        (updater) => {
          const patch = typeof updater === 'function' ? updater(state as never) : updater;
          state = { ...state, ...patch };
        }
      );

      expect(firstOrderSpy).toHaveBeenCalledWith('last_read_at', { ascending: false });
      expect(secondaryOrderSpy).toHaveBeenCalledWith('book_id', { ascending: true });
      // Book 99999 outside the 5,000-row cap window MUST be preserved!
      expect(state.readingPositions[99999]).toBeDefined();
      expect(state.readingProgress[99999]).toBe(40);
    } finally {
      clientSpy.mockRestore();
      sessionSpy.mockRestore();
    }
  });

  it('covers executeFlushPendingPositions, executeClearCloudReadingPosition, and executeClearAllCloudVolumes offline/error/empty guards', async () => {
    const {
      executeFlushPendingPositions,
      executeClearCloudReadingPosition,
      executeClearAllCloudVolumes,
    } = await import('./reader-cloud-sync');
    const supabaseClientModule = await import('@/lib/supabase/client');
    const authModule = await import('@/stores/useAuthStore');

    // 1. Empty userId or offline short-circuits
    await executeFlushPendingPositions('', () => ({} as never), vi.fn());
    expect(await executeClearAllCloudVolumes('')).toBe(false);

    let sliceState = {
      readingPositions: {
        11: { chapterIndex: 1, chapterPage: 2, globalPage: 3, lastReadAt: '2026-10-01T00:00:00Z' },
        99: undefined as unknown,
      },
      readingProgress: { 11: 25 },
      dirtyPositionBookIds: [11, 99],
      deletedPositionBookIds: [] as number[],
    };
    const setSlice = (updater: unknown) => {
      const patch = typeof updater === 'function' ? (updater as (s: typeof sliceState) => Partial<typeof sliceState>)(sliceState) : updater;
      sliceState = { ...sliceState, ...(patch as Partial<typeof sliceState>) };
    };

    // 2. Offline flush & clears record tombstones without calling Supabase
    const origOnLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await executeClearCloudReadingPosition(11, 'u-off', setSlice as never);
    expect(sliceState.deletedPositionBookIds).toContain(11);
    expect(
      await executeClearAllCloudVolumes('u-off', { clearedBookIds: [22, -1], set: setSlice as never })
    ).toBe(false);
    expect(sliceState.deletedPositionBookIds).toContain(22);

    // 3. Online flush uploads dirty position & clears stale missing id, and handles delete errors
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    const sessionSpy = vi.spyOn(authModule, 'hasVerifiedCloudSyncSession').mockResolvedValue(true);
    const deleteEq2 = vi.fn().mockResolvedValue({ error: new Error('Delete err') });
    const clientSpy = vi.spyOn(supabaseClientModule, 'createClient').mockReturnValue({
      from: () => ({
        upsert: vi.fn().mockResolvedValue({ error: null }),
        delete: () => ({ eq: () => ({ eq: deleteEq2 }) }),
      }),
    } as never);

    try {
      await executeFlushPendingPositions('u-flush', () => sliceState as never, setSlice as never);
      expect(sliceState.dirtyPositionBookIds).toEqual([]);

      await executeClearCloudReadingPosition(33, 'u-flush', setSlice as never);
      expect(sliceState.deletedPositionBookIds).toContain(33);

      // executeClearAllCloudVolumes success & error paths
      clientSpy.mockReturnValueOnce({
        from: () => ({ delete: () => ({ eq: vi.fn().mockResolvedValue({ error: null }) }) }),
      } as never);
      expect(await executeClearAllCloudVolumes('u-flush')).toBe(true);

      clientSpy.mockReturnValueOnce({
        from: () => ({ delete: () => ({ eq: vi.fn().mockResolvedValue({ error: new Error('boom') }) }) }),
      } as never);
      expect(await executeClearAllCloudVolumes('u-flush', { clearedBookIds: [44], set: setSlice as never })).toBe(false);
      expect(sliceState.deletedPositionBookIds).toContain(44);
    } finally {
      if (origOnLine) Object.defineProperty(navigator, 'onLine', origOnLine);
      sessionSpy.mockRestore();
      clientSpy.mockRestore();
    }
  });
});

