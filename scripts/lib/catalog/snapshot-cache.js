/**
 * @module scripts/lib/catalog/snapshot-cache
 * @scope Gzipped catalog snapshot cache, SHA-256 sidecar verification, and Two-Tier quote-pool diff helpers extracted from `scripts/sync-gutenberg-catalog.js`: `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, `extractCacheableBookRecord`, `computeSha256Hex`, `parseSha256SidecarText`, `isSha256TimingSafeEqual`, `loadCatalogSnapshotCache`, `saveCatalogSnapshotCache`, `computeCatalogQuotePoolDiff`.
 * @invariant Leaf module with zero sibling imports; verifies `.sha256` sidecars via `crypto.timingSafeEqual`, enforces `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES` (`256 MiB`) pre-write and decompression bounds, and preserves `PRIORITY_HERO_BOOK_ID_SET` priority ordering during quote-pool diff emission.
 * @rationale Keeps Lock #1 scalar literal declarations physically inside `scripts/sync-gutenberg-catalog.js` while isolating snapshot I/O and timing-safe digest logic for unit testing.
 * @adr ADR-074, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PRIORITY_HERO_BOOK_ID_SET } = require('../cli-common');

const DEFAULT_MIN_CATALOG_SIZE = 50000;
const DEFAULT_POPULAR_POOL = 500;
const DEFAULT_RECENT_POOL = 64;
const PROTECTED_HERO_BOOK_IDS = PRIORITY_HERO_BOOK_ID_SET;

const MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;

function extractCacheableBookRecord(book) {
  if (!book || !Number.isInteger(book.id) || book.id <= 0) return null;
  return {
    id: book.id,
    title: book.title || '',
    authors: Array.isArray(book.authors) ? book.authors : [],
    translators: Array.isArray(book.translators) ? book.translators : [],
    subjects: Array.isArray(book.subjects) ? book.subjects : [],
    bookshelves: Array.isArray(book.bookshelves) ? book.bookshelves : [],
    languages: Array.isArray(book.languages) ? book.languages : [],
    copyright: Boolean(book.copyright),
    download_count: typeof book.download_count === 'number' ? book.download_count : 0,
    max_author_death_year: book.max_author_death_year ?? null,
    min_author_birth_year: book.min_author_birth_year ?? null,
    content_format: typeof book.content_format === 'string' ? book.content_format : 'txt',
    ...(Array.isArray(book._pgFormats || book.pg_formats)
      ? { pg_formats: book._pgFormats || book.pg_formats }
      : {}),
  };
}

function computeSha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function parseSha256SidecarText(rawText) {
  if (typeof rawText !== 'string') return null;
  const match = rawText.match(/^\s*([a-f0-9]{64})(?:\s|$)/i);
  return match && match[1] ? match[1].toLowerCase() : null;
}

function isSha256TimingSafeEqual(expectedHex, actualHex) {
  if (
    typeof expectedHex !== 'string' ||
    typeof actualHex !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(expectedHex) ||
    !/^[a-f0-9]{64}$/i.test(actualHex)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex.toLowerCase(), 'hex'),
    Buffer.from(actualHex.toLowerCase(), 'hex')
  );
}

function loadCatalogSnapshotCache(cacheFilePath, options = {}) {
  const fsImpl = options.fsImpl || fs;
  const logger = options.logger || null;
  const checksumPath = options.sha256FilePath || `${cacheFilePath || ''}.sha256`;
  const emptyResult = {
    loaded: false,
    booksById: new Map(),
    candidatePoolIds: new Set(),
    checksumVerified: false,
    sha256: null,
  };

  if (!cacheFilePath || !fsImpl.existsSync(cacheFilePath)) {
    return emptyResult;
  }

  try {
    const rawBuf = fsImpl.readFileSync(cacheFilePath);
    const actualSha256 = computeSha256Hex(rawBuf);
    let checksumVerified = false;

    if (fsImpl.existsSync(checksumPath)) {
      const expectedSha256 = parseSha256SidecarText(fsImpl.readFileSync(checksumPath, 'utf8'));
      if (!expectedSha256 || !isSha256TimingSafeEqual(expectedSha256, actualSha256)) {
        if (logger) {
          logger.warn(
            `  ⚠ Security Warning: Snapshot cache SHA-256 verification failed for ${cacheFilePath} (expected ${expectedSha256 || 'invalid'}, got ${actualSha256}); discarding untrusted cache and falling back to live Supabase diff queries.`
          );
        }
        return emptyResult;
      }
      checksumVerified = true;
    } else if (options.requireChecksum) {
      if (logger) {
        logger.warn(
          `  ⚠ Security Warning: Missing mandatory .sha256 sidecar (${checksumPath}); refusing unverified cache and falling back to live Supabase diff queries.`
        );
      }
      return emptyResult;
    } else if (logger) {
      logger.warn(
        `  ⚠ Notice: Companion ${checksumPath} not found (legacy snapshot); continuing with gzip CRC/JSON validation until next publish.`
      );
    }

    const jsonStr = cacheFilePath.endsWith('.gz')
      ? zlib
          .gunzipSync(rawBuf, { maxOutputLength: MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES })
          .toString('utf8')
      : rawBuf.toString('utf8');
    const parsed = JSON.parse(jsonStr);
    const rawBooks = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.books)
        ? parsed.books
        : [];
    const booksById = new Map();
    for (const item of rawBooks) {
      const normalized = extractCacheableBookRecord(item);
      if (normalized) {
        booksById.set(normalized.id, normalized);
      }
    }
    const candidatePoolIds = new Set(
      parsed && Array.isArray(parsed.candidatePoolIds)
        ? parsed.candidatePoolIds.filter((id) => Number.isInteger(id) && id > 0)
        : []
    );

    if (booksById.size === 0) {
      return emptyResult;
    }

    if (logger) {
      const shaLabel = checksumVerified
        ? ` | sha256 verified (${actualSha256.slice(0, 12)})`
        : '';
      logger.log(
        `  ✔ Restored catalog snapshot cache (${booksById.size.toLocaleString()} books, ${candidatePoolIds.size} prior quote pool IDs${shaLabel}) from ${cacheFilePath}.`
      );
    }

    return {
      loaded: true,
      booksById,
      candidatePoolIds,
      checksumVerified,
      sha256: actualSha256,
    };
  } catch (err) {
    if (logger) {
      logger.warn(
        `  ⚠ Warning: Could not load catalog snapshot cache from ${cacheFilePath} (${err.message || err}); falling back to live Supabase diff queries.`
      );
    }
    return emptyResult;
  }
}

function saveCatalogSnapshotCache(cacheFilePath, booksById, candidatePoolIds = [], options = {}) {
  const fsImpl = options.fsImpl || fs;
  const logger = options.logger || null;
  const minCatalogSize =
    typeof options.minCatalogSize === 'number' ? options.minCatalogSize : DEFAULT_MIN_CATALOG_SIZE;

  if (!cacheFilePath || !(booksById instanceof Map)) {
    return { saved: false, skippedReason: 'missing-path-or-map', count: 0, sha256: null, sha256FilePath: null };
  }

  if (booksById.size < minCatalogSize) {
    if (logger) {
      logger.warn(
        `  ⚠ Skipping snapshot cache write: catalog count (${booksById.size.toLocaleString()}) is below safety floor (${minCatalogSize.toLocaleString()}).`
      );
    }
    return { saved: false, skippedReason: 'below-min-catalog-floor', count: booksById.size, sha256: null, sha256FilePath: null };
  }

  const booksArray = [];
  for (const book of booksById.values()) {
    const clean = extractCacheableBookRecord(book);
    if (clean) booksArray.push(clean);
  }
  booksArray.sort((a, b) => a.id - b.id);

  const poolArray = Array.from(candidatePoolIds instanceof Set ? candidatePoolIds : candidatePoolIds || [])
    .filter((id) => Number.isInteger(id) && id > 0);

  const payload = JSON.stringify({
    version: 1,
    updatedAt: new Date().toISOString(),
    candidatePoolIds: poolArray,
    books: booksArray,
  });

  const maxUncompressedBytes =
    typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
      ? options.maxUncompressedBytes
      : MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES;
  const uncompressedBytes = Buffer.byteLength(payload, 'utf8');
  if (uncompressedBytes > maxUncompressedBytes) {
    throw new RangeError(
      `Catalog snapshot payload (${uncompressedBytes} bytes) exceeds MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES (${maxUncompressedBytes} bytes).`
    );
  }

  const outBuffer = cacheFilePath.endsWith('.gz')
    ? zlib.gzipSync(Buffer.from(payload, 'utf8'))
    : Buffer.from(payload, 'utf8');
  const sha256 = computeSha256Hex(outBuffer);
  const sha256FilePath = `${cacheFilePath}.sha256`;

  const tmpPath = `${cacheFilePath}.tmp`;
  fsImpl.writeFileSync(tmpPath, outBuffer);
  fsImpl.renameSync(tmpPath, cacheFilePath);

  const tmpShaPath = `${sha256FilePath}.tmp`;
  fsImpl.writeFileSync(tmpShaPath, `${sha256}  ${path.basename(cacheFilePath)}\n`, 'utf8');
  fsImpl.renameSync(tmpShaPath, sha256FilePath);

  if (logger) {
    const sizeMb = (outBuffer.length / (1024 * 1024)).toFixed(2);
    logger.log(
      `  ✔ Saved catalog snapshot cache (${booksArray.length.toLocaleString()} books, ${sizeMb} MB, sha256:${sha256.slice(0, 12)}) to ${cacheFilePath} (+ .sha256 sidecar).`
    );
  }

  return { saved: true, skippedReason: null, count: booksArray.length, sha256, sha256FilePath };
}

function computeCatalogQuotePoolDiff(booksById, previousCandidatePoolIds = new Set(), options = {}) {
  const fsImpl = options.fsImpl || fs;
  const logger = options.logger || null;
  const popularPoolLimit =
    typeof options.popularPool === 'number' && options.popularPool > 0
      ? options.popularPool
      : DEFAULT_POPULAR_POOL;
  const recentPoolLimit =
    typeof options.recentPool === 'number' && options.recentPool >= 0
      ? options.recentPool
      : DEFAULT_RECENT_POOL;

  const isEligibleCatalogBook = (row) =>
    row &&
    Number.isInteger(row.id) &&
    row.copyright !== true &&
    (!row.media_type || row.media_type === 'Text') &&
    (!row.content_format || row.content_format === 'txt');

  const isEligibleEnglishBook = (row) =>
    isEligibleCatalogBook(row) &&
    (!Array.isArray(row.languages) || row.languages.length === 0 || row.languages.includes('en'));

  const allBooks = booksById instanceof Map ? Array.from(booksById.values()) : Array.isArray(booksById) ? booksById : [];

  const popularData = allBooks
    .filter(isEligibleEnglishBook)
    .sort((a, b) => {
      const aHero = PROTECTED_HERO_BOOK_IDS.has(a.id) ? 1 : 0;
      const bHero = PROTECTED_HERO_BOOK_IDS.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    })
    .slice(0, popularPoolLimit)
    .map(extractCacheableBookRecord)
    .filter(Boolean);

  let recentData = [];
  let minRecentHorizonId = null;
  if (recentPoolLimit > 0) {
    const recentScanLimit = Math.max(recentPoolLimit * 5, 320);
    const sortedByIdDesc = [...allBooks]
      .filter((r) => r && Number.isInteger(r.id) && r.id > 0)
      .sort((a, b) => b.id - a.id);
    const recentScanSlice = sortedByIdDesc.slice(0, recentScanLimit);
    const validRecentScanIds = recentScanSlice.map((r) => r.id);
    if (validRecentScanIds.length > 0) {
      const maxRecentId = Math.max(...validRecentScanIds);
      minRecentHorizonId = Math.max(1, Math.min(Math.min(...validRecentScanIds), maxRecentId - 5000));
    }
    recentData = recentScanSlice
      .filter(isEligibleCatalogBook)
      .slice(0, recentPoolLimit)
      .map(extractCacheableBookRecord)
      .filter(Boolean);
  }

  const popularPoolIds = popularData.map((r) => r.id);
  const recentPoolIds = recentData.map((r) => r.id);
  const candidatePoolSet = new Set([...popularPoolIds, ...recentPoolIds]);
  const candidatePoolIds = Array.from(candidatePoolSet);

  const prevSet =
    previousCandidatePoolIds instanceof Set
      ? previousCandidatePoolIds
      : new Set(Array.isArray(previousCandidatePoolIds) ? previousCandidatePoolIds : []);

  const promotedIds =
    prevSet.size > 0
      ? candidatePoolIds.filter((id) => !prevSet.has(id))
      : [...candidatePoolIds];
  const demotedIds =
    prevSet.size > 0
      ? Array.from(prevSet).filter((id) => Number.isInteger(id) && id > 0 && !candidatePoolSet.has(id))
      : [];

  const diffPayload = {
    updatedAt: new Date().toISOString(),
    candidatePoolIds,
    popularPoolIds,
    recentPoolIds,
    promotedIds,
    demotedIds,
    minRecentHorizonId,
    popularData,
    recentData,
  };

  if (options.diffOutputPath) {
    fsImpl.writeFileSync(options.diffOutputPath, JSON.stringify(diffPayload, null, 2), 'utf8');
    if (logger) {
      logger.log(
        `  ✔ Wrote Two-Tier quote pool diff (${candidatePoolIds.length} pool IDs, ${promotedIds.length} promoted, ${demotedIds.length} demoted) to ${options.diffOutputPath}.`
      );
    }
  }

  return diffPayload;
}

module.exports = {
  MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES,
  extractCacheableBookRecord,
  computeSha256Hex,
  parseSha256SidecarText,
  isSha256TimingSafeEqual,
  loadCatalogSnapshotCache,
  saveCatalogSnapshotCache,
  computeCatalogQuotePoolDiff,
};
