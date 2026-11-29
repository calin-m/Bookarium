#!/usr/bin/env node
/**
 * Bookarium — Autonomous Full-Catalog Gutenberg Ingestion & Sync Engine
 * 
 * Streams and decompresses Project Gutenberg's official catalog dump (pg_catalog.csv.gz),
 * parses authors, translators, lifespans, subjects, and format links, and batch-upserts
 * public domain metadata into Supabase PostgreSQL (public.books) with zero text bloat.
 *
 * @module scripts/sync-gutenberg-catalog
 * @scope Weekly streaming ingestion pipeline reconciling Project Gutenberg metadata (`pg_catalog.csv.gz` + `rdf-files.tar.bz2`) into `public.books`.
 * @invariant Prioritize `aleph.pglaf.org` -> `gutenberg.pglaf.org` official HTTPS feed mirrors with `FEED_STREAM_TIMEOUT_MS` (`90s`) idle tolerance, polite single-stream HTTP `Range`/`If-Range` spool resume, sustained `< 64 KB/s` throttle failover past `FEED_THROTTLE_WARMUP_MS`, and multi-host `rsync` (`aleph.gutenberg.org` ↔ `rsync.ibiblio.org` via `scripts/lib/gutenberg-rsync.js`) fallback (never `www.gutenberg.org`; pinned or ordered via `--feed-source`), reject HTML outage responses, fail closed on truncated `Content-Length` streams or non-zero `tar`/`rsync` exit codes while computing feed wire `SHA-256` digests, extract both `<pgterms:downloads>` and `<dcterms:rights>` (`copyright: true` for copyrighted PG entries), preserve cached and live DB `copyright` flags when RDF feeds are unavailable (including under `--update-existing`), and defer unverified brand-new books during unexpected RDF outages (`reconcileBatchWithoutRdfRights`).
 * @invariant Diff in RAM against `gutenberg-catalog-cache.json.gz` (emitting companion `.sha256` sidecars verified via `crypto.timingSafeEqual` on restore, preserving existing `quotes` column on `ignoreDuplicates: false` upserts, and stripping deprecated `formats`, `media_type`, and `content` fields before `.upsert()`) and emit `--diff-output=quote-diff.json` for zero-scan downstream quote sync.
 * @invariant Gate withdrawn-book deletion (`reconcileWithdrawnCatalogBooks`) behind `MIN_ACTIVE_CATALOG_FOR_PRUNE`, `MAX_WITHDRAWN_PRUNE_PER_RUN`, and `PROTECTED_HERO_BOOK_IDS`.
 * @rationale Replaces TLS-invalid `https://aleph.gutenberg.org` failover with canonical `aleph.pglaf.org` plus official single-stream `Range` resume and port-873 `rsync` fallback so PGLAF HTTPS congestion (`~12 KB/s`) never stalls weekly runs or commits partial CSV writes, prevents copyrighted Project Gutenberg titles from bypassing US public-domain filters, detects truncated/corrupted archives fail-closed, keeps heavy archive sync strictly on official mirrors/rsync rather than `www.gutenberg.org`, and eliminates retired column writes from PostgREST upserts and cache snapshots.
 * @adr ADR-040, ADR-073, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087
 *
 * Usage:
 *   node scripts/sync-gutenberg-catalog.js --dry-run
 *   node scripts/sync-gutenberg-catalog.js --limit=100
 *   node scripts/sync-gutenberg-catalog.js --languages=en,fr,de
 *   node scripts/sync-gutenberg-catalog.js
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const zlib = require('zlib');
const { spawn, spawnSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');
const { createCliProgressReporter } = require('./lib/cli-progress');
const {
  resolveRsyncHostOrder,
  resolveTransferEngine,
  runRsyncFileDownload,
} = require('./lib/gutenberg-rsync');

// 1. Environment Loading (Native, zero-dependency)
function loadEnv() {
  const rootDir = path.resolve(__dirname, '..');
  const envFiles = ['.env.local', '.env'];
  const env = { ...process.env };

  for (const file of envFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf8');
      content.split('\n').forEach((line) => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const m = trimmed.match(/^([A-Z0-9_]+)=(.*)$/);
          if (m && !env[m[1]]) {
            let val = m[2].trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            env[m[1]] = val;
          }
        }
      });
    }
  }
  return env;
}

function resolveSiteOriginFallback(env = process.env) {
  const candidates = [
    env.NEXT_PUBLIC_SITE_URL,
    env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const raw of candidates) {
    const trimmed = (raw || '').trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    const withProtocol = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    try {
      const parsed = new URL(withProtocol);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {}
  }
  return 'https://bookarium.vercel.app';
}

function resolveRepositoryOrSiteUrl(env = process.env) {
  if (env.NEXT_PUBLIC_GITHUB_REPO) {
    return env.NEXT_PUBLIC_GITHUB_REPO.trim();
  }
  if (env.BOOKARIUM_REPO_URL) {
    return env.BOOKARIUM_REPO_URL.trim();
  }
  if (env.GITHUB_REPOSITORY) {
    return `https://github.com/${env.GITHUB_REPOSITORY.trim().replace(/^\/+|\/+$/g, '')}`;
  }
  if (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) {
    return `https://github.com/${env.VERCEL_GIT_REPO_OWNER.trim()}/${env.VERCEL_GIT_REPO_SLUG.trim()}`;
  }
  try {
    const raw = require('child_process').execSync('git config --get remote.origin.url', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (raw) {
      return raw.replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
    }
  } catch {}
  return resolveSiteOriginFallback(env);
}

function resolveCatalogUserAgent(env = process.env) {
  const originUrl = resolveRepositoryOrSiteUrl(env);
  const email = (env.GUTENBERG_CONTACT_EMAIL || '').trim();
  const contactPart = email ? `+${originUrl}; ${email}` : `+${originUrl}`;
  return `Bookarium-Catalog-Sync/1.0 (${contactPart})`;
}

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

// 3. Compute Lifespan Bounds for fast Copyright Filtering
function computeLifespanBounds(authors = [], translators = []) {
  const people = [...authors, ...translators];
  if (people.length === 0) return { maxDeath: null, minBirth: null };

  let hasUnverifiedContributor = false;
  let maxDeath = null;
  let minBirth = null;

  for (const person of people) {
    if (!person) continue;
    const death = typeof person.death_year === 'number' ? person.death_year : null;
    const birth = typeof person.birth_year === 'number' ? person.birth_year : null;

    if (death === null && birth === null) {
      hasUnverifiedContributor = true;
    }

    if (death !== null) {
      maxDeath = maxDeath === null ? death : Math.max(maxDeath, death);
    } else if (birth !== null) {
      // Conservative human longevity heuristic (birth + 100)
      const estimatedDeath = birth + 100;
      maxDeath = maxDeath === null ? estimatedDeath : Math.max(maxDeath, estimatedDeath);
    }

    if (birth !== null) {
      minBirth = minBirth === null ? birth : Math.min(minBirth, birth);
    }
  }

  // Under Berne Convention Art. 7bis, joint authorship copyright is measured from the
  // death of the last surviving author. If any contributor's lifespan is completely unlisted,
  // the volume cannot be verified as public domain in Life+70/80/100, so maxDeath is indeterminate (null).
  if (hasUnverifiedContributor) {
    maxDeath = null;
  }

  return { maxDeath, minBirth };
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
  if (rdfSignalsOrCountsMap instanceof Map) {
    downloadCountsMap = rdfSignalsOrCountsMap;
  } else if (rdfSignalsOrCountsMap && typeof rdfSignalsOrCountsMap === 'object') {
    if (rdfSignalsOrCountsMap.downloadCounts instanceof Map) {
      downloadCountsMap = rdfSignalsOrCountsMap.downloadCounts;
    }
    if (rdfSignalsOrCountsMap.copyrightedIds instanceof Set) {
      copyrightedIdsSet = rdfSignalsOrCountsMap.copyrightedIds;
    }
  }

  const isCopyrighted =
    copyrightedIdsSet instanceof Set
      ? copyrightedIdsSet.has(id)
      : Boolean(cachedBook && cachedBook.copyright === true);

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
  };

  if (downloadCountsMap instanceof Map && downloadCountsMap.size > 0) {
    const rawCount = downloadCountsMap.get(id);
    record.download_count = typeof rawCount === 'number' && rawCount >= 0 ? rawCount : 0;
  }

  return record;
}

// 5b. Streaming RDF Archive Consumer for Full-Catalog Download Counts & Rights (rdf-files.tar.bz2)
const FEED_STREAM_TIMEOUT_MS = 90_000;
const MAX_HTTPS_ATTEMPTS_PER_MIRROR = 2;
const FEED_RETRY_DELAY_MS = 5_000;
const FEED_THROTTLE_WARMUP_MS = 45_000;
const MIN_FEED_BYTES_PER_SEC = 64 * 1024;
const MIN_BYTES_FOR_THROTTLE_ABORT = 10 * 1024 * 1024;

const GUTENBERG_RDF_FEED_MIRRORS = [
  'https://aleph.pglaf.org/cache/epub/feeds/rdf-files.tar.bz2',
  'https://gutenberg.pglaf.org/cache/epub/feeds/rdf-files.tar.bz2',
];

const GUTENBERG_CSV_FEED_MIRRORS = [
  'https://aleph.pglaf.org/cache/epub/feeds/pg_catalog.csv.gz',
  'https://gutenberg.pglaf.org/cache/epub/feeds/pg_catalog.csv.gz',
];

const FEED_SOURCE_OPTIONS = new Set([
  'auto',
  'aleph.pglaf.org',
  'gutenberg.pglaf.org',
  'rsync',
]);

function resolveFeedMirrors(defaultMirrors = GUTENBERG_CSV_FEED_MIRRORS, feedSource = 'auto') {
  const normalized = String(feedSource || 'auto').trim().toLowerCase() || 'auto';
  if (!FEED_SOURCE_OPTIONS.has(normalized)) {
    throw new Error(
      `Unsupported --feed-source "${feedSource}". Expected auto, aleph.pglaf.org, gutenberg.pglaf.org, or rsync.`
    );
  }
  if (normalized === 'rsync') {
    return [];
  }
  if (normalized === 'auto') {
    return [...defaultMirrors];
  }
  const matched = defaultMirrors.filter((mirrorUrl) => {
    try {
      return new URL(mirrorUrl).hostname.toLowerCase() === normalized;
    } catch {
      return false;
    }
  });
  if (matched.length === 0) {
    throw new Error(`No feed mirror URL configured for host "${normalized}".`);
  }
  return matched;
}

function resolveFeedPlan(defaultMirrors = GUTENBERG_CSV_FEED_MIRRORS, feedSource = 'auto') {
  const normalized = String(feedSource || 'auto').trim().toLowerCase() || 'auto';
  const httpsMirrors = resolveFeedMirrors(defaultMirrors, normalized);
  return {
    feedSource: normalized,
    httpsMirrors,
    enableRsyncFallback: normalized === 'auto' || normalized === 'rsync',
  };
}

const ALLOWED_RDF_FEED_HOSTS = new Set([
  'aleph.pglaf.org',
  'gutenberg.pglaf.org',
]);

function isHtmlContentType(contentType) {
  const normalized = String(contentType || '').trim().toLowerCase();
  return normalized.includes('text/html') || normalized.includes('application/xhtml+xml');
}

function isAllowedRdfFeedUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      ALLOWED_RDF_FEED_HOSTS.has(parsed.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function isAllowedCsvFeedUrl(rawUrl) {
  return isAllowedRdfFeedUrl(rawUrl);
}

function isRdfCopyrightedNotice(rawRightsText) {
  if (!rawRightsText || typeof rawRightsText !== 'string') return false;
  const normalized = rawRightsText.replace(/\s+/g, ' ').trim();
  if (!normalized) return false;
  if (/\b(?:public domain|not copyrighted)\b/i.test(normalized)) {
    return false;
  }
  return /\bcopyrighted\b/i.test(normalized);
}

function parseRdfCatalogSignalsStream(readableStream, onProgress = null) {
  return new Promise((resolve, reject) => {
    const countsMap = new Map();
    const copyrightedIds = new Set();
    let currentBookId = null;
    let activeRightsCapture = null;
    let remainder = '';

    const ebookTagRegex = /<pgterms:ebook\s+rdf:about="ebooks\/(\d+)"/i;
    const downloadsTagRegex = /<pgterms:downloads[^>]*>(\d+)<\/pgterms:downloads>/i;
    const inlineRightsRegex = /<dcterms:rights[^>]*>([\s\S]*?)<\/dcterms:rights>/i;
    const openRightsRegex = /<dcterms:rights[^>]*>([\s\S]*)$/i;
    const closeRightsRegex = /<\/dcterms:rights>/i;

    const processLine = (line) => {
      const ebookMatch = line.match(ebookTagRegex);
      if (ebookMatch) {
        const parsedId = parseInt(ebookMatch[1], 10);
        currentBookId = Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
        activeRightsCapture = null;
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
        currentBookId = null;
        activeRightsCapture = null;
      }
    };

    readableStream.on('data', (chunk) => {
      const text = remainder + chunk.toString('utf8');
      const lines = text.split('\n');
      remainder = lines.pop() || '';
      for (let i = 0; i < lines.length; i++) {
        processLine(lines[i]);
      }
    });

    readableStream.on('end', () => {
      if (remainder) {
        processLine(remainder);
        remainder = '';
      }
      resolve({ downloadCounts: countsMap, copyrightedIds });
    });

    readableStream.on('error', reject);
  });
}

async function parseRdfDownloadCountsStream(readableStream, onProgress = null) {
  const { downloadCounts } = await parseRdfCatalogSignalsStream(readableStream, onProgress);
  return downloadCounts;
}

function sleepMs(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function parseContentRangeHeader(rawHeader) {
  const match = String(rawHeader || '')
    .trim()
    .match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!match) return null;
  const start = parseInt(match[1], 10);
  const end = parseInt(match[2], 10);
  const total = match[3] === '*' ? 0 : parseInt(match[3], 10);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
    return null;
  }
  return { start, end, total: Number.isFinite(total) ? total : 0 };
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
      parseRdfCatalogSignalsStream(tarProc.stdout, (count) => {
        if (typeof options.onProgress === 'function') {
          options.onProgress(count, totalBytes, totalBytes);
        }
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

async function parseCsvArchiveFile(csvFilePath, onRecord, options = {}) {
  if (!fs.existsSync(csvFilePath) || fs.statSync(csvFilePath).size === 0) {
    throw new Error('CSV catalog archive file is empty or missing');
  }
  if (isFileLeadingBytesHtml(csvFilePath)) {
    throw new Error('CSV catalog archive file contains HTML outage markup instead of gzip data');
  }
  const downloadedBytes = fs.statSync(csvFilePath).size;
  const fileStream = fs.createReadStream(csvFilePath);
  const gunzip = zlib.createGunzip();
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

function fetchHttpsOnceToFile({
  feedUrl,
  destPartPath,
  startOffset = 0,
  ifRangeToken = null,
  validateUrlFn = isAllowedRdfFeedUrl,
  acceptHeader = 'application/octet-stream, */*',
  timeoutMs = FEED_STREAM_TIMEOUT_MS,
  allowThrottleAbort = false,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  httpsGet = https.get,
  onProgress = null,
  redirectHop = 0,
}) {
  return new Promise((resolve, reject) => {
    if (!isAllowedRdfFeedUrl(feedUrl) || (typeof validateUrlFn === 'function' && !validateUrlFn(feedUrl))) {
      reject(new Error(`Disallowed catalog feed mirror URL: ${feedUrl}`));
      return;
    }
    if (redirectHop > 3) {
      reject(new Error(`Exceeded maximum redirect hops for catalog feed: ${feedUrl}`));
      return;
    }

    const activeStartOffset = startOffset > 0 && ifRangeToken ? startOffset : 0;
    const headers = {
      'User-Agent': resolveCatalogUserAgent(),
      Accept: acceptHeader,
    };
    if (activeStartOffset > 0 && ifRangeToken) {
      headers.Range = `bytes=${activeStartOffset}-`;
      headers['If-Range'] = ifRangeToken;
    }

    let settled = false;
    let activeRes = null;
    let activeWriteStream = null;
    const safeReject = (err) => {
      if (settled) return;
      settled = true;
      if (activeRes) {
        try {
          activeRes.destroy();
        } catch {
          // Ignore response stream destroy error
        }
      }
      if (activeWriteStream && !activeWriteStream.destroyed && !activeWriteStream.writableEnded) {
        let finalized = false;
        const finalizeReject = () => {
          if (finalized) return;
          finalized = true;
          reject(err);
        };
        activeWriteStream.once('close', finalizeReject);
        activeWriteStream.once('error', finalizeReject);
        try {
          activeWriteStream.end();
        } catch {
          finalizeReject();
        }
        return;
      }
      reject(err);
    };

    const req = httpsGet(
      feedUrl,
      {
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        activeRes = res;
        if (
          res.statusCode &&
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers?.location
        ) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, feedUrl).toString();
            const currentHost = new URL(feedUrl).hostname.toLowerCase();
            const nextHost = new URL(nextUrl).hostname.toLowerCase();
            const sameHost = currentHost === nextHost;
            settled = true;
            fetchHttpsOnceToFile({
              feedUrl: nextUrl,
              destPartPath,
              startOffset: sameHost ? activeStartOffset : 0,
              ifRangeToken: sameHost ? ifRangeToken : null,
              validateUrlFn,
              acceptHeader,
              timeoutMs,
              allowThrottleAbort,
              throttleWarmupMs,
              minBytesPerSec,
              httpsGet,
              onProgress,
              redirectHop: redirectHop + 1,
            })
              .then(resolve)
              .catch(reject);
          } catch (err) {
            safeReject(err);
          }
          return;
        }

        if (res.statusCode === 416) {
          res.resume();
          const rangeErr = new Error(`Mirror rejected partial byte range (HTTP 416) for ${feedUrl}`);
          rangeErr.isRangeResetNeeded = true;
          safeReject(rangeErr);
          return;
        }

        if (!res.statusCode || (res.statusCode !== 200 && res.statusCode !== 206)) {
          res.resume();
          safeReject(new Error(`Feed mirror returned HTTP ${res.statusCode}: ${res.statusMessage}`));
          return;
        }

        const contentType = res.headers?.['content-type'];
        if (isHtmlContentType(contentType)) {
          res.resume();
          safeReject(new Error(`Feed mirror returned HTML outage response (${contentType})`));
          return;
        }

        const rawContentLen = parseInt(res.headers?.['content-length'] || '0', 10) || 0;
        let baseOffset = 0;
        let expectedTotalBytes = rawContentLen;
        let writeFlags = 'w';

        if (res.statusCode === 206) {
          const rangeMeta = parseContentRangeHeader(res.headers?.['content-range']);
          if (!rangeMeta || rangeMeta.start !== activeStartOffset) {
            res.resume();
            const badRangeErr = new Error(
              `Unexpected HTTP 206 Content-Range "${res.headers?.['content-range'] || 'missing'}" (expected offset ${activeStartOffset})`
            );
            badRangeErr.isRangeResetNeeded = true;
            safeReject(badRangeErr);
            return;
          }
          baseOffset = activeStartOffset;
          expectedTotalBytes = rangeMeta.total || (rawContentLen > 0 ? baseOffset + rawContentLen : 0);
          writeFlags = 'a';
        }

        const etag = typeof res.headers?.etag === 'string' ? res.headers.etag.trim() : null;
        const lastModified =
          typeof res.headers?.['last-modified'] === 'string'
            ? res.headers['last-modified'].trim()
            : null;
        const acceptRanges = String(res.headers?.['accept-ranges'] || '')
          .trim()
          .toLowerCase()
          .includes('bytes');

        const writeStream = fs.createWriteStream(destPartPath, { flags: writeFlags });
        activeWriteStream = writeStream;
        const attemptStartMs = Date.now();
        let attemptBytes = 0;
        let resEnded = false;

        const finishPromise = new Promise((resolveWrite, rejectWrite) => {
          writeStream.once('finish', resolveWrite);
          writeStream.once('error', rejectWrite);
        });

        writeStream.on('error', (err) => safeReject(err));

        res.on('data', (chunk) => {
          if (settled) return;
          attemptBytes += chunk.length;
          const totalDownloaded = baseOffset + attemptBytes;
          const elapsedMs = Date.now() - attemptStartMs;
          const elapsedSec = Math.max(0.1, elapsedMs / 1000);
          const speedBps = attemptBytes / elapsedSec;

          if (typeof onProgress === 'function') {
            onProgress({
              downloadedBytes: totalDownloaded,
              totalBytes: expectedTotalBytes,
              speedMBps: speedBps / (1024 * 1024),
              elapsedSec,
              mirrorHost: new URL(feedUrl).hostname,
              resumed: writeFlags === 'a',
            });
          }

          if (
            allowThrottleAbort &&
            elapsedMs >= throttleWarmupMs &&
            (expectedTotalBytes === 0 || expectedTotalBytes >= MIN_BYTES_FOR_THROTTLE_ABORT) &&
            speedBps < minBytesPerSec
          ) {
            const kbps = (speedBps / 1024).toFixed(1);
            const throttleErr = new Error(
              `HTTPS feed mirror ${new URL(feedUrl).hostname} throttled at ${kbps} KB/s (< ${(minBytesPerSec / 1024).toFixed(0)} KB/s floor); promoting fallback transport`
            );
            throttleErr.isThrottled = true;
            if (typeof req.destroy === 'function') {
              req.destroy(throttleErr);
            }
            safeReject(throttleErr);
            return;
          }

          if (!writeStream.write(chunk)) {
            res.pause();
            writeStream.once('drain', () => {
              if (!settled) res.resume();
            });
          }
        });

        res.once('end', async () => {
          if (settled) return;
          resEnded = true;
          writeStream.end();
          try {
            await finishPromise;
            const totalDownloaded = baseOffset + attemptBytes;
            if (expectedTotalBytes > 0 && totalDownloaded !== expectedTotalBytes) {
              safeReject(
                new Error(
                  `Truncated catalog feed stream: received ${totalDownloaded} of ${expectedTotalBytes} Content-Length bytes`
                )
              );
              return;
            }
            if (totalDownloaded <= 0) {
              safeReject(new Error(`Empty response body from catalog feed mirror: ${feedUrl}`));
              return;
            }
            settled = true;
            resolve({
              downloadedBytes: totalDownloaded,
              expectedTotalBytes,
              etag: etag || ifRangeToken,
              lastModified,
              acceptRanges,
              resumed: writeFlags === 'a',
              finalHost: new URL(feedUrl).hostname,
            });
          } catch (err) {
            safeReject(err);
          }
        });

        res.once('error', (err) => {
          if (!resEnded) {
            safeReject(err);
          }
        });
      }
    );

    if (typeof req.on === 'function') {
      req.on('timeout', () => {
        const timeoutErr = new Error(`Timeout connecting to catalog feed mirror: ${feedUrl}`);
        if (typeof req.destroy === 'function') {
          req.destroy(timeoutErr);
        }
        safeReject(timeoutErr);
      });
      req.on('error', (err) => safeReject(err));
    }
  });
}

