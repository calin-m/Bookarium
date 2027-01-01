/**
 * Lightweight, zero-dependency in-memory sliding window rate limiter.
 * Protects upstream public domain APIs without requiring external services or API keys.
 *
 * @module src/lib/rate-limiter
 * @scope Route-mode-scoped sliding-window rate limiters (`booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, `clientErrorsRateLimiter`) anchored on `globalThis`.
 * @invariant Anchor singleton limiters (`booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, `clientErrorsRateLimiter`) on `globalThis` with bounded `maxKeys` capacity, MRU retention for active keys, and throttled `pruneStaleRecords` eviction (`>= 10_000ms` at capacity before O(1) oldest-key fallback) to prevent unbounded memory growth.
 * @invariant Keep `bookContentRateLimiter`, `bookContentUnverifiedRateLimiter`, `bookCardRateLimiter`, `bookCoverRateLimiter`, `dictionaryRateLimiter`, `booksApiRateLimiter`, `catalogTaxonomiesRateLimiter`, `profileCardRateLimiter`, `profileDirectoryRateLimiter`, `profileRevalidateRateLimiter`, `authCallbackRateLimiter`, and `clientErrorsRateLimiter` buckets isolated so taxonomy, cover, card, dictionary, contextless probe, profile-directory, profile-revalidation, auth-callback, or client-error bursts never starve verified reader text or catalog search requests.
 * @rationale Zero-dependency `globalThis` persistence preserves quota tracking across hot reloads and warm serverless invocations without requiring external Redis infrastructure.
 * @adr ADR-016, ADR-022, ADR-033, ADR-080
 */

interface RateLimitRecord {
  timestamps: number[];
}

export interface RateLimitOptions {
  windowMs?: number; // Time window in milliseconds (default: 60,000ms / 1 min)
  maxRequests?: number; // Max requests allowed within window (default: 60)
  maxKeys?: number; // Maximum tracked keys in memory to prevent unbounded Map growth (default: 10,000)
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
}

export class InMemoryRateLimiter {
  private records = new Map<string, RateLimitRecord>();
  private windowMs: number;
  private maxRequests: number;
  private maxKeys: number;
  private lastCleanup: number = Date.now();

  constructor(options: RateLimitOptions = {}) {
    this.windowMs = options.windowMs ?? 60_000;
    this.maxRequests = options.maxRequests ?? 60;
    this.maxKeys = options.maxKeys ?? 10_000;
  }

  /**
   * Evaluates whether a given key (e.g. client IP or route identifier) is rate limited.
   */
  public check(key: string): RateLimitResult {
    const now = Date.now();
    this.cleanupOldEntries(now);

    let record = this.records.get(key);
    if (!record) {
      if (this.records.size >= this.maxKeys) {
        if (now - this.lastCleanup >= 10_000) {
          this.lastCleanup = now;
          this.pruneStaleRecords(now);
        }
        if (this.records.size >= this.maxKeys) {
          const oldestKey = this.records.keys().next().value;
          if (oldestKey !== undefined) {
            this.records.delete(oldestKey);
          }
        }
      }
      record = { timestamps: [] };
      this.records.set(key, record);
    } else {
      // Refresh active keys to MRU tail so rotating-IP floods cannot evict throttled abusers early.
      this.records.delete(key);
      this.records.set(key, record);
    }

    // Filter out timestamps outside the sliding window
    const windowStart = now - this.windowMs;
    record.timestamps = record.timestamps.filter((ts) => ts > windowStart);

    if (record.timestamps.length >= this.maxRequests) {
      const oldestInWindow = record.timestamps[0] || now;
      const resetMs = Math.max(0, oldestInWindow + this.windowMs - now);

      return {
        success: false,
        limit: this.maxRequests,
        remaining: 0,
        resetMs,
      };
    }

    // Record this request
    record.timestamps.push(now);

    return {
      success: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - record.timestamps.length),
      resetMs: this.windowMs,
    };
  }

  /**
   * Resets rate limit records (useful for testing or manual administrative reset).
   */
  public reset(): void {
    this.records.clear();
  }

  private cleanupOldEntries(now: number): void {
    // Run garbage collection at most once every 30 seconds
    if (now - this.lastCleanup < 30_000) return;
    this.lastCleanup = now;
    this.pruneStaleRecords(now);
  }

  private pruneStaleRecords(now: number): void {
    const windowStart = now - this.windowMs;
    for (const [key, record] of this.records.entries()) {
      record.timestamps = record.timestamps.filter((ts) => ts > windowStart);
      if (record.timestamps.length === 0) {
        this.records.delete(key);
      }
    }
  }
}

