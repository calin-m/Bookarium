/**
 * @module scripts/sync-r2-assets
 * @scope Automated Cloudflare R2 delta synchronization and backfill engine managing `books/<id>.txt.gz`, multi-format fallback archives (`books/<id>.epub`, `books/<id>.html.zip`), `covers/<id>.jpg`, and missing-asset/oversized cooldown state `_meta/r2-sync-state.json.gz` via zero-dependency AWS Signature V4 S3 calls and targeted multi-host `rsync --files-from` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` + Windows `wsl-rsync`) with zero bulk HTTPS mirror scraping.
 * @invariant Unconditionally enforce `copyright !== true` (`Rule 2/4`) on all R2 uploads and fail closed on manual `--ids=` runs whenever catalog metadata (snapshot or Supabase) is missing or an ID is absent from verified `eligibleBooks` (`skippedUnverifiedIds`, never synthesizing `{ copyright: false }`), enforce `MIN_ACTIVE_CATALOG_FOR_PRUNE` before pruning withdrawn IDs across all `BOOK_OBJECT_KEY_REGEX` extensions (`.txt.gz`, `.epub`, `.html.zip`, bounded by `DEFAULT_MAX_PRUNE_PER_RUN` unless `--force-prune`), fail fast via `assertValidR2ConfigIfPresent` on partial or malformed `R2_*` configs while exiting `0` cleanly when all `R2_*` variables are unset, prevent transient `_meta/r2-sync-state.json.gz` read errors or `rsync` transport faults from wiping/poisoning 90-day missing cooldowns (union-merging remote state before writes and flushing state cleanly in `try ... finally` alongside mid-batch `isOverBudget` checks), rotate failing `rsync` batches across `RSYNC_HOSTS` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`) via `resolveRsyncHostOrder` (`--rsync-host=auto|aleph|ibiblio`) and automatically promote `aleph.gutenberg.org` under `--rsync-host=auto` via `--list-only --no-motd` `pg_catalog.csv.gz` freshness probing (`probeRsyncFeedMetadata` / `rankFeedHostsByFreshness`) whenever strictly newer, validate `manifestFile`/`remoteSource` operands + emit `--` end-of-options and `--max-size=` transfer bounds (`MAX_R2_COVER_BYTES` on covers-only Pass 1, `MAX_RSYNC_TEXT_WIRE_BYTES` on text passes, `MAX_R2_ARCHIVE_BYTES` on Pass 3) paired with pre-read `stat.size` checks (`readVerifiedLocalBatchFileStatus`) and Markdown table escaping in `$GITHUB_STEP_SUMMARY`, honor `--formats`, `--auto-fallback` / `--no-auto-fallback`, `--format-report-out`, and `!hasTxtInR2` anti-bloat guards while gating both Pass 1/2 `.txt` probes (bypassed on `--force`/`--recheck-missing`) and Pass 3 rich fallback independently on RDF `pg_formats` + `unrecoverableTexts` (90-day cooldown bypassed by `--force`/`--recheck-missing`), sub-chunking Pass 3 at `RICH_FALLBACK_BATCH_SIZE` (`25`), skipping empty Pass 1 `manifest.txt` handshakes, streaming `rsync --progress` telemetry into `cli-progress.js` heartbeats + per-book stdout status lines, and reporting accurate `Readable Catalog` + `Catalog Metadata Cache` + per-format deletion telemetry alongside `content_format = 'none'` reconciliation on oversized `.txt`-only misses while capping rich fallback archives at `MAX_R2_ARCHIVE_BYTES` with `isValidZipBuffer` (`PK\x03\x04` magic-byte) verification, request canonical `pg<id>.txt` (dropping retired `pg<id>.txt.utf8`) in `::gutenberg-epub` manifests and normalize legacy non-UTF-8 text payloads via `normalizeTextBufferToUtf8` (`windows-1252` -> UTF-8, re-enforcing `MAX_R2_BOOK_BYTES`) before gzipping, require native or WSL `rsync` cleanly inside `resolveTransferEngine` (zero HTTPS mirror scraping fallback), parallelize `putR2Object` writes via `DEFAULT_R2_PUT_CONCURRENCY` (`8`), emit conditional purge tags (`--purge-tags-file`) strictly for deleted or `--force`-overwritten assets, fail non-zero via `shouldFailR2SyncRun` on total or `>= 50%` infrastructure failures, decode `ListObjectsV2` XML entities in a single pass via `XML_ENTITY_MAP` (`CWE-116` safe), validate R2 endpoints strictly via `isAllowedR2EndpointUrl` with `redirect: 'manual'` and bounded payload limits (`MAX_R2_BOOK_BYTES`, `MAX_R2_ARCHIVE_BYTES`, `MAX_R2_COVER_BYTES`), and invoke `rsync`/`wsl` strictly with `{ shell: false }`.
 * @rationale Scanning private R2 prefixes with `ListObjectsV2` consumes ~157 Class A operations across ~78,000 books without requiring SQL indexes, sharing zero-dependency SigV4 transport helpers in `scripts/lib/r2-sigv4.js`, targeted `rsync --files-from` with automatic multi-host failover (`ftp.ibiblio.org` fastest primary to `aleph.gutenberg.org` failover, or `--rsync-host=aleph` when pinned) requesting canonical `pg<id>.txt` and normalizing legacy `ISO-8859-1`/`Windows-1252` fallback texts to UTF-8 complies strictly with Project Gutenberg Robot Access & Mirroring policies without bulk HTTP requests or browser mojibake, state read-fail guards + union merges prevent concurrent `catalog-sync`/`r2-sync` cooldown corruption, and prioritizing `PRIORITY_HERO_BOOK_IDS` followed by `download_count DESC` accelerates Quote Pool and classic asset readiness.
 * @adr ADR-083, ADR-084, ADR-085, ADR-089
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn, spawnSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');
const {
  PRIORITY_HERO_BOOK_IDS,
  PRIORITY_HERO_BOOK_ID_SET,
  loadEnv,
  escapeMarkdownCell,
  appendStepSummary,
} = require('./lib/cli-common');
const {
  R2_DEFAULT_TIMEOUT_MS,
  MAX_R2_BOOK_BYTES,
  MAX_R2_ARCHIVE_BYTES,
  DEFAULT_R2_PUT_CONCURRENCY,
  XML_ENTITY_MAP,
  isHtmlPayload,
  isAllowedR2EndpointUrl,
  getR2Config,
  isR2Configured,
  assertValidR2ConfigIfPresent,
  sha256Hex,
  signR2Request,
  readBoundedBuffer,
  unescapeXmlEntities,
  parseListObjectsV2Xml,
  fetchR2WithTimeout,
  listR2PrefixKeys,
  listR2PrefixIds,
  fetchBookTextFromR2,
  runWithConcurrency,
} = require('./lib/r2-sigv4');
const {
  formatDuration,
  createCliProgressReporter,
} = require('./lib/cli-progress');
const {
  RSYNC_HOSTS,
  RSYNC_HOST_OPTIONS,
  extractRsyncHost,
  resolveRsyncHostOrder,
  buildRsyncSourcesForOrder,
  resolveTransferEngine,
  isRsyncTransportError,
  probeRsyncFeedMetadata,
  rankFeedHostsByFreshness,
  parseRsyncProgressLine,
} = require('./lib/gutenberg-rsync');

const MAX_R2_COVER_BYTES = 2 * 1024 * 1024;
const MAX_R2_STATE_BYTES = 8 * 1024 * 1024;
const MAX_RSYNC_TEXT_WIRE_BYTES = 32 * 1024 * 1024;
const MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES = 128 * 1024 * 1024;
const UTF8_FATAL_DECODER = new TextDecoder('utf-8', { fatal: true });
const WINDOWS_1252_DECODER = new TextDecoder('windows-1252', { fatal: false });

function normalizeTextBufferToUtf8(rawBuffer) {
  if (!Buffer.isBuffer(rawBuffer) || rawBuffer.byteLength === 0) {
    return { buffer: rawBuffer, transcodedFrom: null };
  }
  try {
    UTF8_FATAL_DECODER.decode(rawBuffer);
    return { buffer: rawBuffer, transcodedFrom: null };
  } catch {
    const decoded = WINDOWS_1252_DECODER.decode(rawBuffer);
    return {
      buffer: Buffer.from(decoded, 'utf8'),
      transcodedFrom: 'windows-1252',
    };
  }
}

function isValidJpegBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.byteLength >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  );
}

function isValidZipBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.byteLength >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

const BOOK_OBJECT_KEY_REGEX = /^books\/(\d+)\.(txt\.gz|epub|html\.zip)$/;

async function scanR2BookInventory(r2Config, options = {}) {
  const result = await listR2PrefixKeys(r2Config, 'books/', options);
  const ids = new Set();
  const txtIds = new Set();
  const epubIds = new Set();
  const htmlZipIds = new Set();
  const keysById = new Map();

  for (const obj of result.objects || []) {
    const m = String(obj.key || '').match(BOOK_OBJECT_KEY_REGEX);
    if (!m || !m[1]) continue;
    const id = parseInt(m[1], 10);
    if (!Number.isInteger(id) || id <= 0) continue;
    ids.add(id);
    const ext = m[2];
    if (ext === 'txt.gz') txtIds.add(id);
    else if (ext === 'epub') epubIds.add(id);
    else if (ext === 'html.zip') htmlZipIds.add(id);
    const list = keysById.get(id) || [];
    list.push(obj.key);
    keysById.set(id, list);
  }

  return {
    ids,
    txtIds,
    epubIds,
    htmlZipIds,
    keysById,
    keyCount: result.keyCount,
    apiCalls: result.apiCalls,
  };
}

function readVerifiedLocalBatchFileStatus(batchDir, targetPath, fsImpl = fs, maxBytes = null) {
  if (!targetPath || !fsImpl.existsSync(targetPath)) {
    return { status: 'missing' };
  }
  if (typeof fsImpl.lstatSync === 'function') {
    const stat = fsImpl.lstatSync(targetPath);
    if (!stat || (typeof stat.isSymbolicLink === 'function' && stat.isSymbolicLink())) {
      return { status: 'missing' };
    }
    if (typeof stat.isFile === 'function' && !stat.isFile()) {
      return { status: 'missing' };
    }
    if (
      typeof maxBytes === 'number' &&
      maxBytes > 0 &&
      typeof stat.size === 'number' &&
      stat.size > maxBytes
    ) {
      return { status: 'oversized', size: stat.size };
    }
  }
  if (typeof fsImpl.realpathSync === 'function') {
    const realBase = fsImpl.realpathSync(batchDir);
    const realTarget = fsImpl.realpathSync(targetPath);
    if (realTarget !== realBase && !realTarget.startsWith(`${realBase}${path.sep}`)) {
      return { status: 'missing' };
    }
  }
  const buffer = fsImpl.readFileSync(targetPath);
  if (
    typeof maxBytes === 'number' &&
    maxBytes > 0 &&
    buffer &&
    typeof buffer.byteLength === 'number' &&
    buffer.byteLength > maxBytes
  ) {
    return { status: 'oversized', size: buffer.byteLength };
  }
  return { status: 'ok', buffer };
}

function readVerifiedLocalBatchFile(batchDir, targetPath, fsImpl = fs) {
  const res = readVerifiedLocalBatchFileStatus(batchDir, targetPath, fsImpl, null);
  return res.status === 'ok' ? res.buffer : null;
}
const DEFAULT_MISSING_RECHECK_DAYS = 90;
const RSYNC_BATCH_SIZE = 200;
const RICH_FALLBACK_BATCH_SIZE = 25;
const R2_MIN_ATTEMPTS_FOR_RATIO_FAIL = 5;
const R2_MAX_FAILURE_RATIO = 0.5;
const DEFAULT_MAX_PRUNE_PER_RUN = 500;
const MIN_ACTIVE_CATALOG_FOR_PRUNE = 50_000;
const FULL_LEDGER_THRESHOLD = 100;
const BULK_LEDGER_PREVIEW_ROWS = 50;
const RSYNC_PARTIAL_VANISHED_CODES = new Set([0, 23, 24]);

const RSYNC_EPUB_SOURCE = `${RSYNC_HOSTS.aleph}::gutenberg-epub`;
const RSYNC_MAIN_SOURCE = `${RSYNC_HOSTS.aleph}::gutenberg`;
const RSYNC_IBIBLIO_EPUB_SOURCE = `${RSYNC_HOSTS.ibiblio}::gutenberg-epub`;
const RSYNC_IBIBLIO_MAIN_SOURCE = `${RSYNC_HOSTS.ibiblio}::gutenberg`;

function buildGutenbergPathDir(id) {
  const digits = String(id).trim();
  if (digits.length <= 1) return `0/${digits}`;
  return `${digits.slice(0, -1).split('').join('/')}/${digits}`;
}

/**
 * Canonical 27 Hero & Editorial Classic Book IDs (`FEATURED_HERO_BOOKS` in `src/config/featured-books.ts`).
 * Prioritized first ahead of `download_count DESC` so classics and Quote Pool volumes populate R2 first.
 */
// PRIORITY_HERO_BOOK_IDS & PRIORITY_HERO_BOOK_ID_SET imported from ./lib/cli-common

async function putR2Object(config, key, bodyBuffer, contentType, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const payloadHash = sha256Hex(bodyBuffer);
  const signed = signR2Request({
    config,
    method: 'PUT',
    key,
    payloadHash,
    contentType,
  });

  const { response, clearTimer } = await fetchR2WithTimeout({
    url: signed.url,
    method: 'PUT',
    headers: signed.headers,
    body: bodyBuffer,
    fetchFn,
    timeoutMs,
  });

  try {
    if (response.body && typeof response.body.cancel === 'function') {
      await response.body.cancel().catch(() => {});
    }
    if (!response.ok) {
      throw new Error(`R2 PutObject (${key}) returned HTTP ${response.status}`);
    }
    return { key, bytes: bodyBuffer.byteLength };
  } finally {
    clearTimer?.();
  }
}

