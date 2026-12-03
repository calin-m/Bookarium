import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  BoundedLruCache,
  addBoundedSetEntry,
  coalesceInFlight,
  coalesceInFlightWithLeader,
  getAnchoredMap,
  getAnchoredSet,
  getSharedBookMetadataCache,
  SHARED_BOOK_METADATA_CACHE_KEY,
} from './bounded-lru';

describe('bounded-lru', () => {
  afterEach(() => {
    const store = globalThis as Record<string, unknown>;
    delete store.__testBoundedLruMap;
    delete store.__testBoundedLruSet;
    getSharedBookMetadataCache().clear();
  });

  it('enforces maxEntries FIFO-LRU eviction and refreshes recency on get()', () => {
    const cache = new BoundedLruCache<string, number>({ maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);

    // Promote 'a' to MRU tail so 'b' becomes oldest
    expect(cache.get('a')).toBe(1);

    cache.set('c', 3);
    expect(cache.size).toBe(2);
    expect(cache.peek('b')).toBeUndefined();
    expect(cache.peek('a')).toBe(1);
    expect(cache.peek('c')).toBe(3);

    // Updating an existing key refreshes its position without evicting another entry
    cache.set('a', 10);
    expect(cache.size).toBe(2);
    expect(cache.peek('a')).toBe(10);
    expect(cache.delete('a')).toBe(true);
    expect(cache.size).toBe(1);
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('evicts expired entries on get() and has() without returning stale values', () => {
    const cache = new BoundedLruCache<string, { value: string; expiresAt: number }>({
      maxEntries: 4,
      isExpired: (entry, now) => entry.expiresAt <= now,
    });

    cache.set('fresh', { value: 'ok', expiresAt: 2000 });
    cache.set('stale', { value: 'old', expiresAt: 1000 });

    expect(cache.has('missing', 1500)).toBe(false);
    expect(cache.has('fresh', 1500)).toBe(true);
    expect(cache.has('stale', 1500)).toBe(false);
    expect(cache.peek('stale')).toBeUndefined();

    cache.set('stale2', { value: 'old2', expiresAt: 1000 });
    expect(cache.get('stale2', 1500)).toBeUndefined();
    expect(cache.peek('stale2')).toBeUndefined();
    expect(cache.get('fresh', 1500)?.value).toBe('ok');
  });

  it('anchors plain Map and Set instances on globalThis and bounds Set growth', () => {
    const mapA = getAnchoredMap<string, number>('__testBoundedLruMap');
    const mapB = getAnchoredMap<string, number>('__testBoundedLruMap');
    expect(mapA).toBe(mapB);
    expect(mapA).toBeInstanceOf(Map);

    const cache = new BoundedLruCache<string, number>({
      maxEntries: 2,
      globalKey: '__testBoundedLruMap',
    });
    cache.set('k1', 42);
    expect(mapA.get('k1')).toBe(42);

    const setA = getAnchoredSet<number>('__testBoundedLruSet');
    const setB = getAnchoredSet<number>('__testBoundedLruSet');
    expect(setA).toBe(setB);
    addBoundedSetEntry(setA, 1, 2);
    addBoundedSetEntry(setA, 2, 2);
    addBoundedSetEntry(setA, 1, 2); // refresh 1 so 2 is oldest
    addBoundedSetEntry(setA, 3, 2);
    expect(Array.from(setA)).toEqual([1, 3]);
  });

  it('coalesces concurrent in-flight promises with identical reference and identity-checked cleanup', async () => {
    const map = new Map<string, Promise<string>>();
    let resolveFlight!: (value: string) => void;
    const factory = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveFlight = resolve;
        })
    );

    const first = coalesceInFlightWithLeader(map, 'book:1342', factory);
    const second = coalesceInFlightWithLeader(map, 'book:1342', factory);
    const third = coalesceInFlight(map, 'book:1342', factory);

    expect(first.isLeader).toBe(true);
    expect(second.isLeader).toBe(false);
    expect(first.promise).toBe(second.promise);
    expect(third).toBe(first.promise);
    expect(factory).toHaveBeenCalledTimes(1);

    resolveFlight('pride-and-prejudice');
    await expect(first.promise).resolves.toBe('pride-and-prejudice');
    expect(map.has('book:1342')).toBe(false);

    // Ensure .finally() does not delete a newer replacement flight
    let resolveOld!: (v: string) => void;
    const pOld = coalesceInFlight(
      map,
      'swap',
      () =>
        new Promise<string>((resolve) => {
          resolveOld = resolve;
        })
    );
    const pReplacement = Promise.resolve('new');
    map.set('swap', pReplacement);
    resolveOld('old');
    await pOld;
    expect(map.get('swap')).toBe(pReplacement);
  });

  it('shares globalThis.__bookariumMetadataCache via getSharedBookMetadataCache', () => {
    const shared = getSharedBookMetadataCache();
    shared.set(1342, {
      book: { id: 1342, title: 'Pride and Prejudice', copyright: false },
      expiresAt: Date.now() + 60_000,
    });
    const rawGlobal = (globalThis as Record<string, unknown>)[
      SHARED_BOOK_METADATA_CACHE_KEY
    ] as Map<number, unknown>;
    expect(rawGlobal).toBeInstanceOf(Map);
    expect(rawGlobal.has(1342)).toBe(true);
    expect(shared.get(1342)?.book.title).toBe('Pride and Prejudice');
  });
});