async function fetchVerifiedHttpsFeedToFile({
  mirrorUrl,
  destPath,
  validateUrlFn = isAllowedRdfFeedUrl,
  acceptHeader = 'application/octet-stream, */*',
  timeoutMs = FEED_STREAM_TIMEOUT_MS,
  maxAttempts = MAX_HTTPS_ATTEMPTS_PER_MIRROR,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  allowThrottleAbort = false,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  sleepFn = sleepMs,
  httpsGet = https.get,
  onProgress = null,
  logger = null,
}) {
  const partPath = `${destPath}.https.part`;
  const host = new URL(mirrorUrl).hostname;
  let resumeState = {
    startOffset: 0,
    ifRangeToken: null,
  };
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let probeHeaders = null;
    try {
      const result = await fetchHttpsOnceToFile({
        feedUrl: mirrorUrl,
        destPartPath: partPath,
        startOffset: resumeState.startOffset,
        ifRangeToken: resumeState.ifRangeToken,
        validateUrlFn,
        acceptHeader,
        timeoutMs,
        allowThrottleAbort,
        throttleWarmupMs,
        minBytesPerSec,
        httpsGet: (...args) => {
          const origCb = args[2];
          if (typeof origCb === 'function') {
            args[2] = (res) => {
              probeHeaders = res?.headers || null;
              return origCb(res);
            };
          }
          return httpsGet(...args);
        },
        onProgress,
      });

      if (isFileLeadingBytesHtml(partPath)) {
        throw new Error(`Feed mirror ${host} returned HTML outage markup`);
      }

      if (fs.existsSync(destPath)) {
        fs.rmSync(destPath, { force: true });
      }
      fs.renameSync(partPath, destPath);
      const archiveSha256 = await computeFileSha256Hex(destPath);
      return {
        archivePath: destPath,
        archiveSha256,
        downloadedBytes: result.downloadedBytes,
        transport: 'https',
        host: result.finalHost || host,
        resumed: Boolean(result.resumed),
      };
    } catch (err) {
      lastError = err;
      if (err?.isThrottled) {
        fs.rmSync(partPath, { force: true });
        throw err;
      }

      const partBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      const canAcceptRanges =
        probeHeaders &&
        String(probeHeaders['accept-ranges'] || '')
          .toLowerCase()
          .includes('bytes');
      const token =
        probeHeaders && typeof probeHeaders.etag === 'string' && probeHeaders.etag.trim()
          ? probeHeaders.etag.trim()
          : probeHeaders && typeof probeHeaders['last-modified'] === 'string'
            ? probeHeaders['last-modified'].trim()
            : resumeState.ifRangeToken;

      if (!err?.isRangeResetNeeded && partBytes > 0 && (canAcceptRanges || resumeState.startOffset > 0) && token) {
        resumeState = { startOffset: partBytes, ifRangeToken: token };
      } else {
        fs.rmSync(partPath, { force: true });
        resumeState = { startOffset: 0, ifRangeToken: null };
      }

      if (attempt < maxAttempts - 1) {
        if (logger && typeof logger.warn === 'function') {
          const resumeNote =
            resumeState.startOffset > 0
              ? ` (will resume via Range at ${(resumeState.startOffset / (1024 * 1024)).toFixed(1)} MB)`
              : '';
          logger.warn(
            `  ⚠ Warning: ${host} attempt ${attempt + 1}/${maxAttempts} failed (${err.message || err})${resumeNote}; retrying politely...`
          );
        }
        await sleepFn(retryDelayMs * (attempt + 1));
      }
    }
  }

  fs.rmSync(partPath, { force: true });
  throw lastError || new Error(`Failed to fetch HTTPS feed from ${mirrorUrl}`);
}

