#!/usr/bin/env node
/**
 * Bookarium — Autonomous Full-Catalog Gutenberg Ingestion & Sync Engine
 * 
 * Streams and decompresses Project Gutenberg's official catalog dump (pg_catalog.csv.gz),
 * parses authors, translators, lifespans, subjects, and format links, and batch-upserts
 * public domain metadata into Supabase PostgreSQL (public.books) with zero text bloat.
 *
 * @module scripts/sync-gutenberg-catalog
 * @scope Weekly streaming ingestion pipeline reconciling Project Gutenberg metadata (`pg_catalog.csv.gz` + `rdf-files.tar.bz2`), RDF `pg_formats`, R2 `content_format` into `public.books`, and weekly pre-aggregated Main Categories, Reading Lists, and Top Authors into `public.catalog_taxonomies`.
 * @invariant Acquire official `pg_catalog.csv.gz` and `rdf-files.tar.bz2` archives via official `https://www.gutenberg.org/cache/epub/feeds/` HTTPS primary (`--feed-source=auto|https|rsync`, default `auto`, `Bookarium-Gatekeeper/1.0` User-Agent, `Content-Length` truncation guard, `60s` idle timeout, HTML rejection, wire `SHA-256`) with automatic failover to multi-host port-873 `rsync` `::gutenberg-epub/feeds/` transfers (`ftp.ibiblio.org` <-> `aleph.gutenberg.org` via `scripts/lib/gutenberg-rsync.js`, defaulting to `--rsync-host=auto` with `--list-only` newest-`mtime` freshness ranking, `ftp.ibiblio.org` tie-break priority, and `30s` CI progress heartbeats), pipe live speed/ETA telemetry into `scripts/lib/cli-progress.js`, abort throttled mirrors (`< 64 KB/s` past `FEED_THROTTLE_WARMUP_MS` with failover), enforce fail-closed `tar`/`gunzip` exit checks, extract `<pgterms:downloads>`, RDF `<pgterms:file>` `pg_formats` (`txt`, `epub`, `html_zip`), and `<dcterms:rights>` via a fail-closed public-domain allowlist (`isRdfCopyrightedNotice` flagging any non-empty notice lacking explicit `public domain`/`not copyrighted` clearance as `copyright: true`), resolve initial `content_format` honoring `--formats` / `--auto-fallback` (`txt` / `epub` / `html_zip` / `none`) and reconcile post-R2 uploads via `--reconcile-formats=r2-format-report.json`, preserve cached and live DB `copyright` flags when RDF feeds are unavailable (including under `--update-existing`), and defer unverified brand-new books during unexpected RDF outages (`reconcileBatchWithoutRdfRights`).
 * @invariant Diff in RAM against `gutenberg-catalog-cache.json.gz` (skipping minor weekly `download_count` jitter via `hasSignificantDownloadCountChange` — persisting only `0 <-> >0`, `>= 50` & `>= 5%`, or `>= 500` deltas to curb MVCC heap/GIN bloat while preserving the existing DB/cached `download_count` in `nextSnapshotBooksById` for skipped rows so sub-threshold weekly deltas accumulate accurately and preserving cached `download_count` when RDF counts are absent — emitting companion `.sha256` sidecars verified via `crypto.timingSafeEqual` on restore, enforcing `--require-checksum` when supplied, bounding decompressed CSV/RDF/snapshot payloads via `MAX_CSV_UNCOMPRESSED_BYTES`, `MAX_RDF_UNCOMPRESSED_BYTES`, and `MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES`, preserving existing `quotes` column on `ignoreDuplicates: false` upserts, and stripping deprecated `formats`, `media_type`, and `content` fields before `.upsert()`), aggregate full-run taxonomies into `public.catalog_taxonomies` (`MIN_TAXONOMY_BOOK_COUNT = 3`, `MAX_AUTHOR_TAXONOMIES = 500`, skipping stale pruning on `--limit`/`--languages` runs) via 2-pass `buildCatalogTaxonomyRows` computing bounded nullable `stats JSONB` strictly for the winning top-`MAX_AUTHOR_TAXONOMIES` authors (`stats: null` for `category` and `reading_list`), emit `--diff-output=quote-diff.json` for zero-scan downstream quote sync, and write Markdown-escaped unified `H2` `$GITHUB_STEP_SUMMARY` integrity reports (`appendCatalogStepSummary` including PD format breakdown/withdrawn/duration + `appendFormatReconciliationStepSummary` reporting final patched snapshot SHA-256).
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

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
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
  MAX_R2_BOOK_BYTES,
  MAX_R2_ARCHIVE_BYTES,
  assertValidR2ConfigIfPresent,
  listR2PrefixKeys,
  signR2Request,
  fetchR2WithTimeout,
  readBoundedBuffer,
} = require('./lib/r2-sigv4');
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

// 1. Environment Loading & Lifespan Helpers (re-exported from ./lib/cli-common)

// 2. Author and Translator Lifespan Normalization
function parseYear(val) {
  if (!val) return null;
  const clean = val.replace('?', '').trim();
  const isBce = clean.toUpperCase().includes('BCE');
  const num = parseInt(clean, 10);
  if (!Number.isInteger(num) || isNaN(num)) return null;
  return isBce ? -num : num;
}

function parseContributors(rawString) {
  if (!rawString || !rawString.trim()) return { authors: [], translators: [] };

  const parts = rawString.split(';').map((s) => s.trim()).filter(Boolean);
  const authors = [];
  const translators = [];

  for (let str of parts) {
    let isTranslator = false;
    let isNonAuthor = false;
    const roleMatch = str.match(/\s*\[([^\]]+)\]\s*$/);
    if (roleMatch) {
      const role = roleMatch[1].trim().toLowerCase();
      str = str.substring(0, str.length - roleMatch[0].length).trim();
      if (role.includes('translator')) {
        isTranslator = true;
      } else if (
        role.includes('illustrator') ||
        role.includes('photographer') ||
        role.includes('engraver') ||
        role.includes('artist') ||
        role.includes('decorator') ||
        role.includes('calligrapher')
      ) {
        isNonAuthor = true;
      }
    }

    let name = str;
    let birth_year = null;
    let death_year = null;

    // 1. Full span: ", 1775-1817" or ", 428? BCE-348? BCE"
    const spanMatch = str.match(/,\s*(\d{1,4}\??(?:\s*BCE)?)\s*-\s*(\d{1,4}\??(?:\s*BCE)?)$/i);
    if (spanMatch) {
      name = str.substring(0, str.length - spanMatch[0].length).trim();
      birth_year = parseYear(spanMatch[1]);
      death_year = parseYear(spanMatch[2]);
    } else {
      // 2. Death only: ", d. 1920", ", died 1920", ", -1920"
      const deathMatch = str.match(/,\s*(?:d\.|died|-)\s*(\d{1,4}\??(?:\s*BCE)?)$/i);
      if (deathMatch) {
        name = str.substring(0, str.length - deathMatch[0].length).trim();
        death_year = parseYear(deathMatch[1]);
      } else {
        // 3. Birth only: ", b. 1850", ", born 1850", ", 1850-"
        const birthMatch = str.match(/,\s*(?:(?:b\.|born)\s*(\d{1,4}\??(?:\s*BCE)?)|(\d{1,4}\??(?:\s*BCE)?)\s*-)$/i);
        if (birthMatch) {
          name = str.substring(0, str.length - birthMatch[0].length).trim();
          birth_year = parseYear(birthMatch[1] || birthMatch[2]);
        }
      }
    }

    const person = {
      name,
      birth_year: Number.isInteger(birth_year) ? birth_year : null,
      death_year: Number.isInteger(death_year) ? death_year : null,
    };

    if (isTranslator) {
      translators.push(person);
    } else if (!isNonAuthor) {
      authors.push(person);
    }
  }

  return { authors, translators };
}

// 4. Parse Raw CSV Row into Normalized Book Record (formats derived deterministically via R2)
function normalizeCsvRow(row, rdfSignalsOrCountsMap = null, cachedBook = null) {
  if (!row || row.length < 5) return null;

  const id = parseInt(row[0], 10);
  if (!Number.isInteger(id) || id <= 0) return null;

  const type = (row[1] || '').trim();
  if (type !== 'Text') return null; // Only ingest readable texts, skip audio/sheet music

  const title = (row[3] || '').replace(/\s+/g, ' ').trim();
  if (!title) return null;

  const rawLanguages = (row[4] || 'en').split(';').map((l) => l.trim().toLowerCase()).filter(Boolean);
  const languages = rawLanguages.length > 0 ? rawLanguages : ['en'];

  const { authors, translators } = parseContributors(row[5]);
  const { maxDeath, minBirth } = computeLifespanBounds(authors, translators);

  const subjects = (row[6] || '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const bookshelves = (row[8] || '')
    .split(';')
    .map((b) => b.trim())
    .filter(Boolean);

  let downloadCountsMap = null;
  let copyrightedIdsSet = null;
  let predictedFormatsMap = null;
  let pgFormatsMap = null;
  let r2FormatMap = null;
  let r2OversizedSet = null;
  let r2UnrecoverableSet = null;
  if (rdfSignalsOrCountsMap instanceof Map) {
    downloadCountsMap = rdfSignalsOrCountsMap;
  } else if (rdfSignalsOrCountsMap && typeof rdfSignalsOrCountsMap === 'object') {
    if (rdfSignalsOrCountsMap.downloadCounts instanceof Map) {
      downloadCountsMap = rdfSignalsOrCountsMap.downloadCounts;
    }
    if (rdfSignalsOrCountsMap.copyrightedIds instanceof Set) {
      copyrightedIdsSet = rdfSignalsOrCountsMap.copyrightedIds;
    }
    if (rdfSignalsOrCountsMap.predictedFormats instanceof Map) {
      predictedFormatsMap = rdfSignalsOrCountsMap.predictedFormats;
    }
    if (rdfSignalsOrCountsMap.pgFormatsById instanceof Map) {
      pgFormatsMap = rdfSignalsOrCountsMap.pgFormatsById;
    }
    if (rdfSignalsOrCountsMap.r2Formats instanceof Map) {
      r2FormatMap = rdfSignalsOrCountsMap.r2Formats;
    }
    if (rdfSignalsOrCountsMap.r2OversizedIds instanceof Set) {
      r2OversizedSet = rdfSignalsOrCountsMap.r2OversizedIds;
    }
    if (rdfSignalsOrCountsMap.r2UnrecoverableIds instanceof Set) {
      r2UnrecoverableSet = rdfSignalsOrCountsMap.r2UnrecoverableIds;
    }
  }

  const isCopyrighted =
    copyrightedIdsSet instanceof Set
      ? copyrightedIdsSet.has(id)
      : Boolean(cachedBook && cachedBook.copyright === true);

  const pgFormats =
    pgFormatsMap instanceof Map && pgFormatsMap.has(id)
      ? pgFormatsMap.get(id)
      : Array.isArray(cachedBook?.pg_formats)
        ? cachedBook.pg_formats
        : null;

  const contentFormat = resolveEffectiveBookFormat({
    rdfFormat: predictedFormatsMap instanceof Map ? predictedFormatsMap.get(id) || null : null,
    pgFormats,
    r2Format: r2FormatMap instanceof Map ? r2FormatMap.get(id) || null : null,
    r2Oversized: r2OversizedSet instanceof Set ? r2OversizedSet.has(id) : false,
    r2Unrecoverable: r2UnrecoverableSet instanceof Set ? r2UnrecoverableSet.has(id) : false,
    cachedFormat: cachedBook?.content_format || null,
    formatOptions: arguments[3] || null,
  });

  const record = {
    id,
    title,
    authors,
    translators,
    subjects,
    bookshelves,
    languages,
    copyright: isCopyrighted,
    max_author_death_year: maxDeath,
    min_author_birth_year: minBirth,
    content_format: contentFormat,
  };
  if (Array.isArray(pgFormats)) {
    Object.defineProperty(record, '_pgFormats', {
      value: pgFormats,
      enumerable: false,
      configurable: true,
    });
  }

  if (downloadCountsMap instanceof Map && downloadCountsMap.size > 0) {
    const rawCount = downloadCountsMap.get(id);
    record.download_count = typeof rawCount === 'number' && rawCount >= 0 ? rawCount : 0;
  } else if (typeof cachedBook?.download_count === 'number' && cachedBook.download_count >= 0) {
    record.download_count = cachedBook.download_count;
  }

  return record;
}

// 5b. Streaming RDF & CSV Catalog Feed Acquisition (rsync-only ::gutenberg-epub/feeds/)
const FEED_RETRY_DELAY_MS = 5_000;
const FEED_THROTTLE_WARMUP_MS = DEFAULT_FEED_THROTTLE_WARMUP_MS;
const MIN_FEED_BYTES_PER_SEC = DEFAULT_MIN_FEED_BYTES_PER_SEC;

function resolveCatalogRsyncHosts(rsyncHost = 'auto') {
  return resolveRsyncHostOrder(rsyncHost);
}

function isRdfCopyrightedNotice(rawRightsText) {
  if (!rawRightsText || typeof rawRightsText !== 'string') return false;
  const normalized = rawRightsText.replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  // Fail-closed allowlist: only explicit public-domain / non-copyrighted notices clear as copyright=false;
  // any other non-empty rights statement (e.g. "Copyrighted...", "Copyright 19...", CC, or permission notices)
  // is conservatively treated as copyright=true.
  return !/\b(?:public domain|not copyrighted)\b/i.test(normalized);
}

function resolveEffectiveBookFormat({
  rdfFormat = null,
  pgFormats = null,
  r2Format = null,
  r2Oversized = false,
  r2Unrecoverable = false,
  cachedFormat = null,
  formatOptions = null,
} = {}) {
  const formatsSet =
    formatOptions?.formats instanceof Set ? formatOptions.formats : new Set(['txt']);
  const autoFallback = formatOptions?.autoFallback !== false;
  const explicitRichRequested = formatsSet.has('epub') || formatsSet.has('html_zip');
  const allowTxt = formatsSet.has('txt');
  const allowEpub = formatsSet.has('epub') || (!explicitRichRequested && autoFallback && allowTxt);
  const allowHtmlZip =
    formatsSet.has('html_zip') || (!explicitRichRequested && autoFallback && allowTxt);

  const isAllowed = (fmt) => {
    if (fmt === 'txt') return allowTxt && !r2Oversized;
    if (fmt === 'epub') return allowEpub;
    if (fmt === 'html_zip') return allowHtmlZip;
    return false;
  };

  if (r2Format && isAllowed(r2Format)) return r2Format;
  if (r2Unrecoverable) return 'none';

  if (rdfFormat) {
    if (rdfFormat === 'none') return 'none';
    if (isAllowed(rdfFormat)) return rdfFormat;
    if (Array.isArray(pgFormats)) {
      if (!r2Oversized && allowTxt && pgFormats.includes('txt')) return 'txt';
      if (allowEpub && pgFormats.includes('epub')) return 'epub';
      if (allowHtmlZip && pgFormats.includes('html_zip')) return 'html_zip';
      return 'none';
    }
    return 'none';
  }

  if (cachedFormat && (cachedFormat === 'none' || isAllowed(cachedFormat))) {
    return cachedFormat;
  }

  return allowTxt ? 'txt' : 'none';
}

function parseRdfCatalogSignalsStream(readableStream, onProgress = null, options = {}) {
  return new Promise((resolve, reject) => {
    const countsMap = new Map();
    const copyrightedIds = new Set();
    const predictedFormats = new Map();
    const pgFormatsById = new Map();
    const maxUncompressedBytes =
      typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
        ? options.maxUncompressedBytes
        : MAX_RDF_UNCOMPRESSED_BYTES;
    const maxLineBytes =
      typeof options.maxLineBytes === 'number' && options.maxLineBytes > 0
        ? options.maxLineBytes
        : MAX_RDF_LINE_BYTES;
    let totalStreamBytes = 0;
    let settled = false;
    const safeReject = (err) => {
      if (settled) return;
      settled = true;
      if (readableStream && typeof readableStream.destroy === 'function') {
        try {
          readableStream.destroy(err);
        } catch {
          // Ignore stream destroy error
        }
      }
      reject(err);
    };
    const safeResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let currentBookId = null;
    let activeRightsCapture = null;
    let currentBookHasFileEntries = false;
    let currentBookCandidates = null;
    let inFileBlock = false;
    let fileAbout = '';
    let fileExtent = null;
    let fileMimes = [];
    let remainder = '';

    const ebookTagRegex = /<pgterms:ebook\s+rdf:about="ebooks\/(\d+)"/i;
    const downloadsTagRegex = /<pgterms:downloads[^>]*>(\d+)<\/pgterms:downloads>/i;
    const inlineRightsRegex = /<dcterms:rights[^>]*>([\s\S]*?)<\/dcterms:rights>/i;
    const openRightsRegex = /<dcterms:rights[^>]*>([\s\S]*)$/i;
    const closeRightsRegex = /<\/dcterms:rights>/i;
    const fileOpenRegex = /<pgterms:file\b[^>]*rdf:about="([^"]*)"/i;
    const extentRegex = /<dcterms:extent[^>]*>(\d+)<\/dcterms:extent>/i;
    const rdfValueRegex = /<rdf:value[^>]*>([^<]+)<\/rdf:value>/i;

    const finalizeFileBlock = () => {
      if (!inFileBlock || !currentBookCandidates) return;
      const mimeLower = fileMimes.map((m) => m.toLowerCase());
      const aboutLower = fileAbout.toLowerCase();
      if (
        mimeLower.some((m) => m.startsWith('text/plain')) ||
        /\.txt(?:\.utf-?8)?$/i.test(aboutLower)
      ) {
        currentBookCandidates.hasTxt = true;
        if (fileExtent === null || fileExtent <= MAX_R2_BOOK_BYTES) {
          currentBookCandidates.txtWithinCap = true;
        }
      } else if (
        mimeLower.some((m) => m.startsWith('application/epub+zip')) ||
        aboutLower.endsWith('.epub')
      ) {
        currentBookCandidates.hasEpub = true;
        if (fileExtent === null || fileExtent <= MAX_R2_ARCHIVE_BYTES) {
          currentBookCandidates.epubWithinCap = true;
        }
      } else if (
        mimeLower.some((m) => m.startsWith('text/html')) ||
        /-h\.zip$/i.test(aboutLower)
      ) {
        currentBookCandidates.hasHtmlZip = true;
        if (fileExtent === null || fileExtent <= MAX_R2_ARCHIVE_BYTES) {
          currentBookCandidates.htmlZipWithinCap = true;
        }
      }
      inFileBlock = false;
      fileAbout = '';
      fileExtent = null;
      fileMimes = [];
    };

    const finalizeEbookFormats = () => {
      if (currentBookId === null || !currentBookHasFileEntries || !currentBookCandidates) return;
      const pgFormats = [];
      if (currentBookCandidates.hasTxt) pgFormats.push('txt');
      if (currentBookCandidates.hasEpub) pgFormats.push('epub');
      if (currentBookCandidates.hasHtmlZip) pgFormats.push('html_zip');
      pgFormatsById.set(currentBookId, pgFormats);

      if (currentBookCandidates.txtWithinCap) {
        predictedFormats.set(currentBookId, 'txt');
      } else if (currentBookCandidates.epubWithinCap) {
        predictedFormats.set(currentBookId, 'epub');
      } else if (currentBookCandidates.htmlZipWithinCap) {
        predictedFormats.set(currentBookId, 'html_zip');
      } else {
        predictedFormats.set(currentBookId, 'none');
      }
    };

    const processLine = (line) => {
      const ebookMatch = line.match(ebookTagRegex);
      if (ebookMatch) {
        const parsedId = parseInt(ebookMatch[1], 10);
        currentBookId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
        activeRightsCapture = null;
        currentBookHasFileEntries = false;
        currentBookCandidates = {
          hasTxt: false,
          hasEpub: false,
          hasHtmlZip: false,
          txtWithinCap: false,
          epubWithinCap: false,
          htmlZipWithinCap: false,
        };
        inFileBlock = false;
        fileAbout = '';
        fileExtent = null;
        fileMimes = [];
      }

      if (currentBookId !== null) {
        const dlMatch = line.match(downloadsTagRegex);
        if (dlMatch) {
          const parsedCount = parseInt(dlMatch[1], 10);
          if (Number.isInteger(parsedCount) && parsedCount >= 0) {
            countsMap.set(currentBookId, parsedCount);
            if (typeof onProgress === 'function' && countsMap.size % 500 === 0) {
              onProgress(countsMap.size);
            }
          }
        }

        const fileOpenMatch = line.match(fileOpenRegex);
        if (fileOpenMatch) {
          currentBookHasFileEntries = true;
          inFileBlock = true;
          fileAbout = fileOpenMatch[1] || '';
          fileExtent = null;
          fileMimes = [];
        }
        if (inFileBlock) {
          const extMatch = line.match(extentRegex);
          if (extMatch) {
            const parsedExt = parseInt(extMatch[1], 10);
            if (Number.isInteger(parsedExt) && parsedExt >= 0) {
              fileExtent = parsedExt;
            }
          }
          const mimeMatch = line.match(rdfValueRegex);
          if (mimeMatch && mimeMatch[1] && fileMimes.length < 32) {
            fileMimes.push(mimeMatch[1].trim());
          }
          if (line.includes('</pgterms:file>')) {
            finalizeFileBlock();
          }
        }

        if (activeRightsCapture !== null) {
          const closeMatch = line.match(closeRightsRegex);
          if (closeMatch) {
            const fullRights = `${activeRightsCapture} ${line.slice(0, closeMatch.index)}`;
            activeRightsCapture = null;
            if (isRdfCopyrightedNotice(fullRights)) {
              copyrightedIds.add(currentBookId);
            }
          } else if (activeRightsCapture.length < 4096) {
            activeRightsCapture = `${activeRightsCapture} ${line}`;
          }
        } else {
          const inlineRightsMatch = line.match(inlineRightsRegex);
          if (inlineRightsMatch) {
            if (isRdfCopyrightedNotice(inlineRightsMatch[1])) {
              copyrightedIds.add(currentBookId);
            }
          } else {
            const openRightsMatch = line.match(openRightsRegex);
            if (openRightsMatch) {
              activeRightsCapture = openRightsMatch[1];
            }
          }
        }
      }

      if (line.includes('</pgterms:ebook>')) {
        finalizeFileBlock();
        finalizeEbookFormats();
        currentBookId = null;
        activeRightsCapture = null;
        currentBookCandidates = null;
      }
    };

    readableStream.on('data', (chunk) => {
      if (settled) return;
      const chunkByteLen = Buffer.isBuffer(chunk) ? chunk.byteLength : Buffer.byteLength(String(chunk), 'utf8');
      totalStreamBytes += chunkByteLen;
      if (totalStreamBytes > maxUncompressedBytes) {
        safeReject(
          new Error(`RDF archive exceeded maximum uncompressed size (${maxUncompressedBytes} bytes).`)
        );
        return;
      }
      const chunkStr = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      if (remainder.length + chunkStr.length > maxLineBytes && !chunkStr.includes('\n')) {
        safeReject(
          new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
        );
        return;
      }
      const text = remainder + chunkStr;
      const lines = text.split('\n');
      remainder = lines.pop() || '';
      if (remainder.length > maxLineBytes) {
        safeReject(
          new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
        );
        return;
      }
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].length > maxLineBytes) {
          safeReject(
            new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
          );
          return;
        }
        processLine(lines[i]);
      }
    });

    readableStream.on('end', () => {
      if (settled) return;
      if (remainder) {
        if (remainder.length > maxLineBytes) {
          safeReject(
            new Error(`RDF XML line exceeded maximum line length (${maxLineBytes} bytes).`)
          );
          return;
        }
        processLine(remainder);
        remainder = '';
      }
      safeResolve({
        downloadCounts: countsMap,
        copyrightedIds,
        predictedFormats,
        pgFormatsById,
      });
    });

    readableStream.on('error', safeReject);
  });
}

async function parseRdfDownloadCountsStream(readableStream, onProgress = null) {
  const { downloadCounts } = await parseRdfCatalogSignalsStream(readableStream, onProgress);
  return downloadCounts;
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function isFileLeadingBytesHtml(filePath) {
  let fd = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(512);
    const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
    if (bytesRead <= 0) return false;
    const prefix = buf.subarray(0, bytesRead).toString('utf8').trimStart().toLowerCase();
    return prefix.startsWith('<!doctype') || prefix.startsWith('<html');
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close cleanup failure
      }
    }
  }
}

function computeFileSha256Hex(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('end', () => resolve(hash.digest('hex')));
    stream.once('error', reject);
  });
}

function parseCsvStreamRecords(gunzipStream, onRecord, options = {}) {
  return new Promise((resolve, reject) => {
    let inQuotes = false;
    let currentField = '';
    let currentRow = [];
    let isHeader = true;
    const parsedRows = [];
    let settled = false;

    const safeReject = (err) => {
      if (settled) return;
      settled = true;
      if (typeof options.onAbortCleanup === 'function') {
        options.onAbortCleanup();
      }
      reject(err);
    };

    gunzipStream.on('data', (chunk) => {
      const str = chunk.toString('utf8');
      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (char === '"') {
          if (inQuotes && str[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === ',' && !inQuotes) {
          currentRow.push(currentField);
          currentField = '';
        } else if ((char === '\n' || char === '\r') && !inQuotes) {
          if (char === '\r' && str[i + 1] === '\n') {
            i++;
          }
          if (currentRow.length > 0 || currentField.length > 0) {
            currentRow.push(currentField);
            currentField = '';
            if (isHeader) {
              isHeader = false;
            } else {
              parsedRows.push(currentRow);
            }
            currentRow = [];
          }
        } else {
          currentField += char;
        }
      }
    });

    gunzipStream.on('end', async () => {
      const truncationErr =
        typeof options.getTruncationError === 'function' ? options.getTruncationError() : null;
      if (truncationErr) {
        safeReject(truncationErr);
        return;
      }
      if (currentRow.length > 0 || currentField.length > 0) {
        currentRow.push(currentField);
        if (!isHeader) {
          parsedRows.push(currentRow);
        }
      }
      try {
        for (let i = 0; i < parsedRows.length; i++) {
          if (typeof options.shouldStop === 'function' && options.shouldStop()) {
            break;
          }
          const row = parsedRows[i];
          parsedRows[i] = null;
          await onRecord(row);
        }
        if (!settled) {
          settled = true;
          resolve(
            typeof options.buildMetadata === 'function' ? options.buildMetadata() : { downloadedBytes: 0 }
          );
        }
      } catch (err) {
        safeReject(err);
      }
    });

    gunzipStream.once('error', safeReject);
  });
}

const MAX_RDF_UNCOMPRESSED_BYTES = 6 * 1024 * 1024 * 1024;
const MAX_RDF_LINE_BYTES = 2 * 1024 * 1024;

function parseRdfArchiveFile(rdfFilePath, options = {}) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(rdfFilePath) || fs.statSync(rdfFilePath).size === 0) {
      reject(new Error('RDF archive file is empty or missing'));
      return;
    }
    if (isFileLeadingBytesHtml(rdfFilePath)) {
      reject(new Error('RDF archive file contains HTML outage markup instead of bzip2 data'));
      return;
    }

    const totalBytes = fs.statSync(rdfFilePath).size;
    const maxUncompressedBytes =
      typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
        ? options.maxUncompressedBytes
        : MAX_RDF_UNCOMPRESSED_BYTES;
    const maxLineBytes =
      typeof options.maxLineBytes === 'number' && options.maxLineBytes > 0
        ? options.maxLineBytes
        : MAX_RDF_LINE_BYTES;
    const tarProc = (options.spawnFn || spawn)('tar', ['-xOjf', rdfFilePath], {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let tarStderr = '';
    tarProc.stderr.on('data', (d) => {
      if (tarStderr.length < 1024) {
        tarStderr += d.toString('utf8');
      }
    });

    const tarExitPromise = new Promise((resolveClose, rejectClose) => {
      tarProc.once('close', (code) => resolveClose(code));
      tarProc.once('error', rejectClose);
    });

    Promise.all([
      parseRdfCatalogSignalsStream(
        tarProc.stdout,
        (count) => {
          if (typeof options.onProgress === 'function') {
            options.onProgress(count, totalBytes, totalBytes);
          }
        },
        { maxUncompressedBytes, maxLineBytes }
      ).catch((streamErr) => {
        try {
          tarProc.kill();
        } catch {
          // Ignore tar kill failure
        }
        throw streamErr;
      }),
      tarExitPromise,
    ])
      .then(([signals, code]) => {
        if (code !== 0) {
          reject(new Error(`tar exited with code ${code}: ${tarStderr.trim() || 'unknown error'}`));
          return;
        }
        if (typeof options.onProgress === 'function') {
          options.onProgress(signals.downloadCounts.size, totalBytes, totalBytes);
        }
        resolve({ ...signals, downloadedBytes: totalBytes });
      })
      .catch((err) => {
        try {
          tarProc.kill();
        } catch {
          // Ignore tar kill failure
        }
        reject(err);
      });
  });
}

const MAX_CSV_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
const MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES = 128 * 1024 * 1024;

async function parseCsvArchiveFile(csvFilePath, onRecord, options = {}) {
  if (!fs.existsSync(csvFilePath) || fs.statSync(csvFilePath).size === 0) {
    throw new Error('CSV catalog archive file is empty or missing');
  }
  if (isFileLeadingBytesHtml(csvFilePath)) {
    throw new Error('CSV catalog archive file contains HTML outage markup instead of gzip data');
  }
  const downloadedBytes = fs.statSync(csvFilePath).size;
  const maxUncompressedBytes =
    typeof options.maxUncompressedBytes === 'number' && options.maxUncompressedBytes > 0
      ? options.maxUncompressedBytes
      : MAX_CSV_UNCOMPRESSED_BYTES;
  const fileStream = fs.createReadStream(csvFilePath);
  const gunzip = zlib.createGunzip();
  let decompressedBytes = 0;
  gunzip.on('data', (chunk) => {
    decompressedBytes += chunk.byteLength;
    if (decompressedBytes > maxUncompressedBytes) {
      const bombErr = new Error(
        `CSV archive exceeded maximum uncompressed size (${maxUncompressedBytes} bytes).`
      );
      fileStream.destroy(bombErr);
      gunzip.destroy(bombErr);
    }
  });
  fileStream.once('error', (err) => gunzip.destroy(err));
  fileStream.pipe(gunzip);

  return parseCsvStreamRecords(gunzip, onRecord, {
    shouldStop: options.shouldStop,
    onAbortCleanup: () => {
      gunzip.destroy();
      fileStream.destroy();
    },
    buildMetadata: () => ({ downloadedBytes }),
  });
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
const FEED_SOURCE_OPTIONS = new Set(['auto', 'https', 'rsync']);
const MAX_OFFICIAL_FEED_BYTES = 512 * 1024 * 1024;
const DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS = 60_000;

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

  let fileStream = null;
  let reader = null;
  try {
    resetIdleTimer();
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'User-Agent': formatBookariumUserAgent('Bookarium-Gatekeeper/1.0'),
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    resetIdleTimer();

    if (!res || res.status !== 200) {
      throw new Error(`Official PG feed returned HTTP ${res ? res.status : 'unknown'} for ${fileName}`);
    }
    if (res.url && typeof res.url === 'string') {
      const parsedFinalUrl = new URL(res.url);
      if (parsedFinalUrl.protocol !== 'https:') {
        throw new Error(`Refusing non-HTTPS redirect target "${res.url}" for ${fileName}`);
      }
    }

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
          host: 'www.gutenberg.org',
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
      host: 'www.gutenberg.org',
      url,
    };
  } catch (err) {
    if (reader && typeof reader.cancel === 'function') {
      try {
        await reader.cancel();
      } catch {
        // Ignore reader cancel cleanup error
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
const DEFAULT_QUOTE_POPULAR_POOL_SIZE = 500;
const DEFAULT_QUOTE_RECENT_POOL_SIZE = 64;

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
    typeof options.minCatalogSize === 'number' ? options.minCatalogSize : MIN_ACTIVE_CATALOG_FOR_PRUNE;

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
      : DEFAULT_QUOTE_POPULAR_POOL_SIZE;
  const recentPoolLimit =
    typeof options.recentPool === 'number' && options.recentPool >= 0
      ? options.recentPool
      : DEFAULT_QUOTE_RECENT_POOL_SIZE;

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

function appendFormatReconciliationStepSummary(reconcileData, options = {}) {
  const stepSummaryPath =
    options.stepSummaryPath !== undefined ? options.stepSummaryPath : process.env.GITHUB_STEP_SUMMARY;
  if (!stepSummaryPath || !reconcileData) return false;
  const fsImpl = options.fsImpl || fs;
  const c = reconcileData.formatCounts || {};
  const rows = [
    '| Reconciliation Metric | Details |',
    '| :--- | :--- |',
    `| Volumes Reconciled | \`${(reconcileData.updated || 0).toLocaleString()}\` (\`txt\`: ${(c.txt || 0).toLocaleString()} · \`epub\`: ${(c.epub || 0).toLocaleString()} · \`html_zip\`: ${(c.html_zip || 0).toLocaleString()} · \`none\`: ${(c.none || 0).toLocaleString()}) |`,
    `| DB / Snapshot Patched | \`${(reconcileData.dbUpdated || 0).toLocaleString()}\` DB row(s) / \`${(reconcileData.cachePatched || 0).toLocaleString()}\` snapshot row(s) |`,
    `| Final Snapshot SHA-256 | \`${escapeMarkdownCell(reconcileData.finalCacheSha256 || 'unchanged / n/a')}\` |`,
  ];
  const block = `\n## 🔄 Post-R2 Format Reconciliation\n\n${rows.join('\n')}\n`;
  return appendStepSummary(stepSummaryPath, block, fsImpl);
}

async function fetchR2FormatSignals(env = process.env, logger = console) {
  let r2Config = null;
  try {
    r2Config = assertValidR2ConfigIfPresent(env);
  } catch (err) {
    if (logger) {
      logger.warn(`  ⚠ R2 format reconciliation skipped (${err.message}).`);
    }
    return null;
  }
  if (!r2Config) return null;

  const r2Formats = new Map();
  const r2OversizedIds = new Set();
  const r2UnrecoverableIds = new Set();
  const priorityRank = { txt: 3, epub: 2, html_zip: 1 };

  try {
    const inv = await listR2PrefixKeys(r2Config, 'books/');
    for (const obj of inv.objects || []) {
      const m = String(obj.key || '').match(/^books\/(\d+)\.(txt\.gz|epub|html\.zip)$/);
      if (!m || !m[1]) continue;
      const id = parseInt(m[1], 10);
      if (!Number.isInteger(id) || id <= 0) continue;
      const fmt = m[2] === 'txt.gz' ? 'txt' : m[2] === 'epub' ? 'epub' : 'html_zip';
      const existing = r2Formats.get(id);
      if (!existing || priorityRank[fmt] > priorityRank[existing]) {
        r2Formats.set(id, fmt);
      }
    }

    const signed = signR2Request({
      config: r2Config,
      method: 'GET',
      key: '_meta/r2-sync-state.json.gz',
    });
    const req = await fetchR2WithTimeout({
      url: signed.url,
      method: 'GET',
      headers: signed.headers,
    });
    const { response, controller, clearTimer } = req;
    try {
      if (response.ok) {
        const gzBuf = await readBoundedBuffer(response, 8 * 1024 * 1024, controller);
        if (gzBuf) {
          const parsedState = JSON.parse(
            zlib.gunzipSync(gzBuf, { maxOutputLength: 8 * 1024 * 1024 }).toString('utf8')
          );
          for (const idKey of Object.keys(parsedState?.oversizedTexts || {})) {
            const parsed = parseInt(idKey, 10);
            if (Number.isInteger(parsed) && parsed > 0) r2OversizedIds.add(parsed);
          }
          for (const idKey of Object.keys(parsedState?.unrecoverableTexts || {})) {
            const parsed = parseInt(idKey, 10);
            if (Number.isInteger(parsed) && parsed > 0) r2UnrecoverableIds.add(parsed);
          }
        }
      } else if (response.body && typeof response.body.cancel === 'function') {
        await response.body.cancel().catch(() => {});
      }
    } finally {
      clearTimer?.();
    }

    if (logger) {
      logger.log(
        `  ✔ Reconciled ${r2Formats.size.toLocaleString()} live R2 object format(s) (${r2OversizedIds.size.toLocaleString()} oversized .txt).`
      );
    }
    return { r2Formats, r2OversizedIds, r2UnrecoverableIds };
  } catch (err) {
    if (logger) {
      logger.warn(`  ⚠ R2 live format check failed (${err.message || err}); using RDF estimates.`);
    }
    return null;
  }
}

async function reconcileFormatsFromReport(
  reportPath,
  {
    supabase = null,
    cacheFilePath = null,
    requireChecksum = false,
    isDryRun = false,
    logger = console,
    fsImpl = fs,
    stepSummaryPath = undefined,
    minCatalogSize = undefined,
  } = {}
) {
  if (!reportPath || !fsImpl.existsSync(reportPath)) return { updated: 0 };
  const raw = JSON.parse(fsImpl.readFileSync(reportPath, 'utf8'));
  const entries = Array.isArray(raw?.formats) ? raw.formats : [];
  if (entries.length === 0) return { updated: 0 };

  const byFormat = new Map();
  const updatesById = new Map();
  const formatCounts = { txt: 0, epub: 0, html_zip: 0, none: 0 };
  for (const item of entries) {
    if (!item || !Number.isInteger(item.id) || item.id <= 0) continue;
    const fmt = item.content_format;
    if (fmt !== 'txt' && fmt !== 'epub' && fmt !== 'html_zip' && fmt !== 'none') continue;
    if (!updatesById.has(item.id)) {
      formatCounts[fmt]++;
    } else {
      const prevFmt = updatesById.get(item.id);
      if (prevFmt !== fmt) {
        formatCounts[prevFmt] = Math.max(0, (formatCounts[prevFmt] || 0) - 1);
        formatCounts[fmt]++;
      }
    }
    updatesById.set(item.id, fmt);
  }
  for (const [id, fmt] of updatesById.entries()) {
    const list = byFormat.get(fmt) || [];
    list.push(id);
    byFormat.set(fmt, list);
  }

  let dbUpdated = 0;
  if (!isDryRun && supabase) {
    for (const [fmt, ids] of byFormat.entries()) {
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200);
        const { error } = await supabase
          .from('books')
          .update({ content_format: fmt })
          .in('id', chunk);
        if (error) {
          throw new Error(`Failed reconciling content_format=${fmt}: ${error.message}`);
        }
        dbUpdated += chunk.length;
      }
    }
  }

  let cachePatched = 0;
  let finalCacheSha256 = null;
  if (!isDryRun && cacheFilePath && fsImpl.existsSync(cacheFilePath)) {
    const snap = loadCatalogSnapshotCache(cacheFilePath, { logger, requireChecksum, fsImpl });
    if (snap.loaded && snap.booksById.size > 0) {
      finalCacheSha256 = snap.sha256 || null;
      for (const [id, fmt] of updatesById.entries()) {
        const existing = snap.booksById.get(id);
        if (existing && existing.content_format !== fmt) {
          existing.content_format = fmt;
          cachePatched++;
        }
      }
      if (cachePatched > 0) {
        const savedMeta = saveCatalogSnapshotCache(
          cacheFilePath,
          snap.booksById,
          Array.from(snap.candidatePoolIds),
          {
            logger,
            fsImpl,
            ...(typeof minCatalogSize === 'number' ? { minCatalogSize } : {}),
          }
        );
        if (savedMeta && savedMeta.sha256) {
          finalCacheSha256 = savedMeta.sha256;
        }
      }
    }
  }

  if (logger) {
    logger.log(
      `  ✔ Reconciled ${updatesById.size.toLocaleString()} fallback content_format update(s) (${dbUpdated} DB rows).`
    );
  }
  appendFormatReconciliationStepSummary(
    {
      updated: updatesById.size,
      formatCounts,
      dbUpdated,
      cachePatched,
      finalCacheSha256,
    },
    { stepSummaryPath, fsImpl }
  );
  return {
    updated: updatesById.size,
    dbUpdated,
    cachePatched,
    formatCounts,
    finalCacheSha256,
  };
}

const MIN_TAXONOMY_BOOK_COUNT = 3;
const MAX_AUTHOR_TAXONOMIES = 500;
const AUTHOR_LINEAGE_SUFFIX_RE = /^(?:jr\.?|sr\.?|père|fils|ii|iii|iv|v)$/i;
const AUTHOR_NOBILITY_SUFFIX_RE = /^(?:graf|comte|baron|sir|saint|st\.?)$/i;
const AUTHOR_NOISE_RE =
  /^(?:anonymous|various|unknown|et al\.?|editor|translator|illustrator|compiler)$|\b(?:project gutenberg|united states\.|great britain\.|department of|bureau of|committee on|board of)\b/i;

function normalizeTaxonomySlug(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function formatTaxonomyLabel(kind, rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  if (kind === 'category') {
    const stripped = trimmed.replace(/^(?:category|categories):\s*/i, '').trim();
    const parenStripped = stripped.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*-\s*modern$/i, '').trim();
    return parenStripped || stripped;
  }
  if (kind === 'reading_list') {
    if (/^banned books from\b/i.test(trimmed)) return 'Banned Books';
    if (/^best books ever listings$/i.test(trimmed)) return 'Best Books Ever';
    return trimmed;
  }
  // author
  const withoutParens = trimmed
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/[,;]+$/, '')
    .trim();
  if (!withoutParens.includes(',')) return withoutParens;
  const parts = withoutParens
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    if (AUTHOR_LINEAGE_SUFFIX_RE.test(last)) {
      const suffix = parts.pop();
      return `${parts.slice(1).join(' ')} ${parts[0]}, ${suffix}`.replace(/\s+/g, ' ').trim();
    }
    if (AUTHOR_NOBILITY_SUFFIX_RE.test(last)) {
      parts.pop();
    }
  }
  return parts.reverse().join(' ').replace(/\s+/g, ' ').trim();
}