async function deleteR2Object(config, key, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const signed = signR2Request({
    config,
    method: 'DELETE',
    key,
  });

  const { response, clearTimer } = await fetchR2WithTimeout({
    url: signed.url,
    method: 'DELETE',
    headers: signed.headers,
    fetchFn,
    timeoutMs,
  });

  try {
    if (response.body && typeof response.body.cancel === 'function') {
      await response.body.cancel().catch(() => {});
    }
    if (response.status !== 404 && !response.ok) {
      throw new Error(`R2 DeleteObject (${key}) returned HTTP ${response.status}`);
    }
    return { key, deleted: true };
  } finally {
    clearTimer?.();
  }
}

const SYNC_STATE_OBJECT_KEY = '_meta/r2-sync-state.json.gz';

function pruneExpiredStateEntries(entries, nowMs, recheckDays = DEFAULT_MISSING_RECHECK_DAYS) {
  const ttlMs = Math.max(1, recheckDays) * 86_400_000;
  const next = Object.create(null);
  let pruned = 0;
  for (const [id, iso] of Object.entries(entries || {})) {
    const ts = Date.parse(iso);
    if (Number.isFinite(ts) && nowMs - ts < ttlMs) {
      next[id] = iso;
    } else {
      pruned++;
    }
  }
  return { entries: next, pruned };
}

async function readR2SyncState(config, options = {}) {
  const fetchFn = options.fetchFn || globalThis.fetch;
  const timeoutMs = options.timeoutMs || R2_DEFAULT_TIMEOUT_MS;
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_MISSING_RECHECK_DAYS;
  const empty = {
    version: 1,
    updatedAt: null,
    missingCovers: {},
    missingTexts: {},
    oversizedTexts: {},
    unrecoverableTexts: {},
    dirty: false,
    apiCalls: 1,
    readFailed: false,
    existedRemotely: false,
  };

  const signed = signR2Request({
    config,
    method: 'GET',
    key: SYNC_STATE_OBJECT_KEY,
  });

  let clearTimer = null;
  try {
    const req = await fetchR2WithTimeout({
      url: signed.url,
      method: 'GET',
      headers: signed.headers,
      fetchFn,
      timeoutMs,
    });
    const { response, controller } = req;
    clearTimer = req.clearTimer || null;
    if (response.status === 404) {
      if (response.body && typeof response.body.cancel === 'function') {
        await response.body.cancel().catch(() => {});
      }
      return empty;
    }
    if (!response.ok) {
      if (response.body && typeof response.body.cancel === 'function') {
        await response.body.cancel().catch(() => {});
      }
      return { ...empty, readFailed: true };
    }
    const gzBuf = await readBoundedBuffer(response, MAX_R2_STATE_BYTES, controller);
    if (!gzBuf) {
      return { ...empty, readFailed: true };
    }
    const raw = zlib.gunzipSync(gzBuf, { maxOutputLength: MAX_R2_STATE_BYTES }).toString('utf8');
    const parsed = JSON.parse(raw);
    const coversRes = pruneExpiredStateEntries(parsed?.missingCovers, nowMs, recheckDays);
    const textsRes = pruneExpiredStateEntries(parsed?.missingTexts, nowMs, recheckDays);
    const oversizedRes = pruneExpiredStateEntries(parsed?.oversizedTexts, nowMs, recheckDays);
    const unrecoverableRes = pruneExpiredStateEntries(parsed?.unrecoverableTexts, nowMs, recheckDays);

    return {
      version: 1,
      updatedAt: parsed?.updatedAt || null,
      missingCovers: coversRes.entries,
      missingTexts: textsRes.entries,
      oversizedTexts: oversizedRes.entries,
      unrecoverableTexts: unrecoverableRes.entries,
      dirty:
        coversRes.pruned > 0 ||
        textsRes.pruned > 0 ||
        oversizedRes.pruned > 0 ||
        unrecoverableRes.pruned > 0,
      apiCalls: 1,
      readFailed: false,
      existedRemotely: true,
    };
  } catch {
    return { ...empty, readFailed: true };
  } finally {
    clearTimer?.();
  }
}

function mergeMissingTimestampMaps(baseEntries = {}, incomingEntries = {}, clearedSet = new Set()) {
  const merged = {};
  const addEntry = (idKey, iso) => {
    if (!/^\d{1,8}$/.test(idKey)) return;
    if (clearedSet && clearedSet.has(idKey)) return;
    const incomingTs = Date.parse(iso);
    if (!Number.isFinite(incomingTs)) return;
    const existingTs = merged[idKey] ? Date.parse(merged[idKey]) : -Infinity;
    if (incomingTs > existingTs) {
      merged[idKey] = iso;
    }
  };

  for (const [idKey, iso] of Object.entries(baseEntries || {})) {
    addEntry(idKey, iso);
  }
  for (const [idKey, iso] of Object.entries(incomingEntries || {})) {
    addEntry(idKey, iso);
  }
  return merged;
}

function mergeR2SyncStates(localState, remoteState, clearedKeys = {}, options = {}) {
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_MISSING_RECHECK_DAYS;
  const clearedCovers = clearedKeys?.covers instanceof Set ? clearedKeys.covers : new Set();
  const clearedTexts = clearedKeys?.texts instanceof Set ? clearedKeys.texts : new Set();

  const coversClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.missingCovers, localState?.missingCovers, clearedCovers),
    nowMs,
    recheckDays
  ).entries;
  const textsClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.missingTexts, localState?.missingTexts, clearedTexts),
    nowMs,
    recheckDays
  ).entries;
  const oversizedClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(remoteState?.oversizedTexts, localState?.oversizedTexts, clearedTexts),
    nowMs,
    recheckDays
  ).entries;
  const unrecoverableClean = pruneExpiredStateEntries(
    mergeMissingTimestampMaps(
      remoteState?.unrecoverableTexts,
      localState?.unrecoverableTexts,
      clearedTexts
    ),
    nowMs,
    recheckDays
  ).entries;

  return {
    missingCovers: coversClean,
    missingTexts: textsClean,
    oversizedTexts: oversizedClean,
    unrecoverableTexts: unrecoverableClean,
  };
}

function clearBookTextCooldowns(syncState, clearedKeys, idKey) {
  let dirty = false;
  for (const mapName of ['missingTexts', 'oversizedTexts', 'unrecoverableTexts']) {
    if (syncState[mapName] && Object.prototype.hasOwnProperty.call(syncState[mapName], idKey)) {
      delete syncState[mapName][idKey];
      dirty = true;
    }
  }
  clearedKeys.texts.add(idKey);
  return dirty;
}

async function writeR2SyncState(config, state, options = {}) {
  if (state?.readFailed && !options.forceStateOverwrite) {
    return {
      bytes: 0,
      coverlessCount: Object.keys(state.missingCovers || {}).length,
      skippedReadFailed: true,
      extraApiCalls: 0,
    };
  }

  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const recheckDays = options.recheckDays || DEFAULT_MISSING_RECHECK_DAYS;
  let mergedCovers = state?.missingCovers || {};
  let mergedTexts = state?.missingTexts || {};
  let mergedOversized = state?.oversizedTexts || {};
  let mergedUnrecoverable = state?.unrecoverableTexts || {};
  let extraApiCalls = 0;

  if (options.mergeRemote !== false && config && state?.existedRemotely) {
    const latestRemote = await readR2SyncState(config, {
      fetchFn: options.fetchFn,
      nowMs,
      recheckDays,
    });
    extraApiCalls += latestRemote.apiCalls || 0;
    if (!latestRemote.readFailed) {
      const merged = mergeR2SyncStates(state, latestRemote, options.clearedKeys, {
        nowMs,
        recheckDays,
      });
      mergedCovers = merged.missingCovers;
      mergedTexts = merged.missingTexts;
      mergedOversized = merged.oversizedTexts;
      mergedUnrecoverable = merged.unrecoverableTexts;
    }
  }

  const coversClean = pruneExpiredStateEntries(mergedCovers, nowMs, recheckDays).entries;
  const textsClean = pruneExpiredStateEntries(mergedTexts, nowMs, recheckDays).entries;
  const oversizedClean = pruneExpiredStateEntries(mergedOversized, nowMs, recheckDays).entries;
  const unrecoverableClean = pruneExpiredStateEntries(
    mergedUnrecoverable,
    nowMs,
    recheckDays
  ).entries;
  const payload = JSON.stringify({
    version: 1,
    updatedAt: new Date(nowMs).toISOString(),
    missingCovers: coversClean,
    missingTexts: textsClean,
    oversizedTexts: oversizedClean,
    unrecoverableTexts: unrecoverableClean,
  });
  const gzBuf = zlib.gzipSync(Buffer.from(payload, 'utf8'), { level: 9 });
  await putR2Object(config, SYNC_STATE_OBJECT_KEY, gzBuf, 'application/gzip', options);
  return {
    bytes: gzBuf.byteLength,
    coverlessCount: Object.keys(coversClean).length,
    skippedReadFailed: false,
    extraApiCalls,
  };
}

function parseCliArgs(argv = []) {
  const options = {
    help: false,
    dryRun: false,
    limit: null,
    ids: null,
    cacheFile: null,
    catalogSource: 'auto',
    purgeTagsFile: null,
    concurrency: DEFAULT_R2_PUT_CONCURRENCY,
    source: 'auto',
    rsyncHost: 'auto',
    maxMinutes: null,
    syncBooks: true,
    syncCovers: true,
    formats: new Set(['txt']),
    autoFallback: true,
    formatReportOut: null,
    force: false,
    recheckMissing: false,
    pruneWithdrawn: true,
    forcePrune: false,
    maxPrune: DEFAULT_MAX_PRUNE_PER_RUN,
    recheckDays: DEFAULT_MISSING_RECHECK_DAYS,
  };

  for (const rawArg of argv) {
    const arg = String(rawArg || '').trim();
    if (!arg) continue;
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--recheck-missing') {
      options.recheckMissing = true;
    } else if (arg === '--no-prune') {
      options.pruneWithdrawn = false;
    } else if (arg === '--force-prune') {
      options.forcePrune = true;
    } else if (arg === '--require-checksum') {
      options.requireChecksum = true;
    } else if (arg === '--books-only') {
      options.syncBooks = true;
      options.syncCovers = false;
    } else if (arg === '--covers-only') {
      options.syncBooks = false;
      options.syncCovers = true;
    } else if (arg === '--auto-fallback') {
      options.autoFallback = true;
    } else if (arg === '--no-auto-fallback') {
      options.autoFallback = false;
    } else if (arg.startsWith('--formats=')) {
      const rawFormats = arg
        .slice('--formats='.length)
        .split(',')
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean);
      const nextFormats = new Set();
      for (const fmt of rawFormats) {
        if (fmt === 'none') continue;
        if (fmt === 'html') {
          nextFormats.add('html_zip');
        } else if (fmt === 'txt' || fmt === 'epub' || fmt === 'html_zip') {
          nextFormats.add(fmt);
        } else {
          throw new Error(`Unsupported format "${fmt}" in --formats. Expected txt, epub, html_zip, or none.`);
        }
      }
      options.formats = nextFormats;
      options.syncBooks = nextFormats.size > 0;
    } else if (arg.startsWith('--format-report-out=')) {
      const p = arg.slice('--format-report-out='.length).trim();
      if (!p) throw new Error('Invalid empty --format-report-out value.');
      options.formatReportOut = p;
    } else if (arg.startsWith('--limit=')) {
      const n = parseInt(arg.slice('--limit='.length), 10);
      if (!Number.isInteger(n) || n <= 0) {
        throw new Error(`Invalid --limit value "${arg}". Must be a positive integer.`);
      }
      options.limit = n;
    } else if (arg.startsWith('--max-minutes=')) {
      const m = parseInt(arg.slice('--max-minutes='.length), 10);
      if (!Number.isInteger(m) || m <= 0) {
        throw new Error(`Invalid --max-minutes value "${arg}". Must be a positive integer.`);
      }
      options.maxMinutes = m;
    } else if (arg.startsWith('--concurrency=')) {
      const c = parseInt(arg.slice('--concurrency='.length), 10);
      if (!Number.isInteger(c) || c < 1 || c > 16) {
        throw new Error(`Invalid --concurrency value "${arg}". Expected integer between 1 and 16.`);
      }
      options.concurrency = c;
    } else if (arg.startsWith('--max-prune=')) {
      const p = parseInt(arg.slice('--max-prune='.length), 10);
      if (!Number.isInteger(p) || p < 0) {
        throw new Error(`Invalid --max-prune value "${arg}". Must be a non-negative integer.`);
      }
      options.maxPrune = p;
    } else if (arg.startsWith('--cache-file=')) {
      const p = arg.slice('--cache-file='.length).trim();
      if (!p) throw new Error('Invalid empty --cache-file value.');
      options.cacheFile = p;
    } else if (arg.startsWith('--purge-tags-file=')) {
      const p = arg.slice('--purge-tags-file='.length).trim();
      if (!p) throw new Error('Invalid empty --purge-tags-file value.');
      options.purgeTagsFile = p;
    } else if (arg.startsWith('--catalog-source=')) {
      const cs = arg.slice('--catalog-source='.length).trim().toLowerCase();
      if (!['auto', 'snapshot', 'supabase'].includes(cs)) {
        throw new Error(`Unsupported --catalog-source "${cs}". Expected auto, snapshot, or supabase.`);
      }
      options.catalogSource = cs;
    } else if (arg.startsWith('--source=')) {
      const src = arg.slice('--source='.length).trim().toLowerCase();
      if (!['auto', 'rsync', 'wsl-rsync'].includes(src)) {
        throw new Error(
          `Unsupported --source "${src}". Expected auto, rsync, or wsl-rsync (bulk HTTPS mirror scraping is disabled per Project Gutenberg Robot Access Policy).`
        );
      }
      options.source = src;
    } else if (arg.startsWith('--rsync-host=')) {
      const hostChoice = arg.slice('--rsync-host='.length).trim().toLowerCase();
      if (!RSYNC_HOST_OPTIONS.has(hostChoice)) {
        throw new Error(`Unsupported --rsync-host "${hostChoice}". Expected auto, aleph, or ibiblio.`);
      }
      options.rsyncHost = hostChoice;
    } else if (arg.startsWith('--mirror=') || arg.startsWith('--delay-range=')) {
      throw new Error(
        `Unsupported flag "${arg}". Bulk HTTPS mirror transfers are retired; use --source=rsync or --source=wsl-rsync with --rsync-host=auto|aleph|ibiblio.`
      );
    } else if (arg.startsWith('--ids=')) {
      const rawIds = arg.slice('--ids='.length).split(',').map((v) => v.trim()).filter(Boolean);
      const parsedIds = [];
      for (const token of rawIds) {
        if (!/^\d{1,8}$/.test(token)) {
          throw new Error(`Invalid Gutenberg ID "${token}" in --ids.`);
        }
        const id = parseInt(token, 10);
        if (!Number.isInteger(id) || id <= 0) {
          throw new Error(`Invalid Gutenberg ID "${token}" in --ids.`);
        }
        parsedIds.push(id);
      }
      options.ids = Array.from(new Set(parsedIds));
    }
  }

  return options;
}