async function fetchFeedViaRsyncFallback({
  fileName,
  destDir,
  hostOrder = resolveRsyncHostOrder('auto'),
  transferEngine = null,
  spawnFn = spawn,
  spawnSyncFn = spawnSync,
  sleepFn = sleepMs,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  contimeoutSeconds,
  timeoutSeconds,
  logger = null,
}) {
  const destPath = path.join(destDir, fileName);
  const httpPartPath = `${destPath}.https.part`;
  if (fs.existsSync(httpPartPath)) {
    fs.rmSync(httpPartPath, { force: true });
  }

  const engine = transferEngine || resolveTransferEngine('auto', process.platform, spawnSyncFn);
  const hosts = Array.isArray(hostOrder) && hostOrder.length > 0 ? hostOrder : resolveRsyncHostOrder('auto');
  let lastError = null;

  for (let idx = 0; idx < hosts.length; idx++) {
    const host = hosts[idx];
    if (idx > 0 && fs.existsSync(destPath)) {
      fs.rmSync(destPath, { force: true });
    }
    try {
      if (logger && typeof logger.log === 'function') {
        logger.log(
          `\n🔄 Fetching ${fileName} via ${engine} [Host ${idx + 1}/${hosts.length}: ${host}] (${host}::gutenberg-epub/feeds/${fileName})...`
        );
      }
      await runRsyncFileDownload({
        fileName,
        destDir,
        host,
        useWsl: engine === 'wsl-rsync',
        contimeoutSeconds,
        timeoutSeconds,
        spawnFn,
      });

      const downloadedBytes = fs.existsSync(destPath) ? fs.statSync(destPath).size : 0;
      if (downloadedBytes <= 0) {
        throw new Error(`rsync completed with empty file for ${fileName}`);
      }
      if (isFileLeadingBytesHtml(destPath)) {
        throw new Error(`rsync returned HTML outage payload for ${fileName}`);
      }
      const archiveSha256 = await computeFileSha256Hex(destPath);
      return {
        archivePath: destPath,
        archiveSha256,
        downloadedBytes,
        transport: 'rsync',
        host,
      };
    } catch (err) {
      lastError = err;
      if (fs.existsSync(destPath)) {
        fs.rmSync(destPath, { force: true });
      }
      if (idx < hosts.length - 1) {
        if (logger && typeof logger.warn === 'function') {
          logger.warn(
            `  ⚠ Warning: rsync host [${idx + 1}/${hosts.length}: ${host}] failed (${err.message || err}); trying next rsync host...`
          );
        }
        await sleepFn(retryDelayMs * (idx + 1));
      }
    }
  }

  throw lastError || new Error(`All rsync hosts failed while fetching ${fileName}`);
}