const NON_AUTHOR_ROLE_RE = /(?:\[|\()(?:illustrator|photographer|engraver|artist|decorator|calligrapher|ill\.|photo\.)(?:\]|\))/i;
const MAX_AUTHOR_STATS_TOP_WORKS = 10;
const MAX_AUTHOR_STATS_TOP_SUBJECTS = 8;
const MAX_AUTHOR_STATS_TOP_BOOKSHELVES = 6;
const MAX_AUTHOR_STATS_LANGUAGES = 10;
const MAX_HUMAN_LONGEVITY_YEARS = 100;

function isBookClearedForTerm(book, termYears, currentYear) {
  if (!book || book.copyright === true) return false;
  const maxDeath = Number.isFinite(book.max_author_death_year) ? book.max_author_death_year : null;
  if (maxDeath !== null) {
    return currentYear >= maxDeath + termYears + 1;
  }
  const minBirth = Number.isFinite(book.min_author_birth_year) ? book.min_author_birth_year : null;
  if (minBirth !== null) {
    return minBirth <= currentYear - termYears - MAX_HUMAN_LONGEVITY_YEARS - 1;
  }
  return false;
}

function finalizeAuthorStatsPayload(existing) {
  const topWorks = existing.works
    .sort((a, b) => b.downloadCount - a.downloadCount || a.id - b.id)
    .slice(0, MAX_AUTHOR_STATS_TOP_WORKS);
  const topSubjects = Array.from(existing.subjectCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_AUTHOR_STATS_TOP_SUBJECTS);
  const topBookshelves = Array.from(existing.shelfCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, MAX_AUTHOR_STATS_TOP_BOOKSHELVES);
  const formats = {};
  for (const [fmt, count] of Object.entries(existing.formats)) {
    if (count > 0) formats[fmt] = count;
  }
  const languages = {};
  for (const [code, count] of Array.from(existing.languageCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_AUTHOR_STATS_LANGUAGES)) {
    languages[code] = count;
  }
  return {
    version: 1,
    totalVolumes: existing.book_count,
    totalReads: existing.totalDownloads,
    topWorks,
    topSubjects,
    topBookshelves,
    formats,
    languages,
    authorship: { ...existing.authorship },
    clearance: { ...existing.clearance },
  };
}