function readCatalogSnapshotFile(cacheFilePath, fsImpl = fs, logger = console, options = {}) {
  if (!cacheFilePath || !fsImpl.existsSync(cacheFilePath)) {
    return null;
  }

  const rawBuf = fsImpl.readFileSync(cacheFilePath);
  const shaPath = `${cacheFilePath}.sha256`;
  if (fsImpl.existsSync(shaPath)) {
    const shaMatch = fsImpl.readFileSync(shaPath, 'utf8').match(/^\s*([a-f0-9]{64})(?:\s|$)/i);
    const expectedHex = shaMatch ? shaMatch[1].toLowerCase() : null;
    const actualHex = sha256Hex(rawBuf);
    if (
      !expectedHex ||
      !crypto.timingSafeEqual(Buffer.from(expectedHex, 'hex'), Buffer.from(actualHex, 'hex'))
    ) {
      if (logger) {
        logger.warn(
          `  ⚠ Security Warning: Snapshot cache SHA-256 verification failed for ${cacheFilePath}; falling back to Supabase catalog.`
        );
      }
      return null;
    }
  } else if (options.requireChecksum) {
    if (logger) {
      logger.warn(
        `  ⚠ Security Warning: Missing mandatory .sha256 sidecar (${shaPath}); refusing unverified snapshot cache.`
      );
    }
    return null;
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

  return rawBooks
    .filter((b) => b && Number.isInteger(b.id) && b.id > 0)
    .map((b) => ({
      id: b.id,
      title: b.title || `Gutenberg #${b.id}`,
      copyright: Boolean(b.copyright),
      media_type: b.media_type || 'Text',
      download_count: typeof b.download_count === 'number' ? b.download_count : 0,
      content_format: typeof b.content_format === 'string' ? b.content_format : 'txt',
      pg_formats: Array.isArray(b.pg_formats) ? b.pg_formats : null,
    }));
}

async function fetchCatalogFromSupabase(supabase, options = {}) {
  const rows = [];
  if (Array.isArray(options.ids) && options.ids.length > 0) {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, copyright, download_count, content_format')
      .in('id', options.ids);
    if (error) throw new Error(`Supabase catalog lookup failed: ${error.message}`);
    return (data || []).map((r) => ({
      id: r.id,
      title: r.title || `Gutenberg #${r.id}`,
      copyright: Boolean(r.copyright),
      media_type: 'Text',
      download_count: typeof r.download_count === 'number' ? r.download_count : 0,
      content_format: typeof r.content_format === 'string' ? r.content_format : 'txt',
      pg_formats: null,
    }));
  }

  let cursorId = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('books')
      .select('id, title, copyright, download_count, content_format')
      .gt('id', cursorId)
      .order('id', { ascending: true })
      .limit(pageSize);

    if (error) throw new Error(`Supabase catalog scan failed: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const r of data) {
      if (Number.isInteger(r.id) && r.id > 0) {
        rows.push({
          id: r.id,
          title: r.title || `Gutenberg #${r.id}`,
          copyright: Boolean(r.copyright),
          media_type: 'Text',
          download_count: typeof r.download_count === 'number' ? r.download_count : 0,
          content_format: typeof r.content_format === 'string' ? r.content_format : 'txt',
          pg_formats: null,
        });
        if (r.id > cursorId) cursorId = r.id;
      }
    }
    if (data.length < pageSize) break;
  }

  return rows;
}

function buildR2DeltaPlan({
  books = [],
  existingBookIds = new Set(),
  existingTxtIds = null,
  existingEpubIds = null,
  existingHtmlZipIds = null,
  existingBookKeysById = null,
  existingCoverIds = new Set(),
  syncState = { missingCovers: {}, missingTexts: {}, oversizedTexts: {}, unrecoverableTexts: {} },
  options = {},
  isFullCatalog = false,
}) {
  const syncBooks = options.syncBooks !== false;
  const syncCovers = options.syncCovers !== false;
  const formatsSet =
    options.formats instanceof Set ? options.formats : new Set(['txt']);
  const explicitRichRequested = formatsSet.has('epub') || formatsSet.has('html_zip');
  const allowTxt = syncBooks && formatsSet.has('txt');
  const allowEpub =
    syncBooks &&
    (formatsSet.has('epub') || (!explicitRichRequested && options.autoFallback !== false && allowTxt));
  const allowHtmlZip =
    syncBooks &&
    (formatsSet.has('html_zip') || (!explicitRichRequested && options.autoFallback !== false && allowTxt));

  const txtIdsSet = existingTxtIds instanceof Set ? existingTxtIds : existingBookIds;
  const epubIdsSet = existingEpubIds instanceof Set ? existingEpubIds : new Set();
  const htmlZipIdsSet = existingHtmlZipIds instanceof Set ? existingHtmlZipIds : new Set();
  const keysByIdMap =
    existingBookKeysById instanceof Map ? existingBookKeysById : new Map();

  const force = Boolean(options.force);
  const hasExplicitIds = Array.isArray(options.ids) && options.ids.length > 0;
  const recheckMissing = Boolean(options.recheckMissing);
  const pruneWithdrawn = options.pruneWithdrawn !== false;
  const forcePrune = Boolean(options.forcePrune);
  const maxPrune = typeof options.maxPrune === 'number' ? options.maxPrune : DEFAULT_MAX_PRUNE_PER_RUN;
  const limit = typeof options.limit === 'number' && options.limit > 0 ? options.limit : null;

  const activeIds = new Set();
  const copyrightedIds = new Set();
  const eligibleBooks = [];

  for (const row of books) {
    if (!row || !Number.isInteger(row.id) || row.id <= 0) continue;
    activeIds.add(row.id);
    if (row.copyright === true) {
      copyrightedIds.add(row.id);
      continue;
    }
    if (!row.media_type || row.media_type === 'Text') {
      eligibleBooks.push(row);
    }
  }

  let skippedCopyrightIds = [];
  let skippedUnverifiedIds = [];
  let orderedCandidates = [];

  if (Array.isArray(options.ids) && options.ids.length > 0) {
    const byId = new Map(eligibleBooks.map((b) => [b.id, b]));
    for (const reqId of options.ids) {
      if (copyrightedIds.has(reqId)) {
        skippedCopyrightIds.push(reqId);
        continue;
      }
      const verifiedBook = byId.get(reqId);
      if (!verifiedBook) {
        // Fail closed: never synthesize copyright=false for IDs absent from verified catalog metadata
        skippedUnverifiedIds.push(reqId);
        continue;
      }
      orderedCandidates.push(verifiedBook);
    }
  } else {
    orderedCandidates = [...eligibleBooks].sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    });
  }

  let totalMissingTexts = 0;
  let totalMissingCovers = 0;
  let cooldownSkippedTexts = 0;
  let cooldownSkippedCovers = 0;
  let noReadablePgFormatCount = 0;
  let noReadableUnmarkedCount = 0;

  const uploadQueue = [];
  for (const book of orderedCandidates) {
    const idKey = String(book.id);
    const hasTxtInR2 = txtIdsSet.has(book.id);
    const hasEpubInR2 = epubIdsSet.has(book.id);
    const hasHtmlZipInR2 = htmlZipIdsSet.has(book.id);
    const hasRichInR2 = hasEpubInR2 || hasHtmlZipInR2;
    const hasCoverInR2 = existingCoverIds.has(book.id);
    const textCooldown = Boolean(!force && !recheckMissing && syncState?.missingTexts?.[idKey]);
    const coverCooldown = Boolean(!force && !recheckMissing && syncState?.missingCovers?.[idKey]);
    const isKnownOversizedTxt = Boolean(!force && !recheckMissing && syncState?.oversizedTexts?.[idKey]);
    const isKnownUnrecoverable = Boolean(!force && !recheckMissing && syncState?.unrecoverableTexts?.[idKey]);
    const hasPgFormats = Array.isArray(book.pg_formats);
    const hasEligiblePgTxtFormat = !hasPgFormats || book.pg_formats.includes('txt');

    if (!hasTxtInR2 && !hasRichInR2 && hasPgFormats && book.pg_formats.length === 0) {
      noReadablePgFormatCount++;
      if (!syncState?.missingTexts?.[idKey]) {
        noReadableUnmarkedCount++;
      }
    }

    const rawNeedsText =
      allowTxt &&
      (force || (!hasTxtInR2 && !hasRichInR2 && !isKnownOversizedTxt && (recheckMissing || hasEligiblePgTxtFormat)));
    // Anti-150GB bloat guardrail: never bulk-replace existing .txt.gz with rich formats unless explicit --ids + --force
    const canFallbackRich =
      (allowEpub || allowHtmlZip) &&
      (!hasTxtInR2 || (hasExplicitIds && force)) &&
      (force || !hasRichInR2);
    const hasEligiblePgRichFormat =
      !hasPgFormats ||
      (allowEpub && book.pg_formats.includes('epub')) ||
      (allowHtmlZip && book.pg_formats.includes('html_zip'));
    const rawNeedsRichFallback =
      canFallbackRich &&
      (!allowTxt || !hasTxtInR2) &&
      hasEligiblePgRichFormat;

    const rawNeedsCover = syncCovers && (force || !hasCoverInR2);

    const needsText = rawNeedsText && !textCooldown;
    const needsRichFallback = rawNeedsRichFallback && !isKnownUnrecoverable;
    const needsCover = rawNeedsCover && !coverCooldown;

    if (rawNeedsText && textCooldown && !needsRichFallback) cooldownSkippedTexts++;
    if (rawNeedsCover && coverCooldown) cooldownSkippedCovers++;

    if (rawNeedsText) totalMissingTexts++;
    if (rawNeedsCover) totalMissingCovers++;

    if (needsText || needsRichFallback || needsCover) {
      uploadQueue.push({
        id: book.id,
        title: book.title || `Gutenberg #${book.id}`,
        downloadCount: book.download_count || 0,
        pgFormats: hasPgFormats ? book.pg_formats : null,
        needsText,
        needsRichFallback,
        allowEpub,
        allowHtmlZip,
        needsCover,
      });
    }
  }

  const targetedQueue = limit ? uploadQueue.slice(0, limit) : uploadQueue;
  let queuedTextsCount = 0;
  let queuedCoversCount = 0;
  let queuedRichFallbackCount = 0;
  for (const item of targetedQueue) {
    if (item.needsText) queuedTextsCount++;
    if (item.needsCover) queuedCoversCount++;
    if (item.needsRichFallback) queuedRichFallbackCount++;
  }

  const copyrightedDeleteKeys = [];
  const withdrawnDeleteKeys = [];

  if (pruneWithdrawn) {
    const allR2Ids = new Set([
      ...existingBookIds,
      ...txtIdsSet,
      ...epubIdsSet,
      ...htmlZipIdsSet,
      ...existingCoverIds,
    ]);
    const canPruneWithdrawn =
      isFullCatalog && !options.ids && !limit && activeIds.size >= MIN_ACTIVE_CATALOG_FOR_PRUNE;

    const getBookKeysForId = (r2Id) => {
      const mapped = keysByIdMap.get(r2Id);
      if (mapped && mapped.length > 0) return mapped;
      const fallback = [];
      if (existingBookIds.has(r2Id) || txtIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.txt.gz`);
      if (epubIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.epub`);
      if (htmlZipIdsSet.has(r2Id)) fallback.push(`books/${r2Id}.html.zip`);
      return fallback;
    };

    for (const r2Id of allR2Ids) {
      const bookKeys = getBookKeysForId(r2Id);
      if (copyrightedIds.has(r2Id)) {
        for (const k of bookKeys) {
          copyrightedDeleteKeys.push({ id: r2Id, key: k, reason: 'copyrighted' });
        }
        if (existingCoverIds.has(r2Id)) copyrightedDeleteKeys.push({ id: r2Id, key: `covers/${r2Id}.jpg`, reason: 'copyrighted' });
      } else if (canPruneWithdrawn && !activeIds.has(r2Id)) {
        for (const k of bookKeys) {
          withdrawnDeleteKeys.push({ id: r2Id, key: k, reason: 'withdrawn' });
        }
        if (existingCoverIds.has(r2Id)) withdrawnDeleteKeys.push({ id: r2Id, key: `covers/${r2Id}.jpg`, reason: 'withdrawn' });
      }
    }
  }

  let pruneBreakerTriggered = false;
  let effectiveWithdrawnDeletes = withdrawnDeleteKeys;
  if (!forcePrune && withdrawnDeleteKeys.length > maxPrune) {
    pruneBreakerTriggered = true;
    effectiveWithdrawnDeletes = [];
  }

  const deleteTargets = [...copyrightedDeleteKeys, ...effectiveWithdrawnDeletes];

  return {
    eligibleBookCount: eligibleBooks.length,
    existingTextsCount: existingTxtIds instanceof Set ? txtIdsSet.size : existingBookIds.size,
    existingReadableCount: existingBookIds.size,
    existingEpubsCount: epubIdsSet.size,
    existingHtmlZipsCount: htmlZipIdsSet.size,
    existingCoversCount: existingCoverIds.size,
    noReadablePgFormatCount,
    noReadableUnmarkedCount,
    totalMissingTexts,
    totalMissingCovers,
    cooldownSkippedTexts,
    cooldownSkippedCovers,
    queuedTextsCount,
    queuedCoversCount,
    queuedRichFallbackCount,
    skippedCopyrightIds,
    skippedUnverifiedIds,
    uploadQueue: targetedQueue,
    totalQueuedBeforeLimit: uploadQueue.length,
    copyrightedDeleteCount: copyrightedDeleteKeys.length,
    withdrawnCandidateCount: withdrawnDeleteKeys.length,
    pruneBreakerTriggered,
    deleteTargets,
  };
}