async function acquireFeedArchiveToTempDir({
  fileName,
  httpsMirrors = [],
  enableRsyncFallback = true,
  validateUrlFn = isAllowedRdfFeedUrl,
  acceptHeader = 'application/octet-stream, */*',
  label = 'catalog feed',
  timeoutMs = FEED_STREAM_TIMEOUT_MS,
  maxAttemptsPerMirror = MAX_HTTPS_ATTEMPTS_PER_MIRROR,
  retryDelayMs = FEED_RETRY_DELAY_MS,
  throttleWarmupMs = FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = MIN_FEED_BYTES_PER_SEC,
  sleepFn = sleepMs,
  httpsGet = https.get,
  rsyncHostOrder = resolveRsyncHostOrder('auto'),
  transferEngine = null,
  spawnFn = spawn,
  spawnSyncFn = spawnSync,
  onProgress = null,
  logger = null,
}) {
  const validMirrors = Array.isArray(httpsMirrors) ? httpsMirrors.filter(validateUrlFn) : [];
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-feed-'));
  const destPath = path.join(tempDir, fileName);
  const cleanup = () => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup failure
    }
  };

  let lastError = null;

  try {
    for (let idx = 0; idx < validMirrors.length; idx++) {
      const mirrorUrl = validMirrors[idx];
      const host = new URL(mirrorUrl).hostname;
      if (logger && typeof logger.log === 'function') {
        logger.log(
          `\n🌐 Downloading ${label} [Mirror ${idx + 1}/${validMirrors.length}: ${host}] (${mirrorUrl})...`
        );
      }
      try {
        const meta = await fetchVerifiedHttpsFeedToFile({
          mirrorUrl,
          destPath,
          validateUrlFn,
          acceptHeader,
          timeoutMs,
          maxAttempts: maxAttemptsPerMirror,
          retryDelayMs,
          allowThrottleAbort: Boolean(enableRsyncFallback),
          throttleWarmupMs,
          minBytesPerSec,
          sleepFn,
          httpsGet,
          onProgress,
          logger,
        });
        return {
          ...meta,
          transportSource: `https://${meta.host}`,
          tempDir,
          cleanup,
        };
      } catch (err) {
        lastError = err;
        const hasMoreHttps = idx < validMirrors.length - 1;
        if (hasMoreHttps || enableRsyncFallback) {
          if (logger && typeof logger.warn === 'function') {
            logger.warn(
              `  ⚠ Warning: ${label} mirror [${idx + 1}/${validMirrors.length}: ${host}] failed (${err.message || err}); failing over...`
            );
          }
          await sleepFn(retryDelayMs);
        }
      }
    }

    if (enableRsyncFallback) {
      const meta = await fetchFeedViaRsyncFallback({
        fileName,
        destDir: tempDir,
        hostOrder: rsyncHostOrder,
        transferEngine,
        spawnFn,
        spawnSyncFn,
        sleepFn,
        retryDelayMs,
        logger,
      });
      return {
        ...meta,
        transportSource: `rsync://${meta.host}`,
        tempDir,
        cleanup,
      };
    }

    throw lastError || new Error(`Failed to acquire ${label}`);
  } catch (err) {
    cleanup();
    throw err;
  }
}