function buildCatalogTaxonomyRows(booksIterable, options = {}) {
  const minReadableCount = Number.isInteger(options.minReadableCount)
    ? options.minReadableCount
    : MIN_TAXONOMY_BOOK_COUNT;
  const maxAuthors = Number.isInteger(options.maxAuthors)
    ? options.maxAuthors
    : MAX_AUTHOR_TAXONOMIES;
  const updatedAt = options.updatedAt || new Date().toISOString();
  const currentYear = Number.isInteger(options.currentYear)
    ? options.currentYear
    : new Date().getFullYear();

  // Materialize single-use iterators (e.g. Map.prototype.values()) once so Pass 2 is safe
  const books = Array.isArray(booksIterable) ? booksIterable : Array.from(booksIterable || []);

  const categoryMap = new Map();
  const readingListMap = new Map();
  const authorMap = new Map();

  const resolveAuthorKey = (book) => {
    const authors = Array.isArray(book.authors) ? book.authors : [];
    const primaryAuthor = authors[0];
    if (!primaryAuthor || typeof primaryAuthor.name !== 'string') return null;
    const rawAuthor = primaryAuthor.name.trim();
    const displayLabel = formatTaxonomyLabel('author', rawAuthor);
    if (
      !rawAuthor ||
      rawAuthor.length > 80 ||
      displayLabel.length < 2 ||
      !/[a-z]/i.test(displayLabel) ||
      AUTHOR_NOISE_RE.test(rawAuthor) ||
      AUTHOR_NOISE_RE.test(displayLabel)
    ) {
      return null;
    }
    return { key: displayLabel.toLowerCase(), rawAuthor, displayLabel, primaryAuthor, authors };
  };

  // Pass 1: Aggregate category/list counts and lean author metadata (zero per-author stats Maps)
  for (const book of books) {
    if (!book || book.copyright === true || book.content_format === 'none') {
      continue;
    }

    const downloadWeight = Number.isFinite(book.download_count) ? Math.max(0, book.download_count) : 0;
    const rawShelves = Array.isArray(book.bookshelves) ? book.bookshelves : [];
    const seenCategoriesForBook = new Set();
    const seenListsForBook = new Set();

    for (const rawShelf of rawShelves) {
      if (typeof rawShelf !== 'string') continue;
      const shelf = rawShelf.trim();
      if (!shelf || /^browsing:/i.test(shelf)) continue;

      if (/^(?:category|categories):/i.test(shelf)) {
        if (seenCategoriesForBook.has(shelf)) continue;
        seenCategoriesForBook.add(shelf);
        const existing = categoryMap.get(shelf) || {
          kind: 'category',
          raw_value: shelf,
          label: formatTaxonomyLabel('category', shelf),
          book_count: 0,
          us_book_count: 0,
          birth_year: null,
          death_year: null,
          totalDownloads: 0,
        };
        existing.book_count++;
        existing.us_book_count++;
        existing.totalDownloads += downloadWeight;
        categoryMap.set(shelf, existing);
      } else {
        if (seenListsForBook.has(shelf)) continue;
        seenListsForBook.add(shelf);
        const existing = readingListMap.get(shelf) || {
          kind: 'reading_list',
          raw_value: shelf,
          label: formatTaxonomyLabel('reading_list', shelf),
          book_count: 0,
          us_book_count: 0,
          birth_year: null,
          death_year: null,
          totalDownloads: 0,
        };
        existing.book_count++;
        existing.us_book_count++;
        existing.totalDownloads += downloadWeight;
        readingListMap.set(shelf, existing);
      }
    }

    const authorInfo = resolveAuthorKey(book);
    if (authorInfo) {
      const { key, rawAuthor, displayLabel, primaryAuthor } = authorInfo;
      const existing = authorMap.get(key) || {
        kind: 'author',
        raw_value: rawAuthor,
        label: displayLabel,
        book_count: 0,
        us_book_count: 0,
        birth_year: Number.isInteger(primaryAuthor.birth_year) ? primaryAuthor.birth_year : null,
        death_year: Number.isInteger(primaryAuthor.death_year) ? primaryAuthor.death_year : null,
        totalDownloads: 0,
      };
      existing.book_count++;
      existing.us_book_count++;
      existing.totalDownloads += downloadWeight;
      if (existing.birth_year === null && Number.isInteger(primaryAuthor.birth_year)) {
        existing.birth_year = primaryAuthor.birth_year;
      }
      if (existing.death_year === null && Number.isInteger(primaryAuthor.death_year)) {
        existing.death_year = primaryAuthor.death_year;
      }
      authorMap.set(key, existing);
    }
  }

  const finalizeKind = (entries, minCount, maxCount = null) => {
    const sorted = Array.from(entries.values())
      .filter((entry) => entry.book_count >= minCount && entry.label)
      .sort(
        (a, b) =>
          b.book_count - a.book_count ||
          b.totalDownloads - a.totalDownloads ||
          a.label.localeCompare(b.label)
      );
    const bounded = maxCount ? sorted.slice(0, maxCount) : sorted;
    const usedSlugs = new Set();
    const out = [];
    for (const item of bounded) {
      const baseSlug = normalizeTaxonomySlug(item.label || item.raw_value);
      if (!baseSlug) continue;
      let candidate = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(candidate)) {
        candidate = `${baseSlug.slice(0, 74)}-${suffix++}`;
      }
      usedSlugs.add(candidate);
      out.push({
        kind: item.kind,
        slug: candidate,
        raw_value: item.raw_value,
        label: item.label,
        book_count: item.book_count,
        us_book_count: item.us_book_count,
        birth_year: item.birth_year,
        death_year: item.death_year,
        stats: null,
        updated_at: updatedAt,
      });
    }
    return out;
  };

  const finalizedAuthors = finalizeKind(authorMap, minReadableCount, maxAuthors);
  const winningAuthorStatsByKey = new Map();
  for (const row of finalizedAuthors) {
    const key = row.label.toLowerCase();
    const base = authorMap.get(key);
    if (!base) continue;
    winningAuthorStatsByKey.set(key, {
      book_count: base.book_count,
      totalDownloads: base.totalDownloads,
      works: [],
      subjectCounts: new Map(),
      shelfCounts: new Map(),
      formats: {},
      languageCounts: new Map(),
      authorship: { solo: 0, coAuthored: 0, translated: 0 },
      clearance: { us: 0, life70: 0, life80: 0, life100: 0 },
    });
  }

  // Pass 2: Accumulate full-corpus stats strictly for the winning top-N author rows
  if (winningAuthorStatsByKey.size > 0) {
    for (const book of books) {
      if (!book || book.copyright === true || book.content_format === 'none') {
        continue;
      }
      const authorInfo = resolveAuthorKey(book);
      if (!authorInfo) continue;
      const statsAcc = winningAuthorStatsByKey.get(authorInfo.key);
      if (!statsAcc) continue;

      const downloadWeight = Number.isFinite(book.download_count) ? Math.max(0, book.download_count) : 0;
      const rawShelves = Array.isArray(book.bookshelves) ? book.bookshelves : [];

      if (Number.isInteger(book.id) && book.id > 0) {
        statsAcc.works.push({
          id: book.id,
          title: String(book.title || `Volume #${book.id}`).replace(/\s+/g, ' ').trim().slice(0, 180),
          downloadCount: downloadWeight,
        });
      }
      const uniqueSubjects = new Set();
      for (const rawSubj of Array.isArray(book.subjects) ? book.subjects : []) {
        if (typeof rawSubj !== 'string') continue;
        const cleaned = rawSubj.replace(/\s+/g, ' ').trim();
        if (!cleaned) continue;
        const subjKey = cleaned.toLowerCase();
        if (uniqueSubjects.has(subjKey)) continue;
        uniqueSubjects.add(subjKey);
        const prevSubj = statsAcc.subjectCounts.get(subjKey);
        statsAcc.subjectCounts.set(subjKey, {
          label: prevSubj ? prevSubj.label : cleaned,
          count: (prevSubj ? prevSubj.count : 0) + 1,
        });
      }
      const uniqueShelves = new Set();
      for (const rawBookShelf of rawShelves) {
        if (typeof rawBookShelf !== 'string') continue;
        const cleaned = rawBookShelf.replace(/\s+/g, ' ').trim();
        if (!cleaned || /^browsing:/i.test(cleaned)) continue;
        const shelfKey = cleaned.toLowerCase();
        if (uniqueShelves.has(shelfKey)) continue;
        uniqueShelves.add(shelfKey);
        const prevShelf = statsAcc.shelfCounts.get(shelfKey);
        statsAcc.shelfCounts.set(shelfKey, {
          label: prevShelf ? prevShelf.label : cleaned,
          count: (prevShelf ? prevShelf.count : 0) + 1,
        });
      }
      const fmt = typeof book.content_format === 'string' && book.content_format ? book.content_format : 'txt';
      statsAcc.formats[fmt] = (statsAcc.formats[fmt] || 0) + 1;

      const uniqueLangs = new Set();
      for (const rawLang of Array.isArray(book.languages) ? book.languages : []) {
        if (typeof rawLang !== 'string') continue;
        const langCode = rawLang.trim().toLowerCase();
        if (!langCode || uniqueLangs.has(langCode)) continue;
        uniqueLangs.add(langCode);
        statsAcc.languageCounts.set(langCode, (statsAcc.languageCounts.get(langCode) || 0) + 1);
      }

      const primaryAuthorsList = authorInfo.authors.filter(
        (a) => a && typeof a.name === 'string' && a.name.trim() && !NON_AUTHOR_ROLE_RE.test(a.name)
      );
      if (Array.isArray(book.translators) && book.translators.length > 0) {
        statsAcc.authorship.translated++;
      }
      if (primaryAuthorsList.length > 1) {
        statsAcc.authorship.coAuthored++;
      } else {
        statsAcc.authorship.solo++;
      }

      statsAcc.clearance.us++;
      if (isBookClearedForTerm(book, 70, currentYear)) statsAcc.clearance.life70++;
      if (isBookClearedForTerm(book, 80, currentYear)) statsAcc.clearance.life80++;
      if (isBookClearedForTerm(book, 100, currentYear)) statsAcc.clearance.life100++;
    }

    for (const row of finalizedAuthors) {
      const statsAcc = winningAuthorStatsByKey.get(row.label.toLowerCase());
      if (statsAcc) {
        row.stats = finalizeAuthorStatsPayload(statsAcc);
      }
    }
  }

  return [
    ...finalizeKind(categoryMap, 1),
    ...finalizeKind(readingListMap, minReadableCount),
    ...finalizedAuthors,
  ];
}