function formatCompactBookTitle(title, maxLen = 48) {
  const clean = String(title || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatActiveFormatsSummary(options = {}) {
  if (options.syncBooks === false) return 'covers-only';
  const formatsSet = options.formats instanceof Set ? options.formats : new Set(['txt']);
  const list = Array.from(formatsSet);
  if (list.length === 0) return 'covers-only';
  const explicitRich = formatsSet.has('epub') || formatsSet.has('html_zip');
  if (!explicitRich && options.autoFallback !== false && formatsSet.has('txt')) {
    return `${list.join(', ')} + auto-fallback (epub, html_zip)`;
  }
  return list.join(', ');
}

function hasEligiblePgRichFallback(item) {
  if (!item || (!item.allowEpub && !item.allowHtmlZip)) return false;
  if (Array.isArray(item.pgFormats)) {
    return (
      (item.allowEpub && item.pgFormats.includes('epub')) ||
      (item.allowHtmlZip && item.pgFormats.includes('html_zip'))
    );
  }
  return true;
}

function assertSafeRsyncOperand(value, label = 'rsync operand') {
  const str = String(value || '').trim();
  if (!str || str.startsWith('-') || /[\r\n\0]/.test(str)) {
    throw new Error(`Unsafe ${label} rejected (option-injection guard).`);
  }
  return str;
}

function runRsyncCommand({
  useWsl = false,
  manifestFile = 'manifest.txt',
  remoteSource = RSYNC_EPUB_SOURCE,
  maxSizeBytes = null,
  cwd,
  spawnFn = spawn,
  onProgress = null,
}) {
  return new Promise((resolve, reject) => {
    let cleanManifestFile;
    let cleanRemoteSource;
    try {
      cleanManifestFile = assertSafeRsyncOperand(manifestFile, 'manifestFile');
      cleanRemoteSource = assertSafeRsyncOperand(remoteSource, 'remoteSource');
      if (!/^[A-Za-z0-9.-]+::[A-Za-z0-9._/-]+$/.test(cleanRemoteSource)) {
        throw new Error(`Invalid rsync remoteSource format: ${remoteSource}`);
      }
      const sepIdx = cleanRemoteSource.indexOf('::');
      const sourceHost = cleanRemoteSource.slice(0, sepIdx).toLowerCase();
      const sourceModule = cleanRemoteSource.slice(sepIdx + 2);
      if (!Object.values(RSYNC_HOSTS).includes(sourceHost)) {
        throw new Error(`Unsupported rsync host "${sourceHost}" in remoteSource.`);
      }
      if (sourceModule !== 'gutenberg-epub' && sourceModule !== 'gutenberg') {
        throw new Error(`Unsupported rsync module "${sourceModule}" in remoteSource.`);
      }
    } catch (err) {
      reject(err);
      return;
    }

    const enableProgress = typeof onProgress === 'function';
    const rsyncArgs = [
      '-tz',
      '--no-links',
      '--no-devices',
      '--no-specials',
      '--no-perms',
      '--ignore-missing-args',
      ...(enableProgress ? ['--no-motd', '--progress'] : []),
      ...(Number.isInteger(maxSizeBytes) && maxSizeBytes > 0
        ? [`--max-size=${maxSizeBytes}`]
        : []),
      '--contimeout=20',
      '--timeout=45',
      `--files-from=${cleanManifestFile}`,
      '--',
      cleanRemoteSource,
      '.',
    ];
    const cmd = useWsl ? 'wsl' : 'rsync';
    const args = useWsl ? ['--', 'rsync', ...rsyncArgs] : rsyncArgs;

    let stderr = '';
    let stdoutTail = '';
    let currentFile = '';
    const child = spawnFn(cmd, args, {
      cwd,
      shell: false,
      stdio: ['ignore', enableProgress ? 'pipe' : 'ignore', 'pipe'],
    });
    if (child.stdout && enableProgress) {
      const handleStdoutChunk = (chunkText) => {
        const combined = stdoutTail + chunkText;
        const parts = combined.split(/[\r\n]+/);
        stdoutTail = combined.endsWith('\r') || combined.endsWith('\n') ? '' : parts.pop() || '';
        for (const rawPart of parts) {
          const part = rawPart.trim();
          if (!part) continue;
          const parsed = parseRsyncProgressLine(part);
          if (parsed) {
            onProgress({ file: currentFile, ...parsed });
          } else if (
            !part.includes('%') &&
            /\.(?:txt(?:\.utf-?8)?|jpe?g|epub|zip)$/i.test(part)
          ) {
            currentFile = part;
          }
        }
      };
      child.stdout.on('data', (chunk) => handleStdoutChunk(chunk.toString('utf8')));
      child.stdout.on('end', () => {
        if (stdoutTail) {
          handleStdoutChunk('\n');
        }
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4096) stderr += chunk.toString('utf8');
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      if (RSYNC_PARTIAL_VANISHED_CODES.has(code) && !isRsyncTransportError(stderr)) {
        resolve({ exitCode: code, stderr, remoteSource, host: extractRsyncHost(remoteSource) });
      } else {
        reject(new Error(`${cmd} exited with code ${code}: ${stderr.trim() || 'transfer error'}`));
      }
    });
  });
}

async function runRsyncCommandWithRetry(params, retryOptions = {}) {
  const maxRetries =
    Number.isInteger(retryOptions.maxRetries) && retryOptions.maxRetries >= 0
      ? retryOptions.maxRetries
      : 2;
  const baseDelayMs =
    typeof retryOptions.baseDelayMs === 'number' && retryOptions.baseDelayMs >= 0
      ? retryOptions.baseDelayMs
      : 1500;
  const sleepFn = retryOptions.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const candidateSources =
    Array.isArray(params?.remoteSources) && params.remoteSources.length > 0
      ? params.remoteSources.filter(Boolean)
      : [params?.remoteSource || RSYNC_EPUB_SOURCE];

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const activeSource = candidateSources[attempt % candidateSources.length];
    try {
      return await runRsyncCommand({
        ...params,
        remoteSource: activeSource,
      });
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        const nextSource = candidateSources[(attempt + 1) % candidateSources.length];
        if (typeof retryOptions.onRetry === 'function') {
          retryOptions.onRetry({
            attempt: attempt + 1,
            maxRetries,
            prevSource: activeSource,
            nextSource,
            error: err,
          });
        }
        if (baseDelayMs > 0) {
          await sleepFn(baseDelayMs * (attempt + 1));
        }
      }
    }
  }
  throw lastErr;
}

function shouldFailR2SyncRun(summary = {}) {
  if (!summary || summary.skippedUnconfigured) return false;
  const failed = typeof summary.failedCount === 'number' ? summary.failedCount : 0;
  if (failed <= 0) return false;
  const succeeded =
    (summary.textsUploaded || 0) +
    (summary.epubsUploaded || 0) +
    (summary.htmlZipsUploaded || 0) +
    (summary.coversUploaded || 0) +
    (summary.textsDeleted || 0) +
    (summary.coversDeleted || 0);
  if (succeeded === 0) return true;
  const attempted = succeeded + failed;
  return (
    attempted >= R2_MIN_ATTEMPTS_FOR_RATIO_FAIL && failed / attempted >= R2_MAX_FAILURE_RATIO
  );
}

function formatR2CoverageBanner(plan, context = {}) {
  const existingReadable =
    typeof plan.existingReadableCount === 'number'
      ? plan.existingReadableCount
      : plan.existingTextsCount;
  const readablePct =
    plan.eligibleBookCount > 0
      ? ((existingReadable / plan.eligibleBookCount) * 100).toFixed(1)
      : '0.0';
  const textPct =
    plan.eligibleBookCount > 0
      ? ((plan.existingTextsCount / plan.eligibleBookCount) * 100).toFixed(1)
      : '0.0';
  const coverPct =
    plan.eligibleBookCount > 0
      ? ((plan.existingCoversCount / plan.eligibleBookCount) * 100).toFixed(1)
      : '0.0';
  const hostSuffix =
    (context.engine === 'rsync' || context.engine === 'wsl-rsync') &&
    Array.isArray(context.rsyncHostOrder) &&
    context.rsyncHostOrder.length > 0
      ? ` · hosts: ${context.rsyncHostOrder.join(' -> ')}`
      : '';
  const richTotal = (plan.existingEpubsCount || 0) + (plan.existingHtmlZipsCount || 0);
  const queuedTexts =
    typeof plan.queuedTextsCount === 'number' ? plan.queuedTextsCount : 0;
  const queuedCovers =
    typeof plan.queuedCoversCount === 'number' ? plan.queuedCoversCount : 0;
  const queuedRich =
    typeof plan.queuedRichFallbackCount === 'number' ? plan.queuedRichFallbackCount : 0;
  const queueBreakdown =
    plan.uploadQueue.length > 0
      ? `${queuedTexts.toLocaleString()} txt, ${queuedCovers.toLocaleString()} cover, ${queuedRich.toLocaleString()} rich fallback · `
      : '';
  const lines = [
    `📊 Cloudflare R2 Inventory Status (Pre-Batch${context.dryRun ? ' · DRY RUN' : ''}):`,
    `  • Active PD Books:     ${plan.eligibleBookCount.toLocaleString()} eligible (copyright = false)`,
    `  • Texts Cached (R2):   ${plan.existingTextsCount.toLocaleString()} / ${plan.eligibleBookCount.toLocaleString()} (${textPct}% · ${plan.totalMissingTexts.toLocaleString()} missing · ${plan.cooldownSkippedTexts.toLocaleString()} cooldown skip)`,
    ...(richTotal > 0 || (plan.noReadablePgFormatCount || 0) > 0
      ? [
          `  • Readable Cached:     ${existingReadable.toLocaleString()} / ${plan.eligibleBookCount.toLocaleString()} (${readablePct}% · ${plan.existingEpubsCount || 0} epub, ${plan.existingHtmlZipsCount || 0} html.zip${(plan.noReadablePgFormatCount || 0) > 0 ? ` · ${plan.noReadablePgFormatCount.toLocaleString()} non-readable RDF` : ''})`,
        ]
      : []),
    `  • Covers Cached (R2):  ${plan.existingCoversCount.toLocaleString()} / ${plan.eligibleBookCount.toLocaleString()} (${coverPct}% · ${plan.totalMissingCovers.toLocaleString()} missing · ${plan.cooldownSkippedCovers.toLocaleString()} confirmed coverless)`,
    `  • Cleanup Candidates:  ${plan.copyrightedDeleteCount.toLocaleString()} copyrighted / ${plan.withdrawnCandidateCount.toLocaleString()} withdrawn${plan.pruneBreakerTriggered ? ' (breaker triggered)' : ''}`,
    `  • This Batch Queued:   ${plan.uploadQueue.length.toLocaleString()} volume(s) (${queueBreakdown}engine: ${context.engine || 'auto'}${hostSuffix})`,
  ];
  return lines.join('\n');
}