// Global singleton rate limiters anchored on globalThis to preserve sliding-window buckets
// across Next.js hot reloads and warm server worker invocations.
const globalForRateLimiters = globalThis as typeof globalThis & {
  __bookariumBooksApiRateLimiter?: InMemoryRateLimiter;
  __bookariumCatalogTaxonomiesRateLimiter?: InMemoryRateLimiter;
  __bookariumBookContentRateLimiter?: InMemoryRateLimiter;
  __bookariumBookContentUnverifiedRateLimiter?: InMemoryRateLimiter;
  __bookariumBookCardRateLimiter?: InMemoryRateLimiter;
  __bookariumBookCoverRateLimiter?: InMemoryRateLimiter;
  __bookariumDictionaryRateLimiter?: InMemoryRateLimiter;
  __bookariumProfileCardRateLimiter?: InMemoryRateLimiter;
  __bookariumProfileDirectoryRateLimiter?: InMemoryRateLimiter;
  __bookariumProfileRevalidateRateLimiter?: InMemoryRateLimiter;
  __bookariumAuthCallbackRateLimiter?: InMemoryRateLimiter;
  __bookariumClientErrorsRateLimiter?: InMemoryRateLimiter;
};

export const booksApiRateLimiter =
  globalForRateLimiters.__bookariumBooksApiRateLimiter ??
  (globalForRateLimiters.__bookariumBooksApiRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 60, // 60 catalog / translations requests/minute
  }));

export const catalogTaxonomiesRateLimiter =
  globalForRateLimiters.__bookariumCatalogTaxonomiesRateLimiter ??
  (globalForRateLimiters.__bookariumCatalogTaxonomiesRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 60, // 60 taxonomy & author-stats requests/minute (isolated from /api/books)
  }));

export const bookContentRateLimiter =
  globalForRateLimiters.__bookariumBookContentRateLimiter ??
  (globalForRateLimiters.__bookariumBookContentRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 25, // 25 verified browser full-text requests/minute
  }));

export const bookContentUnverifiedRateLimiter =
  globalForRateLimiters.__bookariumBookContentUnverifiedRateLimiter ??
  (globalForRateLimiters.__bookariumBookContentUnverifiedRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 8, // 8 contextless headerless plain-text requests/minute
  }));

export const bookCardRateLimiter =
  globalForRateLimiters.__bookariumBookCardRateLimiter ??
  (globalForRateLimiters.__bookariumBookCardRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 20, // 20 CPU-rendered OpenGraph PNG cards/minute
  }));

export const bookCoverRateLimiter =
  globalForRateLimiters.__bookariumBookCoverRateLimiter ??
  (globalForRateLimiters.__bookariumBookCoverRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 90, // 90 cover thumbnail fetches/minute (covers multi-page cold browsing)
  }));

export const dictionaryRateLimiter =
  globalForRateLimiters.__bookariumDictionaryRateLimiter ??
  (globalForRateLimiters.__bookariumDictionaryRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 60, // 60 prefix-shard dictionary lookups/minute per IP/subnet
  }));

export const profileCardRateLimiter =
  globalForRateLimiters.__bookariumProfileCardRateLimiter ??
  (globalForRateLimiters.__bookariumProfileCardRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 20, // 20 CPU-rendered OpenGraph scholar profile PNG cards/minute
  }));

export const profileDirectoryRateLimiter =
  globalForRateLimiters.__bookariumProfileDirectoryRateLimiter ??
  (globalForRateLimiters.__bookariumProfileDirectoryRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 60, // 60 public scholar directory page fetches/minute per IP/subnet
  }));

export const profileRevalidateRateLimiter =
  globalForRateLimiters.__bookariumProfileRevalidateRateLimiter ??
  (globalForRateLimiters.__bookariumProfileRevalidateRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 20, // 20 authenticated scholar profile cache invalidations/minute
  }));

export const authCallbackRateLimiter =
  globalForRateLimiters.__bookariumAuthCallbackRateLimiter ??
  (globalForRateLimiters.__bookariumAuthCallbackRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 15, // 15 OAuth/OTP callback exchanges/minute per IP/subnet
  }));

export const clientErrorsRateLimiter =
  globalForRateLimiters.__bookariumClientErrorsRateLimiter ??
  (globalForRateLimiters.__bookariumClientErrorsRateLimiter = new InMemoryRateLimiter({
    windowMs: 60_000,
    maxRequests: 10, // 10 sanitized first-party client crash beacons/minute per IP/subnet
  }));

