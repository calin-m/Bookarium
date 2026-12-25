/**
 * @module src/lib/bounded-lru
 * @scope Shared bounded FIFO-LRU cache (`BoundedLruCache`), bounded Set eviction (`addBoundedSetEntry`), in-flight promise coalescers (`coalesceInFlight`, `coalesceInFlightWithLeader`), and typed `globalThis.__bookariumMetadataCache` accessor (`getSharedBookMetadataCache`).
 * @invariant Enforce strict `maxEntries` eviction on every `set()`, promote live hits to MRU tail on `get()`, evict expired entries deterministically via `isExpired`, anchor shared Maps/Sets directly as plain `Map`/`Set` instances on `globalThis` when `globalKey` is provided, and remove coalesced promises inside `.finally()` only when the stored promise still matches identity (`map.get(key) === promise`).
 * @rationale Consolidating 10 hand-rolled FIFO-LRU caches and ad-hoc in-flight coalescers into one zero-dependency module eliminates subtle eviction/identity-guard drift and removes untyped dual-interface `globalThis.__bookariumMetadataCache` coupling between catalog and content routes.
 * @adr ADR-080, ADR-086
 */

import type { GenericBookInput } from '@/lib/copyright-engine';

export const SHARED_BOOK_METADATA_CACHE_KEY = '__bookariumMetadataCache';
export const MAX_SHARED_BOOK_METADATA_ENTRIES = 1000;

export interface SharedBookMetadataCacheEntry {
  book: GenericBookInput;
  contentFormat?: 'txt' | 'epub' | 'html_zip' | 'none' | null;
  expiresAt: number;
}

export interface BoundedLruCacheOptions<V> {
  maxEntries: number;
  globalKey?: string;
  isExpired?: (value: V, now: number) => boolean;
}

/**
 * Retrieves or creates a plain `Map` pinned on `globalThis[globalKey]`.
 */
export function getAnchoredMap<K, V>(globalKey: string): Map<K, V> {
  const store = globalThis as Record<string, unknown>;
  const existing = store[globalKey];
  if (existing instanceof Map) {
    return existing as Map<K, V>;
  }
  const created = new Map<K, V>();
  store[globalKey] = created;
  return created;
}

/**
 * Retrieves or creates a plain `Set` pinned on `globalThis[globalKey]`.
 */
export function getAnchoredSet<T>(globalKey: string): Set<T> {
  const store = globalThis as Record<string, unknown>;
  const existing = store[globalKey];
  if (existing instanceof Set) {
    return existing as Set<T>;
  }
  const created = new Set<T>();
  store[globalKey] = created;
  return created;
}

/**
 * Adds a value to a `Set` while preserving MRU order and enforcing `maxEntries`.
 */
export function addBoundedSetEntry<T>(set: Set<T>, value: T, maxEntries: number): void {
  if (set.has(value)) {
    set.delete(value);
  } else if (set.size >= maxEntries) {
    const oldest = set.keys().next().value;
    if (oldest !== undefined) {
      set.delete(oldest);
    }
  }
  set.add(value);
}

/**
 * Bounded FIFO-LRU cache backed by a plain `Map<K, V>` (optionally anchored on `globalThis`).
 */
export class BoundedLruCache<K, V> {
  readonly map: Map<K, V>;
  private readonly maxEntries: number;
  private readonly isExpired?: (value: V, now: number) => boolean;

  constructor(options: BoundedLruCacheOptions<V>) {
    this.maxEntries = Math.max(1, options.maxEntries);
    this.isExpired = options.isExpired;
    this.map = options.globalKey ? getAnchoredMap<K, V>(options.globalKey) : new Map<K, V>();
  }

  get size(): number {
    return this.map.size;
  }

  /**
   * Reads an entry without modifying LRU recency or checking TTL expiry.
   */
  peek(key: K): V | undefined {
    return this.map.get(key);
  }

  /**
   * Returns `true` when `key` is present and unexpired (evicting expired entries without MRU refresh).
   */
  has(key: K, now = Date.now()): boolean {
    const entry = this.map.get(key);
    if (entry === undefined) return false;
    if (this.isExpired?.(entry, now)) {
      this.map.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Returns the cached value when present and unexpired, promoting it to the MRU tail.
   */
  get(key: K, now = Date.now()): V | undefined {
    const entry = this.map.get(key);
    if (entry === undefined) return undefined;
    if (this.isExpired?.(entry, now)) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  /**
   * Inserts or updates `key` at the MRU tail, evicting the oldest entry if at capacity.
   */
  set(key: K, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }

  delete(key: K): boolean {
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
  }
}

/**
 * Coalesces concurrent async factories sharing `key` and reports whether this caller initiated the flight.
 */
export function coalesceInFlightWithLeader<K, V>(
  inFlightMap: Map<K, Promise<V>>,
  key: K,
  factory: () => Promise<V>
): { promise: Promise<V>; isLeader: boolean } {
  const existing = inFlightMap.get(key);
  if (existing) {
    return { promise: existing, isLeader: false };
  }
  const promise = factory().finally(() => {
    if (inFlightMap.get(key) === promise) {
      inFlightMap.delete(key);
    }
  });
  inFlightMap.set(key, promise);
  return { promise, isLeader: true };
}

/**
 * Coalesces concurrent async factories sharing `key` into a single Promise identity (`p1 === p2`).
 */
export function coalesceInFlight<K, V>(
  inFlightMap: Map<K, Promise<V>>,
  key: K,
  factory: () => Promise<V>
): Promise<V> {
  return coalesceInFlightWithLeader(inFlightMap, key, factory).promise;
}

let sharedBookMetadataCacheInstance: BoundedLruCache<number, SharedBookMetadataCacheEntry> | null =
  null;

/**
 * Returns the canonical bounded LRU cache wrapping `globalThis.__bookariumMetadataCache`,
 * shared across catalog warming and `/api/books/content` copyright resolution.
 */
export function getSharedBookMetadataCache(): BoundedLruCache<
  number,
  SharedBookMetadataCacheEntry
> {
  if (!sharedBookMetadataCacheInstance) {
    sharedBookMetadataCacheInstance = new BoundedLruCache<number, SharedBookMetadataCacheEntry>({
      maxEntries: MAX_SHARED_BOOK_METADATA_ENTRIES,
      globalKey: SHARED_BOOK_METADATA_CACHE_KEY,
      isExpired: (entry, now) => entry.expiresAt <= now,
    });
  }
  return sharedBookMetadataCacheInstance;
}