function formatR2RunReport(summary, context = {}) {
  const fmtPct = (done, total) => (total > 0 ? `${Math.min(100, (done / total) * 100).toFixed(1)}%` : '0.0%');
  const existingReadableBefore =
    typeof summary.existingReadableBefore === 'number'
      ? summary.existingReadableBefore
      : summary.existingTextsBefore;
  const richCoveredNewCount =
    typeof summary.richCoveredNewCount === 'number'
      ? summary.richCoveredNewCount
      : (summary.epubsUploaded || 0) + (summary.htmlZipsUploaded || 0);
  const deletedReadableUniqueCount =
    typeof summary.deletedReadableUniqueCount === 'number'
      ? summary.deletedReadableUniqueCount
      : summary.textsDeleted;
  const epubsDeleted = summary.epubsDeleted || 0;
  const htmlZipsDeleted = summary.htmlZipsDeleted || 0;
  const richDeleted = epubsDeleted + htmlZipsDeleted;
  const noReadableUnmarkedCount = summary.noReadableUnmarkedCount || 0;
  const noReadablePgFormatCount = summary.noReadablePgFormatCount || 0;
  const textsAfter = Math.max(0, summary.existingTextsBefore + summary.textsUploaded - summary.textsDeleted);
  const readableAfter = Math.max(
    0,
    existingReadableBefore + summary.textsUploaded + richCoveredNewCount - deletedReadableUniqueCount
  );
  const distinctUnavailable = summary.knownMissingTextsCount + noReadableUnmarkedCount;
  const coversAfter = Math.max(0, summary.existingCoversBefore + summary.coversUploaded - summary.coversDeleted);
  const textsRemaining = Math.max(
    0,
    summary.eligibleBookCount - readableAfter - distinctUnavailable
  );
  const coversRemaining = Math.max(
    0,
    summary.eligibleBookCount - coversAfter - summary.knownMissingCoversCount
  );

  const lines = [
    '## ☁️ Cloudflare R2 Delta Asset Sync — Run Report',
    '',
  ];
  if (context.dryRun) {
    lines.push('_Dry run: no R2 uploads or deletions were performed._', '');
  }

  const showRsyncHostRow =
    summary.engine === 'rsync' ||
    summary.engine === 'wsl-rsync' ||
    (Array.isArray(summary.rsyncHostsUsed) && summary.rsyncHostsUsed.length > 0);
  const rsyncHostOrderLabel =
    Array.isArray(summary.rsyncHostOrder) && summary.rsyncHostOrder.length > 0
      ? summary.rsyncHostOrder.map((h) => escapeMarkdownCell(h)).join(' -> ')
      : escapeMarkdownCell(summary.rsyncHost || 'auto');
  const rsyncHostsUsedLabel =
    Array.isArray(summary.rsyncHostsUsed) && summary.rsyncHostsUsed.length > 0
      ? summary.rsyncHostsUsed.map((h) => escapeMarkdownCell(h)).join(', ')
      : 'none';
  const catalogCacheLabel =
    summary.catalogSource === 'supabase'
      ? `\`${escapeMarkdownCell(summary.catalogSource)}\` (live DB fallback)`
      : `\`${escapeMarkdownCell(summary.catalogSource)}\` (local snapshot cache)`;

  lines.push(
    '### Bucket Coverage',
    '',
    '| Asset Type | Eligible PD | Before | Uploaded (+) | Known Missing (TTL) | Pruned | Remaining | Coverage |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    `| Books (\`.txt.gz\`) | ${summary.eligibleBookCount.toLocaleString()} | ${summary.existingTextsBefore.toLocaleString()} | +${summary.textsUploaded.toLocaleString()} | ${summary.knownMissingTextsCount.toLocaleString()} | ${summary.textsDeleted.toLocaleString()} | ${textsRemaining.toLocaleString()} | ${fmtPct(textsAfter, summary.eligibleBookCount)} |`,
    `| Rich Editions (\`.epub\` / \`.html.zip\`) | — | ${((summary.existingEpubsBefore || 0) + (summary.existingHtmlZipsBefore || 0)).toLocaleString()} | +${((summary.epubsUploaded || 0) + (summary.htmlZipsUploaded || 0)).toLocaleString()} (\`${summary.epubsUploaded || 0}\` epub / \`${summary.htmlZipsUploaded || 0}\` html.zip) | ${((summary.knownOversizedTextsCount || 0) + (summary.knownUnrecoverableTextsCount || 0)).toLocaleString()} (\`${summary.knownOversizedTextsCount || 0}\` oversized / \`${summary.knownUnrecoverableTextsCount || 0}\` unrecoverable) | ${richDeleted.toLocaleString()} | — | — |`,
    `| Readable Catalog (\`.txt.gz\` + Rich) | ${summary.eligibleBookCount.toLocaleString()} | ${existingReadableBefore.toLocaleString()} | +${(summary.textsUploaded + richCoveredNewCount).toLocaleString()} | ${distinctUnavailable.toLocaleString()} | ${deletedReadableUniqueCount.toLocaleString()} | ${textsRemaining.toLocaleString()} | ${fmtPct(readableAfter, summary.eligibleBookCount)} |`,
    `| Covers (\`.jpg\`) | ${summary.eligibleBookCount.toLocaleString()} | ${summary.existingCoversBefore.toLocaleString()} | +${summary.coversUploaded.toLocaleString()} | ${summary.knownMissingCoversCount.toLocaleString()} | ${summary.coversDeleted.toLocaleString()} | ${coversRemaining.toLocaleString()} | ${fmtPct(coversAfter, summary.eligibleBookCount)} |`,
    ...(noReadablePgFormatCount > 0
      ? [
          '',
          `_Note: ${noReadablePgFormatCount.toLocaleString()} eligible catalog entry/entries list no supported text/EPUB/HTML archive in Project Gutenberg RDF (\`pg_formats = []\`, e.g., PDF/TeX/audio-only)._`,
        ]
      : []),
    '',
    '### Execution Telemetry',
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| Mode | \`${context.dryRun ? 'DRY-RUN' : 'LIVE'}\` |`,
    `| Transfer Engine | \`${escapeMarkdownCell(summary.engine)}\` |`,
    ...(showRsyncHostRow
      ? [`| rsync Host Order / Used | \`${rsyncHostOrderLabel}\` / \`${rsyncHostsUsedLabel}\` |`]
      : []),
    `| Catalog Metadata Cache | ${catalogCacheLabel} |`,
    ...(summary.activeFormatsLabel
      ? [`| Active Formats | \`${escapeMarkdownCell(summary.activeFormatsLabel)}\` |`]
      : []),
    ...(noReadablePgFormatCount > 0
      ? [`| No Readable Format in PG RDF | \`${noReadablePgFormatCount.toLocaleString()}\` volume(s) (\`pg_formats = []\`) |`]
      : []),
    ...((summary.textsTranscoded || 0) > 0
      ? [`| Texts Transcoded (Win-1252 -> UTF-8) | \`${summary.textsTranscoded.toLocaleString()}\` |`]
      : []),
    ...((summary.skippedUnverifiedCount || 0) > 0
      ? [`| Unverified --ids Skipped | \`${summary.skippedUnverifiedCount.toLocaleString()}\` |`]
      : []),
    `| Copyrighted Skipped / Pruned | \`${summary.skippedCopyrightCount}\` skipped / \`${summary.deletedCopyrightedCount}\` object(s) deleted |`,
    `| Withdrawn Objects Pruned | \`${summary.deletedWithdrawnCount}\` deleted |`,
    `| Failed Asset Transfers | \`${summary.failedCount}\` |`,
    `| R2 S3 API Calls (` + '`List`/`Put`/`Del`/`State`' + `) | \`${summary.r2ApiCalls.toLocaleString()}\` |`,
    `| Duration | \`${summary.elapsedSeconds.toFixed(1)}s\`${summary.stoppedByTimeBudget ? ' *(time budget cutoff reached; state saved)*' : ''} |`,
    '',
    '### Changed Volumes',
    ''
  );

  const changed = Array.isArray(summary.changedBooks) ? summary.changedBooks : [];
  if (changed.length === 0) {
    lines.push('_No R2 assets changed during this run._', '');
  } else {
    const previewLimit =
      changed.length <= FULL_LEDGER_THRESHOLD ? changed.length : BULK_LEDGER_PREVIEW_ROWS;
    const displayed = changed.slice(0, previewLimit);
    lines.push(
      '| # | ID | Title | Downloads | Content (`.txt.gz` / Rich) | Cover (`.jpg`) | Notes |',
      '|---:|---:|---|---:|---|---|---|'
    );
    displayed.forEach((entry, idx) => {
      lines.push(
        `| ${idx + 1} | ${entry.id} | ${escapeMarkdownCell(entry.title)} | ${(entry.downloadCount || 0).toLocaleString()} | ${escapeMarkdownCell(entry.textOutcome || '—')} | ${escapeMarkdownCell(entry.coverOutcome || '—')} | ${escapeMarkdownCell(entry.note || '')} |`
      );
    });
    if (changed.length > displayed.length) {
      lines.push(
        '',
        `_Showing first ${displayed.length} of ${changed.length.toLocaleString()} changed volumes (` +
          `+${summary.textsUploaded.toLocaleString()} texts, +${(summary.epubsUploaded || 0).toLocaleString()} epub, +${(summary.htmlZipsUploaded || 0).toLocaleString()} html.zip, +${summary.coversUploaded.toLocaleString()} covers, ` +
          `${summary.textsDeleted + epubsDeleted + htmlZipsDeleted + summary.coversDeleted} deleted)._`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

function formatR2ConsoleSummary(summary, context = {}) {
  return [
    `✔ Cloudflare R2 Delta Sync Complete${context.dryRun ? ' (DRY RUN)' : ''}!`,
    `  • Texts:    +${summary.textsUploaded.toLocaleString()} uploaded · ${summary.textsDeleted.toLocaleString()} deleted (${summary.knownMissingTextsCount.toLocaleString()} known missing TTL)`,
    `  • Rich:     +${(summary.epubsUploaded || 0).toLocaleString()} .epub · +${(summary.htmlZipsUploaded || 0).toLocaleString()} .html.zip (${(summary.knownOversizedTextsCount || 0).toLocaleString()} oversized .txt · ${(summary.knownUnrecoverableTextsCount || 0).toLocaleString()} unrecoverable)`,
    `  • Covers:   +${summary.coversUploaded.toLocaleString()} uploaded · ${summary.coversDeleted.toLocaleString()} deleted (${summary.knownMissingCoversCount.toLocaleString()} confirmed coverless)`,
    `  • Errors:   ${summary.failedCount} failed · ${summary.r2ApiCalls.toLocaleString()} R2 ops · ${summary.elapsedSeconds.toFixed(1)}s`,
  ].join('\n');
}

function appendR2StepSummary(stepSummaryPath, reportMarkdown, fsImpl = fs) {
  return appendStepSummary(stepSummaryPath, reportMarkdown ? `\n${reportMarkdown}\n` : '', fsImpl);
}

async function runR2AssetSync(customOptions = {}, deps = {}) {
  const env = deps.env || loadEnv();
  const logger = deps.logger || console;
  const fsImpl = deps.fsImpl || fs;
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const spawnFn = deps.spawnFn || spawn;
  const spawnSyncFn = deps.spawnSyncFn || spawnSync;
  const sleepFn = deps.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const nowFn = deps.nowFn || Date.now;
  const startMs = nowFn();

  const options = { ...parseCliArgs([]), ...customOptions };
  const r2Config =
    deps.r2Config !== undefined ? deps.r2Config : assertValidR2ConfigIfPresent(env);

  if (!r2Config) {
    logger.log(
      'ℹ Cloudflare R2 credentials (R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) are not configured; skipping R2 asset sync cleanly.'
    );
    return {
      skippedUnconfigured: true,
      textsUploaded: 0,
      coversUploaded: 0,
      textsDeleted: 0,
      coversDeleted: 0,
      failedCount: 0,
      purgeTags: [],
      changedBooks: [],
    };
  }

  let rsyncHostOrder = resolveRsyncHostOrder(options.rsyncHost);
  const engine =
    deps.engine ||
    resolveTransferEngine(options.source, deps.platform || process.platform, spawnSyncFn);

  let catalogSource = 'none';
  let books = [];
  let isFullCatalog = false;

  if (options.catalogSource === 'snapshot') {
    if (!options.cacheFile || !fsImpl.existsSync(options.cacheFile)) {
      throw new Error(
        `Catalog source set to "snapshot", but cache file "${options.cacheFile || ''}" was not found.`
      );
    }
    const snapBooks = readCatalogSnapshotFile(options.cacheFile, fsImpl, logger, {
      requireChecksum: Boolean(options.requireChecksum),
    });
    if (!snapBooks || snapBooks.length === 0) {
      throw new Error(
        `Catalog snapshot "${options.cacheFile}" is missing, corrupt, or empty.`
      );
    }
    books = snapBooks;
    catalogSource = options.cacheFile;
    isFullCatalog = snapBooks.length >= MIN_ACTIVE_CATALOG_FOR_PRUNE;
  } else if (options.catalogSource !== 'supabase' && options.cacheFile && fsImpl.existsSync(options.cacheFile)) {
    const snapBooks = readCatalogSnapshotFile(options.cacheFile, fsImpl, logger, {
      requireChecksum: Boolean(options.requireChecksum),
    });
    if (snapBooks && snapBooks.length > 0) {
      books = snapBooks;
      catalogSource = options.cacheFile;
      isFullCatalog = snapBooks.length >= MIN_ACTIVE_CATALOG_FOR_PRUNE;
    }
  }

  if (books.length === 0) {
    const supabase =
      deps.supabase ||
      (env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ? createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
          })
        : null);

    if (options.catalogSource === 'supabase') {
      if (!supabase) {
        throw new Error(
          'Catalog source set to "supabase", but NEXT_PUBLIC_SUPABASE_URL / Supabase credentials are not configured.'
        );
      }
      books = await fetchCatalogFromSupabase(supabase, options);
      catalogSource = 'supabase';
      isFullCatalog = !options.ids && books.length >= MIN_ACTIVE_CATALOG_FOR_PRUNE;
    } else if (supabase) {
      books = await fetchCatalogFromSupabase(supabase, options);
      catalogSource = 'supabase';
      isFullCatalog = !options.ids && books.length >= MIN_ACTIVE_CATALOG_FOR_PRUNE;
    } else {
      throw new Error(
        'Cannot resolve verified catalog metadata for copyright clearance: provide --cache-file=gutenberg-catalog-cache.json.gz or configure NEXT_PUBLIC_SUPABASE_URL.'
      );
    }
  }

  const invProgress = createCliProgressReporter({
    enabled: true,
    env,
    logger,
    nowFn,
    ...(deps.progressOptions || {}),
  });
  let invBooksCount = 0;
  let invCoversCount = 0;
  let invPages = 0;
  const emitInventoryProgress = () => {
    invPages++;
    const elapsedSec = (nowFn() - startMs) / 1000;
    invProgress.update(
      invBooksCount + invCoversCount,
      `R2 inventory scan: ${invBooksCount.toLocaleString()} texts, ${invCoversCount.toLocaleString()} covers (${invPages} page${invPages === 1 ? '' : 's'}) · ${formatDuration(elapsedSec)}`
    );
  };

  const [booksInv, coversInv, syncState] = await Promise.all([
    scanR2BookInventory(r2Config, {
      fetchFn,
      onPage: ({ matchedCount }) => {
        invBooksCount = matchedCount;
        emitInventoryProgress();
      },
    }),
    listR2PrefixIds(r2Config, 'covers/', /^covers\/(\d+)\.jpg$/, {
      fetchFn,
      onPage: ({ matchedCount }) => {
        invCoversCount = matchedCount;
        emitInventoryProgress();
      },
    }),
    readR2SyncState(r2Config, { fetchFn, nowMs: startMs, recheckDays: options.recheckDays }),
  ]);
  invProgress.finish();

  if (syncState.readFailed) {
    const warnFn = typeof logger?.warn === 'function' ? logger.warn.bind(logger) : logger.log.bind(logger);
    warnFn(
      `::warning::Failed to read existing ${SYNC_STATE_OBJECT_KEY}; preserving remote cooldown state without overwriting.`
    );
  }

  let r2ApiCalls = booksInv.apiCalls + coversInv.apiCalls + syncState.apiCalls;
  const plan = buildR2DeltaPlan({
    books,
    existingBookIds: booksInv.ids,
    existingTxtIds: booksInv.txtIds,
    existingEpubIds: booksInv.epubIds,
    existingHtmlZipIds: booksInv.htmlZipIds,
    existingBookKeysById: booksInv.keysById,
    existingCoverIds: coversInv.ids,
    syncState,
    options,
    isFullCatalog,
  });

  if (plan.skippedUnverifiedIds.length > 0) {
    const warnFn = typeof logger?.warn === 'function' ? logger.warn.bind(logger) : logger.log.bind(logger);
    warnFn(
      `  ⚠ Fail-closed copyright guard: skipped ${plan.skippedUnverifiedIds.length} unverified --ids not found in catalog metadata (${plan.skippedUnverifiedIds.slice(0, 10).join(', ')}).`
    );
  }

  if (
    options.rsyncHost === 'auto' &&
    plan.uploadQueue.length > 0 &&
    !options.dryRun &&
    (engine === 'rsync' || engine === 'wsl-rsync') &&
    (typeof deps.probeFn === 'function' || !deps.spawnFn)
  ) {
    try {
      const initialOrder = [...rsyncHostOrder];
      const probeFn = deps.probeFn || probeRsyncFeedMetadata;
      const rankFn = deps.rankFn || rankFeedHostsByFreshness;
      const probes = await Promise.all(
        rsyncHostOrder.map((host) =>
          probeFn({
            fileName: 'pg_catalog.csv.gz',
            host,
            useWsl: engine === 'wsl-rsync',
            spawnFn,
          })
        )
      );
      rsyncHostOrder = rankFn(rsyncHostOrder, probes);
      if (rsyncHostOrder[0] && rsyncHostOrder[0] !== initialOrder[0]) {
        logger.log(
          `  ℹ Freshness probe promoted ${rsyncHostOrder[0]} ahead of ${initialOrder[0]} (strictly newer pg_catalog.csv.gz mtime).`
        );
      }
    } catch {
      // Non-blocking fallback to default host order when --list-only probe fails
    }
  }

  logger.log(
    formatR2CoverageBanner(plan, {
      dryRun: options.dryRun,
      engine,
      rsyncHost: options.rsyncHost,
      rsyncHostOrder,
    })
  );

  const summary = {
    skippedUnconfigured: false,
    eligibleBookCount: plan.eligibleBookCount,
    existingTextsBefore: plan.existingTextsCount,
    existingReadableBefore: plan.existingReadableCount ?? plan.existingTextsCount,
    existingEpubsBefore: plan.existingEpubsCount || 0,
    existingHtmlZipsBefore: plan.existingHtmlZipsCount || 0,
    existingCoversBefore: plan.existingCoversCount,
    textsUploaded: 0,
    epubsUploaded: 0,
    htmlZipsUploaded: 0,
    richCoveredNewCount: 0,
    textsTranscoded: 0,
    coversUploaded: 0,
    textsDeleted: 0,
    epubsDeleted: 0,
    htmlZipsDeleted: 0,
    deletedReadableUniqueCount: 0,
    coversDeleted: 0,
    deletedCopyrightedCount: 0,
    deletedWithdrawnCount: 0,
    noReadablePgFormatCount: plan.noReadablePgFormatCount || 0,
    noReadableUnmarkedCount: plan.noReadableUnmarkedCount || 0,
    activeFormatsLabel: formatActiveFormatsSummary(options),
    skippedCopyrightCount: plan.skippedCopyrightIds.length,
    skippedUnverifiedCount: plan.skippedUnverifiedIds.length,
    knownMissingTextsCount: Object.keys(syncState.missingTexts).length,
    knownOversizedTextsCount: Object.keys(syncState.oversizedTexts || {}).length,
    knownUnrecoverableTextsCount: Object.keys(syncState.unrecoverableTexts || {}).length,
    knownMissingCoversCount: Object.keys(syncState.missingCovers).length,
    failedCount: 0,
    r2ApiCalls,
    engine,
    rsyncHost: options.rsyncHost || 'auto',
    rsyncHostOrder,
    rsyncHostsUsed: [],
    catalogSource,
    stoppedByTimeBudget: false,
    elapsedSeconds: 0,
    purgeTags: [],
    changedBooks: [],
  };
  const rsyncHostsUsedSet = new Set();
  const deletedBookIdsSet = new Set();
  const applyDeletedKeyTelemetry = (target) => {
    if (target.key.startsWith('books/')) {
      if (target.key.endsWith('.epub')) summary.epubsDeleted++;
      else if (target.key.endsWith('.html.zip')) summary.htmlZipsDeleted++;
      else summary.textsDeleted++;
      deletedBookIdsSet.add(target.id);
      summary.deletedReadableUniqueCount = deletedBookIdsSet.size;
    } else {
      summary.coversDeleted++;
    }
    if (target.reason === 'copyrighted') summary.deletedCopyrightedCount++;
    else summary.deletedWithdrawnCount++;
  };

  const bookMetaById = new Map(books.map((b) => [b.id, b]));
  const changedMap = new Map();
  const reconciledFormatsMap = new Map();
  const purgedBookIds = new Set();
  const purgedCoverIds = new Set();
  const swrNewCoverIds = new Set();
  const clearedKeys = { covers: new Set(), texts: new Set() };
  const recordChanged = (book, updates) => {
    const meta = bookMetaById.get(book.id);
    const existing = changedMap.get(book.id) || {
      id: book.id,
      title: book.title || meta?.title || `Gutenberg #${book.id}`,
      downloadCount:
        typeof book.downloadCount === 'number'
          ? book.downloadCount
          : meta?.download_count || 0,
      textOutcome: '—',
      coverOutcome: '—',
      note: '',
    };
    if (updates.textOutcome) existing.textOutcome = updates.textOutcome;
    if (updates.coverOutcome) existing.coverOutcome = updates.coverOutcome;
    if (updates.note) {
      existing.note = existing.note ? `${existing.note}; ${updates.note}` : updates.note;
    }
    changedMap.set(book.id, existing);
  };

  const maxDurationMs = options.maxMinutes ? options.maxMinutes * 60_000 : null;
  const isOverBudget = () => Boolean(maxDurationMs && nowFn() - startMs >= maxDurationMs);

  // 1. Prune copyrighted & withdrawn R2 objects first (legal compliance & $0 DeleteObject)
  let stateDirty = syncState.dirty;

  try {
    for (const target of plan.deleteTargets) {
      if (!options.dryRun && isOverBudget()) {
        summary.stoppedByTimeBudget = true;
        break;
      }
      if (options.dryRun) {
        applyDeletedKeyTelemetry(target);
        recordChanged(
          { id: target.id },
          target.key.startsWith('books/')
            ? { textOutcome: `would prune (${target.reason})` }
            : { coverOutcome: `would prune (${target.reason})` }
        );
        continue;
      }

      try {
        await deleteR2Object(r2Config, target.key, { fetchFn });
        summary.r2ApiCalls++;
        applyDeletedKeyTelemetry(target);
        if (target.key.startsWith('books/')) {
          purgedBookIds.add(target.id);
        } else {
          purgedCoverIds.add(target.id);
        }
        recordChanged(
          { id: target.id },
          target.key.startsWith('books/')
            ? { textOutcome: `🗑 pruned (${target.reason})` }
            : { coverOutcome: `🗑 pruned (${target.reason})` }
        );
      } catch (err) {
        summary.failedCount++;
        recordChanged(
          { id: target.id },
          { note: `delete error: ${err.message}` }
        );
      }
    }

    // 2. Upload missing / updated books & covers
    if (plan.uploadQueue.length > 0 && !options.dryRun && !summary.stoppedByTimeBudget) {
      if (engine === 'rsync' || engine === 'wsl-rsync') {
        const useWsl = engine === 'wsl-rsync';
        const batchSize = deps.rsyncBatchSize || RSYNC_BATCH_SIZE;
        const richBatchSize = deps.richBatchSize || RICH_FALLBACK_BATCH_SIZE;
        const epubRemoteSources = buildRsyncSourcesForOrder(rsyncHostOrder, 'gutenberg-epub');
        const mainRemoteSources = buildRsyncSourcesForOrder(rsyncHostOrder, 'gutenberg');
        const runBatchRsyncWithProgress = async ({
          label,
          manifestFile,
          remoteSources,
          cwd,
          failoverTag,
          maxSizeBytes = null,
        }) => {
          const progress = createCliProgressReporter({
            enabled: true,
            env,
            logger,
            nowFn,
            ...(deps.progressOptions || {}),
          });
          try {
            return await runRsyncCommandWithRetry(
              {
                useWsl,
                manifestFile,
                remoteSources,
                maxSizeBytes,
                cwd,
                spawnFn,
                onProgress: ({ file, percent, speedLabel, eta }) => {
                  const filePart = file ? `${file} · ` : '';
                  const etaPart = eta ? ` · ETA ${eta}` : '';
                  progress.update(
                    percent,
                    `  ⏳ ${label}: ${filePart}${percent}% · ${speedLabel}${etaPart}`
                  );
                },
              },
              {
                maxRetries: deps.rsyncRetries,
                baseDelayMs: deps.rsyncRetryDelayMs,
                sleepFn,
                onRetry: ({ attempt, maxRetries, prevSource, nextSource, error }) => {
                  progress.finish();
                  logger.log(
                    `  ⚠ rsync failover (${failoverTag}): ${extractRsyncHost(prevSource) || prevSource} failed (${error.message}); switching to ${extractRsyncHost(nextSource) || nextSource} (retry ${attempt}/${maxRetries})`
                  );
                },
              }
            );
          } finally {
            progress.finish();
          }
        };

        for (let i = 0; i < plan.uploadQueue.length; i += batchSize) {
          if (isOverBudget()) {
            summary.stoppedByTimeBudget = true;
            break;
          }
          const batchNum = Math.floor(i / batchSize) + 1;
          const totalBatches = Math.ceil(plan.uploadQueue.length / batchSize);
          const batch = plan.uploadQueue.slice(i, i + batchSize);
          const batchDir = fsImpl.mkdtempSync(path.join(os.tmpdir(), 'bookarium-r2-'));
          try {
            const epubManifestLines = [];
            for (const item of batch) {
              if (item.needsCover) epubManifestLines.push(`${item.id}/pg${item.id}.cover.medium.jpg`);
              if (item.needsText) epubManifestLines.push(`${item.id}/pg${item.id}.txt`);
            }
            let epubRes = null;
            const missingMainTexts = [];
            if (epubManifestLines.length > 0) {
              fsImpl.writeFileSync(path.join(batchDir, 'manifest.txt'), `${epubManifestLines.join('\n')}\n`, 'utf8');
              const batchRequestsAnyText = batch.some((item) => item.needsText);
              epubRes = await runBatchRsyncWithProgress({
                label: `Batch ${batchNum}/${totalBatches} rsync (epub/txt/cover)`,
                manifestFile: 'manifest.txt',
                remoteSources: epubRemoteSources,
                maxSizeBytes: batchRequestsAnyText ? MAX_RSYNC_TEXT_WIRE_BYTES : MAX_R2_COVER_BYTES,
                cwd: batchDir,
                failoverTag: `Batch ${batchNum}/${totalBatches} · epub`,
              });
              if (epubRes?.host) rsyncHostsUsedSet.add(epubRes.host);

              const missingCoverIdxs = new Set();
              const coverResults = new Array(batch.length).fill(null);
              const textResults = new Array(batch.length).fill(null);
              const epubUploadTasks = [];
              let anyEpubFileFound = false;

              for (let idx = 0; idx < batch.length; idx++) {
                const item = batch[idx];
                const idKey = String(item.id);
                if (item.needsCover) {
                  const localCover = path.join(batchDir, idKey, `pg${item.id}.cover.medium.jpg`);
                  const coverRead = readVerifiedLocalBatchFileStatus(
                    batchDir,
                    localCover,
                    fsImpl,
                    MAX_R2_COVER_BYTES
                  );
                  const rawCover = coverRead.status === 'ok' ? coverRead.buffer : null;
                  if (coverRead.status === 'oversized') {
                    anyEpubFileFound = true;
                    missingCoverIdxs.add(idx);
                  } else if (rawCover) {
                    anyEpubFileFound = true;
                    if (
                      rawCover.byteLength > 0 &&
                      rawCover.byteLength <= MAX_R2_COVER_BYTES &&
                      isValidJpegBuffer(rawCover) &&
                      !isHtmlPayload(null, rawCover.subarray(0, 256).toString('utf8'))
                    ) {
                      epubUploadTasks.push(async () => {
                        if (isOverBudget()) {
                          summary.stoppedByTimeBudget = true;
                          return;
                        }
                        try {
                          await putR2Object(r2Config, `covers/${item.id}.jpg`, rawCover, 'image/jpeg', { fetchFn });
                          coverResults[idx] = { ok: true, idKey };
                        } catch (err) {
                          coverResults[idx] = { ok: false, error: err.message };
                        }
                      });
                    } else if (
                      rawCover.byteLength === 0 ||
                      rawCover.byteLength > MAX_R2_COVER_BYTES ||
                      !isValidJpegBuffer(rawCover)
                    ) {
                      missingCoverIdxs.add(idx);
                    }
                  } else {
                    missingCoverIdxs.add(idx);
                  }
                }

                if (item.needsText) {
                  const plainTxt = path.join(batchDir, idKey, `pg${item.id}.txt`);
                  const txtRead = readVerifiedLocalBatchFileStatus(
                    batchDir,
                    plainTxt,
                    fsImpl,
                    MAX_R2_BOOK_BYTES
                  );
                  if (txtRead.status === 'oversized') {
                    anyEpubFileFound = true;
                    missingMainTexts.push(item);
                  } else if (txtRead.status === 'ok') {
                    const rawTxt = txtRead.buffer;
                    anyEpubFileFound = true;
                    if (rawTxt.byteLength > 0 && rawTxt.byteLength <= MAX_R2_BOOK_BYTES) {
                      const { buffer: normalizedTxt, transcodedFrom } = normalizeTextBufferToUtf8(rawTxt);
                      if (
                        normalizedTxt.byteLength > 0 &&
                        normalizedTxt.byteLength <= MAX_R2_BOOK_BYTES &&
                        !isHtmlPayload(null, normalizedTxt.subarray(0, 512).toString('utf8'))
                      ) {
                        epubUploadTasks.push(async () => {
                          if (isOverBudget()) {
                            summary.stoppedByTimeBudget = true;
                            return;
                          }
                          try {
                            const gzTxt = zlib.gzipSync(normalizedTxt, { level: 9 });
                            await putR2Object(r2Config, `books/${item.id}.txt.gz`, gzTxt, 'application/gzip', { fetchFn });
                            textResults[idx] = { ok: true, idKey, transcodedFrom };
                          } catch (err) {
                            textResults[idx] = { ok: false, error: err.message };
                          }
                        });
                      } else {
                        missingMainTexts.push(item);
                      }
                    } else {
                      missingMainTexts.push(item);
                    }
                  } else {
                    missingMainTexts.push(item);
                  }
                }
              }

              await runWithConcurrency(epubUploadTasks, options.concurrency);

              const epubSuspiciousZeroTransfer =
                (epubRes?.exitCode === 23 || epubRes?.exitCode === 24) &&
                batch.length >= 10 &&
                !anyEpubFileFound;

              for (let idx = 0; idx < batch.length; idx++) {
                const item = batch[idx];
                const idKey = String(item.id);
                const coverOutcome = coverResults[idx];
                if (coverOutcome) {
                  if (coverOutcome.ok) {
                    summary.r2ApiCalls++;
                    summary.coversUploaded++;
                    if (Object.prototype.hasOwnProperty.call(syncState.missingCovers, idKey)) {
                      delete syncState.missingCovers[idKey];
                      stateDirty = true;
                    }
                    clearedKeys.covers.add(idKey);
                    if (options.force && coversInv.ids.has(item.id)) {
                      purgedCoverIds.add(item.id);
                    } else {
                      swrNewCoverIds.add(item.id);
                    }
                    recordChanged(item, { coverOutcome: '✅ uploaded' });
                  } else {
                    summary.failedCount++;
                    recordChanged(item, { coverOutcome: '❌ upload error', note: coverOutcome.error });
                  }
                } else if (missingCoverIdxs.has(idx)) {
                  if (epubSuspiciousZeroTransfer) {
                    summary.failedCount++;
                    recordChanged(item, { coverOutcome: '❌ rsync error', note: 'zero-transfer exit 23' });
                  } else {
                    syncState.missingCovers[idKey] = new Date(nowFn()).toISOString();
                    stateDirty = true;
                  }
                }

                const textOutcome = textResults[idx];
                if (textOutcome) {
                  if (textOutcome.ok) {
                    summary.r2ApiCalls++;
                    summary.textsUploaded++;
                    if (textOutcome.transcodedFrom) {
                      summary.textsTranscoded++;
                    }
                    if (clearBookTextCooldowns(syncState, clearedKeys, idKey)) {
                      stateDirty = true;
                    }
                    reconciledFormatsMap.set(item.id, { id: item.id, content_format: 'txt' });
                    if (options.force && booksInv.ids.has(item.id)) {
                      purgedBookIds.add(item.id);
                    }
                    recordChanged(item, {
                      textOutcome: '✅ uploaded',
                      ...(textOutcome.transcodedFrom ? { note: `transcoded ${textOutcome.transcodedFrom} -> utf-8` } : {}),
                    });
                  } else {
                    summary.failedCount++;
                    recordChanged(item, { textOutcome: '❌ upload error', note: textOutcome.error });
                  }
                }
              }
            } else {
              for (const item of batch) {
                if (item.needsText) missingMainTexts.push(item);
              }
            }

            let mainRes = null;
            if (missingMainTexts.length > 0 && !isOverBudget() && !summary.stoppedByTimeBudget) {
              const mainManifestLines = [];
              for (const item of missingMainTexts) {
                const dir = buildGutenbergPathDir(item.id);
                mainManifestLines.push(`${dir}/${item.id}-0.txt`, `${dir}/${item.id}.txt`, `${dir}/${item.id}-8.txt`);
              }
              fsImpl.writeFileSync(path.join(batchDir, 'manifest-main.txt'), `${mainManifestLines.join('\n')}\n`, 'utf8');
              mainRes = await runBatchRsyncWithProgress({
                label: `Batch ${batchNum}/${totalBatches} rsync (main txt fallback)`,
                manifestFile: 'manifest-main.txt',
                remoteSources: mainRemoteSources,
                maxSizeBytes: MAX_RSYNC_TEXT_WIRE_BYTES,
                cwd: batchDir,
                failoverTag: `Batch ${batchNum}/${totalBatches} · main`,
              });
              if (mainRes?.host) rsyncHostsUsedSet.add(mainRes.host);

              const mainResults = new Array(missingMainTexts.length).fill(null);
              const missingMainIdxs = new Set();
              const oversizedMainIdxs = new Set();
              const mainUploadTasks = [];
              let anyMainFileFound = false;

              for (let j = 0; j < missingMainTexts.length; j++) {
                const item = missingMainTexts[j];
                const idKey = String(item.id);
                const dir = buildGutenbergPathDir(item.id);
                const candidatePaths = [
                  path.join(batchDir, dir, `${item.id}-0.txt`),
                  path.join(batchDir, dir, `${item.id}.txt`),
                  path.join(batchDir, dir, `${item.id}-8.txt`),
                ];
                let rawTxt = null;
                for (const candidatePath of candidatePaths) {
                  const txtRead = readVerifiedLocalBatchFileStatus(
                    batchDir,
                    candidatePath,
                    fsImpl,
                    MAX_R2_BOOK_BYTES
                  );
                  if (txtRead.status === 'ok') {
                    rawTxt = txtRead.buffer;
                    break;
                  }
                  if (txtRead.status === 'oversized') {
                    anyMainFileFound = true;
                    oversizedMainIdxs.add(j);
                    rawTxt = null;
                    break;
                  }
                }
                if (rawTxt) {
                  anyMainFileFound = true;
                  if (rawTxt.byteLength > 0 && rawTxt.byteLength <= MAX_R2_BOOK_BYTES) {
                    const { buffer: normalizedTxt, transcodedFrom } = normalizeTextBufferToUtf8(rawTxt);
                    if (
                      normalizedTxt.byteLength > 0 &&
                      normalizedTxt.byteLength <= MAX_R2_BOOK_BYTES &&
                      !isHtmlPayload(null, normalizedTxt.subarray(0, 512).toString('utf8'))
                    ) {
                      mainUploadTasks.push(async () => {
                        if (isOverBudget()) {
                          summary.stoppedByTimeBudget = true;
                          return;
                        }
                        try {
                          const gzTxt = zlib.gzipSync(normalizedTxt, { level: 9 });
                          await putR2Object(r2Config, `books/${item.id}.txt.gz`, gzTxt, 'application/gzip', { fetchFn });
                          mainResults[j] = { ok: true, idKey, transcodedFrom };
                        } catch (err) {
                          mainResults[j] = { ok: false, error: err.message };
                        }
                      });
                    } else {
                      oversizedMainIdxs.add(j);
                    }
                  } else {
                    oversizedMainIdxs.add(j);
                  }
                } else if (!oversizedMainIdxs.has(j)) {
                  missingMainIdxs.add(j);
                }
              }

              await runWithConcurrency(mainUploadTasks, options.concurrency);

              const mainSuspiciousZeroTransfer =
                (mainRes?.exitCode === 23 || mainRes?.exitCode === 24) &&
                missingMainTexts.length >= 10 &&
                !anyMainFileFound;

              for (let j = 0; j < missingMainTexts.length; j++) {
                const item = missingMainTexts[j];
                const idKey = String(item.id);
                const mainOutcome = mainResults[j];
                if (mainOutcome) {
                  if (mainOutcome.ok) {
                    summary.r2ApiCalls++;
                    summary.textsUploaded++;
                    if (mainOutcome.transcodedFrom) {
                      summary.textsTranscoded++;
                    }
                    if (clearBookTextCooldowns(syncState, clearedKeys, idKey)) {
                      stateDirty = true;
                    }
                    reconciledFormatsMap.set(item.id, { id: item.id, content_format: 'txt' });
                    if (options.force && booksInv.ids.has(item.id)) {
                      purgedBookIds.add(item.id);
                    }
                    recordChanged(item, {
                      textOutcome: '✅ uploaded',
                      ...(mainOutcome.transcodedFrom ? { note: `transcoded ${mainOutcome.transcodedFrom} -> utf-8` } : {}),
                    });
                  } else {
                    summary.failedCount++;
                    recordChanged(item, { textOutcome: '❌ upload error', note: mainOutcome.error });
                  }
                } else if (oversizedMainIdxs.has(j)) {
                  syncState.oversizedTexts[idKey] = new Date(nowFn()).toISOString();
                  syncState.missingTexts[idKey] = new Date(nowFn()).toISOString();
                  stateDirty = true;
                  if (!hasEligiblePgRichFallback(item)) {
                    reconciledFormatsMap.set(item.id, { id: item.id, content_format: 'none' });
                  }
                  recordChanged(item, { textOutcome: '⏭ skipped (.txt oversized/invalid)' });
                } else if (missingMainIdxs.has(j)) {
                  if (mainSuspiciousZeroTransfer) {
                    summary.failedCount++;
                    recordChanged(item, { textOutcome: '❌ rsync error', note: 'zero-transfer exit 23' });
                  } else {
                    syncState.missingTexts[idKey] = new Date(nowFn()).toISOString();
                    stateDirty = true;
                  }
                }
              }
            }

            // Pass 3 (::gutenberg-epub Rich Fallback): EPUB -> HTML ZIP sub-chunked for live telemetry & bounded disk
            const richCandidates = batch.filter((item) => {
              const txtUploadedNow = reconciledFormatsMap.get(item.id)?.content_format === 'txt';
              if ((item.needsText && !txtUploadedNow) || (item.needsRichFallback && !item.needsText)) {
                return hasEligiblePgRichFallback(item);
              }
              return false;
            });

            let richRes = null;
            if (richCandidates.length > 0 && !isOverBudget() && !summary.stoppedByTimeBudget) {
              const totalRichChunks = Math.ceil(richCandidates.length / richBatchSize);
              for (let rStart = 0; rStart < richCandidates.length; rStart += richBatchSize) {
                if (isOverBudget() || summary.stoppedByTimeBudget) {
                  summary.stoppedByTimeBudget = true;
                  break;
                }
                const richChunk = richCandidates.slice(rStart, rStart + richBatchSize);
                const chunkNum = Math.floor(rStart / richBatchSize) + 1;
                const rangeStart = rStart + 1;
                const rangeEnd = rStart + richChunk.length;
                logger.log(
                  `  📦 Pass 3 Rich Fallback (${rangeStart}–${rangeEnd}/${richCandidates.length} · chunk ${chunkNum}/${totalRichChunks})...`
                );

                const richChunkDir = path.join(batchDir, `rich-chunk-${chunkNum}`);
                fsImpl.mkdirSync(richChunkDir, { recursive: true });
                try {
                  const richManifestLines = [];
                  for (const item of richChunk) {
                    if (item.allowEpub) {
                      richManifestLines.push(
                        `${item.id}/pg${item.id}-images.epub`,
                        `${item.id}/pg${item.id}-images-3.epub`,
                        `${item.id}/pg${item.id}.epub`
                      );
                    }
                    if (item.allowHtmlZip) {
                      richManifestLines.push(`${item.id}/pg${item.id}-h.zip`);
                    }
                  }
                  fsImpl.writeFileSync(
                    path.join(richChunkDir, 'manifest-rich.txt'),
                    `${richManifestLines.join('\n')}\n`,
                    'utf8'
                  );
                  richRes = await runBatchRsyncWithProgress({
                    label: `Pass 3 rich rsync (${chunkNum}/${totalRichChunks})`,
                    manifestFile: 'manifest-rich.txt',
                    remoteSources: epubRemoteSources,
                    maxSizeBytes: MAX_R2_ARCHIVE_BYTES,
                    cwd: richChunkDir,
                    failoverTag: `Batch ${batchNum}/${totalBatches} · rich ${chunkNum}/${totalRichChunks}`,
                  });
                  if (richRes?.host) rsyncHostsUsedSet.add(richRes.host);

                  const richResults = new Array(richChunk.length).fill(null);
                  const richUploadTasks = [];
                  let anyRichFileFound = false;

                  for (let k = 0; k < richChunk.length; k++) {
                    const item = richChunk[k];
                    const idKey = String(item.id);
                    const candidateFiles = [];
                    if (item.allowEpub) {
                      candidateFiles.push(
                        { rel: `pg${item.id}-images.epub`, format: 'epub', ext: 'epub', mime: 'application/epub+zip' },
                        { rel: `pg${item.id}-images-3.epub`, format: 'epub', ext: 'epub', mime: 'application/epub+zip' },
                        { rel: `pg${item.id}.epub`, format: 'epub', ext: 'epub', mime: 'application/epub+zip' }
                      );
                    }
                    if (item.allowHtmlZip) {
                      candidateFiles.push({
                        rel: `pg${item.id}-h.zip`,
                        format: 'html_zip',
                        ext: 'html.zip',
                        mime: 'application/zip',
                      });
                    }

                    let selectedArchive = null;
                    for (const cand of candidateFiles) {
                      const localPath = path.join(richChunkDir, idKey, cand.rel);
                      const archiveRead = readVerifiedLocalBatchFileStatus(
                        richChunkDir,
                        localPath,
                        fsImpl,
                        MAX_R2_ARCHIVE_BYTES
                      );
                      if (archiveRead.status === 'ok' || archiveRead.status === 'oversized') {
                        anyRichFileFound = true;
                      }
                      const rawArchive = archiveRead.status === 'ok' ? archiveRead.buffer : null;
                      if (
                        rawArchive &&
                        rawArchive.byteLength > 0 &&
                        rawArchive.byteLength <= MAX_R2_ARCHIVE_BYTES &&
                        isValidZipBuffer(rawArchive)
                      ) {
                        selectedArchive = { ...cand, buffer: rawArchive };
                        break;
                      }
                    }

                    if (selectedArchive) {
                      richUploadTasks.push(async () => {
                        if (isOverBudget()) {
                          summary.stoppedByTimeBudget = true;
                          richResults[k] = { ok: false, abortedByBudget: true };
                          return;
                        }
                        try {
                          const r2Key = `books/${item.id}.${selectedArchive.ext}`;
                          await putR2Object(r2Config, r2Key, selectedArchive.buffer, selectedArchive.mime, {
                            fetchFn,
                          });
                          richResults[k] = {
                            ok: true,
                            format: selectedArchive.format,
                            bytes: selectedArchive.buffer.byteLength,
                          };
                        } catch (err) {
                          richResults[k] = { ok: false, error: err.message };
                        }
                      });
                    }
                  }

                  await runWithConcurrency(richUploadTasks, options.concurrency);

                  const richSuspiciousZeroTransfer =
                    (richRes?.exitCode === 23 || richRes?.exitCode === 24) &&
                    richChunk.length >= 10 &&
                    !anyRichFileFound;
                  if (richSuspiciousZeroTransfer) {
                    logger.log(
                      `    ⚠ Pass 3 rich rsync exited ${richRes.exitCode} with 0 files across ${richChunk.length} items — skipping cooldown/format updates (treating as transient mirror failure).`
                    );
                  }

                  for (let k = 0; k < richChunk.length; k++) {
                    const item = richChunk[k];
                    const idKey = String(item.id);
                    const safeTitle = formatCompactBookTitle(item.title);
                    const richOutcome = richResults[k];
                    if (richOutcome) {
                      if (richOutcome.abortedByBudget) {
                        continue;
                      }
                      if (richOutcome.ok) {
                        summary.r2ApiCalls++;
                        if (richOutcome.format === 'epub') summary.epubsUploaded++;
                        else summary.htmlZipsUploaded++;
                        if (!booksInv.ids.has(item.id)) {
                          summary.richCoveredNewCount++;
                        }
                        if (clearBookTextCooldowns(syncState, clearedKeys, idKey)) {
                          stateDirty = true;
                        }
                        reconciledFormatsMap.set(item.id, {
                          id: item.id,
                          content_format: richOutcome.format,
                        });
                        if (options.force && booksInv.ids.has(item.id)) {
                          purgedBookIds.add(item.id);
                        }
                        const sizeMb = (richOutcome.bytes / (1024 * 1024)).toFixed(2);
                        recordChanged(item, {
                          textOutcome: `✅ uploaded (${richOutcome.format})`,
                          note: `${sizeMb} MiB`,
                        });
                        logger.log(`    ✅ #${item.id} (${safeTitle}): uploaded ${richOutcome.format} (${sizeMb} MiB)`);
                      } else {
                        summary.failedCount++;
                        recordChanged(item, {
                          textOutcome: '❌ rich upload error',
                          note: richOutcome.error,
                        });
                        logger.log(`    ❌ #${item.id} (${safeTitle}): rich upload error (${richOutcome.error})`);
                      }
                    } else if (richSuspiciousZeroTransfer) {
                      summary.failedCount++;
                      recordChanged(item, {
                        textOutcome: '⚠ rich rsync transient failure',
                        note: `exit ${richRes.exitCode} (0 files)`,
                      });
                      logger.log(`    ⚠ #${item.id} (${safeTitle}): rich rsync zero-transfer exit ${richRes.exitCode}; will retry next run`);
                    } else {
                      syncState.unrecoverableTexts[idKey] = new Date(nowFn()).toISOString();
                      syncState.missingTexts[idKey] = new Date(nowFn()).toISOString();
                      stateDirty = true;
                      reconciledFormatsMap.set(item.id, { id: item.id, content_format: 'none' });
                      recordChanged(item, { textOutcome: '⏭ unrecoverable (>25 MiB / missing)' });
                      logger.log(`    ⏭ #${item.id} (${safeTitle}): unrecoverable (>25 MiB / missing)`);
                    }
                  }
                } finally {
                  fsImpl.rmSync(richChunkDir, { recursive: true, force: true });
                }
              }
            }

            const batchHosts = [epubRes?.host, mainRes?.host, richRes?.host].filter(
              (host, idx, arr) => host && arr.indexOf(host) === idx
            );
            const hostTag = batchHosts.length > 0 ? ` [${batchHosts.join(', ')}]` : '';
            const showRichCounts =
              richCandidates.length > 0 || summary.epubsUploaded > 0 || summary.htmlZipsUploaded > 0;
            const richTag = showRichCounts
              ? `, +${summary.epubsUploaded} epub, +${summary.htmlZipsUploaded} html.zip`
              : '';
            logger.log(
              `  ↳ Batch ${batchNum}/${totalBatches}${hostTag}: +${summary.textsUploaded} texts${richTag}, +${summary.coversUploaded} covers | ${((nowFn() - startMs) / 1000).toFixed(1)}s elapsed`
            );
          } finally {
            fsImpl.rmSync(batchDir, { recursive: true, force: true });
          }
        }
      } else {
        throw new Error(
          `Unsupported transfer engine "${engine}". Only rsync and wsl-rsync are permitted for binary asset synchronization.`
        );
      }
    } else if (options.dryRun) {
      for (const item of plan.uploadQueue) {
        recordChanged(item, {
          textOutcome: item.needsText ? 'would upload' : 'cached',
          coverOutcome: item.needsCover ? 'would upload' : 'cached',
        });
      }
    }
  } finally {
    if (!options.dryRun && stateDirty && !syncState.readFailed) {
      try {
        const writeRes = await writeR2SyncState(r2Config, syncState, {
          fetchFn,
          nowMs: nowFn(),
          recheckDays: options.recheckDays,
          clearedKeys,
        });
        if (!writeRes?.skippedReadFailed) {
          summary.r2ApiCalls += 1 + (writeRes?.extraApiCalls || 0);
        }
      } catch (stateErr) {
        const warnFn =
          typeof logger?.warn === 'function' ? logger.warn.bind(logger) : logger.log.bind(logger);
        warnFn(`::warning::Failed to flush ${SYNC_STATE_OBJECT_KEY}: ${stateErr.message}`);
      }
    }
  }

  const SURGICAL_TAG_THRESHOLD = 16;
  const hardPurgeTags = [];
  if (purgedBookIds.size > SURGICAL_TAG_THRESHOLD) {
    hardPurgeTags.push('book-content');
  } else {
    for (const id of purgedBookIds) {
      hardPurgeTags.push(`book:${id}`);
    }
  }
  if (purgedCoverIds.size > SURGICAL_TAG_THRESHOLD) {
    hardPurgeTags.push('covers');
  } else {
    for (const id of purgedCoverIds) {
      hardPurgeTags.push(`cover:${id}`);
    }
  }
  const swrPurgeTags = [];
  if (swrNewCoverIds.size > SURGICAL_TAG_THRESHOLD) {
    swrPurgeTags.push('covers');
  } else {
    for (const id of swrNewCoverIds) {
      swrPurgeTags.push(`cover:${id}`);
    }
  }

  summary.knownMissingTextsCount = Object.keys(syncState.missingTexts).length;
  summary.knownOversizedTextsCount = Object.keys(syncState.oversizedTexts || {}).length;
  summary.knownUnrecoverableTextsCount = Object.keys(syncState.unrecoverableTexts || {}).length;
  summary.knownMissingCoversCount = Object.keys(syncState.missingCovers).length;
  summary.rsyncHostsUsed = Array.from(rsyncHostsUsedSet);
  summary.purgeTags = hardPurgeTags;
  summary.swrPurgeTags = swrPurgeTags;
  summary.reconciledFormats = Array.from(reconciledFormatsMap.values());
  summary.changedBooks = Array.from(changedMap.values());
  summary.elapsedSeconds = Math.max(0, (nowFn() - startMs) / 1000);
  summary.report = formatR2RunReport(summary, { dryRun: options.dryRun });

  if (options.purgeTagsFile && !options.dryRun) {
    fsImpl.writeFileSync(options.purgeTagsFile, summary.purgeTags.join(','), 'utf8');
    const swrTagsFile = path.join(path.dirname(options.purgeTagsFile), 'r2-swr-purge-tags.txt');
    if (swrPurgeTags.length > 0) {
      fsImpl.writeFileSync(swrTagsFile, swrPurgeTags.join(','), 'utf8');
    }
  }
  if (options.formatReportOut && !options.dryRun) {
    fsImpl.writeFileSync(
      options.formatReportOut,
      JSON.stringify({
        updatedAt: new Date(nowFn()).toISOString(),
        formats: summary.reconciledFormats,
      }),
      'utf8'
    );
  }

  if (summary.failedCount > 0 && !options.dryRun) {
    const warnFn =
      typeof logger?.warn === 'function' ? logger.warn.bind(logger) : logger.log.bind(logger);
    warnFn(`::warning::R2 delta asset sync completed with ${summary.failedCount} failed transfer(s).`);
  }

  logger.log(formatR2ConsoleSummary(summary, { dryRun: options.dryRun }));
  appendR2StepSummary(deps.stepSummaryPath, summary.report, fsImpl);

  return summary;
}

/* v8 ignore start */
if (require.main === module) {
  let cliOptions;
  try {
    cliOptions = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`✖ Error: ${err.message}`);
    process.exit(1);
  }
  if (cliOptions.help) {
    console.log(`
Bookarium Cloudflare R2 Delta Asset Sync
========================================
Synchronizes public-domain book texts (.txt.gz) and covers (.jpg) into private Cloudflare R2.

Options:
  --dry-run             Inspect R2 inventory and delta plan without mutating R2
  --limit=N             Max missing books to upload in this run
  --ids=1342,84         Target specific Gutenberg IDs cleanly
  --cache-file=PATH     Read compressed catalog snapshot (gutenberg-catalog-cache.json.gz)
  --catalog-source=MODE auto | snapshot | supabase (default: auto)
  --source=ENGINE       auto | rsync | wsl-rsync (rsync-only; HTTPS bulk transfers retired)
  --rsync-host=HOST     auto | aleph | ibiblio (primary rsync host; auto starts on ftp.ibiblio.org -> aleph.gutenberg.org)
  --concurrency=N       Bounded parallel R2 PutObject workers (1-16, default: 8)
  --max-minutes=N       Stop cleanly between batches before reaching minute budget
  --purge-tags-file=P   Write comma-separated Edge Cache tags (covers,book-content) on prune/force
  --formats=LIST        Comma-separated formats: txt,epub,html_zip,none (default: txt)
  --auto-fallback       Auto-fallback to EPUB -> HTML ZIP when .txt is missing/oversized (default: on)
  --no-auto-fallback    Disable automatic rich-format fallback (strict .txt-only)
  --format-report-out=P Write reconciled fallback formats JSON for catalog-sync.yml DB/cache sync
  --books-only          Sync texts only (skip covers)
  --covers-only         Sync covers only (skip texts)
  --force               Overwrite existing R2 objects in targeted scope
  --recheck-missing     Bypass 90-day missing-asset cooldown cache
  --no-prune            Skip copyrighted/withdrawn R2 object deletion
  --force-prune         Override 500-object withdrawn prune breaker
  --help, -h            Show this help message
`);
    process.exit(0);
  }
  runR2AssetSync(cliOptions, { stepSummaryPath: process.env.GITHUB_STEP_SUMMARY })
    .then((res) => {
      process.exit(shouldFailR2SyncRun(res) ? 1 : 0);
    })
    .catch((err) => {
      console.error(`Fatal error in sync-r2-assets: ${err.message}`);
      process.exit(1);
    });
}
/* v8 ignore stop */

module.exports = {
  R2_DEFAULT_TIMEOUT_MS,
  MAX_R2_BOOK_BYTES,
  MAX_R2_ARCHIVE_BYTES,
  MAX_R2_COVER_BYTES,
  MAX_R2_STATE_BYTES,
  MAX_RSYNC_TEXT_WIRE_BYTES,
  MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES,
  DEFAULT_MISSING_RECHECK_DAYS,
  RSYNC_BATCH_SIZE,
  RICH_FALLBACK_BATCH_SIZE,
  DEFAULT_R2_PUT_CONCURRENCY,
  R2_MIN_ATTEMPTS_FOR_RATIO_FAIL,
  R2_MAX_FAILURE_RATIO,
  DEFAULT_MAX_PRUNE_PER_RUN,
  MIN_ACTIVE_CATALOG_FOR_PRUNE,
  FULL_LEDGER_THRESHOLD,
  BULK_LEDGER_PREVIEW_ROWS,
  PRIORITY_HERO_BOOK_IDS,
  PRIORITY_HERO_BOOK_ID_SET,
  RSYNC_HOSTS,
  RSYNC_HOST_OPTIONS,
  RSYNC_EPUB_SOURCE,
  RSYNC_MAIN_SOURCE,
  RSYNC_IBIBLIO_EPUB_SOURCE,
  RSYNC_IBIBLIO_MAIN_SOURCE,
  resolveRsyncHostOrder,
  buildRsyncSourcesForOrder,
  SYNC_STATE_OBJECT_KEY,
  loadEnv,
  normalizeTextBufferToUtf8,
  isValidJpegBuffer,
  isValidZipBuffer,
  scanR2BookInventory,
  isHtmlPayload,
  isAllowedR2EndpointUrl,
  getR2Config,
  isR2Configured,
  assertValidR2ConfigIfPresent,
  signR2Request,
  XML_ENTITY_MAP,
  unescapeXmlEntities,
  parseListObjectsV2Xml,
  listR2PrefixIds,
  fetchBookTextFromR2,
  putR2Object,
  deleteR2Object,
  pruneExpiredStateEntries,
  readR2SyncState,
  mergeMissingTimestampMaps,
  mergeR2SyncStates,
  writeR2SyncState,
  parseCliArgs,
  readCatalogSnapshotFile,
  fetchCatalogFromSupabase,
  buildR2DeltaPlan,
  resolveTransferEngine,
  isRsyncTransportError,
  runRsyncCommand,
  runRsyncCommandWithRetry,
  runWithConcurrency,
  shouldFailR2SyncRun,
  formatR2CoverageBanner,
  formatR2RunReport,
  formatR2ConsoleSummary,
  appendR2StepSummary,
  runR2AssetSync,
  assertSafeRsyncOperand,
  readVerifiedLocalBatchFile,
  readVerifiedLocalBatchFileStatus,
};