function streamRdfMirrorOnce(feedUrl, options = {}, redirectHop = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedRdfFeedUrl(feedUrl)) {
      return reject(new Error(`Disallowed RDF feed mirror URL: ${feedUrl}`));
    }
    if (redirectHop > 3) {
      return reject(new Error(`Exceeded maximum redirect hops for RDF feed: ${feedUrl}`));
    }

    const timeoutMs =
      typeof options.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : FEED_STREAM_TIMEOUT_MS;
    const httpsGet = typeof options.httpsGet === 'function' ? options.httpsGet : https.get;
    const req = httpsGet(
      feedUrl,
      {
        headers: {
          'User-Agent': resolveCatalogUserAgent(),
          Accept: 'application/x-bzip2, application/octet-stream, */*',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (
          res.statusCode &&
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers?.location
        ) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, feedUrl).toString();
            streamRdfMirrorOnce(nextUrl, options, redirectHop + 1)
              .then(resolve)
              .catch(reject);
          } catch (err) {
            reject(err);
          }
          return;
        }

        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(
            new Error(`RDF feed mirror returned HTTP ${res.statusCode}: ${res.statusMessage}`)
          );
        }

        const contentType = res.headers?.['content-type'];
        if (isHtmlContentType(contentType)) {
          res.resume();
          return reject(
            new Error(`RDF feed mirror returned HTML outage response (${contentType})`)
          );
        }

        const totalBytes = parseInt(res.headers?.['content-length'] || '0', 10) || 0;
        const wireHash = crypto.createHash('sha256');
        let downloadedBytes = 0;
        let parsedBookCount = 0;
        let lastReportMs = 0;
        let streamSha256 = null;
        let streamTruncationError = null;

        const emitProgress = (force = false) => {
          if (typeof options.onProgress !== 'function') return;
          const now = Date.now();
          if (force || now - lastReportMs >= 250) {
            lastReportMs = now;
            options.onProgress(parsedBookCount, downloadedBytes, totalBytes);
          }
        };

        res.on('data', (chunk) => {
          wireHash.update(chunk);
          downloadedBytes += chunk.length;
          emitProgress(false);
        });
        res.once('end', () => {
          streamSha256 = wireHash.digest('hex');
          if (totalBytes > 0 && downloadedBytes !== totalBytes) {
            streamTruncationError = new Error(
              `Truncated RDF archive stream: received ${downloadedBytes} of ${totalBytes} Content-Length bytes`
            );
          }
        });

        const tarProc = spawn('tar', ['-xOjf', '-'], {
          shell: false,
          stdio: ['pipe', 'pipe', 'pipe'],
        });

        let tarStderr = '';
        tarProc.stderr.on('data', (d) => {
          if (tarStderr.length < 1024) {
            tarStderr += d.toString('utf8');
          }
        });

        const tarExitPromise = new Promise((resolveClose, rejectClose) => {
          tarProc.once('close', (code) => resolveClose(code));
          tarProc.once('error', (err) => {
            res.destroy();
            rejectClose(err);
          });
        });

        res.pipe(tarProc.stdin);
        tarProc.stdin.on('error', () => {});

        Promise.all([
          parseRdfCatalogSignalsStream(tarProc.stdout, (count) => {
            parsedBookCount = count;
            emitProgress(false);
          }),
          tarExitPromise,
        ])
          .then(([signals, code]) => {
            parsedBookCount = signals.downloadCounts.size;
            emitProgress(true);
            if (streamTruncationError) {
              return reject(streamTruncationError);
            }
            if (code !== 0) {
              return reject(
                new Error(`tar exited with code ${code}: ${tarStderr.trim() || 'unknown error'}`)
              );
            }
            resolve({
              ...signals,
              archiveSha256: streamSha256,
              downloadedBytes,
            });
          })
          .catch((err) => {
            tarProc.kill();
            reject(err);
          });

        res.on('error', (err) => {
          tarProc.kill();
          reject(err);
        });
      }
    );

    if (typeof req.on === 'function') {
      req.on('timeout', () => {
        const timeoutErr = new Error(`Timeout connecting to RDF feed mirror: ${feedUrl}`);
        if (typeof req.destroy === 'function') {
          req.destroy(timeoutErr);
        } else {
          reject(timeoutErr);
        }
      });
      req.on('error', reject);
    }
  });
}

