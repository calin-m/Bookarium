#!/usr/bin/env node
/**
 * Bookarium — Autonomous Full-Catalog Gutenberg Ingestion & Sync Engine
 * 
 * Streams and decompresses Project Gutenberg's official catalog dump (pg_catalog.csv.gz),
 * parses authors, translators, lifespans, subjects, and format links, and batch-upserts
 * public domain metadata into Supabase PostgreSQL (public.books) with zero text bloat.
 *
 * @module scripts/sync-gutenberg-catalog
 * @scope Weekly streaming ingestion orchestrator delegating RDF/CSV parsing, snapshot caching, taxonomy aggregation, and format reconciliation to `scripts/lib/catalog/{rdf-csv-parsers,snapshot-cache,taxonomy-aggregator,format-reconciler}.js` while owning feed acquisition, circuit breakers, and `public.books` / `public.catalog_taxonomies` upserts.
 * @invariant Acquire official `pg_catalog.csv.gz` and `rdf-files.tar.bz2` archives via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `redirect: 'manual'` with `<= 3` hops validated against `ALLOWED_OFFICIAL_PG_FEED_HOSTS`, HTTPS-only, empty credentials/port via `assertAllowedOfficialPgFeedUrl`, `Bookarium-Gatekeeper/1.0` User-Agent, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection, wire `SHA-256`) with automatic failover to multi-host port-873 `rsync` `::gutenberg-epub/feeds/` transfers (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` via `scripts/lib/gutenberg-rsync.js`, defaulting to `--rsync-host=auto` with `--list-only` newest-`mtime` freshness ranking, `ftp.ibiblio.org` tie-break priority, and `30s` CI progress heartbeats), pipe live speed/ETA telemetry into `scripts/lib/cli-progress.js`, abort throttled mirrors (`< 64 KB/s` past `FEED_THROTTLE_WARMUP_MS` with failover), enforce fail-closed `tar`/`gunzip` exit checks, extract `<pgterms:downloads>`, RDF `<pgterms:file>` `pg_formats` (`txt`, `epub`, `html_zip`), and `<dcterms:rights>` via a fail-closed public-domain allowlist (`isRdfCopyrightedNotice` flagging any non-empty notice lacking explicit `public domain`/`not copyrighted` clearance as `copyright: true`), resolve initial `content_format` honoring `--formats` / `--auto-fallback` (`txt` / `epub` / `html_zip` / `none`) and reconcile post-R2 uploads via `--reconcile-formats=r2-format-report.json`, preserve cached and live DB `copyright` flags when RDF feeds are unavailable (including under `--update-existing`), and defer unverified brand-new books during unexpected RDF outages (`reconcileBatchWithoutRdfRights`).
 * @invariant Diff in RAM against `gutenberg-catalog-cache.json.gz` (skipping minor weekly `download_count` jitter via `hasSignificantDownloadCountChange` — persisting only `0 <-> >0`, `>= 50` & `>= 5%`, or `>= 500` deltas to curb MVCC heap/GIN bloat while preserving the existing DB/cached `download_count` in `nextSnapshotBooksById` for skipped rows so sub-threshold weekly deltas accumulate accurately and preserving cached `download_count` when RDF counts are absent — emitting companion `.sha256` sidecars verified via `crypto.timingSafeEqual` on restore, enforcing `--require-checksum` when supplied, bounding decompressed CSV/RDF/snapshot payloads via `MAX_CSV_UNCOMPRESSED_BYTES`, `MAX_RDF_UNCOMPRESSED_BYTES`, and `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, preserving existing `quotes` column on `ignoreDuplicates: false` upserts, and stripping deprecated `formats`, `media_type`, and `content` fields before `.upsert()`), aggregate full-run taxonomies into `public.catalog_taxonomies` (`MIN_TAXONOMY_BOOK_COUNT = 3`, `MAX_AUTHOR_TAXONOMIES = 500`, skipping stale pruning on `--limit`/`--languages` runs) via 2-pass `buildCatalogTaxonomyRows` computing bounded nullable `stats JSONB` for winning top-`MAX_AUTHOR_TAXONOMIES` authors (incl. uncapped `distinctLanguages`) plus all winning `category` and `reading_list` collections and emitting all `58` fixed `genre`/`language`/`era` hub count rows (`stats: null`) plus `1` global `kind = 'corpus', slug = 'global'` snapshot row, emit `--diff-output=quote-diff.json` for zero-scan downstream quote sync, and write Markdown-escaped unified `H2` `$GITHUB_STEP_SUMMARY` integrity reports (`appendCatalogStepSummary` including PD format breakdown/withdrawn/duration + `appendFormatReconciliationStepSummary` reporting final patched snapshot SHA-256).
 * @invariant Gate withdrawn-book deletion (`reconcileWithdrawnCatalogBooks`) behind `MIN_ACTIVE_CATALOG_FOR_PRUNE`, `MAX_WITHDRAWN_PRUNE_PER_RUN`, and `PROTECTED_HERO_BOOK_IDS`.
 * @rationale Fetches fresh daily bulk catalog archives from Project Gutenberg's officially published `/cache/epub/feeds/` HTTPS endpoint (strictly the 2 compressed feed files, never HTML/book pages) while failing over cleanly to multi-host port-873 `rsync` (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` with `30s` CI progress heartbeats) so weekly syncs complete in seconds rather than stalling silently on stale mirrors, prevents copyrighted Project Gutenberg titles from bypassing US public-domain filters, detects truncated/corrupted archives fail-closed, keeps bulk book/cover R2 sync strictly `rsync`-only and runtime `src/` strictly R2-only, pre-aggregates taxonomy counts off-database to protect Free Tier quotas, and eliminates retired column writes from PostgREST upserts and cache snapshots.
 * @adr ADR-040, ADR-073, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087, ADR-089, ADR-091
 *
 * Usage:
 *   node scripts/sync-gutenberg-catalog.js --dry-run
 *   node scripts/sync-gutenberg-catalog.js --limit=100
 *   node scripts/sync-gutenberg-catalog.js --languages=en,fr,de
 *   node scripts/sync-gutenberg-catalog.js --rsync-host=auto
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');
const { createCliProgressReporter } = require('./lib/cli-progress');
const {
  PRIORITY_HERO_BOOK_ID_SET,
  loadEnv,
  escapeMarkdownCell,
  appendStepSummary,
  computeLifespanBounds,
  formatBookariumUserAgent,
} = require('./lib/cli-common');
const {
  RSYNC_HOST_OPTIONS,
  DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  DEFAULT_FEED_THROTTLE_WARMUP_MS,
  DEFAULT_MIN_FEED_BYTES_PER_SEC,
  resolveRsyncHostOrder,
  resolveTransferEngine,
  probeRsyncFeedMetadata,
  rankFeedHostsByFreshness,
  runRsyncFileDownload,
} = require('./lib/gutenberg-rsync');
const {
  MAX_RDF_UNCOMPRESSED_BYTES,
  MAX_RDF_LINE_BYTES,
  parseYear,
  parseContributors,
  normalizeCsvRow,
  isRdfCopyrightedNotice,
  resolveEffectiveBookFormat,
  parseRdfCatalogSignalsStream,
  parseRdfDownloadCountsStream,
  isFileLeadingBytesHtml,
  computeFileSha256Hex,
  parseRdfArchiveFile,
  parseCsvArchiveFile,
} = require('./lib/catalog/rdf-csv-parsers');
const {
  extractCacheableBookRecord,
  computeSha256Hex,
  parseSha256SidecarText,
  isSha256TimingSafeEqual,
  loadCatalogSnapshotCache,
  saveCatalogSnapshotCache,
  computeCatalogQuotePoolDiff,
} = require('./lib/catalog/snapshot-cache');
const {
  MIN_TAXONOMY_BOOK_COUNT,
  MAX_AUTHOR_TAXONOMIES,
  normalizeTaxonomySlug,
  formatTaxonomyLabel,
  buildCatalogTaxonomyRows,
  syncCatalogTaxonomies,
} = require('./lib/catalog/taxonomy-aggregator');
const {
  appendFormatReconciliationStepSummary,
  fetchR2FormatSignals,
  reconcileFormatsFromReport,
} = require('./lib/catalog/format-reconciler');

// 1. Environment Loading & Lifespan Helpers (re-exported from ./lib/cli-common)

// 2. Author and Translator Lifespan Normalization
// 4. Parse Raw CSV Row into Normalized Book Record (formats derived deterministically via R2)
// 5b. Streaming RDF & CSV Catalog Feed Acquisition (rsync-only ::gutenberg-epub/feeds/)
const FEED_RETRY_DELAY_MS = 5_000;
const FEED_THROTTLE_WARMUP_MS = DEFAULT_FEED_THROTTLE_WARMUP_MS;
const MIN_FEED_BYTES_PER_SEC = DEFAULT_MIN_FEED_BYTES_PER_SEC;

function resolveCatalogRsyncHosts(rsyncHost = 'auto') {
  return resolveRsyncHostOrder(rsyncHost);
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

async function fetchFeedViaRsync({
  fileName,
  destDir,
  rsyncHost = 'auto',
  hostOrder = null,
  transferEngine = null,
  spawnFn = spawn,
  spawnSyncFn = spawnSync,
  sleepFn = sleepMs,
  probeFn = probeRsyncFeedMetadata,
  rankFn = rankFeedHostsByFreshness,
  downloadFn = runRsyncFileDownload,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  contimeoutSeconds = DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  timeoutSeconds = DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  nowFn = Date.now,
  onProgress = null,
  logger = null,
}) {
  const destPath = path.join(destDir, fileName);
  const engine = transferEngine || resolveTransferEngine('auto', process.platform, spawnSyncFn);
  const useWsl = engine === 'wsl-rsync';
  const baseOrder =
    Array.isArray(hostOrder) && hostOrder.length > 0
      ? [...hostOrder]
      : resolveCatalogRsyncHosts(rsyncHost);

  const probeResults = await Promise.all(
    baseOrder.map((host) =>
      Promise.resolve(
        probeFn({
          fileName,
          host,
          useWsl,
          contimeoutSeconds,
          timeoutSeconds,
          spawnFn,
        })
      ).catch((err) => ({
        ok: false,
        host,
        fileName,
        sizeBytes: null,
        mtimeMs: 0,
        mtimeLabel: null,
        errorMessage: err?.message || String(err),
      }))
    )
  );

  const probeByHost = new Map(probeResults.filter(Boolean).map((p) => [p.host, p]));
  const orderedHosts =
    String(rsyncHost || 'auto').trim().toLowerCase() === 'auto' && !hostOrder
      ? rankFn(baseOrder, probeResults)
      : baseOrder;

  if (logger && typeof logger.log === 'function') {
    const freshnessParts = orderedHosts.map((host) => {
      const p = probeByHost.get(host);
      if (p && p.ok && p.sizeBytes > 0) {
        const mb = (p.sizeBytes / (1024 * 1024)).toFixed(1);
        return `${host}: ${mb} MB @ ${p.mtimeLabel}`;
      }
      return `${host}: metadata unavailable`;
    });
    logger.log(`\n🔎 Freshness probe (${fileName}): ${freshnessParts.join(' | ')}`);
  }

  let lastError = null;
  for (let idx = 0; idx < orderedHosts.length; idx++) {
    const host = orderedHosts[idx];
    const probe = probeByHost.get(host);
    const expectedBytes = probe && probe.ok && probe.sizeBytes > 0 ? probe.sizeBytes : 0;
    if (idx > 0 && fs.existsSync(destPath)) {
      fs.rmSync(destPath, { force: true });
    }
    try {
      if (logger && typeof logger.log === 'function') {
        logger.log(
          `🔄 Fetching ${fileName} via ${engine} [Host ${idx + 1}/${orderedHosts.length}: ${host}] (${host}::gutenberg-epub/feeds/${fileName})...`
        );
      }
      await downloadFn({
        fileName,
        destDir,
        host,
        useWsl,
        contimeoutSeconds,
        timeoutSeconds,
        expectedBytes,
        allowThrottleAbort: idx < orderedHosts.length - 1,
        throttleWarmupMs,
        minBytesPerSec,
        onProgress,
        nowFn,
        spawnFn,
      });

      const downloadedBytes = fs.existsSync(destPath) ? fs.statSync(destPath).size : 0;
      if (downloadedBytes <= 0) {
        throw new Error(`rsync completed with empty file for ${fileName}`);
      }
      if (expectedBytes > 0 && downloadedBytes !== expectedBytes) {
        throw new Error(
          `Truncated rsync transfer for ${fileName} from ${host}: got ${downloadedBytes} of ${expectedBytes} expected bytes`
        );
      }
      if (isFileLeadingBytesHtml(destPath)) {
        throw new Error(`rsync returned HTML outage payload for ${fileName}`);
      }
      const archiveSha256 = await computeFileSha256Hex(destPath);
      return {
        archivePath: destPath,
        archiveSha256,
        downloadedBytes,
        expectedBytes: expectedBytes || null,
        mtimeLabel: probe && probe.ok ? probe.mtimeLabel : null,
        transport: 'rsync',
        host,
      };
    } catch (err) {
      lastError = err;
      if (fs.existsSync(destPath)) {
        fs.rmSync(destPath, { force: true });
      }
      if (idx < orderedHosts.length - 1) {
        if (logger && typeof logger.warn === 'function') {
          logger.warn(
            `  ⚠ Warning: rsync host [${idx + 1}/${orderedHosts.length}: ${host}] failed (${err.message || err}); trying next rsync host...`
          );
        }
        await sleepFn(retryDelayMs * (idx + 1));
      }
    }
  }

  throw lastError || new Error(`All rsync hosts failed while fetching ${fileName}`);
}

async function acquireFeedViaRsyncToTempDir({
  fileName,
  rsyncHost = 'auto',
  hostOrder = null,
  transferEngine = null,
  contimeoutSeconds = DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  timeoutSeconds = DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  sleepFn = sleepMs,
  probeFn = probeRsyncFeedMetadata,
  rankFn = rankFeedHostsByFreshness,
  downloadFn = runRsyncFileDownload,
  nowFn = Date.now,
  spawnFn = spawn,
  spawnSyncFn = spawnSync,
  onProgress = null,
  logger = null,
}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-feed-'));
  const cleanup = () => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
  };

  try {
    const meta = await fetchFeedViaRsync({
      fileName,
      destDir: tempDir,
      rsyncHost,
      hostOrder,
      transferEngine,
      contimeoutSeconds,
      timeoutSeconds,
      retryDelayMs,
      throttleWarmupMs,
      minBytesPerSec,
      sleepFn,
      probeFn,
      rankFn,
      downloadFn,
      nowFn,
      spawnFn,
      spawnSyncFn,
      onProgress,
      logger,
    });
    return {
      ...meta,
      transportSource: `rsync://${meta.host}`,
      tempDir,
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

const OFFICIAL_PG_FEED_URLS = Object.freeze({
  'rdf-files.tar.bz2': 'https://www.gutenberg.org/cache/epub/feeds/rdf-files.tar.bz2',
  'pg_catalog.csv.gz': 'https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz',
});
const ALLOWED_OFFICIAL_PG_FEED_HOSTS = new Set([
  'www.gutenberg.org',
  'gutenberg.org',
  'aleph.gutenberg.org',
  'ftp.ibiblio.org',
]);
const MAX_OFFICIAL_FEED_REDIRECTS = 3;
const FEED_SOURCE_OPTIONS = new Set(['auto', 'https', 'rsync']);
const MAX_OFFICIAL_FEED_BYTES = 512 * 1024 * 1024;
const DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS = 60_000;

function assertAllowedOfficialPgFeedUrl(rawUrl, fileName = '') {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || ''));
  } catch {
    throw new Error(`Refusing malformed official PG feed URL "${rawUrl}"${fileName ? ` for ${fileName}` : ''}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Refusing non-HTTPS official PG feed URL "${parsed.href}"${fileName ? ` for ${fileName}` : ''}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`Refusing credentialed official PG feed URL "${parsed.origin}"${fileName ? ` for ${fileName}` : ''}`);
  }
  if (parsed.port) {
    throw new Error(`Refusing custom-port official PG feed URL "${parsed.origin}"${fileName ? ` for ${fileName}` : ''}`);
  }
  if (!ALLOWED_OFFICIAL_PG_FEED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `Refusing disallowed official PG feed host "${parsed.hostname}"${fileName ? ` for ${fileName}` : ''}`
    );
  }
  return parsed.href;
}

function resolveOfficialPgFeedUrl(fileName) {
  const key = String(fileName || '').trim();
  if (!Object.prototype.hasOwnProperty.call(OFFICIAL_PG_FEED_URLS, key)) {
    throw new Error(
      `Unsupported official Project Gutenberg feed file "${fileName}". Expected rdf-files.tar.bz2 or pg_catalog.csv.gz.`
    );
  }
  return OFFICIAL_PG_FEED_URLS[key];
}

function resolveCatalogFeedSource(feedSource = 'auto') {
  const normalized = String(feedSource || 'auto').trim().toLowerCase();
  if (!FEED_SOURCE_OPTIONS.has(normalized)) {
    throw new Error(
      `Unsupported --feed-source "${feedSource}". Expected auto, https, or rsync.`
    );
  }
  return normalized;
}

async function fetchFeedViaOfficialHttps({
  fileName,
  destDir,
  fetchFn = fetch,
  timeoutMs = DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS,
  maxBytes = MAX_OFFICIAL_FEED_BYTES,
  onProgress = null,
  nowFn = Date.now,
  logger = null,
}) {
  const url = resolveOfficialPgFeedUrl(fileName);
  const destPath = path.join(destDir, fileName);
  const startedAtMs = nowFn();
  const effectiveTimeoutMs =
    typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? timeoutMs
      : DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS;
  const effectiveMaxBytes =
    typeof maxBytes === 'number' && Number.isFinite(maxBytes) && maxBytes > 0
      ? maxBytes
      : MAX_OFFICIAL_FEED_BYTES;

  if (logger && typeof logger.log === 'function') {
    logger.log(`🌐 Fetching ${fileName} via official PG HTTPS feed (${url})...`);
  }

  const controller = new AbortController();
  let idleTimer = null;
  const resetIdleTimer = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      controller.abort(
        new Error(`Official HTTPS feed timed out after ${Math.round(effectiveTimeoutMs / 1000)}s`)
      );
    }, effectiveTimeoutMs);
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  };

  const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
  let fileStream = null;
  let reader = null;
  let activeBody = null;
  try {
    let currentUrl = assertAllowedOfficialPgFeedUrl(url, fileName);
    let res = null;
    for (let hop = 0; hop <= MAX_OFFICIAL_FEED_REDIRECTS; hop++) {
      resetIdleTimer();
      res = await fetchFn(currentUrl, {
        method: 'GET',
        headers: {
          'User-Agent': formatBookariumUserAgent('Bookarium-Gatekeeper/1.0'),
        },
        redirect: 'manual',
        signal: controller.signal,
      });
      activeBody = res && res.body ? res.body : null;
      resetIdleTimer();

      if (res && REDIRECT_STATUS_CODES.has(res.status)) {
        const locationHeader = res.headers && typeof res.headers.get === 'function'
          ? res.headers.get('location')
          : null;
        if (activeBody && typeof activeBody.cancel === 'function') {
          try {
            await activeBody.cancel();
          } catch {
            // Non-blocking cleanup of redirect response body
          }
          activeBody = null;
        }
        if (hop >= MAX_OFFICIAL_FEED_REDIRECTS) {
          throw new Error(
            `Official PG feed exceeded maximum redirects (${MAX_OFFICIAL_FEED_REDIRECTS}) for ${fileName}`
          );
        }
        if (!locationHeader || !locationHeader.trim()) {
          throw new Error(
            `Official PG feed returned HTTP ${res.status} without Location header for ${fileName}`
          );
        }
        let resolvedRedirectUrl = '';
        try {
          resolvedRedirectUrl = new URL(locationHeader.trim(), currentUrl).href;
        } catch {
          throw new Error(
            `Official PG feed returned malformed Location header "${locationHeader.trim()}" for ${fileName}`
          );
        }
        currentUrl = assertAllowedOfficialPgFeedUrl(resolvedRedirectUrl, fileName);
        continue;
      }
      break;
    }

    if (!res || res.status !== 200) {
      throw new Error(`Official PG feed returned HTTP ${res ? res.status : 'unknown'} for ${fileName}`);
    }
    if (res.url && typeof res.url === 'string') {
      currentUrl = assertAllowedOfficialPgFeedUrl(res.url, fileName);
    }
    const resolvedHost = new URL(currentUrl).hostname;

    const rawContentLength = res.headers && typeof res.headers.get === 'function'
      ? res.headers.get('content-length')
      : null;
    const expectedBytes =
      rawContentLength && /^\d+$/.test(rawContentLength.trim())
        ? Number.parseInt(rawContentLength.trim(), 10)
        : 0;
    if (expectedBytes > effectiveMaxBytes) {
      throw new Error(
        `Official PG feed ${fileName} exceeds max size (${expectedBytes} > ${effectiveMaxBytes} bytes)`
      );
    }
    if (!res.body || typeof res.body.getReader !== 'function') {
      throw new Error(`Official PG feed response body is unavailable for ${fileName}`);
    }

    fileStream = fs.createWriteStream(destPath);
    const streamErrorPromise = new Promise((_, reject) => {
      fileStream.once('error', reject);
    });
    streamErrorPromise.catch(() => {});

    reader = res.body.getReader();
    activeBody = null;
    let downloadedBytes = 0;

    while (true) {
      resetIdleTimer();
      const { done, value } = await Promise.race([reader.read(), streamErrorPromise]);
      if (done) break;
      const chunk = Buffer.from(value);
      downloadedBytes += chunk.byteLength;
      if (downloadedBytes > effectiveMaxBytes) {
        throw new Error(
          `Official PG feed ${fileName} exceeded max size (${downloadedBytes} > ${effectiveMaxBytes} bytes)`
        );
      }
      if (!fileStream.write(chunk)) {
        await Promise.race([
          new Promise((resolve) => fileStream.once('drain', resolve)),
          streamErrorPromise,
        ]);
      }
      if (typeof onProgress === 'function') {
        const elapsedSec = Math.max(0.1, (nowFn() - startedAtMs) / 1000);
        const speedBytesPerSec = downloadedBytes / elapsedSec;
        const percent =
          expectedBytes > 0 ? Math.min(100, Math.round((downloadedBytes / expectedBytes) * 100)) : 0;
        onProgress({
          transferredBytes: downloadedBytes,
          totalBytes: expectedBytes,
          percent,
          speedBytesPerSec,
          speedMBps: speedBytesPerSec / (1024 * 1024),
          eta: '',
          elapsedSec,
          host: resolvedHost,
          isComplete: expectedBytes > 0 && downloadedBytes >= expectedBytes,
        });
      }
    }

    await new Promise((resolve, reject) => {
      fileStream.once('error', reject);
      fileStream.end(resolve);
    });
    fileStream = null;

    if (downloadedBytes <= 0) {
      throw new Error(`Official PG feed returned empty file for ${fileName}`);
    }
    if (expectedBytes > 0 && downloadedBytes !== expectedBytes) {
      throw new Error(
        `Truncated HTTPS transfer for ${fileName}: got ${downloadedBytes} of ${expectedBytes} expected bytes`
      );
    }
    if (isFileLeadingBytesHtml(destPath)) {
      throw new Error(`Official PG feed returned HTML outage payload for ${fileName}`);
    }

    const archiveSha256 = await computeFileSha256Hex(destPath);
    const mtimeLabel =
      res.headers && typeof res.headers.get === 'function'
        ? res.headers.get('last-modified') || null
        : null;
    return {
      archivePath: destPath,
      archiveSha256,
      downloadedBytes,
      expectedBytes: expectedBytes || null,
      mtimeLabel,
      transport: 'https',
      host: resolvedHost,
      url: currentUrl,
    };
  } catch (err) {
    if (reader && typeof reader.cancel === 'function') {
      try {
        await reader.cancel();
      } catch {
        // Ignore reader cancel cleanup error
      }
    } else if (activeBody && typeof activeBody.cancel === 'function') {
      try {
        await activeBody.cancel();
      } catch {
        // Ignore unconsumed response body cancel cleanup error
      }
    }
    if (fileStream) {
      fileStream.destroy();
    }
    if (fs.existsSync(destPath)) {
      try {
        fs.rmSync(destPath, { force: true });
      } catch {
        // Ignore partial cleanup error
      }
    }
    throw err;
  } finally {
    if (idleTimer !== null) {
      clearTimeout(idleTimer);
    }
  }
}

async function acquireCatalogFeedToTempDir({
  fileName,
  feedSource = 'auto',
  rsyncHost = 'auto',
  hostOrder = null,
  transferEngine = null,
  contimeoutSeconds = DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  timeoutSeconds = DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  httpsTimeoutMs = DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS,
  httpsMaxBytes = MAX_OFFICIAL_FEED_BYTES,
  fetchFn = fetch,
  httpsDownloadFn = fetchFeedViaOfficialHttps,
  rsyncFetchFn = fetchFeedViaRsync,
  sleepFn = sleepMs,
  probeFn = probeRsyncFeedMetadata,
  rankFn = rankFeedHostsByFreshness,
  downloadFn = runRsyncFileDownload,
  nowFn = Date.now,
  spawnFn = spawn,
  spawnSyncFn = spawnSync,
  onProgress = null,
  logger = null,
}) {
  const mode = resolveCatalogFeedSource(feedSource);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-feed-'));
  const cleanup = () => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
  };

  try {
    if (mode === 'auto' || mode === 'https') {
      try {
        const meta = await httpsDownloadFn({
          fileName,
          destDir: tempDir,
          fetchFn,
          timeoutMs: httpsTimeoutMs,
          maxBytes: httpsMaxBytes,
          onProgress,
          nowFn,
          logger,
        });
        return {
          ...meta,
          transportSource: meta.url || resolveOfficialPgFeedUrl(fileName),
          tempDir,
          cleanup,
        };
      } catch (httpsErr) {
        if (mode === 'https') {
          throw httpsErr;
        }
        const partialPath = path.join(tempDir, fileName);
        if (fs.existsSync(partialPath)) {
          fs.rmSync(partialPath, { force: true });
        }
        if (logger && typeof logger.warn === 'function') {
          logger.warn(
            `  ⚠ Warning: Official HTTPS feed failed for ${fileName} (${httpsErr.message || httpsErr}); failing over to multi-host rsync...`
          );
        }
      }
    }

    const meta = await rsyncFetchFn({
      fileName,
      destDir: tempDir,
      rsyncHost,
      hostOrder,
      transferEngine,
      contimeoutSeconds,
      timeoutSeconds,
      retryDelayMs,
      throttleWarmupMs,
      minBytesPerSec,
      sleepFn,
      probeFn,
      rankFn,
      downloadFn,
      nowFn,
      spawnFn,
      spawnSyncFn,
      onProgress,
      logger,
    });
    return {
      ...meta,
      transportSource: `rsync://${meta.host}`,
      tempDir,
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

async function streamGutenbergRdfCatalogSignals(options = {}) {
  const logger = options.logger || console;
  const feedSource = options.feedSource || 'auto';
  const rsyncHost = options.rsyncHost || 'auto';
  const hostOrder =
    Array.isArray(options.hostOrder) && options.hostOrder.length > 0
      ? options.hostOrder
      : Array.isArray(options.rsyncHostOrder) && options.rsyncHostOrder.length > 0
        ? options.rsyncHostOrder
        : null;

  const rdfProgress = createCliProgressReporter({
    enabled: true,
    logger,
    ...(options.progressOptions || {}),
  });
  let acquired = null;
  try {
    const startMs = Date.now();
    const acquireFn = options.acquireArchiveFn || acquireCatalogFeedToTempDir;
    acquired = await acquireFn({
      fileName: 'rdf-files.tar.bz2',
      feedSource,
      rsyncHost,
      hostOrder,
      transferEngine: options.transferEngine,
      contimeoutSeconds: options.contimeoutSeconds ?? DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
      timeoutSeconds: options.timeoutSeconds ?? DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
      retryDelayMs: options.retryDelayMs ?? FEED_RETRY_DELAY_MS,
      throttleWarmupMs: options.throttleWarmupMs ?? FEED_THROTTLE_WARMUP_MS,
      minBytesPerSec: options.minBytesPerSec ?? MIN_FEED_BYTES_PER_SEC,
      sleepFn: options.sleepFn || sleepMs,
      probeFn: options.probeFn || probeRsyncFeedMetadata,
      rankFn: options.rankFn || rankFeedHostsByFreshness,
      downloadFn: options.downloadFn || runRsyncFileDownload,
      nowFn: options.nowFn || Date.now,
      spawnFn: options.spawnFn,
      spawnSyncFn: options.spawnSyncFn,
      logger,
      onProgress: ({
        transferredBytes = 0,
        totalBytes = 0,
        percent = 0,
        speedMBps = 0,
        elapsedSec = 0,
        eta = '',
        host = 'rsync',
      }) => {
        const dlMb = (transferredBytes / (1024 * 1024)).toFixed(1);
        const pctPart = totalBytes > 0 ? `${((transferredBytes / totalBytes) * 100).toFixed(1)}%` : `${percent}%`;
        const sizePart =
          totalBytes > 0
            ? `${dlMb}/${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${pctPart}) @ ${speedMBps.toFixed(2)} MB/s`
            : `${dlMb} MB (${pctPart}) @ ${speedMBps.toFixed(2)} MB/s`;
        const etaNote = eta ? ` · ETA ${eta}` : '';
        rdfProgress.update(
          transferredBytes,
          `RDF [${host}]: ${sizePart}${etaNote} (${elapsedSec.toFixed(1)}s)`
        );
      },
    });
    rdfProgress.finish();

    const parsed = await (options.parseRdfArchiveFn || parseRdfArchiveFile)(acquired.archivePath, {
      spawnFn: options.spawnFn,
    });
    const copyrightedIds = parsed.copyrightedIds instanceof Set ? parsed.copyrightedIds : null;
    const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
    const rightsSummary =
      copyrightedIds !== null
        ? ` and ${copyrightedIds.size.toLocaleString()} copyrighted rights notice(s)`
        : '';
    const shaNote = acquired.archiveSha256 ? ` | sha256:${acquired.archiveSha256.slice(0, 12)}` : '';
    logger.log(
      `  ✔ Extracted 30-day download_count for ${parsed.downloadCounts.size.toLocaleString()} books${rightsSummary} via ${acquired.transportSource} (${elapsed}s${shaNote}).`
    );
    return {
      downloadCounts: parsed.downloadCounts,
      copyrightedIds,
      predictedFormats: parsed.predictedFormats instanceof Map ? parsed.predictedFormats : new Map(),
      pgFormatsById: parsed.pgFormatsById instanceof Map ? parsed.pgFormatsById : new Map(),
      hasRightsData: copyrightedIds instanceof Set,
      archiveSha256: acquired.archiveSha256 || null,
      transportSource: acquired.transportSource || null,
    };
  } catch (err) {
    rdfProgress.finish();
    logger.warn(
      `  ⚠ Warning: All RDF rsync sources failed (${err.message || err}); preserving existing counts and cached copyright flags.`
    );
    return {
      downloadCounts: new Map(),
      copyrightedIds: null,
      predictedFormats: new Map(),
      pgFormatsById: new Map(),
      hasRightsData: false,
    };
  } finally {
    if (acquired && typeof acquired.cleanup === 'function') {
      acquired.cleanup();
    }
  }
}

async function streamGutenbergRdfDownloadCounts(options = {}) {
  const { downloadCounts } = await streamGutenbergRdfCatalogSignals(options);
  return downloadCounts;
}

// 6. Streaming RFC 4180 CSV Consumer via rsync Archive Verification & Progress Telemetry
async function streamGutenbergCatalog(onRecord, catalogOptions = {}) {
  const options =
    catalogOptions && typeof catalogOptions === 'object' ? catalogOptions : {};
  const logger = options.logger || null;
  const feedSource = options.feedSource || 'auto';
  const rsyncHost = options.rsyncHost || 'auto';
  const hostOrder =
    Array.isArray(options.hostOrder) && options.hostOrder.length > 0
      ? options.hostOrder
      : Array.isArray(options.rsyncHostOrder) && options.rsyncHostOrder.length > 0
        ? options.rsyncHostOrder
        : null;

  let acquired = null;
  try {
    const acquireFn = options.acquireArchiveFn || acquireCatalogFeedToTempDir;
    acquired = await acquireFn({
      fileName: 'pg_catalog.csv.gz',
      feedSource,
      rsyncHost,
      hostOrder,
      transferEngine: options.transferEngine,
      contimeoutSeconds: options.contimeoutSeconds ?? DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
      timeoutSeconds: options.timeoutSeconds ?? DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
      retryDelayMs: options.retryDelayMs ?? FEED_RETRY_DELAY_MS,
      throttleWarmupMs: options.throttleWarmupMs ?? FEED_THROTTLE_WARMUP_MS,
      minBytesPerSec: options.minBytesPerSec ?? MIN_FEED_BYTES_PER_SEC,
      sleepFn: options.sleepFn || sleepMs,
      probeFn: options.probeFn || probeRsyncFeedMetadata,
      rankFn: options.rankFn || rankFeedHostsByFreshness,
      downloadFn: options.downloadFn || runRsyncFileDownload,
      nowFn: options.nowFn || Date.now,
      spawnFn: options.spawnFn,
      spawnSyncFn: options.spawnSyncFn,
      onProgress: options.onDownloadProgress,
      logger,
    });

    await (options.parseCsvArchiveFn || parseCsvArchiveFile)(acquired.archivePath, onRecord, {
      shouldStop: options.shouldStop,
    });

    return {
      archiveSha256: acquired.archiveSha256 || null,
      downloadedBytes: acquired.downloadedBytes || 0,
      transportSource: acquired.transportSource || null,
    };
  } finally {
    if (acquired && typeof acquired.cleanup === 'function') {
      acquired.cleanup();
    }
  }
}

// 7. Exact-Diff Catalog Metadata Comparison & Safe Supabase Batch Upsert
const CATALOG_DIFF_SELECT_COLUMNS =
  'id, title, authors, translators, subjects, bookshelves, languages, copyright, max_author_death_year, min_author_birth_year, download_count, content_format';

const MIN_ACTIVE_CATALOG_FOR_PRUNE = 50000;
const MAX_WITHDRAWN_PRUNE_PER_RUN = 500;
const PROTECTED_HERO_BOOK_IDS = PRIORITY_HERO_BOOK_ID_SET;

function areStringArraysEqual(arrA, arrB) {
  const a = Array.isArray(arrA) ? arrA : [];
  const b = Array.isArray(arrB) ? arrB : [];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areContributorArraysEqual(arrA, arrB) {
  const a = Array.isArray(arrA) ? arrA : [];
  const b = Array.isArray(arrB) ? arrB : [];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const itemA = a[i] || {};
    const itemB = b[i] || {};
    if ((itemA.name || '') !== (itemB.name || '')) return false;
    if ((itemA.birth_year ?? null) !== (itemB.birth_year ?? null)) return false;
    if ((itemA.death_year ?? null) !== (itemB.death_year ?? null)) return false;
  }
  return true;
}

const DOWNLOAD_COUNT_SIGNIFICANT_MIN_ABS_DELTA = 50;
const DOWNLOAD_COUNT_SIGNIFICANT_MIN_REL_DELTA = 0.05;
const DOWNLOAD_COUNT_SIGNIFICANT_ALWAYS_ABS_DELTA = 500;

function hasSignificantDownloadCountChange(existingCount, incomingCount) {
  if (typeof incomingCount !== 'number') return false;
  const prev = existingCount ?? 0;
  if (prev === incomingCount) return false;
  if ((prev === 0) !== (incomingCount === 0)) return true;
  const absDelta = Math.abs(incomingCount - prev);
  if (absDelta >= DOWNLOAD_COUNT_SIGNIFICANT_ALWAYS_ABS_DELTA) return true;
  return (
    absDelta >= DOWNLOAD_COUNT_SIGNIFICANT_MIN_ABS_DELTA &&
    absDelta / Math.max(1, prev) >= DOWNLOAD_COUNT_SIGNIFICANT_MIN_REL_DELTA
  );
}

function hasCatalogMetadataChanged(existingRow, incomingBook) {
  if (!existingRow || !incomingBook) return true;
  if ((existingRow.title || '') !== (incomingBook.title || '')) return true;
  if (Boolean(existingRow.copyright) !== Boolean(incomingBook.copyright)) return true;
  if ((existingRow.content_format || 'txt') !== (incomingBook.content_format || 'txt')) return true;
  if ((existingRow.max_author_death_year ?? null) !== (incomingBook.max_author_death_year ?? null)) return true;
  if ((existingRow.min_author_birth_year ?? null) !== (incomingBook.min_author_birth_year ?? null)) return true;
  if (hasSignificantDownloadCountChange(existingRow.download_count, incomingBook.download_count)) {
    return true;
  }
  if (!areStringArraysEqual(existingRow.languages, incomingBook.languages)) return true;
  if (!areStringArraysEqual(existingRow.subjects, incomingBook.subjects)) return true;
  if (!areStringArraysEqual(existingRow.bookshelves, incomingBook.bookshelves)) return true;
  if (!areContributorArraysEqual(existingRow.authors, incomingBook.authors)) return true;
  if (!areContributorArraysEqual(existingRow.translators, incomingBook.translators)) return true;
  return false;
}

function deduplicateBatchById(batch) {
  if (!Array.isArray(batch) || batch.length === 0) return [];
  const byId = new Map();
  for (const item of batch) {
    if (item && Number.isInteger(item.id) && item.id > 0) {
      if ('formats' in item || 'media_type' in item || 'content' in item || 'pg_formats' in item) {
        const cleanItem = { ...item };
        delete cleanItem.formats;
        delete cleanItem.media_type;
        delete cleanItem.content;
        delete cleanItem.pg_formats;
        byId.set(item.id, cleanItem);
      } else {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values());
}

function isTransientDatabaseTimeout(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.includes('statement timeout') ||
    msg.includes('canceling statement') ||
    msg.includes('timed out acquiring connection') ||
    msg.includes('connection pool') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504')
  );
}

async function fetchExistingRowsWithRetry(supabase, batchIds, options = {}) {
  if (!Array.isArray(batchIds) || batchIds.length === 0) return [];
  const retries = typeof options.retries === 'number' && options.retries > 0 ? options.retries : 4;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 1200;

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const { data: existingRows, error } = await supabase
        .from('books')
        .select(CATALOG_DIFF_SELECT_COLUMNS)
        .in('id', batchIds);

      if (error) {
        throw error;
      }
      return Array.isArray(existingRows) ? existingRows : [];
    } catch (err) {
      if (isTransientDatabaseTimeout(err) && batchIds.length > 25) {
        if (baseDelayMs > 0) {
          await new Promise((r) => setTimeout(r, baseDelayMs));
        }
        const mid = Math.floor(batchIds.length / 2);
        const leftRows = await fetchExistingRowsWithRetry(supabase, batchIds.slice(0, mid), options);
        const rightRows = await fetchExistingRowsWithRetry(supabase, batchIds.slice(mid), options);
        return [...leftRows, ...rightRows];
      }

      if (attempt === retries) {
        throw new Error(`Failed to query existing catalog rows for diff check: ${err.message || err}`);
      }
      if (baseDelayMs > 0) {
        await new Promise((r) => setTimeout(r, attempt * baseDelayMs));
      }
    }
  }
  return [];
}

async function filterChangedOrNewBooks(supabase, batch, shouldForceOverwrite = false, options = {}) {
  const dedupedBatch = deduplicateBatchById(batch);
  if (dedupedBatch.length === 0) {
    return { toUpsert: [], insertedCount: 0, updatedCount: 0, unchangedCount: 0 };
  }

  if (shouldForceOverwrite || !supabase) {
    return {
      toUpsert: dedupedBatch,
      insertedCount: 0,
      updatedCount: dedupedBatch.length,
      unchangedCount: 0,
    };
  }

  const batchIds = dedupedBatch.map((b) => b.id);
  const existingById = new Map();
  if (options.cachedBooksById instanceof Map && options.cachedBooksById.size > 0) {
    for (const id of batchIds) {
      const cachedRow = options.cachedBooksById.get(id);
      if (cachedRow) {
        existingById.set(id, cachedRow);
      }
    }
  } else {
    const existingRows = await fetchExistingRowsWithRetry(supabase, batchIds, options);
    if (Array.isArray(existingRows)) {
      for (const row of existingRows) {
        if (row && Number.isInteger(row.id)) {
          existingById.set(row.id, row);
        }
      }
    }
  }

  const toUpsert = [];
  let insertedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const incomingBook of dedupedBatch) {
    const existingRow = existingById.get(incomingBook.id);
    if (!existingRow) {
      toUpsert.push(incomingBook);
      insertedCount++;
    } else if (hasCatalogMetadataChanged(existingRow, incomingBook)) {
      toUpsert.push(incomingBook);
      updatedCount++;
    } else {
      unchangedCount++;
    }
  }

  return { toUpsert, insertedCount, updatedCount, unchangedCount, existingById };
}

async function reconcileBatchWithoutRdfRights({
  batch = [],
  supabase = null,
  cachedBooksById = null,
  shouldDeferUnverifiedNew = false,
  fetchRowsOptions = {},
}) {
  if (!Array.isArray(batch) || batch.length === 0) {
    return { filteredBatch: [], deferredIds: [] };
  }

  const uncachedIds = [];
  for (const book of batch) {
    if (!book || !Number.isInteger(book.id)) continue;
    const inCache = cachedBooksById instanceof Map && cachedBooksById.has(book.id);
    if (!inCache) {
      uncachedIds.push(book.id);
    }
  }

  const dbCopyrightById = new Map();
  if (uncachedIds.length > 0 && supabase && typeof supabase.from === 'function') {
    const existingRows = await fetchExistingRowsWithRetry(supabase, uncachedIds, fetchRowsOptions);
    for (const row of existingRows || []) {
      if (row && Number.isInteger(row.id)) {
        dbCopyrightById.set(row.id, Boolean(row.copyright));
      }
    }
  }

  const filteredBatch = [];
  const deferredIds = [];
  for (const book of batch) {
    if (!book || !Number.isInteger(book.id)) continue;
    if (dbCopyrightById.has(book.id)) {
      filteredBatch.push({
        ...book,
        copyright: dbCopyrightById.get(book.id),
      });
      continue;
    }

    const cachedRow = cachedBooksById instanceof Map ? cachedBooksById.get(book.id) : null;
    if (!cachedRow && shouldDeferUnverifiedNew) {
      deferredIds.push(book.id);
      continue;
    }

    if (cachedRow && cachedRow.copyright === true && book.copyright !== true) {
      filteredBatch.push({
        ...book,
        copyright: true,
      });
      continue;
    }

    filteredBatch.push(book);
  }

  return { filteredBatch, deferredIds };
}

// Sticky dynamic write chunk sizing & latency governor so statement timeouts never repeat across batches
const MIN_DYNAMIC_WRITE_CHUNK_SIZE = 25;
const MAX_DYNAMIC_WRITE_CHUNK_SIZE = 100;
let dynamicWriteChunkSize = MAX_DYNAMIC_WRITE_CHUNK_SIZE;
let consecutiveFastWrites = 0;

function getDynamicWriteChunkSize() {
  return dynamicWriteChunkSize;
}

function resetDynamicWriteChunkSize(size = MAX_DYNAMIC_WRITE_CHUNK_SIZE) {
  dynamicWriteChunkSize = Math.max(
    MIN_DYNAMIC_WRITE_CHUNK_SIZE,
    Math.min(MAX_DYNAMIC_WRITE_CHUNK_SIZE, size)
  );
  consecutiveFastWrites = 0;
}

async function upsertSingleWriteChunk(
  supabase,
  chunk,
  retries = 3,
  ignoreDuplicates = true,
  options = {}
) {
  let remainingBatch = deduplicateBatchById(chunk);
  if (remainingBatch.length === 0) return;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 1200;

  for (let attempt = 1; attempt <= retries; attempt++) {
    const writeStartMs = Date.now();
    try {
      const updatedAtIso = new Date().toISOString();
      const timestampedBatch = remainingBatch.map((row) => ({
        ...row,
        updated_at: updatedAtIso,
      }));
      const { error } = await supabase
        .from('books')
        .upsert(timestampedBatch, {
          onConflict: 'id',
          ignoreDuplicates,
        });

      if (error) {
        throw error;
      }

      const writeElapsedMs = Date.now() - writeStartMs;
      if (writeElapsedMs > 3500) {
        dynamicWriteChunkSize = Math.max(
          MIN_DYNAMIC_WRITE_CHUNK_SIZE,
          Math.floor(dynamicWriteChunkSize / 2)
        );
        consecutiveFastWrites = 0;
      } else if (writeElapsedMs < 800) {
        consecutiveFastWrites++;
        if (consecutiveFastWrites >= 5 && dynamicWriteChunkSize < MAX_DYNAMIC_WRITE_CHUNK_SIZE) {
          dynamicWriteChunkSize = Math.min(
            MAX_DYNAMIC_WRITE_CHUNK_SIZE,
            dynamicWriteChunkSize + 25
          );
          consecutiveFastWrites = 0;
        }
      }
      return;
    } catch (err) {
      // If a timeout/pool error occurred during a diff-upsert, check which books in the batch
      // were already committed properly before retrying or splitting the remainder.
      if (!ignoreDuplicates && supabase && typeof supabase.from === 'function') {
        try {
          const tableRef = supabase.from('books');
          if (tableRef && typeof tableRef.select === 'function') {
            const recheck = await filterChangedOrNewBooks(supabase, remainingBatch, false, {
              retries: 2,
              baseDelayMs: Math.min(baseDelayMs, 500),
            });
            remainingBatch = recheck.toUpsert;
            if (remainingBatch.length === 0) {
              return;
            }
          }
        } catch {
          // Non-blocking fallback: continue retrying the full remainingBatch
        }
      }

      // Adaptive split-and-conquer on statement or connection-pool timeouts
      const isTimeout = isTransientDatabaseTimeout(err);
      if (isTimeout) {
        dynamicWriteChunkSize = Math.max(
          MIN_DYNAMIC_WRITE_CHUNK_SIZE,
          Math.min(dynamicWriteChunkSize, Math.floor(remainingBatch.length / 2) || MIN_DYNAMIC_WRITE_CHUNK_SIZE)
        );
        consecutiveFastWrites = 0;
      }
      if (isTimeout && remainingBatch.length > MIN_DYNAMIC_WRITE_CHUNK_SIZE) {
        const mid = Math.floor(remainingBatch.length / 2);
        await upsertSingleWriteChunk(
          supabase,
          remainingBatch.slice(0, mid),
          retries,
          ignoreDuplicates,
          options
        );
        await upsertSingleWriteChunk(
          supabase,
          remainingBatch.slice(mid),
          retries,
          ignoreDuplicates,
          options
        );
        return;
      }

      if (attempt === retries) {
        throw new Error(`Failed to upsert batch after ${retries} attempts: ${err.message}`);
      }
      if (baseDelayMs > 0) {
        await new Promise((r) => setTimeout(r, attempt * baseDelayMs));
      }
    }
  }
}

async function upsertBatch(supabase, batch, retries = 3, ignoreDuplicates = true, options = {}) {
  const deduped = deduplicateBatchById(batch);
  if (deduped.length === 0) return;

  const maxChunk =
    typeof options.maxWriteChunkSize === 'number' && options.maxWriteChunkSize > 0
      ? options.maxWriteChunkSize
      : dynamicWriteChunkSize;

  if (deduped.length <= maxChunk) {
    await upsertSingleWriteChunk(supabase, deduped, retries, ignoreDuplicates, options);
    return;
  }

  let cursor = 0;
  while (cursor < deduped.length) {
    const activeStep =
      typeof options.maxWriteChunkSize === 'number' && options.maxWriteChunkSize > 0
        ? options.maxWriteChunkSize
        : dynamicWriteChunkSize;
    const slice = deduped.slice(cursor, cursor + activeStep);
    cursor += slice.length;
    await upsertSingleWriteChunk(supabase, slice, retries, ignoreDuplicates, options);
  }
}

async function reconcileWithdrawnCatalogBooks(supabase, activeCatalogIds, options = {}) {
  const logger = options.logger || console;
  const minCatalogSize =
    typeof options.minCatalogSize === 'number' ? options.minCatalogSize : MIN_ACTIVE_CATALOG_FOR_PRUNE;
  const maxPrunePerRun =
    typeof options.maxPrunePerRun === 'number' ? options.maxPrunePerRun : MAX_WITHDRAWN_PRUNE_PER_RUN;
  const forcePrune = Boolean(options.forcePrune);
  const pageSize = typeof options.pageSize === 'number' && options.pageSize > 0 ? options.pageSize : 1000;
  const deleteChunkSize =
    typeof options.deleteChunkSize === 'number' && options.deleteChunkSize > 0 ? options.deleteChunkSize : 100;
  const retries = typeof options.retries === 'number' && options.retries > 0 ? options.retries : 4;
  const baseDelayMs =
    typeof options.baseDelayMs === 'number' && options.baseDelayMs >= 0 ? options.baseDelayMs : 1200;

  if (!supabase || !(activeCatalogIds instanceof Set)) {
    return { prunedCount: 0, prunedIds: [], skippedReason: 'missing-client-or-set' };
  }

  if (activeCatalogIds.size < minCatalogSize) {
    logger.warn(
      `\n⚠ Skipping withdrawn-book reconciliation: active catalog set (${activeCatalogIds.size.toLocaleString()}) is below safety floor (${minCatalogSize.toLocaleString()}).`
    );
    return { prunedCount: 0, prunedIds: [], skippedReason: 'below-min-catalog-floor' };
  }

  logger.log('\n🧹 Reconciling catalog for withdrawn/removed Project Gutenberg volumes...');
  const withdrawnIds = [];
  let lastId = 0;
  let scannedCount = 0;
  const reconcileStartMs = Date.now();
  const expectedTotal = Math.max(1, activeCatalogIds.size);

  const cachedIdSource =
    options.cachedBookIds instanceof Set
      ? Array.from(options.cachedBookIds)
      : Array.isArray(options.cachedBookIds)
        ? options.cachedBookIds
        : null;

  if (cachedIdSource && cachedIdSource.length >= minCatalogSize) {
    for (const rawId of cachedIdSource) {
      if (Number.isInteger(rawId) && rawId > 0) {
        scannedCount++;
        if (!activeCatalogIds.has(rawId) && !PROTECTED_HERO_BOOK_IDS.has(rawId)) {
          withdrawnIds.push(rawId);
        }
      }
    }
  } else {
    const reconcileProgress = createCliProgressReporter({
      enabled: true,
      total: expectedTotal,
      ciPercentStep: 20,
      logger,
      ...(options.progressOptions || {}),
    });
    while (true) {
      let data = null;
      for (let attempt = 1; attempt <= retries; attempt++) {
        const res = await supabase
          .from('books')
          .select('id')
          .gt('id', lastId)
          .order('id', { ascending: true })
          .limit(pageSize);

        if (!res.error) {
          data = res.data;
          break;
        }
        if (attempt === retries) {
          reconcileProgress.finish();
          throw new Error(`Failed to scan existing catalog IDs for reconciliation: ${res.error.message}`);
        }
        if (baseDelayMs > 0) {
          await new Promise((r) => setTimeout(r, attempt * baseDelayMs));
        }
      }

      if (!Array.isArray(data) || data.length === 0) {
        break;
      }

      for (const row of data) {
        if (row && Number.isInteger(row.id) && row.id > 0) {
          lastId = row.id;
          scannedCount++;
          if (!activeCatalogIds.has(row.id) && !PROTECTED_HERO_BOOK_IDS.has(row.id)) {
            withdrawnIds.push(row.id);
          }
        }
      }

      const elapsedSec = ((Date.now() - reconcileStartMs) / 1000).toFixed(1);
      const pct = Math.min(100, (scannedCount / expectedTotal) * 100).toFixed(1);
      reconcileProgress.update(
        scannedCount,
        `Scanned: ${scannedCount.toLocaleString()} / ${activeCatalogIds.size.toLocaleString()} (${pct}%) | Withdrawn: ${withdrawnIds.length} (${elapsedSec}s)`
      );

      if (data.length < pageSize) {
        break;
      }
    }

    reconcileProgress.finish();
  }

  if (withdrawnIds.length === 0) {
    logger.log('  ✔ Zero withdrawn books found (100% of Supabase catalog IDs remain active in Project Gutenberg).');
    return {
      prunedCount: 0,
      prunedIds: [],
      scannedCount,
      remainingCount: scannedCount,
      skippedReason: null,
    };
  }

  if (!forcePrune && withdrawnIds.length > maxPrunePerRun) {
    logger.warn(
      `  ⚠ Safety circuit breaker triggered: ${withdrawnIds.length.toLocaleString()} candidate removals exceed maxPrunePerRun (${maxPrunePerRun}). Pass --force-prune to override.`
    );
    return {
      prunedCount: 0,
      prunedIds: withdrawnIds,
      scannedCount,
      remainingCount: scannedCount,
      skippedReason: 'exceeded-max-prune-cap',
    };
  }

  let prunedCount = 0;
  for (let i = 0; i < withdrawnIds.length; i += deleteChunkSize) {
    const chunk = withdrawnIds.slice(i, i + deleteChunkSize);
    for (let attempt = 1; attempt <= retries; attempt++) {
      const { error: deleteErr } = await supabase.from('books').delete().in('id', chunk);
      if (!deleteErr) break;
      if (attempt === retries) {
        throw new Error(`Failed to delete withdrawn catalog book IDs: ${deleteErr.message}`);
      }
      if (baseDelayMs > 0) {
        await new Promise((r) => setTimeout(r, attempt * baseDelayMs));
      }
    }
    prunedCount += chunk.length;
  }

  logger.log(
    `  ✔ Pruned ${prunedCount.toLocaleString()} withdrawn Project Gutenberg volume(s) (and their quotes): [${withdrawnIds.slice(0, 15).join(', ')}${withdrawnIds.length > 15 ? ', ...' : ''}]`
  );
  return {
    prunedCount,
    prunedIds: withdrawnIds,
    scannedCount,
    remainingCount: Math.max(0, scannedCount - prunedCount),
    skippedReason: null,
  };
}

// 8B. Permanent Snapshot Cache & Two-Tier Quote Pool Diff Engine
// Retained directly here for runtime-spec-extractor.js AST literal verification (Lock #1).
const DEFAULT_QUOTE_POPULAR_POOL_SIZE = 500;
const DEFAULT_QUOTE_RECENT_POOL_SIZE = 64;
void DEFAULT_QUOTE_POPULAR_POOL_SIZE;
void DEFAULT_QUOTE_RECENT_POOL_SIZE;

// 9. Main Orchestrator
async function main() {
  const args = process.argv.slice(2);
  const isHelp = args.includes('--help') || args.includes('-h');
  const isDryRun = args.includes('--dry-run');
  const shouldUpdateExisting = args.includes('--update-existing');
  const noPrune = args.includes('--no-prune');
  const forcePrune = args.includes('--force-prune');
  const noRdf = args.includes('--no-rdf');
  const requireChecksum = args.includes('--require-checksum');
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.slice('--limit='.length), 10) : null;
  if (limitArg && (!Number.isInteger(limit) || limit <= 0)) {
    throw new Error(`Invalid --limit value "${limitArg}": must be a positive integer.`);
  }
  const languagesArg = args.find((a) => a.startsWith('--languages='));
  const allowedLanguages = languagesArg ? new Set(languagesArg.split('=')[1].toLowerCase().split(',')) : null;
  const batchSizeArg = args.find((a) => a.startsWith('--batch-size='));
  const batchSize = batchSizeArg ? parseInt(batchSizeArg.slice('--batch-size='.length), 10) : 200;
  if (batchSizeArg && (!Number.isInteger(batchSize) || batchSize <= 0 || batchSize > 1000)) {
    throw new Error(`Invalid --batch-size value "${batchSizeArg}": must be an integer between 1 and 1000.`);
  }
  const cacheFileArg = args.find((a) => a.startsWith('--cache-file='));
  const cacheFilePath = cacheFileArg ? cacheFileArg.slice('--cache-file='.length).trim() : null;
  const diffOutputArg = args.find((a) => a.startsWith('--diff-output='));
  const diffOutputPath = diffOutputArg ? diffOutputArg.slice('--diff-output='.length).trim() : null;
  const reconcileFormatsArg = args.find((a) => a.startsWith('--reconcile-formats='));
  const reconcileFormatsPath = reconcileFormatsArg
    ? reconcileFormatsArg.slice('--reconcile-formats='.length).trim()
    : null;
  const formatsArg = args.find((a) => a.startsWith('--formats='));
  const parsedFormats = new Set(['txt']);
  if (formatsArg) {
    parsedFormats.clear();
    for (const token of formatsArg.slice('--formats='.length).split(',')) {
      const fmt = token.trim().toLowerCase();
      if (!fmt || fmt === 'none') continue;
      if (fmt === 'html') parsedFormats.add('html_zip');
      else if (fmt === 'txt' || fmt === 'epub' || fmt === 'html_zip') parsedFormats.add(fmt);
    }
  }
  const autoFallback = !args.includes('--no-auto-fallback');
  const formatOptions = { formats: parsedFormats, autoFallback };
  const feedSourceArg = args.find((a) => a === '--feed-source' || a.startsWith('--feed-source='));
  const feedSource = feedSourceArg
    ? feedSourceArg.startsWith('--feed-source=')
      ? feedSourceArg.slice('--feed-source='.length).trim().toLowerCase()
      : ''
    : 'auto';
  const rsyncHostArg = args.find((a) => a.startsWith('--rsync-host='));
  const rsyncHost = rsyncHostArg
    ? rsyncHostArg.slice('--rsync-host='.length).trim().toLowerCase() || 'auto'
    : 'auto';

  if (isHelp) {
    console.log(`
Bookarium Catalog Synchronization Engine
========================================
Downloads Project Gutenberg's official catalog dumps (https://www.gutenberg.org/cache/epub/feeds/ primary with rsync ::gutenberg-epub/feeds/ failover) and syncs metadata to Supabase.

Options:
  --dry-run             Stream and parse catalog without mutating Supabase
  --limit=N             Ingest only the first N valid books (e.g. --limit=100)
  --languages=en,fr     Filter by ISO languages (default: all languages)
  --batch-size=N        Number of books per Supabase upsert (default: 200)
  --cache-file=PATH     Load/save compressed catalog snapshot cache (.json.gz) for in-RAM diffing
  --require-checksum    Fail closed if .sha256 sidecar for catalog snapshot cache is missing or invalid
  --diff-output=PATH    Write Two-Tier quote pool diff JSON (quote-diff.json) for sync-featured-quotes.js
  --feed-source=MODE    Feed transport: auto (official HTTPS primary -> rsync failover), https, or rsync
  --rsync-host=HOST     Mirror failover order: auto (ftp.ibiblio.org -> aleph.gutenberg.org with --list-only freshness check), aleph, or ibiblio
  --update-existing     Force full overwrite of all existing records (default: smart exact-diff update preserving quotes)
  --no-prune            Skip withdrawn-book reconciliation at the end of a full sync
  --force-prune         Override the 500-book per-run safety cap during withdrawn-book pruning
  --no-rdf              Skip streaming rdf-files.tar.bz2 full-catalog download counts and rights notices
  --help, -h            Show this help guide
`);
    process.exit(0);
  }

  let resolvedFeedSource;
  let rsyncHostOrder;
  try {
    resolvedFeedSource = resolveCatalogFeedSource(feedSourceArg ? feedSource : 'auto');
    rsyncHostOrder = resolveCatalogRsyncHosts(rsyncHost);
  } catch (err) {
    console.error(`✖ Error: ${err.message}`);
    process.exit(1);
  }

  const env = loadEnv();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  console.log('📚 Bookarium Gutenberg Catalog Sync');
  console.log('====================================');
  console.log(`• Mode:        ${isDryRun ? 'DRY-RUN (No database writes)' : 'LIVE UPSERT'}`);
  console.log(
    `• Strategy:    ${shouldUpdateExisting ? 'FORCE OVERWRITE (Rebuild all records)' : 'SMART EXACT-DIFF (Insert new + update changed metadata & download_count, preserving quotes)'}`
  );
  console.log(
    `• Transport:   ${resolvedFeedSource === 'rsync' ? `rsync-only (${rsyncHost}: ${rsyncHostOrder.join(' -> ')})` : resolvedFeedSource === 'https' ? 'official /cache/epub/feeds/ HTTPS' : `official /cache/epub/feeds/ HTTPS -> rsync failover (${rsyncHostOrder.join(' -> ')})`}`
  );
  console.log(`• Batch Size:  ${batchSize} books/request`);
  if (cacheFilePath) console.log(`• Cache File:  ${cacheFilePath}`);
  if (diffOutputPath) console.log(`• Diff Output: ${diffOutputPath}`);
  if (limit) console.log(`• Limit:       ${limit} books`);
  if (allowedLanguages) console.log(`• Languages:   ${Array.from(allowedLanguages).join(', ')}`);

  let supabase = null;
  if (!isDryRun) {
    if (!supabaseUrl) {
      console.error('✖ Error: Missing NEXT_PUBLIC_SUPABASE_URL in environment or .env.local');
      process.exit(1);
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY) {
      console.warn('\n⚠ WARNING: SUPABASE_SERVICE_ROLE_KEY is not defined.');
      console.warn('  Attempting write using anonymous key. If Row Level Security blocks inserts,');
      console.warn('  please add SUPABASE_SERVICE_ROLE_KEY to .env.local or GitHub Secrets.');
      console.warn('  (Find it in: Supabase Dashboard -> Settings -> API -> service_role secret)\n');
    }
    if (typeof globalThis.WebSocket === 'undefined') {
      // Polyfill WebSocket dummy for runtimes where realtime is unused
      globalThis.WebSocket = class DummyWebSocket {};
    }
    supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  const cachedSnapshot = cacheFilePath
    ? loadCatalogSnapshotCache(cacheFilePath, { logger: console, requireChecksum })
    : { loaded: false, booksById: new Map(), candidatePoolIds: new Set() };

  if (reconcileFormatsPath) {
    const recRes = await reconcileFormatsFromReport(reconcileFormatsPath, {
      supabase,
      cacheFilePath,
      requireChecksum,
      isDryRun,
      logger: console,
    });
    if (process.env.GITHUB_OUTPUT && !isDryRun) {
      try {
        fs.appendFileSync(
          process.env.GITHUB_OUTPUT,
          `reconcile_mutated=${recRes && recRes.dbUpdated > 0 ? 'true' : 'false'}\n`,
          'utf8'
        );
      } catch {
        // Non-blocking GITHUB_OUTPUT write
      }
    }
    return;
  }

  let rdfSignals = {
    downloadCounts: new Map(),
    copyrightedIds: null,
    predictedFormats: new Map(),
    pgFormatsById: new Map(),
    hasRightsData: false,
  };
  if (!noRdf && !limit) {
    rdfSignals = await streamGutenbergRdfCatalogSignals({
      feedSource: resolvedFeedSource,
      rsyncHost,
      logger: console,
    });
  }

  const r2FormatSignals = await fetchR2FormatSignals(env, console);
  if (r2FormatSignals) {
    rdfSignals.r2Formats = r2FormatSignals.r2Formats;
    rdfSignals.r2OversizedIds = r2FormatSignals.r2OversizedIds;
    rdfSignals.r2UnrecoverableIds = r2FormatSignals.r2UnrecoverableIds;
  }

  const startTime = Date.now();

  let totalParsed = 0;
  let totalAccepted = 0;
  let totalProcessed = 0;
  let totalInserted = 0;
  let totalUpdated = 0;
  let totalUnchanged = 0;
  let totalDeferredNew = 0;
  let hasPrintedCsvSummary = false;
  let currentBatch = [];
  let isAborted = false;
  const activeCatalogIds = new Set();
  const nextSnapshotBooksById = new Map();
  const csvProgress = createCliProgressReporter({ enabled: true, logger: console });
  const upsertProgress = createCliProgressReporter({ enabled: true, logger: console });

  const flushBatch = async () => {
    if (currentBatch.length === 0) return;
    let toSend = [...currentBatch];
    currentBatch = [];

    if (!hasPrintedCsvSummary) {
      hasPrintedCsvSummary = true;
      csvProgress.finish();
    }

    if (!rdfSignals.hasRightsData) {
      const reconciled = await reconcileBatchWithoutRdfRights({
        batch: toSend,
        supabase: !isDryRun ? supabase : null,
        cachedBooksById: cachedSnapshot.loaded ? cachedSnapshot.booksById : null,
        shouldDeferUnverifiedNew: !noRdf && !limit,
      });
      toSend = reconciled.filteredBatch;
      totalDeferredNew += reconciled.deferredIds.length;
    }

    let wroteRows = 0;
    const upsertedIds = new Set();
    let existingByIdForSnapshot = null;
    if (!isDryRun && supabase && toSend.length > 0) {
      const { toUpsert, insertedCount, updatedCount, unchangedCount, existingById } = await filterChangedOrNewBooks(
        supabase,
        toSend,
        shouldUpdateExisting,
        {
          cachedBooksById:
            cachedSnapshot.loaded && !shouldUpdateExisting ? cachedSnapshot.booksById : null,
        }
      );
      existingByIdForSnapshot = existingById instanceof Map ? existingById : null;
      if (toUpsert.length > 0) {
        wroteRows = toUpsert.length;
        for (const row of toUpsert) {
          if (row && Number.isInteger(row.id)) {
            upsertedIds.add(row.id);
          }
        }
        await upsertBatch(supabase, toUpsert, 3, false);
      }
      totalInserted += insertedCount;
      totalUpdated += updatedCount;
      totalUnchanged += unchangedCount;
    }
    for (const b of toSend) {
      const cacheEntry = extractCacheableBookRecord(b);
      if (cacheEntry) {
        if (
          existingByIdForSnapshot &&
          !upsertedIds.has(cacheEntry.id) &&
          existingByIdForSnapshot.has(cacheEntry.id)
        ) {
          const existingRow = existingByIdForSnapshot.get(cacheEntry.id);
          if (typeof existingRow?.download_count === 'number' && existingRow.download_count >= 0) {
            cacheEntry.download_count = existingRow.download_count;
          }
        }
        nextSnapshotBooksById.set(cacheEntry.id, cacheEntry);
      }
    }
    totalProcessed += toSend.length;

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
    const speed = Math.round(totalProcessed / (parseFloat(elapsed) || 1));
    upsertProgress.update(
      totalProcessed,
      `Processed: ${totalProcessed.toLocaleString()} | New: ${totalInserted.toLocaleString()} | Updated: ${totalUpdated.toLocaleString()} | Unchanged: ${totalUnchanged.toLocaleString()} | ${speed} books/s (${elapsed}s)`
    );

    // Dynamic anti-throttling pause: 0ms when diffed purely in RAM with 0 writes, 50ms when DB-queried, scaled when writing
    const pauseMs =
      wroteRows === 0
        ? cachedSnapshot.loaded
          ? 0
          : 50
        : dynamicWriteChunkSize < MAX_DYNAMIC_WRITE_CHUNK_SIZE
          ? 200
          : 100;
    if (pauseMs > 0) {
      await new Promise((r) => setTimeout(r, pauseMs));
    }
  };

  try {
    const csvArchiveMeta = await streamGutenbergCatalog(
      async (row) => {
        if (isAborted) return;

        totalParsed++;
        const rawId = parseInt(row?.[0], 10);
        const cachedRow =
          cachedSnapshot.loaded && Number.isInteger(rawId) && rawId > 0
            ? cachedSnapshot.booksById.get(rawId) || null
            : null;
        const book = normalizeCsvRow(row, rdfSignals, cachedRow, formatOptions);
        if (!book) return;

        activeCatalogIds.add(book.id);

        if (allowedLanguages) {
          const matchesLang = book.languages.some((l) => allowedLanguages.has(l));
          if (!matchesLang) return;
        }

        totalAccepted++;
        currentBatch.push(book);

        if (currentBatch.length >= batchSize) {
          await flushBatch();
        }

        if (limit && totalAccepted >= limit) {
          isAborted = true;
        }
      },
      {
        feedSource: resolvedFeedSource,
        rsyncHost,
        logger: console,
        shouldStop: () => isAborted,
        onDownloadProgress: ({
          transferredBytes = 0,
          totalBytes = 0,
          percent = 0,
          speedMBps = 0,
          elapsedSec = 0,
          eta = '',
          host = 'rsync',
        }) => {
          if (hasPrintedCsvSummary) return;
          const dlMb = (transferredBytes / (1024 * 1024)).toFixed(1);
          const pctPart =
            totalBytes > 0 ? `${((transferredBytes / totalBytes) * 100).toFixed(1)}%` : `${percent}%`;
          const sizePart =
            totalBytes > 0
              ? `${dlMb}/${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${pctPart}) @ ${speedMBps.toFixed(2)} MB/s`
              : `${dlMb} MB (${pctPart}) @ ${speedMBps.toFixed(2)} MB/s`;
          const etaNote = eta ? ` · ETA ${eta}` : '';
          csvProgress.update(
            transferredBytes,
            `CSV [${host}]: ${sizePart}${etaNote} (${elapsedSec.toFixed(1)}s)`,
            {
              force: (totalBytes > 0 && transferredBytes >= totalBytes) || percent >= 100,
            }
          );
        },
      }
    );

    // Flush any trailing batch
    if (currentBatch.length > 0) {
      await flushBatch();
    }
    csvProgress.finish();
    upsertProgress.finish();

    const totalSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`\n✔ Sync Complete in ${totalSeconds} seconds!`);
    console.log(`  • Rows scanned:   ${totalParsed.toLocaleString()}`);
    console.log(`  • Valid texts:    ${totalAccepted.toLocaleString()}`);
    console.log(`  • New inserted:   ${totalInserted.toLocaleString()}`);
    console.log(`  • Diff updated:   ${totalUpdated.toLocaleString()}`);
    console.log(`  • Unchanged skip: ${totalUnchanged.toLocaleString()}`);
    if (totalDeferredNew > 0) {
      console.warn(
        `  ⚠ Deferred new:   ${totalDeferredNew.toLocaleString()} brand-new book(s) skipped while RDF <dcterms:rights> feeds were unavailable.`
      );
    }
    if (csvArchiveMeta && csvArchiveMeta.transportSource) {
      console.log(`  • CSV Transport:  ${csvArchiveMeta.transportSource}`);
    }
    if (csvArchiveMeta && csvArchiveMeta.archiveSha256) {
      console.log(`  • CSV SHA-256:    ${csvArchiveMeta.archiveSha256}`);
    }
    if (rdfSignals && rdfSignals.transportSource) {
      console.log(`  • RDF Transport:  ${rdfSignals.transportSource}`);
    }
    if (rdfSignals && rdfSignals.archiveSha256) {
      console.log(`  • RDF SHA-256:    ${rdfSignals.archiveSha256}`);
    }

    let reconcileResult = null;
    if (!isDryRun && supabase && !limit && !allowedLanguages && !noPrune) {
      reconcileResult = await reconcileWithdrawnCatalogBooks(supabase, activeCatalogIds, {
        forcePrune,
        cachedBookIds: cachedSnapshot.loaded ? new Set(cachedSnapshot.booksById.keys()) : null,
      });
    }

    let quotePoolDiff = null;
    if ((diffOutputPath || cacheFilePath) && !limit && !allowedLanguages && nextSnapshotBooksById.size > 0) {
      quotePoolDiff = computeCatalogQuotePoolDiff(
        nextSnapshotBooksById,
        cachedSnapshot.candidatePoolIds,
        {
          diffOutputPath,
          logger: console,
        }
      );
    }

    let savedSnapshotMeta = null;
    if (cacheFilePath && !isDryRun && !limit && !allowedLanguages) {
      savedSnapshotMeta = saveCatalogSnapshotCache(
        cacheFilePath,
        nextSnapshotBooksById,
        quotePoolDiff ? quotePoolDiff.candidatePoolIds : [],
        { logger: console }
      );
    }

    let taxonomyResult = null;
    if (
      !isDryRun &&
      supabase &&
      !limit &&
      !allowedLanguages &&
      nextSnapshotBooksById.size >= MIN_ACTIVE_CATALOG_FOR_PRUNE
    ) {
      const taxonomyRows = buildCatalogTaxonomyRows(nextSnapshotBooksById.values());
      taxonomyResult = await syncCatalogTaxonomies(supabase, taxonomyRows, {
        isDryRun,
        pruneStale: true,
        logger: console,
      });
    }

    const formatBreakdown = { txt: 0, epub: 0, html_zip: 0, none: 0 };
    for (const book of nextSnapshotBooksById.values()) {
      if (book && book.copyright !== true) {
        const fmt = book.content_format || 'txt';
        if (Object.prototype.hasOwnProperty.call(formatBreakdown, fmt)) {
          formatBreakdown[fmt]++;
        }
      }
    }

    appendCatalogStepSummary({
      totalParsed,
      totalAccepted,
      totalInserted,
      totalUpdated,
      totalUnchanged,
      totalDeferredNew,
      withdrawnPruned: reconcileResult ? reconcileResult.prunedCount : null,
      formatBreakdown: nextSnapshotBooksById.size > 0 ? formatBreakdown : null,
      durationSeconds: ((Date.now() - startTime) / 1000).toFixed(1),
      rdfSha256: rdfSignals && rdfSignals.archiveSha256 ? rdfSignals.archiveSha256 : null,
      csvSha256: csvArchiveMeta && csvArchiveMeta.archiveSha256 ? csvArchiveMeta.archiveSha256 : null,
      rdfTransport: rdfSignals && rdfSignals.transportSource ? rdfSignals.transportSource : null,
      csvTransport: csvArchiveMeta && csvArchiveMeta.transportSource ? csvArchiveMeta.transportSource : null,
      restoredCacheSha256: cachedSnapshot.sha256 || null,
      savedCacheSha256: savedSnapshotMeta && savedSnapshotMeta.sha256 ? savedSnapshotMeta.sha256 : null,
      taxonomiesSynced: taxonomyResult ? taxonomyResult.upsertedCount : null,
    });

    if (process.env.GITHUB_OUTPUT && !isDryRun) {
      const catalogMutated =
        totalInserted > 0 ||
        totalUpdated > 0 ||
        Boolean(reconcileResult && reconcileResult.prunedCount > 0) ||
        Boolean(taxonomyResult && taxonomyResult.prunedCount > 0);
      try {
        fs.appendFileSync(
          process.env.GITHUB_OUTPUT,
          `catalog_mutated=${catalogMutated ? 'true' : 'false'}\n`,
          'utf8'
        );
      } catch {
        // Non-blocking GITHUB_OUTPUT write
      }
    }

    if (!isDryRun && supabase) {
      let catalogTotal =
        reconcileResult && typeof reconcileResult.remainingCount === 'number' && reconcileResult.remainingCount > 0
          ? reconcileResult.remainingCount
          : null;
      if (!catalogTotal) {
        const { count } = await supabase
          .from('books')
          .select('id', { count: 'estimated', head: true });
        catalogTotal = count || activeCatalogIds.size || null;
      }
      console.log(`  • Current Supabase Catalog Total: ${catalogTotal ? catalogTotal.toLocaleString() : 'N/A'} books`);
    }
  } catch (err) {
    console.error('\n✖ Sync failed:', err.message || err);
    process.exit(1);
  }
}

function appendCatalogStepSummary(summaryData, options = {}) {
  const stepSummaryPath =
    options.stepSummaryPath !== undefined ? options.stepSummaryPath : process.env.GITHUB_STEP_SUMMARY;
  if (!stepSummaryPath) return false;
  const fsImpl = options.fsImpl || fs;
  const rows = [
    '| Check / Artifact | Details |',
    '| :--- | :--- |',
    `| Rows Scanned / Accepted | \`${(summaryData.totalParsed || 0).toLocaleString()}\` scanned / \`${(summaryData.totalAccepted || 0).toLocaleString()}\` valid |`,
    `| Writes (New / Diff / Unchanged) | \`${(summaryData.totalInserted || 0).toLocaleString()}\` / \`${(summaryData.totalUpdated || 0).toLocaleString()}\` / \`${(summaryData.totalUnchanged || 0).toLocaleString()}\` |`,
    ...(summaryData.formatBreakdown
      ? [
          `| Catalog Format Breakdown (PD) | \`txt\`: ${(summaryData.formatBreakdown.txt || 0).toLocaleString()} · \`epub\`: ${(summaryData.formatBreakdown.epub || 0).toLocaleString()} · \`html_zip\`: ${(summaryData.formatBreakdown.html_zip || 0).toLocaleString()} · \`none\`: ${(summaryData.formatBreakdown.none || 0).toLocaleString()} |`,
        ]
      : []),
    ...(typeof summaryData.withdrawnPruned === 'number'
      ? [`| Withdrawn Books Pruned | \`${summaryData.withdrawnPruned.toLocaleString()}\` removed |`]
      : []),
    ...((summaryData.totalDeferredNew || 0) > 0
      ? [`| Deferred New (RDF Outage) | \`${summaryData.totalDeferredNew.toLocaleString()}\` deferred |`]
      : []),
    ...(summaryData.durationSeconds
      ? [`| Duration | \`${summaryData.durationSeconds}s\` |`]
      : []),
    `| CSV Archive Wire SHA-256 | \`${escapeMarkdownCell(summaryData.csvSha256 || 'n/a')}\` |`,
    `| RDF Archive Wire SHA-256 | \`${escapeMarkdownCell(summaryData.rdfSha256 || 'skipped / n/a')}\` |`,
    `| Restored Cache SHA-256 | \`${escapeMarkdownCell(summaryData.restoredCacheSha256 || 'cold start')}\` |`,
    `| Published Cache SHA-256 | \`${escapeMarkdownCell(summaryData.savedCacheSha256 || 'unchanged / skipped')}\` |`,
    ...(typeof summaryData.taxonomiesSynced === 'number'
      ? [`| Taxonomies Aggregated | \`${summaryData.taxonomiesSynced.toLocaleString()}\` row(s) |`]
      : []),
  ];
  if (summaryData.csvTransport) {
    rows.push(`| CSV Feed Transport | \`${escapeMarkdownCell(summaryData.csvTransport)}\` |`);
  }
  if (summaryData.rdfTransport) {
    rows.push(`| RDF Feed Transport | \`${escapeMarkdownCell(summaryData.rdfTransport)}\` |`);
  }
  const block = `\n## 📚 Gutenberg Catalog Sync Integrity Summary\n\n${rows.join('\n')}\n`;
  return appendStepSummary(stepSummaryPath, block, fsImpl);
}

// Export for unit tests
module.exports = {
  CATALOG_DIFF_SELECT_COLUMNS,
  MIN_TAXONOMY_BOOK_COUNT,
  MAX_AUTHOR_TAXONOMIES,
  normalizeTaxonomySlug,
  formatTaxonomyLabel,
  buildCatalogTaxonomyRows,
  syncCatalogTaxonomies,
  resolveEffectiveBookFormat,
  fetchR2FormatSignals,
  reconcileFormatsFromReport,
  FEED_RETRY_DELAY_MS,
  FEED_THROTTLE_WARMUP_MS,
  MIN_FEED_BYTES_PER_SEC,
  RSYNC_HOST_OPTIONS,
  MIN_ACTIVE_CATALOG_FOR_PRUNE,
  MAX_WITHDRAWN_PRUNE_PER_RUN,
  PROTECTED_HERO_BOOK_IDS,
  parseYear,
  parseContributors,
  computeLifespanBounds,
  normalizeCsvRow,
  resolveCatalogRsyncHosts,
  isFileLeadingBytesHtml,
  computeFileSha256Hex,
  isRdfCopyrightedNotice,
  MAX_RDF_UNCOMPRESSED_BYTES,
  MAX_RDF_LINE_BYTES,
  parseRdfCatalogSignalsStream,
  parseRdfDownloadCountsStream,
  parseRdfArchiveFile,
  parseCsvArchiveFile,
  OFFICIAL_PG_FEED_URLS,
  ALLOWED_OFFICIAL_PG_FEED_HOSTS,
  MAX_OFFICIAL_FEED_REDIRECTS,
  FEED_SOURCE_OPTIONS,
  MAX_OFFICIAL_FEED_BYTES,
  DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS,
  assertAllowedOfficialPgFeedUrl,
  resolveOfficialPgFeedUrl,
  resolveCatalogFeedSource,
  fetchFeedViaOfficialHttps,
  acquireCatalogFeedToTempDir,
  fetchFeedViaRsync,
  acquireFeedViaRsyncToTempDir,
  streamGutenbergRdfCatalogSignals,
  streamGutenbergRdfDownloadCounts,
  streamGutenbergCatalog,
  areStringArraysEqual,
  areContributorArraysEqual,
  hasSignificantDownloadCountChange,
  hasCatalogMetadataChanged,
  deduplicateBatchById,
  isTransientDatabaseTimeout,
  fetchExistingRowsWithRetry,
  filterChangedOrNewBooks,
  reconcileBatchWithoutRdfRights,
  getDynamicWriteChunkSize,
  resetDynamicWriteChunkSize,
  upsertBatch,
  reconcileWithdrawnCatalogBooks,
  extractCacheableBookRecord,
  computeSha256Hex,
  parseSha256SidecarText,
  isSha256TimingSafeEqual,
  loadCatalogSnapshotCache,
  saveCatalogSnapshotCache,
  appendCatalogStepSummary,
  appendFormatReconciliationStepSummary,
  computeCatalogQuotePoolDiff,
  loadEnv,
};

if (require.main === module) {
  main();
}