async function syncCatalogTaxonomies(supabase, taxonomyRows, options = {}) {
  const isDryRun = Boolean(options.isDryRun);
  const pruneStale = options.pruneStale !== false;
  const logger = options.logger || null;
  if (isDryRun || !supabase || !Array.isArray(taxonomyRows) || taxonomyRows.length === 0) {
    return { upsertedCount: 0, prunedCount: 0 };
  }

  let upsertedCount = 0;
  for (let i = 0; i < taxonomyRows.length; i += 200) {
    const chunk = taxonomyRows.slice(i, i + 200);
    const { error } = await supabase
      .from('catalog_taxonomies')
      .upsert(chunk, { onConflict: 'kind,slug', ignoreDuplicates: false });
    if (error) {
      throw new Error(`Failed upserting catalog_taxonomies batch: ${error.message}`);
    }
    upsertedCount += chunk.length;
  }

  let prunedCount = 0;
  if (pruneStale) {
    const PAGE_SIZE = 1000;
    const MAX_TAXONOMY_ROWS = 10_000;
    const existingRows = [];
    for (let offset = 0; offset < MAX_TAXONOMY_ROWS; offset += PAGE_SIZE) {
      const baseQuery = supabase
        .from('catalog_taxonomies')
        .select('kind, slug');
      const orderedQuery =
        typeof baseQuery.order === 'function'
          ? baseQuery.order('kind', { ascending: true }).order('slug', { ascending: true })
          : baseQuery;
      const isPaginated = typeof orderedQuery.range === 'function';
      const { data: pageRows, error: fetchError } = isPaginated
        ? await orderedQuery.range(offset, offset + PAGE_SIZE - 1)
        : await orderedQuery;
      if (fetchError) {
        throw new Error(`Failed listing existing catalog_taxonomies rows: ${fetchError.message}`);
      }
      const page = Array.isArray(pageRows) ? pageRows : [];
      existingRows.push(...page);
      if (!isPaginated || page.length < PAGE_SIZE) break;
    }
    const activeKeys = new Set(taxonomyRows.map((row) => `${row.kind}:${row.slug}`));
    const staleByKind = new Map();
    for (const existing of existingRows || []) {
      if (!existing || !existing.kind || !existing.slug) continue;
      if (!activeKeys.has(`${existing.kind}:${existing.slug}`)) {
        const list = staleByKind.get(existing.kind) || [];
        list.push(existing.slug);
        staleByKind.set(existing.kind, list);
      }
    }
    for (const [kind, slugs] of staleByKind.entries()) {
      for (let i = 0; i < slugs.length; i += 200) {
        const batch = slugs.slice(i, i + 200);
        const { error: deleteError } = await supabase
          .from('catalog_taxonomies')
          .delete()
          .eq('kind', kind)
          .in('slug', batch);
        if (deleteError) {
          throw new Error(`Failed pruning stale ${kind} taxonomies: ${deleteError.message}`);
        }
        prunedCount += batch.length;
      }
    }
  }

  if (logger) {
    logger.log(
      `  ✔ Taxonomies synced: ${upsertedCount.toLocaleString()} active row(s)${prunedCount > 0 ? `, ${prunedCount.toLocaleString()} stale row(s) pruned` : ''}.`
    );
  }
  return { upsertedCount, prunedCount };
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
  FEED_SOURCE_OPTIONS,
  MAX_OFFICIAL_FEED_BYTES,
  DEFAULT_HTTPS_FEED_IDLE_TIMEOUT_MS,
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