async function streamGutenbergRdfCatalogSignals(options = {}) {
  const logger = options.logger || console;
  const feedPlan =
    options.feedPlan ||
    resolveFeedPlan(
      Array.isArray(options.mirrors) && options.mirrors.length > 0
        ? options.mirrors
        : GUTENBERG_RDF_FEED_MIRRORS,
      options.feedSource || 'auto'
    );

  // Direct stream mode for injected unit tests (streamMirrorFn mocks)
  if (typeof options.streamMirrorFn === 'function' || options.directStream === true) {
    const validMirrors = feedPlan.httpsMirrors.filter(isAllowedRdfFeedUrl);
    const streamMirrorFn = options.streamMirrorFn || streamRdfMirrorOnce;

    for (let idx = 0; idx < validMirrors.length; idx++) {
      const mirrorUrl = validMirrors[idx];
      const host = new URL(mirrorUrl).hostname;
      const rdfProgress = createCliProgressReporter({
        enabled: true,
        logger,
        ...(options.progressOptions || {}),
      });
      try {
        const startMs = Date.now();
        logger.log(
          `\n📦 Streaming full-catalog RDF signals [Mirror ${idx + 1}/${validMirrors.length}: ${host}] (${mirrorUrl})...`
        );
        const result = await streamMirrorFn(mirrorUrl, {
          httpsGet: options.httpsGet,
          timeoutMs: options.timeoutMs,
          onProgress: (count, downloadedBytes = 0, totalBytes = 0) => {
            const elapsedSec = Math.max(0.1, (Date.now() - startMs) / 1000);
            const dlMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
            const speedMb = (downloadedBytes / (1024 * 1024) / elapsedSec).toFixed(1);
            const sizePart =
              totalBytes > 0
                ? `${dlMb}/${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${((downloadedBytes / totalBytes) * 100).toFixed(1)}%) @ ${speedMb} MB/s`
                : downloadedBytes > 0
                  ? `${dlMb} MB @ ${speedMb} MB/s`
                  : 'connecting...';
            rdfProgress.update(
              downloadedBytes || count,
              `RDF: ${sizePart} | ${(count || 0).toLocaleString()} books (${elapsedSec.toFixed(1)}s)`
            );
          },
        });
        rdfProgress.finish();
        if (result instanceof Map && result.size > 0) {
          const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
          logger.log(
            `  ✔ Extracted 30-day download_count for ${result.size.toLocaleString()} books from ${host} (${elapsed}s).`
          );
          return {
            downloadCounts: result,
            copyrightedIds: null,
            hasRightsData: false,
            transportSource: `https://${host}`,
          };
        }
        if (result && result.downloadCounts instanceof Map && result.downloadCounts.size > 0) {
          const copyrightedIds = result.copyrightedIds instanceof Set ? result.copyrightedIds : null;
          const elapsed = ((Date.now() - startMs) / 1000).toFixed(1);
          const rightsSummary =
            copyrightedIds !== null
              ? ` and ${copyrightedIds.size.toLocaleString()} copyrighted rights notice(s)`
              : '';
          const shaNote = result.archiveSha256
            ? ` | sha256:${result.archiveSha256.slice(0, 12)}`
            : '';
          logger.log(
            `  ✔ Extracted 30-day download_count for ${result.downloadCounts.size.toLocaleString()} books${rightsSummary} from ${host} (${elapsed}s${shaNote}).`
          );
          return {
            downloadCounts: result.downloadCounts,
            copyrightedIds,
            hasRightsData: copyrightedIds instanceof Set,
            archiveSha256: result.archiveSha256 || null,
            transportSource: `https://${host}`,
          };
        }
      } catch (err) {
        rdfProgress.finish();
        logger.warn(
          `  ⚠ Warning: RDF feed mirror [${idx + 1}/${validMirrors.length}: ${host}] failed (${err.message || err}); trying next mirror...`
        );
      }
    }

    logger.warn(
      '  ⚠ Warning: All RDF feed mirrors failed; preserving existing counts and cached copyright flags.'
    );
    return { downloadCounts: new Map(), copyrightedIds: null, hasRightsData: false };
  }

  // Spool + Range-resume + rsync-fallback mode
  const rdfProgress = createCliProgressReporter({
    enabled: true,
    logger,
    ...(options.progressOptions || {}),
  });
  let acquired = null;
  try {
    const startMs = Date.now();
    const acquireFn = options.acquireArchiveFn || acquireFeedArchiveToTempDir;
    acquired = await acquireFn({
      fileName: 'rdf-files.tar.bz2',
      httpsMirrors: feedPlan.httpsMirrors,
      enableRsyncFallback: feedPlan.enableRsyncFallback,
      validateUrlFn: isAllowedRdfFeedUrl,
      acceptHeader: 'application/x-bzip2, application/octet-stream, */*',
      label: 'full-catalog RDF archive',
      timeoutMs: options.timeoutMs || FEED_STREAM_TIMEOUT_MS,
      maxAttemptsPerMirror: options.maxAttemptsPerMirror || MAX_HTTPS_ATTEMPTS_PER_MIRROR,
      retryDelayMs: options.retryDelayMs ?? FEED_RETRY_DELAY_MS,
      throttleWarmupMs: options.throttleWarmupMs ?? FEED_THROTTLE_WARMUP_MS,
      minBytesPerSec: options.minBytesPerSec ?? MIN_FEED_BYTES_PER_SEC,
      sleepFn: options.sleepFn || sleepMs,
      httpsGet: options.httpsGet,
      rsyncHostOrder: options.rsyncHostOrder,
      transferEngine: options.transferEngine,
      spawnFn: options.spawnFn,
      spawnSyncFn: options.spawnSyncFn,
      logger,
      onProgress: ({ downloadedBytes, totalBytes, speedMBps, elapsedSec, mirrorHost }) => {
        const dlMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
        const sizePart =
          totalBytes > 0
            ? `${dlMb}/${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${((downloadedBytes / totalBytes) * 100).toFixed(1)}%) @ ${speedMBps.toFixed(1)} MB/s`
            : `${dlMb} MB @ ${speedMBps.toFixed(1)} MB/s`;
        rdfProgress.update(downloadedBytes, `RDF [${mirrorHost}]: ${sizePart} (${elapsedSec.toFixed(1)}s)`);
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
      hasRightsData: copyrightedIds instanceof Set,
      archiveSha256: acquired.archiveSha256 || null,
      transportSource: acquired.transportSource || null,
    };
  } catch (err) {
    rdfProgress.finish();
    logger.warn(
      `  ⚠ Warning: All RDF feed sources failed (${err.message || err}); preserving existing counts and cached copyright flags.`
    );
    return { downloadCounts: new Map(), copyrightedIds: null, hasRightsData: false };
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

// 6. Streaming RFC 4180 CSV Consumer with Multi-line Quoted Field Support, Mirror Failover & Download Progress
function streamCatalogMirrorOnce(onRecord, catalogUrl, options = {}, redirectHop = 0) {
  return new Promise((resolve, reject) => {
    if (!isAllowedCsvFeedUrl(catalogUrl)) {
      return reject(new Error(`Disallowed CSV feed mirror URL: ${catalogUrl}`));
    }
    if (redirectHop > 3) {
      return reject(new Error(`Exceeded maximum redirect hops for CSV feed: ${catalogUrl}`));
    }

    const startMs = Date.now();
    const timeoutMs =
      typeof options.timeoutMs === 'number' && options.timeoutMs > 0
        ? options.timeoutMs
        : FEED_STREAM_TIMEOUT_MS;
    const httpsGet = typeof options.httpsGet === 'function' ? options.httpsGet : https.get;
    const req = httpsGet(
      catalogUrl,
      {
        headers: {
          'User-Agent': resolveCatalogUserAgent(),
          Accept: 'application/gzip, */*',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (
          res.statusCode &&
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers?.location
        ) {
          res.resume();
          try {
            const nextUrl = new URL(res.headers.location, catalogUrl).toString();
            streamCatalogMirrorOnce(onRecord, nextUrl, options, redirectHop + 1)
              .then(resolve)
              .catch(reject);
          } catch (err) {
            reject(err);
          }
          return;
        }

        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(
            new Error(`Gutenberg feed returned HTTP ${res.statusCode}: ${res.statusMessage}`)
          );
        }

        const contentType = res.headers?.['content-type'];
        if (isHtmlContentType(contentType)) {
          res.resume();
          return reject(
            new Error(`CSV feed mirror returned HTML outage response (${contentType})`)
          );
        }

        const totalBytes = parseInt(res.headers?.['content-length'] || '0', 10) || 0;
        const wireHash = crypto.createHash('sha256');
        let downloadedBytes = 0;
        let streamSha256 = null;
        let streamTruncationError = null;

        res.on('data', (chunk) => {
          wireHash.update(chunk);
          downloadedBytes += chunk.length;
          if (typeof options.onDownloadProgress === 'function') {
            const elapsedSec = Math.max(0.1, (Date.now() - startMs) / 1000);
            options.onDownloadProgress({
              downloadedBytes,
              totalBytes,
              speedMBps: downloadedBytes / (1024 * 1024) / elapsedSec,
              elapsedSec,
              mirrorHost: new URL(catalogUrl).hostname,
            });
          }
        });
        res.once('end', () => {
          streamSha256 = wireHash.digest('hex');
          if (totalBytes > 0 && downloadedBytes !== totalBytes) {
            streamTruncationError = new Error(
              `Truncated CSV archive stream: received ${downloadedBytes} of ${totalBytes} Content-Length bytes`
            );
          }
        });

        const gunzip = zlib.createGunzip();
        res.pipe(gunzip);
        res.on('error', (err) => gunzip.destroy(err));

        parseCsvStreamRecords(gunzip, onRecord, {
          shouldStop: options.shouldStop,
          getTruncationError: () => streamTruncationError,
          onAbortCleanup: () => {
            gunzip.destroy();
            res.destroy();
          },
          buildMetadata: () => ({
            archiveSha256: streamSha256 || wireHash.digest('hex'),
            downloadedBytes,
          }),
        })
          .then(resolve)
          .catch(reject);
      }
    );

    if (typeof req.on === 'function') {
      req.on('timeout', () => {
        const timeoutErr = new Error(`Timeout connecting to CSV feed mirror: ${catalogUrl}`);
        if (typeof req.destroy === 'function') {
          req.destroy(timeoutErr);
        } else {
          reject(timeoutErr);
        }
      });
      req.on('error', reject);
    }
  });
}

async function streamGutenbergCatalog(
  onRecord,
  catalogUrlOrOptions = GUTENBERG_CSV_FEED_MIRRORS[0]
) {
  const options =
    typeof catalogUrlOrOptions === 'string'
      ? { mirrors: [catalogUrlOrOptions] }
      : catalogUrlOrOptions || {};
  const rawMirrors =
    Array.isArray(options.mirrors) && options.mirrors.length > 0
      ? options.mirrors
      : GUTENBERG_CSV_FEED_MIRRORS;
  const logger = options.logger || null;
  const feedPlan =
    options.feedPlan ||
    resolveFeedPlan(rawMirrors, options.feedSource || 'auto');

  // Direct stream mode for injected unit tests (streamMirrorFn mocks)
  if (typeof options.streamMirrorFn === 'function' || options.directStream === true) {
    const validMirrors = feedPlan.httpsMirrors.filter(isAllowedCsvFeedUrl);
    const streamMirrorFn = options.streamMirrorFn || streamCatalogMirrorOnce;

    let recordsEmitted = 0;
    let lastError = null;

    for (let idx = 0; idx < validMirrors.length; idx++) {
      const mirrorUrl = validMirrors[idx];
      const host = new URL(mirrorUrl).hostname;
      try {
        if (logger && typeof logger.log === 'function') {
          logger.log(
            `\n🌐 Streaming Project Gutenberg catalog [Mirror ${idx + 1}/${validMirrors.length}: ${host}] (${mirrorUrl})...`
          );
        }
        const streamMeta = await streamMirrorFn(
          (row) => {
            recordsEmitted++;
            return onRecord(row);
          },
          mirrorUrl,
          options
        );
        return streamMeta
          ? { ...streamMeta, transportSource: streamMeta.transportSource || `https://${host}` }
          : null;
      } catch (err) {
        lastError = err;
        if (recordsEmitted > 0 || idx === validMirrors.length - 1) {
          throw err;
        }
        if (logger && typeof logger.warn === 'function') {
          logger.warn(
            `  ⚠ Warning: CSV catalog mirror [${idx + 1}/${validMirrors.length}: ${host}] failed (${err.message || err}); trying next mirror...`
          );
        }
      }
    }

    if (lastError) {
      throw lastError;
    }
    return null;
  }

  // Spool + Range-resume + rsync-fallback mode (verifies full CSV archive before parsing)
  let acquired = null;
  try {
    const acquireFn = options.acquireArchiveFn || acquireFeedArchiveToTempDir;
    acquired = await acquireFn({
      fileName: 'pg_catalog.csv.gz',
      httpsMirrors: feedPlan.httpsMirrors,
      enableRsyncFallback: feedPlan.enableRsyncFallback,
      validateUrlFn: isAllowedCsvFeedUrl,
      acceptHeader: 'application/gzip, */*',
      label: 'CSV catalog feed',
      timeoutMs: options.timeoutMs || FEED_STREAM_TIMEOUT_MS,
      maxAttemptsPerMirror: options.maxAttemptsPerMirror || MAX_HTTPS_ATTEMPTS_PER_MIRROR,
      retryDelayMs: options.retryDelayMs ?? FEED_RETRY_DELAY_MS,
      throttleWarmupMs: options.throttleWarmupMs ?? FEED_THROTTLE_WARMUP_MS,
      minBytesPerSec: options.minBytesPerSec ?? MIN_FEED_BYTES_PER_SEC,
      sleepFn: options.sleepFn || sleepMs,
      httpsGet: options.httpsGet,
      rsyncHostOrder: options.rsyncHostOrder,
      transferEngine: options.transferEngine,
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
  'id, title, authors, translators, subjects, bookshelves, languages, copyright, max_author_death_year, min_author_birth_year, download_count';

const MIN_ACTIVE_CATALOG_FOR_PRUNE = 50000;
const MAX_WITHDRAWN_PRUNE_PER_RUN = 500;
const PROTECTED_HERO_BOOK_IDS = new Set([
  1342, 84, 2701, 64317, 11, 174, 1661, 345, 98, 35, 2600, 135, 2554, 1260,
  768, 5200, 43, 1184, 1232, 132, 2680, 1727, 514, 2147, 164, 205, 76,
]);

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

function hasCatalogMetadataChanged(existingRow, incomingBook) {
  if (!existingRow || !incomingBook) return true;
  if ((existingRow.title || '') !== (incomingBook.title || '')) return true;
  if (Boolean(existingRow.copyright) !== Boolean(incomingBook.copyright)) return true;
  if ((existingRow.max_author_death_year ?? null) !== (incomingBook.max_author_death_year ?? null)) return true;
  if ((existingRow.min_author_birth_year ?? null) !== (incomingBook.min_author_birth_year ?? null)) return true;
  if (
    typeof incomingBook.download_count === 'number' &&
    (existingRow.download_count ?? 0) !== incomingBook.download_count
  ) {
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
      if ('formats' in item || 'media_type' in item || 'content' in item) {
        const cleanItem = { ...item };
        delete cleanItem.formats;
        delete cleanItem.media_type;
        delete cleanItem.content;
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

  return { toUpsert, insertedCount, updatedCount, unchangedCount };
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
      const { error } = await supabase
        .from('books')
        .upsert(remainingBatch, {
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
      ? zlib.gunzipSync(rawBuf).toString('utf8')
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
    (!row.media_type || row.media_type === 'Text');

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
  const limitArg = args.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : null;
  const languagesArg = args.find((a) => a.startsWith('--languages='));
  const allowedLanguages = languagesArg ? new Set(languagesArg.split('=')[1].toLowerCase().split(',')) : null;
  const batchSizeArg = args.find((a) => a.startsWith('--batch-size='));
  const batchSize = batchSizeArg ? parseInt(batchSizeArg.split('=')[1], 10) : 200;
  const cacheFileArg = args.find((a) => a.startsWith('--cache-file='));
  const cacheFilePath = cacheFileArg ? cacheFileArg.slice('--cache-file='.length).trim() : null;
  const diffOutputArg = args.find((a) => a.startsWith('--diff-output='));
  const diffOutputPath = diffOutputArg ? diffOutputArg.slice('--diff-output='.length).trim() : null;
  const feedSourceArg = args.find((a) => a.startsWith('--feed-source='));
  const feedSource = feedSourceArg
    ? feedSourceArg.slice('--feed-source='.length).trim().toLowerCase() || 'auto'
    : 'auto';

  if (isHelp) {
    console.log(`
Bookarium Catalog Synchronization Engine
========================================
Downloads Project Gutenberg's official catalog dump and syncs metadata to Supabase.

Options:
  --dry-run             Stream and parse catalog without mutating Supabase
  --limit=N             Ingest only the first N valid books (e.g. --limit=100)
  --languages=en,fr     Filter by ISO languages (default: all languages)
  --batch-size=N        Number of books per Supabase upsert (default: 200)
  --cache-file=PATH     Load/save compressed catalog snapshot cache (.json.gz) for in-RAM diffing
  --diff-output=PATH    Write Two-Tier quote pool diff JSON (quote-diff.json) for sync-featured-quotes.js
  --feed-source=HOST    Feed source: auto (aleph.pglaf.org -> gutenberg.pglaf.org -> rsync), aleph.pglaf.org, gutenberg.pglaf.org, or rsync
  --update-existing     Force full overwrite of all existing records (default: smart exact-diff update preserving quotes)
  --no-prune            Skip withdrawn-book reconciliation at the end of a full sync
  --force-prune         Override the 500-book per-run safety cap during withdrawn-book pruning
  --no-rdf              Skip streaming rdf-files.tar.bz2 full-catalog download counts and rights notices
  --help, -h            Show this help guide
`);
    process.exit(0);
  }

  let rdfFeedPlan;
  let csvFeedPlan;
  try {
    rdfFeedPlan = resolveFeedPlan(GUTENBERG_RDF_FEED_MIRRORS, feedSource);
    csvFeedPlan = resolveFeedPlan(GUTENBERG_CSV_FEED_MIRRORS, feedSource);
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
  console.log(`• Feed Source: ${feedSource}`);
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
    ? loadCatalogSnapshotCache(cacheFilePath, { logger: console })
    : { loaded: false, booksById: new Map(), candidatePoolIds: new Set() };

  let rdfSignals = { downloadCounts: new Map(), copyrightedIds: null, hasRightsData: false };
  if (!noRdf && !limit) {
    rdfSignals = await streamGutenbergRdfCatalogSignals({
      feedPlan: rdfFeedPlan,
      logger: console,
    });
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
    if (!isDryRun && supabase && toSend.length > 0) {
      const { toUpsert, insertedCount, updatedCount, unchangedCount } = await filterChangedOrNewBooks(
        supabase,
        toSend,
        shouldUpdateExisting,
        {
          cachedBooksById:
            cachedSnapshot.loaded && !shouldUpdateExisting ? cachedSnapshot.booksById : null,
        }
      );
      if (toUpsert.length > 0) {
        wroteRows = toUpsert.length;
        await upsertBatch(supabase, toUpsert, 3, false);
      }
      totalInserted += insertedCount;
      totalUpdated += updatedCount;
      totalUnchanged += unchangedCount;
    }
    for (const b of toSend) {
      const cacheEntry = extractCacheableBookRecord(b);
      if (cacheEntry) {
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
        const book = normalizeCsvRow(row, rdfSignals, cachedRow);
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
        feedPlan: csvFeedPlan,
        logger: console,
        shouldStop: () => isAborted,
        onDownloadProgress: ({ downloadedBytes, totalBytes, speedMBps, elapsedSec }) => {
          if (hasPrintedCsvSummary) return;
          const dlMb = (downloadedBytes / (1024 * 1024)).toFixed(1);
          const sizePart =
            totalBytes > 0
              ? `${dlMb}/${(totalBytes / (1024 * 1024)).toFixed(1)} MB (${((downloadedBytes / totalBytes) * 100).toFixed(1)}%) @ ${speedMBps.toFixed(1)} MB/s`
              : `${dlMb} MB @ ${speedMBps.toFixed(1)} MB/s`;
          csvProgress.update(downloadedBytes, `CSV: ${sizePart} (${elapsedSec.toFixed(1)}s)`, {
            force: totalBytes > 0 && downloadedBytes >= totalBytes,
          });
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

    appendCatalogStepSummary({
      totalParsed,
      totalAccepted,
      totalInserted,
      totalUpdated,
      totalUnchanged,
      rdfSha256: rdfSignals && rdfSignals.archiveSha256 ? rdfSignals.archiveSha256 : null,
      csvSha256: csvArchiveMeta && csvArchiveMeta.archiveSha256 ? csvArchiveMeta.archiveSha256 : null,
      rdfTransport: rdfSignals && rdfSignals.transportSource ? rdfSignals.transportSource : null,
      csvTransport: csvArchiveMeta && csvArchiveMeta.transportSource ? csvArchiveMeta.transportSource : null,
      restoredCacheSha256: cachedSnapshot.sha256 || null,
      savedCacheSha256: savedSnapshotMeta && savedSnapshotMeta.sha256 ? savedSnapshotMeta.sha256 : null,
    });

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
    `| CSV Archive Wire SHA-256 | \`${summaryData.csvSha256 || 'n/a'}\` |`,
    `| RDF Archive Wire SHA-256 | \`${summaryData.rdfSha256 || 'skipped / n/a'}\` |`,
    `| Restored Cache SHA-256 | \`${summaryData.restoredCacheSha256 || 'cold start'}\` |`,
    `| Published Cache SHA-256 | \`${summaryData.savedCacheSha256 || 'unchanged / skipped'}\` |`,
  ];
  if (summaryData.csvTransport) {
    rows.push(`| CSV Feed Transport | \`${summaryData.csvTransport}\` |`);
  }
  if (summaryData.rdfTransport) {
    rows.push(`| RDF Feed Transport | \`${summaryData.rdfTransport}\` |`);
  }
  const block = `\n### 📚 Gutenberg Catalog Sync Integrity Summary\n\n${rows.join('\n')}\n`;
  fsImpl.appendFileSync(stepSummaryPath, block, 'utf8');
  return true;
}

// Export for unit tests
module.exports = {
  resolveSiteOriginFallback,
  resolveRepositoryOrSiteUrl,
  resolveCatalogUserAgent,
  CATALOG_DIFF_SELECT_COLUMNS,
  FEED_STREAM_TIMEOUT_MS,
  MAX_HTTPS_ATTEMPTS_PER_MIRROR,
  FEED_RETRY_DELAY_MS,
  FEED_THROTTLE_WARMUP_MS,
  MIN_FEED_BYTES_PER_SEC,
  GUTENBERG_RDF_FEED_MIRRORS,
  GUTENBERG_CSV_FEED_MIRRORS,
  FEED_SOURCE_OPTIONS,
  MIN_ACTIVE_CATALOG_FOR_PRUNE,
  MAX_WITHDRAWN_PRUNE_PER_RUN,
  PROTECTED_HERO_BOOK_IDS,
  parseYear,
  parseContributors,
  computeLifespanBounds,
  normalizeCsvRow,
  resolveFeedMirrors,
  resolveFeedPlan,
  parseContentRangeHeader,
  isFileLeadingBytesHtml,
  computeFileSha256Hex,
  isHtmlContentType,
  isAllowedRdfFeedUrl,
  isAllowedCsvFeedUrl,
  isRdfCopyrightedNotice,
  parseRdfCatalogSignalsStream,
  parseRdfDownloadCountsStream,
  parseRdfArchiveFile,
  parseCsvArchiveFile,
  fetchHttpsOnceToFile,
  fetchVerifiedHttpsFeedToFile,
  fetchFeedViaRsyncFallback,
  acquireFeedArchiveToTempDir,
  streamRdfMirrorOnce,
  streamGutenbergRdfCatalogSignals,
  streamGutenbergRdfDownloadCounts,
  streamCatalogMirrorOnce,
  streamGutenbergCatalog,
  areStringArraysEqual,
  areContributorArraysEqual,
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
  computeCatalogQuotePoolDiff,
  loadEnv,
};

if (require.main === module) {
  main();
}

