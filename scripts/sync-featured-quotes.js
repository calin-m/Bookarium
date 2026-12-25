#!/usr/bin/env node
/**
 * Bookarium — R2-Only Featured Quotes Extraction & Sync Pipeline
 *
 * Resolves Two-Tier quote candidates via `--diff-file=quote-diff.json` (or `idx_books_readable_download_count` + `books_pkey`
 * primary-key scans) and scans populated rows via `idx_books_with_quotes_popular`,
 * reading unabridged texts strictly from private Cloudflare R2 (`books/<id>.txt.gz`, `0s` delay, zero Project Gutenberg
 * mirror requests), extracts `10–16` multi-quote spreads per volume, and updates `public.books.quotes` JSONB.
 *
 * @module scripts/sync-featured-quotes
 * @scope Bounded Two-Tier quote extraction worker maintaining the `Top 500 Popular + Rolling 64 Most Recent` JSONB spread pool in `public.books.quotes`.
 * @invariant Enforce strict Cloudflare R2-only text retrieval (`books/<id>.txt.gz` via `fetchBookTextFromR2`, `0s` delay, zero Project Gutenberg mirror scraping fallback), failing fast when partial/malformed `R2_*` credentials exist or when `R2_*` is unconfigured (`assertValidR2ConfigIfPresent`), failing non-zero via `shouldFailFeaturedQuotesRun` when `failed > 0 && (updated === 0 || failed / (updated + failed) >= 0.5)`, and recording uncached R2 volumes as non-sentinel `r2-miss` skips without writing false `[]`/placeholder entries or counting failures, while enforcing `MAX_BOOK_TEXT_BYTES` (`15 MB`) text limit, `row.copyright !== true` exclusion across both automated Two-Tier pools and manual `--ids` runs, 1-item sentinel guard (`buildSentinelQuoteSpread`) when available R2 text yields 0 extractable spreads, and clean `$GITHUB_STEP_SUMMARY` Markdown telemetry (`formatRunReport`).
 * @invariant Query quoted pool membership strictly via Primary-Key chunked `.in('id', chunk).neq('quotes', '[]')` (`books_pkey`) or partial index `idx_books_with_quotes_popular`, and prune out-of-window surplus via Option-A 1-for-1 sliding window up to `DEFAULT_MAX_PRUNE_PER_RUN` (`2,000`).
 * @rationale Keeps database `quotes` footprint bounded (`<= 564` active books / ~2 MB), eliminates 100% of automated HTTP mirror scraping against Project Gutenberg servers during CI quote extraction, avoids 78k-row PostgreSQL statement timeouts, and ensures uncached volumes cleanly retry on later runs after `r2:sync` populates R2.
 * @adr ADR-074, ADR-080, ADR-083, ADR-084, ADR-085, ADR-087
 *
 * Usage:
 *   node scripts/sync-featured-quotes.js --dry-run
 *   node scripts/sync-featured-quotes.js --source=r2 --limit=50
 *   node scripts/sync-featured-quotes.js --source=r2 --ids=1342,84,2701 --force
 *   node scripts/sync-featured-quotes.js --schedule-gate
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const {
  PRIORITY_HERO_BOOK_IDS,
  PRIORITY_HERO_BOOK_ID_SET,
  loadEnv,
  appendStepSummaryBestEffort,
} = require('./lib/cli-common');
const {
  assertValidR2ConfigIfPresent,
  fetchBookTextFromR2,
} = require('./lib/r2-sigv4');
const {
  formatDuration,
  formatEtaSuffix,
  createCliProgressReporter,
} = require('./lib/cli-progress');

const DEFAULT_POPULAR_POOL_SIZE = 500;
const DEFAULT_RECENT_POOL_SIZE = 64;
const DEFAULT_RECENT_BATCH_RATIO = 0.2;
const DEFAULT_MAX_PRUNE_PER_RUN = 2000;
const PRUNE_CHUNK_SIZE = 25;
const MAX_BOOK_TEXT_BYTES = 15 * 1024 * 1024;

const QUOTE_TEXT_SOURCES = new Set(['auto', 'r2']);

/**
 * Normalizes quote text retrieval mode (`r2`; retired `mirrors` / `https` modes fail explicitly).
 */
function normalizeQuoteTextSource(rawSource) {
  const normalized = String(rawSource || '')
    .trim()
    .toLowerCase();
  if (!normalized || normalized === 'auto' || normalized === 'r2' || normalized === 'r2-only') {
    return 'r2';
  }
  if (
    normalized === 'mirrors' ||
    normalized === 'https' ||
    normalized === 'https-mirrors' ||
    normalized === 'mirrors-only'
  ) {
    throw new Error(
      `Unsupported --source="${rawSource}". Project Gutenberg mirror HTTP scraping is retired per ToS compliance; use Cloudflare R2 (--source=r2).`
    );
  }
  throw new Error(
    `Unsupported --source="${rawSource}". Expected r2 (or auto -> r2).`
  );
}

/**
 * Canonical 27 Hero & Editorial Classic Book IDs imported from `scripts/lib/cli-common.js` (`FEATURED_HERO_BOOKS`).
 */

function parseCliArgs(argv = process.argv.slice(2)) {
  const options = {
    help: false,
    dryRun: false,
    force: false,
    scheduleGate: false,
    source: 'r2',
    minIntervalHours: 1,
    maxIntervalHours: 2,
    limit: 50,
    popularPool: DEFAULT_POPULAR_POOL_SIZE,
    recentPool: DEFAULT_RECENT_POOL_SIZE,
    maxPrunePerRun: null,
    targetCount: 14,
    ids: null,
    diffFile: null,
  };

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--force') {
      options.force = true;
    } else if (arg === '--schedule-gate') {
      options.scheduleGate = true;
    } else if (arg.startsWith('--source=')) {
      options.source = normalizeQuoteTextSource(arg.slice('--source='.length));
    } else if (arg.startsWith('--diff-file=')) {
      const val = arg.slice('--diff-file='.length).trim();
      if (val) options.diffFile = val;
    } else if (arg.startsWith('--limit=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isInteger(val) && val > 0) options.limit = val;
    } else if (arg.startsWith('--popular-pool=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isInteger(val) && val > 0) options.popularPool = val;
    } else if (arg.startsWith('--recent-pool=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isInteger(val) && val >= 0) options.recentPool = val;
    } else if (arg.startsWith('--max-prune=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isInteger(val) && val > 0) options.maxPrunePerRun = val;
    } else if (
      arg.startsWith('--mirrors=') ||
      arg.startsWith('--delay-range=') ||
      arg.startsWith('--min-delay=') ||
      arg.startsWith('--max-delay=')
    ) {
      throw new Error(
        `Unsupported flag "${arg}". Project Gutenberg mirror HTTP fallback is retired; quotes sync strictly from private Cloudflare R2.`
      );
    } else if (arg.startsWith('--target-count=')) {
      const val = parseInt(arg.split('=')[1], 10);
      if (Number.isInteger(val) && val >= 10 && val <= 16) options.targetCount = val;
    } else if (arg.startsWith('--ids=')) {
      const rawIds = arg
        .split('=')[1]
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (rawIds.length > 0) options.ids = rawIds;
    }
  }

  return options;
}

/**
 * Computes a randomized floating-point delay in milliseconds between [minSec, maxSec]
 * (default 8.0s to 16.0s) so mirror requests never exhibit fixed robotic intervals.
 */
function computeRandomDelayMs(minSec = 8, maxSec = 16, rng = Math.random) {
  const low = Math.max(0, Math.min(minSec, maxSec));
  const high = Math.max(low, Math.max(minSec, maxSec));
  const randomSeconds = low + rng() * (high - low);
  return Math.round(randomSeconds * 1000);
}

/**
 * Deterministically computes a randomized float schedule window in milliseconds
 * between [minHours, maxHours] (default 1.0h to 2.0h, with minutes & seconds)
 * seeded by the last batch's `updated_at` timestamp so stateless cron checks
 * agree on the exact target wakeup time without wasting GitHub runner minutes.
 */
function computeScheduleWindowMs(seedTimestampIso, minHours = 1, maxHours = 2) {
  const seedStr = String(seedTimestampIso || 'default-seed');
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unitFloat = (hash >>> 0) / 4294967295;
  const low = Math.max(1, Math.min(minHours, maxHours));
  const high = Math.max(low, Math.max(minHours, maxHours));
  const windowHours = low + unitFloat * (high - low);
  return Math.round(windowHours * 3600 * 1000);
}

/**
 * Evaluates whether the randomized 1.0h–2.0h cooldown window has elapsed when
 * invoked with the manual `--schedule-gate` flag (scheduled weekly Sunday runs chain
 * directly inside `catalog-sync.yml`, while standalone `quotes-sync.yml` dispatches manually).
 * Queries `books_pkey` via `.in('id', chunk).neq('quotes', '[]')` across the
 * candidate pool IDs (`idx_books_readable_download_count` + `books_pkey`) so PostgreSQL
 * never performs a 78,000-row table scan.
 */
async function evaluateScheduleGate(supabase, options, nowMs = Date.now()) {
  if (!options.scheduleGate || !supabase) {
    return { allowed: true, elapsedHours: null, requiredWindowHours: null };
  }

  const candidateIdSet = new Set(PRIORITY_HERO_BOOK_IDS);
  if (Array.isArray(options._scannedPoolIds)) {
    for (const id of options._scannedPoolIds) {
      if (Number.isInteger(id)) candidateIdSet.add(id);
    }
  } else {
    const idScanCols = [
      { col: 'download_count', limit: 200 },
      { col: 'id', limit: 64 },
    ];
    for (const scan of idScanCols) {
      const idSelect = supabase.from('books').select('id');
      if (idSelect && typeof idSelect.order === 'function') {
        const ordered = idSelect.order(scan.col, { ascending: false });
        if (ordered && typeof ordered.limit === 'function') {
          const { data: idRows } = await ordered.limit(scan.limit);
          if (Array.isArray(idRows)) {
            for (const r of idRows) {
              if (r && Number.isInteger(r.id)) candidateIdSet.add(r.id);
            }
          }
        }
      }
    }
  }

  const candidateIds = Array.from(candidateIdSet);
  const CHUNK_SIZE = 200;
  const rows = [];

  for (let i = 0; i < candidateIds.length; i += CHUNK_SIZE) {
    const chunk = candidateIds.slice(i, i + CHUNK_SIZE);
    const baseSelect = supabase.from('books').select('updated_at');
    let chunkData = null;

    if (baseSelect && typeof baseSelect.in === 'function') {
      const inQuery = baseSelect.in('id', chunk);
      const finalQuery =
        inQuery && typeof inQuery.neq === 'function'
          ? inQuery.neq('quotes', '[]')
          : inQuery;
      const res = await finalQuery;
      chunkData = res && res.data;
    } else if (baseSelect && typeof baseSelect.neq === 'function') {
      const neqQuery = baseSelect.neq('quotes', '[]');
      const ordered =
        neqQuery && typeof neqQuery.order === 'function'
          ? neqQuery.order('download_count', { ascending: false })
          : neqQuery;
      const finalQuery =
        ordered && typeof ordered.limit === 'function' ? ordered.limit(200) : ordered;
      const res = await finalQuery;
      chunkData = res && res.data;
      i = candidateIds.length;
    }

    if (Array.isArray(chunkData)) {
      rows.push(...chunkData);
    } else if (chunkData) {
      rows.push(chunkData);
    }
  }

  let latestUpdatedIso = null;
  let lastUpdatedMs = -Infinity;
  for (const row of rows) {
    if (row && row.updated_at) {
      const parsed = Date.parse(row.updated_at);
      if (Number.isFinite(parsed) && parsed > lastUpdatedMs) {
        lastUpdatedMs = parsed;
        latestUpdatedIso = row.updated_at;
      }
    }
  }

  if (!latestUpdatedIso || !Number.isFinite(lastUpdatedMs)) {
    return { allowed: true, elapsedHours: null, requiredWindowHours: null };
  }

  const requiredWindowMs = computeScheduleWindowMs(
    latestUpdatedIso,
    options.minIntervalHours,
    options.maxIntervalHours
  );
  const elapsedMs = Math.max(0, nowMs - lastUpdatedMs);

  return {
    allowed: elapsedMs >= requiredWindowMs,
    elapsedHours: Number((elapsedMs / 3600000).toFixed(2)),
    requiredWindowHours: Number((requiredWindowMs / 3600000).toFixed(2)),
  };
}

/**
 * Strips Project Gutenberg boilerplate headers/footers and extracts clean narrative paragraphs.
 */
function stripBoilerplateAndSplitParagraphs(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];

  let body = rawText.replace(/\r\n/g, '\n');
  const startMatch = body.match(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK[^\n]*\n/i);
  if (startMatch && typeof startMatch.index === 'number') {
    body = body.slice(startMatch.index + startMatch[0].length);
  }
  const endMatch = body.match(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (endMatch && typeof endMatch.index === 'number') {
    body = body.slice(0, endMatch.index);
  }

  return body
    .split(/\n\s*\n+/)
    .map((p) =>
      p
        .replace(
          /^\s*(?:(?:CHAPTER|Chapter|BOOK|Book|ACT|Act|SCENE|Scene|CANTO|Canto|PART|Part|LETTER|Letter|STAVE|Stave)\s+(?:[IVXLCDM\d]+|[A-Za-z]+)\b(?::\s*[^\n.!?]{1,60})?\s*)/i,
          ''
        )
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => {
      if (p.length < 75 || p.length > 750) return false;
      if (/^(?:chapter|book|canto|act|scene|part|volume|contents|illustration)\b/i.test(p)) {
        return false;
      }
      if (
        /\b(?:distributed proofreading|transcriber(?:'s)? note|pgdp\.net|produced by|project gutenberg|all rights reserved|copyright)\b/i.test(
          p
        )
      ) {
        return false;
      }
      if (/[-_=*~]{4,}/.test(p)) return false;
      const letters = p.match(/[\p{L}]/gu) || [];
      if (letters.length < 40) return false;
      const nonSpace = p.replace(/\s+/g, '');
      return nonSpace.length > 0 && letters.length / nonSpace.length >= 0.65;
    });
}

function wrapCleanQuote(text, maxLen = 220) {
  const cleaned = String(text || '')
    .replace(/^[“"'\s*\-_~=\.#\/\\|:;+]+|[”"'\s*\-_~=\.#\/\\|:;+]+$/g, '')
    .trim();
  if (!cleaned) return '';

  const budget = Math.max(20, maxLen - 2);
  if (cleaned.length <= budget) {
    return `“${cleaned}”`;
  }

  const windowStr = cleaned.slice(0, budget);
  const minSentenceEnd = Math.max(45, Math.floor(budget * 0.4));

  // 1. Prefer ending at a natural sentence boundary (. ! ?) within the upper 60% of the budget
  let bestSentenceEnd = -1;
  const sentenceRegex = /[.!?]+(?=["'”’)\]]*(?:\s|$))/g;
  let match;
  while ((match = sentenceRegex.exec(windowStr)) !== null) {
    const endPos = match.index + match[0].length;
    if (endPos >= minSentenceEnd) {
      bestSentenceEnd = endPos;
    }
  }

  if (bestSentenceEnd > 0) {
    const sentenceBody = windowStr
      .slice(0, bestSentenceEnd)
      .replace(/[“"']+$/g, '')
      .trim();
    return `“${sentenceBody}”`;
  }

  // 2. Fallback to nearest whole-word space boundary so a word is never sliced in half
  const wordSlice = cleaned.slice(0, budget - 1);
  const lastSpace = wordSlice.lastIndexOf(' ');
  const baseCut =
    lastSpace >= Math.floor(budget * 0.5) ? wordSlice.slice(0, lastSpace) : wordSlice;
  const tidyWord = baseCut.replace(/[,;:\-—–\s“"']+$/g, '').trim();
  return `“${tidyWord}…”`;
}

/**
 * Extracts 10–16 distinct multi-quote spreads (`BookPassage[]`) from raw book text.
 */
function extractBookQuoteSpreads(rawText, book, targetCount = 14) {
  const desiredCount = Math.min(16, Math.max(10, targetCount));
  const paragraphs = stripBoilerplateAndSplitParagraphs(rawText);
  if (paragraphs.length < 4) return [];

  const spreads = [];
  const usedOpeningSet = new Set();
  const maxSpreads = Math.min(desiredCount, Math.max(1, Math.floor(paragraphs.length / 4)));

  for (let i = 0; i < maxSpreads; i++) {
    const startIdx = Math.floor((i * Math.max(0, paragraphs.length - 4)) / Math.max(1, maxSpreads - 1));
    const windowParas = paragraphs.slice(startIdx, startIdx + 8);
    const distinctWindow = windowParas.filter(
      (p) => !usedOpeningSet.has(p.slice(0, 60).toLowerCase())
    );
    const pool = distinctWindow.length >= 4 ? distinctWindow : windowParas;
    if (pool.length < 2) continue;

    usedOpeningSet.add(pool[0].slice(0, 60).toLowerCase());
    const romanLabels = [
      'I',
      'II',
      'III',
      'IV',
      'V',
      'VI',
      'VII',
      'VIII',
      'IX',
      'X',
      'XI',
      'XII',
      'XIII',
      'XIV',
      'XV',
      'XVI',
    ];
    const numeral = romanLabels[i] || String(i + 1);

    spreads.push({
      chapterLabel: `Passage ${numeral} • ${book.title}`,
      openingLine: wrapCleanQuote(pool[0], 220),
      secondaryQuote: pool[1] ? wrapCleanQuote(pool[1], 175) : undefined,
      leftPageQuote2: pool[2] ? wrapCleanQuote(pool[2], 140) : undefined,
      quoteExcerpt: wrapCleanQuote(pool[3] || pool[1] || pool[0], 220),
      rightPageQuote2: pool[4] ? wrapCleanQuote(pool[4], 175) : undefined,
      tertiaryQuote: pool[5] ? wrapCleanQuote(pool[5], 140) : undefined,
      commentary: `Extracted from the unabridged Project Gutenberg edition (Vol. #${book.id}).`,
    });
  }

  return spreads;
}

/**
 * Builds a 1-item bibliographic sentinel spread when a volume has no extractable narrative
 * paragraphs or 404s across all mirrors, so `quotes` is no longer `'[]'::jsonb` and the
 * volume is never re-queried in an endless loop on future runs.
 */
function buildSentinelQuoteSpread(book) {
  const authorName =
    Array.isArray(book.authors) && book.authors[0]?.name
      ? book.authors[0].name
      : 'Classic Author';
  return {
    chapterLabel: `Archival Edition • Vol. #${book.id}`,
    openingLine: `“${book.title} — preserved in the Project Gutenberg Literary Archive.”`,
    quoteExcerpt: `“Unabridged public domain edition by ${authorName} (Vol. #${book.id}).”`,
    commentary: `Bibliographic sentinel record for Vol. #${book.id}.`,
  };
}

/**
 * Upsert-only merge: preserves existing valid spreads and appends newly discovered spreads up to `maxCount`.
 */
function mergeDistinctQuoteSpreads(existingQuotes, newSpreads, maxCount = 16) {
  const existingValid = Array.isArray(existingQuotes)
    ? existingQuotes.filter(
        (q) =>
          q &&
          typeof q === 'object' &&
          typeof q.openingLine === 'string' &&
          typeof q.quoteExcerpt === 'string'
      )
    : [];

  const seenKeys = new Set(
    existingValid.map((q) =>
      `${q.openingLine.slice(0, 50).toLowerCase()}|${q.quoteExcerpt.slice(0, 50).toLowerCase()}`
    )
  );

  const merged = [...existingValid];
  for (const spread of newSpreads || []) {
    if (merged.length >= maxCount) break;
    const key = `${String(spread.openingLine || '')
      .slice(0, 50)
      .toLowerCase()}|${String(spread.quoteExcerpt || '')
      .slice(0, 50)
      .toLowerCase()}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      merged.push(spread);
    }
  }

  return merged.slice(0, maxCount);
}

/**
 * Generates an idempotent SQL seed statement for updating `public.books.quotes`.
 */
function buildSqlQuoteSeedStatement(bookId, quotesArray) {
  const safeId = Number(bookId);
  if (!Number.isInteger(safeId) || safeId <= 0) {
    throw new RangeError(`Invalid book ID for SQL quote seed statement: ${bookId}`);
  }
  const jsonLiteral = JSON.stringify(quotesArray || [])
    .replace(/\0/g, '')
    .replace(/'/g, "''");
  return `UPDATE public.books SET quotes = '${jsonLiteral}'::jsonb, updated_at = NOW() WHERE id = ${safeId};`;
}

/**
 * Fetches book IDs in `public.books` that currently have populated quotes (`quotes <> '[]'::jsonb`).
 * Always scopes queries by Primary Key (`books_pkey`) in chunks of 200 IDs
 * (`.in('id', chunk).neq('quotes', '[]')`) across the candidate window IDs so PostgreSQL
 * performs <2ms B-Tree Primary Key lookups and never scans the 78,000-row table.
 */
async function fetchQuotedBookIds(supabase, scopedIds = null) {
  if (!supabase) return new Set();

  let targetIds = [];
  if (scopedIds instanceof Set || Array.isArray(scopedIds)) {
    targetIds = Array.from(scopedIds).filter((id) => Number.isInteger(id) && id > 0);
  }

  if (targetIds.length === 0) {
    const discovered = new Set(PRIORITY_HERO_BOOK_IDS);
    const scans = [
      { col: 'download_count', limit: 1000 },
      { col: 'id', limit: 320 },
    ];
    for (const scan of scans) {
      const scanSelect = supabase.from('books').select('id');
      if (scanSelect && typeof scanSelect.order === 'function') {
        const ordered = scanSelect.order(scan.col, { ascending: false });
        if (ordered && typeof ordered.limit === 'function') {
          const { data: rows } = await ordered.limit(scan.limit);
          if (Array.isArray(rows)) {
            for (const r of rows) {
              if (r && Number.isInteger(r.id)) discovered.add(r.id);
            }
          }
        }
      }
    }
    targetIds = Array.from(discovered);
  }

  const quotedIdSet = new Set();
  const CHUNK_SIZE = 200;

  for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
    const chunk = targetIds.slice(i, i + CHUNK_SIZE);
    const selectBuilder = supabase.from('books').select('id');

    if (selectBuilder && typeof selectBuilder.in === 'function') {
      const inQuery = selectBuilder.in('id', chunk);
      const hasChainedNeq = inQuery && typeof inQuery.neq === 'function';
      const finalQuery = hasChainedNeq ? inQuery.neq('quotes', '[]') : inQuery;
      const { data, error } = await finalQuery;
      if (error) throw new Error(error.message);
      if (Array.isArray(data)) {
        for (const r of data) {
          if (!r || !Number.isInteger(r.id)) continue;
          if (!hasChainedNeq && Array.isArray(r.quotes) && r.quotes.length === 0) continue;
          quotedIdSet.add(r.id);
        }
      }
    } else if (selectBuilder && typeof selectBuilder.neq === 'function') {
      let query = selectBuilder.neq('quotes', '[]');
      if (query && typeof query.order === 'function') {
        const ordered = query.order('download_count', { ascending: false });
        query = ordered && typeof ordered.limit === 'function' ? ordered.limit(2000) : ordered;
      }
      const { data, error } = await query;
      if (error) throw new Error(error.message);
      if (Array.isArray(data)) {
        for (const r of data) {
          if (r && Number.isInteger(r.id)) quotedIdSet.add(r.id);
        }
      }
      break;
    }
  }

  return quotedIdSet;
}

/**
 * Fetches all currently quoted book IDs and their `download_count` across the database
 * via partial index `idx_books_with_quotes_popular` (`WHERE quotes <> '[]'::jsonb`)
 * in paginated ranges, so cold starts and standalone `quotes-sync.yml` runs always
 * discover 100% of out-of-window surplus without scanning unquoted 78k rows.
 *
 * Returns `null` when the provided Supabase builder does not expose top-level `.select().neq()`,
 * allowing minimal unit-test mocks to fall back cleanly to `fetchQuotedBookIds()`.
 */
async function fetchAllQuotedBookIds(supabase) {
  if (!supabase || typeof supabase.from !== 'function') return null;

  const probeBuilder = supabase.from('books').select('id, download_count');
  if (!probeBuilder || typeof probeBuilder.neq !== 'function') {
    return null;
  }

  const PAGE_SIZE = 1000;
  const MAX_PAGES = 20;
  const ids = new Set();
  const downloadCounts = new Map();

  for (let page = 0; page < MAX_PAGES; page++) {
    const selectBuilder =
      page === 0 ? probeBuilder : supabase.from('books').select('id, download_count');
    const neqQuery = selectBuilder.neq('quotes', '[]');
    const hasRange = neqQuery && typeof neqQuery.range === 'function';
    const finalQuery = hasRange
      ? neqQuery.range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)
      : neqQuery;

    const { data, error } = await finalQuery;
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || data.length === 0) break;

    for (const row of data) {
      if (!row || !Number.isInteger(row.id)) continue;
      ids.add(row.id);
      if (typeof row.download_count === 'number' && Number.isFinite(row.download_count)) {
        downloadCounts.set(row.id, row.download_count);
      } else if (!downloadCounts.has(row.id)) {
        downloadCounts.set(row.id, 0);
      }
    }

    if (!hasRange || data.length < PAGE_SIZE) break;
  }

  return { ids, downloadCounts };
}

/**
 * Resolves missing `{ title, download_count }` metadata for out-of-window book IDs
 * in 200-ID Primary-Key `.in('id', chunk)` batches so run reports show real titles
 * and Option A ranks surplus accurately by `download_count`.
 */
async function resolveBookMetadataByIds(supabase, ids) {
  const metadataById = new Map();
  if (!supabase || typeof supabase.from !== 'function' || !Array.isArray(ids) || ids.length === 0) {
    return metadataById;
  }

  const probeSelect = supabase.from('books').select('id, title, download_count');
  if (!probeSelect || typeof probeSelect.in !== 'function') {
    return metadataById;
  }

  const CHUNK_SIZE = 200;
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const selectBuilder =
      i === 0 ? probeSelect : supabase.from('books').select('id, title, download_count');
    if (!selectBuilder || typeof selectBuilder.in !== 'function') break;
    const { data, error } = await selectBuilder.in('id', chunk);
    if (error) throw new Error(error.message);
    if (Array.isArray(data)) {
      for (const row of data) {
        if (!row || !Number.isInteger(row.id)) continue;
        metadataById.set(row.id, {
          title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : null,
          downloadCount:
            typeof row.download_count === 'number' && Number.isFinite(row.download_count)
              ? row.download_count
              : null,
        });
      }
    }
  }

  return metadataById;
}

/**
 * Blends candidate books from Tier 1 (Top Popular by `download_count DESC`) and
 * Tier 2 (Rolling Most Recent by `id DESC`) using an 80/20 split (e.g., 40 Popular + 10 Recent
 * for a 50-book batch), automatically backfilling from the other tier when one tier has
 * fewer unpopulated books remaining.
 */
function blendTwoTierCandidates(popularRows = [], recentRows = [], options = {}) {
  const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : 50;
  const force = Boolean(options.force);
  const quotedIds = options.quotedIds instanceof Set ? options.quotedIds : null;

  const popularPoolIds = new Set();
  const recentPoolIds = new Set();
  const allowedPoolIds = new Set();
  for (const row of popularRows) {
    if (row && Number.isInteger(row.id)) {
      popularPoolIds.add(row.id);
      allowedPoolIds.add(row.id);
    }
  }
  for (const row of recentRows) {
    if (row && Number.isInteger(row.id)) {
      recentPoolIds.add(row.id);
      allowedPoolIds.add(row.id);
    }
  }

  const needsQuotes = (row) => {
    if (!row || !Number.isInteger(row.id)) return false;
    if (force) return true;
    if (Array.isArray(row.quotes) && row.quotes.length > 0) return false;
    if (quotedIds && quotedIds.has(row.id)) return false;
    return true;
  };

  const promotedIds =
    options.promotedIds instanceof Set
      ? options.promotedIds
      : options._promotedIds instanceof Set
        ? options._promotedIds
        : null;

  const unpopulatedPopular = popularRows
    .filter(needsQuotes)
    .sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      if (promotedIds && promotedIds.size > 0) {
        const aProm = promotedIds.has(a.id) ? 1 : 0;
        const bProm = promotedIds.has(b.id) ? 1 : 0;
        if (aProm !== bProm) return bProm - aProm;
      }
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    });
  const popularQueueIds = new Set(unpopulatedPopular.map((r) => r.id));
  const unpopulatedRecent = recentRows
    .filter((r) => needsQuotes(r) && !popularQueueIds.has(r.id))
    .sort((a, b) => {
      if (promotedIds && promotedIds.size > 0) {
        const aProm = promotedIds.has(a.id) ? 1 : 0;
        const bProm = promotedIds.has(b.id) ? 1 : 0;
        if (aProm !== bProm) return bProm - aProm;
      }
      return 0;
    });

  const recentTarget =
    limit <= 1 || unpopulatedRecent.length === 0
      ? 0
      : Math.min(limit, Math.max(1, Math.round(limit * DEFAULT_RECENT_BATCH_RATIO)));
  const popularTarget = Math.max(0, limit - recentTarget);

  const selectedPopular = unpopulatedPopular.slice(0, popularTarget);
  const selectedRecent = unpopulatedRecent.slice(0, recentTarget);

  if (selectedPopular.length < popularTarget && unpopulatedRecent.length > selectedRecent.length) {
    const deficit = popularTarget - selectedPopular.length;
    selectedRecent.push(
      ...unpopulatedRecent.slice(selectedRecent.length, selectedRecent.length + deficit)
    );
  } else if (
    selectedRecent.length < recentTarget &&
    unpopulatedPopular.length > selectedPopular.length
  ) {
    const deficit = recentTarget - selectedRecent.length;
    selectedPopular.push(
      ...unpopulatedPopular.slice(selectedPopular.length, selectedPopular.length + deficit)
    );
  }

  const candidates = [...selectedPopular, ...selectedRecent].slice(0, limit);
  // Tier provenance per selected book (backfilled books keep the tier of the pool they came from)
  const candidateTiers = new Map();
  for (const cand of candidates) {
    candidateTiers.set(cand.id, popularQueueIds.has(cand.id) ? 'top' : 'recent');
  }

  return {
    candidates,
    popularPoolIds,
    recentPoolIds,
    allowedPoolIds,
    candidateTiers,
  };
}

/**
 * Pure Option-A Dual-Window Out-of-Window Prune Planner (`Top 500 Popular` + `Rolling 64 Most Recent`):
 * - Tier 1 (`Popular 500`): Computes `popularDeficit = max(0, popularPoolIds.size - quotedPopularInPoolCount)`
 *   after new upserts complete. When `Top 500` is still backfilling (`popularDeficit > 0`), retains the
 *   `popularDeficit` most-popular demoted books (`download_count DESC, id DESC`) as a symmetric 1-for-1 cushion
 *   so live quotes stay full (~564), queuing the least-popular surplus (`download_count ASC, id ASC`) first.
 *   Once `Top 500` hits 100%, `popularDeficit = 0` and 100% of demoted Popular books are pruned.
 * - Tier 2 (`Recent 64`): Keeps the newest `recentCap` (`64`) quoted Recent books (`id DESC`) and
 *   queues older cycled-out Recent books (`slice(recentCap)`) for pruning.
 */
function computeOutOfWindowPrunePlan({
  currentQuotedIds = new Set(),
  popularPoolIds = new Set(),
  recentPoolIds = null,
  minRecentHorizonId = null,
  demotedIds = null,
  recentCap = DEFAULT_RECENT_POOL_SIZE,
  downloadCounts = null,
  maxPrunePerRun = DEFAULT_MAX_PRUNE_PER_RUN,
} = {}) {
  const quotedSet = currentQuotedIds instanceof Set ? currentQuotedIds : new Set();
  const topSet = popularPoolIds instanceof Set ? popularPoolIds : new Set();
  const recSet = recentPoolIds instanceof Set ? recentPoolIds : null;
  const demotedSet =
    demotedIds instanceof Set ? demotedIds : Array.isArray(demotedIds) ? new Set(demotedIds) : null;
  const dlMap = downloadCounts instanceof Map ? downloadCounts : null;

  let quotedPopularInPoolCount = 0;
  for (const id of topSet) {
    if (quotedSet.has(id)) quotedPopularInPoolCount++;
  }
  const popularDeficit = Math.max(0, topSet.size - quotedPopularInPoolCount);

  const demotedPopularCandidates = [];
  const quotedRecentIds = [];

  for (const id of quotedSet) {
    if (!Number.isInteger(id) || topSet.has(id)) continue;
    if (demotedSet && demotedSet.has(id) && !(recSet && recSet.has(id))) {
      demotedPopularCandidates.push(id);
      continue;
    }
    const isRecentCandidate =
      (recSet && recSet.has(id)) || minRecentHorizonId === null || id >= minRecentHorizonId;

    if (isRecentCandidate) {
      quotedRecentIds.push(id);
    } else {
      demotedPopularCandidates.push(id);
    }
  }

  quotedRecentIds.sort((a, b) => b - a);
  const staleRecentIds = quotedRecentIds.slice(Math.max(0, recentCap));

  const getDownloads = (id) => {
    if (!dlMap) return 0;
    const val = dlMap.get(id);
    return typeof val === 'number' && Number.isFinite(val) ? val : 0;
  };

  // Sort demoted candidates descending by popularity so top `popularDeficit` are retained cleanly
  demotedPopularCandidates.sort((a, b) => getDownloads(b) - getDownloads(a) || b - a);
  const deferredCount = Math.min(popularDeficit, demotedPopularCandidates.length);
  const deferredPopularIds = demotedPopularCandidates.slice(0, deferredCount);

  // Prune remaining surplus least-popular first (`download_count ASC, id ASC`)
  const stalePopularIds = demotedPopularCandidates.slice(deferredCount).reverse();

  const allEligibleEntries = [
    ...stalePopularIds.map((id) => ({
      id,
      cause: 'demoted-popular',
      downloadCount: getDownloads(id),
    })),
    ...staleRecentIds.map((id) => ({
      id,
      cause: 'cycled-recent',
      downloadCount: getDownloads(id),
    })),
  ];

  const cap =
    typeof maxPrunePerRun === 'number' && maxPrunePerRun > 0
      ? maxPrunePerRun
      : DEFAULT_MAX_PRUNE_PER_RUN;
  const selectedEntries = allEligibleEntries.slice(0, cap);

  return {
    staleIds: selectedEntries.map((e) => e.id),
    selectedEntries,
    stalePopularIds,
    staleRecentIds,
    deferredPopularIds,
    eligibleCount: allEligibleEntries.length,
    remainingBacklogCount: Math.max(0, allEligibleEntries.length - selectedEntries.length),
    deferredCount,
    popularDeficit,
    quotedPopularInPoolCount,
  };
}

/**
 * Post-batch Dual-Window (`Top 500 Popular` + `Rolling 64 Most Recent`) Option-A auto-pruning.
 * Executes `UPDATE` statements in chunks of 25 IDs (with a brief 50ms yield past chunk #20)
 * and resolves book titles so pruned entries appear in Console, `Tier Progress`, and `Books Processed`.
 */
async function pruneOutOfWindowBookQuotes(
  supabase,
  popularPoolIds,
  options = {},
  logger = console
) {
  const emptyResult = {
    prunedCount: 0,
    prunedIds: [],
    prunedBooks: [],
    eligibleCount: 0,
    remainingBacklogCount: 0,
    deferredCount: 0,
    popularDeficit: 0,
  };

  if (
    !supabase ||
    !(popularPoolIds instanceof Set) ||
    popularPoolIds.size === 0 ||
    (options.ids && options.ids.length > 0)
  ) {
    return emptyResult;
  }

  const downloadCounts = new Map(
    options._quotedDownloadCounts instanceof Map ? options._quotedDownloadCounts : []
  );

  let currentQuotedIds;
  if (options._quotedIds instanceof Set) {
    currentQuotedIds = new Set(options._quotedIds);
  } else if (options._allQuotedIds instanceof Set) {
    currentQuotedIds = new Set(options._allQuotedIds);
  } else {
    const fullScan = await fetchAllQuotedBookIds(supabase);
    if (fullScan) {
      currentQuotedIds = new Set(fullScan.ids);
      for (const [id, dl] of fullScan.downloadCounts.entries()) {
        if (!downloadCounts.has(id)) downloadCounts.set(id, dl);
      }
    } else {
      currentQuotedIds = await fetchQuotedBookIds(supabase, options._scannedPoolIds);
    }
  }

  if (options.newlyQuotedIds instanceof Set) {
    for (const id of options.newlyQuotedIds) {
      if (Number.isInteger(id)) currentQuotedIds.add(id);
    }
  }

  if (currentQuotedIds.size === 0) {
    return emptyResult;
  }

  const recentCap =
    typeof options.recentPool === 'number' && options.recentPool >= 0
      ? options.recentPool
      : DEFAULT_RECENT_POOL_SIZE;

  const recentPoolIds =
    options.recentPoolIds instanceof Set
      ? options.recentPoolIds
      : options._recentPoolIds instanceof Set
        ? options._recentPoolIds
        : null;
  const minRecentHorizonId =
    typeof options.minRecentHorizonId === 'number'
      ? options.minRecentHorizonId
      : typeof options._minRecentHorizonId === 'number'
        ? options._minRecentHorizonId
        : null;

  const demotedIds =
    options.demotedIds instanceof Set
      ? options.demotedIds
      : options._demotedIds instanceof Set
        ? options._demotedIds
        : Array.isArray(options.demotedIds)
          ? new Set(options.demotedIds)
          : null;

  const maxPrunePerRun =
    typeof options.maxPrunePerRun === 'number' && options.maxPrunePerRun > 0
      ? options.maxPrunePerRun
      : DEFAULT_MAX_PRUNE_PER_RUN;

  // Hydrate missing download_count / title metadata for out-of-window candidates so Option A
  // preserves the most-popular cushion accurately even when mocks lack top-level `.select().neq()`.
  const outOfWindowIds = [];
  for (const id of currentQuotedIds) {
    if (Number.isInteger(id) && !popularPoolIds.has(id) && !downloadCounts.has(id)) {
      outOfWindowIds.push(id);
    }
  }

  const knownMetaById = new Map(
    options._knownBooksById instanceof Map ? options._knownBooksById : []
  );

  if (outOfWindowIds.length > 0 && options._quotedIds === undefined) {
    const resolvedMeta = await resolveBookMetadataByIds(supabase, outOfWindowIds);
    for (const [id, meta] of resolvedMeta.entries()) {
      if (meta.downloadCount !== null) {
        downloadCounts.set(id, meta.downloadCount);
      }
      if (meta.title) {
        knownMetaById.set(id, meta.title);
      }
    }
  }

  const plan = computeOutOfWindowPrunePlan({
    currentQuotedIds,
    popularPoolIds,
    recentPoolIds,
    minRecentHorizonId,
    demotedIds,
    recentCap,
    downloadCounts,
    maxPrunePerRun,
  });

  if (plan.staleIds.length === 0) {
    if (plan.deferredCount > 0) {
      logger.log(
        `[Prune] Deferred ${plan.deferredCount} most-popular demoted book(s) as symmetric 1-for-1 cushion while Top ${options.popularPool || DEFAULT_POPULAR_POOL_SIZE} backfills (${plan.popularDeficit} slot(s) remaining).`
      );
    }
    return {
      prunedCount: 0,
      prunedIds: [],
      prunedBooks: [],
      eligibleCount: plan.eligibleCount,
      remainingBacklogCount: plan.remainingBacklogCount,
      deferredCount: plan.deferredCount,
      popularDeficit: plan.popularDeficit,
    };
  }

  // Ensure titles are resolved for selected pruned entries
  const missingTitleIds = plan.staleIds.filter((id) => !knownMetaById.has(id));
  if (missingTitleIds.length > 0) {
    const titleMeta = await resolveBookMetadataByIds(supabase, missingTitleIds);
    for (const [id, meta] of titleMeta.entries()) {
      if (meta.title) knownMetaById.set(id, meta.title);
    }
  }

  logger.log(
    `[Prune] Resetting quotes on ${plan.staleIds.length} out-of-window book(s) (${plan.stalePopularIds.length} demoted Popular + ${plan.staleRecentIds.length} cycled-out Recent beyond newest ${recentCap}; Top ${
      options.popularPool || DEFAULT_POPULAR_POOL_SIZE
    } Popular protected${
      plan.deferredCount > 0
        ? `; ${plan.deferredCount} most-popular demoted retained as backfill cushion`
        : ''
    }).`
  );

  if (!options.dryRun) {
    const sleepFn =
      typeof options.sleepFn === 'function'
        ? options.sleepFn
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const nowIso = new Date().toISOString();
    for (let i = 0; i < plan.staleIds.length; i += PRUNE_CHUNK_SIZE) {
      if (i >= 20 * PRUNE_CHUNK_SIZE) {
        await sleepFn(50);
      }
      const chunk = plan.staleIds.slice(i, i + PRUNE_CHUNK_SIZE);
      const { error: updateErr } = await supabase
        .from('books')
        .update({
          quotes: [],
          updated_at: nowIso,
        })
        .in('id', chunk);
      if (updateErr) throw new Error(updateErr.message);
    }
  }

  const prunedBooks = plan.selectedEntries.map((entry, idx) => {
    const title = knownMetaById.get(entry.id) || `Gutenberg Volume #${entry.id}`;
    const causeLabel = entry.cause === 'demoted-popular' ? 'Demoted Popular' : 'Cycled Recent';
    logger.log(
      `[Prune ${idx + 1}/${plan.selectedEntries.length} · ${causeLabel}] #${entry.id} "${title}": quotes cleared${options.dryRun ? ' (dry run)' : ''}.`
    );
    return {
      id: entry.id,
      title,
      cause: entry.cause,
      downloadCount: entry.downloadCount,
    };
  });

  return {
    prunedCount: plan.staleIds.length,
    prunedIds: plan.staleIds,
    prunedBooks,
    eligibleCount: plan.eligibleCount,
    remainingBacklogCount: plan.remainingBacklogCount,
    deferredCount: plan.deferredCount,
    popularDeficit: plan.popularDeficit,
  };
}

/**
 * Read-only Two-Tier pool scan shared by automatic batches and manual `--ids` tier labelling:
 * Tier 1 (`Top 500 Popular` via `idx_books_readable_download_count` + Priority Hero IDs) and
 * Tier 2 (`Rolling 64 Most Recent` via `books_pkey (id DESC)`). Never writes to the database.
 */
async function scanTwoTierPools(supabase, options) {
  const popularPoolLimit = options.popularPool || DEFAULT_POPULAR_POOL_SIZE;
  const recentPoolLimit =
    typeof options.recentPool === 'number' ? options.recentPool : DEFAULT_RECENT_POOL_SIZE;

  const isEligibleCatalogBook = (row) =>
    row &&
    Number.isInteger(row.id) &&
    row.copyright !== true &&
    (!row.media_type || row.media_type === 'Text') &&
    (!row.content_format || row.content_format === 'txt');

  const isEligibleEnglishBook = (row) =>
    isEligibleCatalogBook(row) &&
    (!Array.isArray(row.languages) ||
      row.languages.length === 0 ||
      row.languages.includes('en'));

  const popularScanLimit = Math.max(popularPoolLimit * 2, 1000);
  let popularQuery = supabase
    .from('books')
    .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format');
  if (popularQuery && typeof popularQuery.eq === 'function') {
    popularQuery = popularQuery.eq('copyright', false);
  }
  if (popularQuery && typeof popularQuery.neq === 'function') {
    popularQuery = popularQuery.neq('content_format', 'none');
  }
  const { data: popularRaw, error: popularErr } = await popularQuery
    .order('download_count', { ascending: false })
    .limit(popularScanLimit);

  if (popularErr) throw new Error(popularErr.message);

  let heroRaw = [];
  const heroSelectQuery = supabase
    .from('books')
    .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format');
  if (heroSelectQuery && typeof heroSelectQuery.in === 'function') {
    const { data: heroRows, error: heroErr } = await heroSelectQuery.in(
      'id',
      PRIORITY_HERO_BOOK_IDS
    );
    if (heroErr) throw new Error(heroErr.message);
    if (Array.isArray(heroRows)) {
      heroRaw = heroRows.filter((r) => r && PRIORITY_HERO_BOOK_ID_SET.has(r.id));
    }
  }

  const allScannedIds = new Set(PRIORITY_HERO_BOOK_IDS);
  for (const row of [...heroRaw, ...(popularRaw || [])]) {
    if (row && Number.isInteger(row.id)) {
      allScannedIds.add(row.id);
    }
  }

  const combinedPopularMap = new Map();
  for (const row of [...heroRaw, ...(popularRaw || [])]) {
    if (isEligibleEnglishBook(row) && !combinedPopularMap.has(row.id)) {
      combinedPopularMap.set(row.id, row);
    }
  }

  const popularData = Array.from(combinedPopularMap.values())
    .sort((a, b) => {
      const aHero = PRIORITY_HERO_BOOK_ID_SET.has(a.id) ? 1 : 0;
      const bHero = PRIORITY_HERO_BOOK_ID_SET.has(b.id) ? 1 : 0;
      if (aHero !== bHero) return bHero - aHero;
      return (b.download_count || 0) - (a.download_count || 0) || a.id - b.id;
    })
    .slice(0, popularPoolLimit);

  let recentData = [];
  let minRecentHorizonId = null;
  if (recentPoolLimit > 0) {
    const recentScanLimit = Math.max(recentPoolLimit * 5, 320);
    const { data: recRows, error: recErr } = await supabase
      .from('books')
      .select('id, title, authors, translators, subjects, languages, copyright, download_count, content_format')
      .order('id', { ascending: false })
      .limit(recentScanLimit);
    if (recErr) throw new Error(recErr.message);
    const validRecentScanIds = (recRows || [])
      .map((r) => r && r.id)
      .filter((id) => Number.isInteger(id));
    for (const id of validRecentScanIds) {
      allScannedIds.add(id);
    }
    if (validRecentScanIds.length > 0) {
      const maxRecentId = Math.max(...validRecentScanIds);
      minRecentHorizonId = Math.max(
        1,
        Math.min(Math.min(...validRecentScanIds), maxRecentId - 5000)
      );
    }
    recentData = (recRows || []).filter(isEligibleCatalogBook).slice(0, recentPoolLimit);
  }

  return { popularData, recentData, allScannedIds, minRecentHorizonId };
}

/**
 * Best-effort tier labelling for manual `--ids` runs: reuses the read-only Two-Tier pool scan so each
 * requested book can be reported as `top`, `recent`, or `outside`, and so the Tier Progress table can be
 * printed. Only sets reporting metadata (`_manualRun` blocks pruning); never changes which IDs are processed.
 */
async function resolveManualRunTiers(supabase, options, requestedIds) {
  options._manualRun = true;
  try {
    const { popularData, recentData, allScannedIds } = await scanTwoTierPools(supabase, options);
    const popularPoolIds = new Set(popularData.map((r) => r.id));
    const recentPoolIds = new Set(recentData.map((r) => r.id));
    const quotedIds = await fetchQuotedBookIds(supabase, allScannedIds);

    const candidateTiers = new Map();
    for (const id of requestedIds) {
      if (popularPoolIds.has(id)) candidateTiers.set(id, 'top');
      else if (recentPoolIds.has(id)) candidateTiers.set(id, 'recent');
      else candidateTiers.set(id, 'outside');
    }

    options._popularPoolIds = popularPoolIds;
    options._recentPoolIds = recentPoolIds;
    options._quotedIds = quotedIds;
    options._candidateTiers = candidateTiers;
  } catch (err) {
    options._tierResolutionError = err && err.message ? err.message : String(err);
  }
}

const TIER_LABELS = {
  top: 'Top',
  recent: 'Recent',
  'demoted-popular': 'Demoted Popular',
  'cycled-recent': 'Cycled Recent',
  outside: 'Outside pools',
  manual: 'Manual',
};

const OUTCOME_LABELS = {
  updated: '✅ Saved',
  refreshed: '🔄 Refreshed',
  'already-quoted': '⏭️ Already has quotes',
  'r2-miss': '⏭️ Not cached in R2',
  'no-quotes': '⚪ No quotes found (placeholder)',
  pruned: '🧹 Pruned',
  'not-found': '❓ Not in catalog',
  copyrighted: '🚫 Copyrighted (skipped)',
  failed: '❌ Failed',
};

/**
 * Zero-query tier progress: derives Done / Remaining per tier purely from in-memory sets already loaded
 * for candidate selection. Recent books that also sit in the Top pool are counted once, under Top.
 */
function computeTierProgress({
  popularPoolIds,
  recentPoolIds,
  quotedIds,
  newlyQuotedIds,
  limit = 50,
  avgWindowHours = 1.5,
} = {}) {
  const topIds = popularPoolIds instanceof Set ? popularPoolIds : new Set();
  const recentIds = recentPoolIds instanceof Set ? recentPoolIds : new Set();
  const before = quotedIds instanceof Set ? quotedIds : new Set();
  const added = newlyQuotedIds instanceof Set ? newlyQuotedIds : new Set();

  const tally = (ids) => {
    let pool = 0;
    let doneBefore = 0;
    let doneNow = 0;
    for (const id of ids) {
      pool++;
      const wasDone = before.has(id);
      if (wasDone) doneBefore++;
      if (wasDone || added.has(id)) doneNow++;
    }
    return {
      pool,
      doneBefore,
      doneNow,
      addedThisRun: doneNow - doneBefore,
      remaining: pool - doneNow,
      percent: pool > 0 ? Math.round((doneNow / pool) * 1000) / 10 : 100,
    };
  };

  const top = tally(topIds);
  const recent = tally(Array.from(recentIds).filter((id) => !topIds.has(id)));
  const pool = top.pool + recent.pool;
  const doneNow = top.doneNow + recent.doneNow;
  const total = {
    pool,
    doneBefore: top.doneBefore + recent.doneBefore,
    doneNow,
    addedThisRun: top.addedThisRun + recent.addedThisRun,
    remaining: top.remaining + recent.remaining,
    percent: pool > 0 ? Math.round((doneNow / pool) * 1000) / 10 : 100,
  };

  const batchSize = Number.isInteger(limit) && limit > 0 ? limit : 50;
  const etaRuns = total.remaining > 0 ? Math.ceil(total.remaining / batchSize) : 0;
  return {
    top,
    recent,
    total,
    etaRuns,
    etaHours: Math.round(etaRuns * avgWindowHours * 10) / 10,
  };
}

/**
 * Formats a concise single-line description of the active quote text-retrieval strategy.
 */
function formatTextSourceDescription() {
  return 'r2 — Cloudflare R2 only (0s delay, zero external mirror requests)';
}

/**
 * Formats the pre-batch pool status banner printed to console before processing begins.
 */
function formatInitialPoolBanner({
  topPoolSize = 0,
  topDone = 0,
  recentPoolSize = 0,
  recentDone = 0,
  batchTopCount = 0,
  batchRecentCount = 0,
  totalBatchCount = 0,
  outOfWindowCount = 0,
  textSource = null,
} = {}) {
  const topRemaining = Math.max(0, topPoolSize - topDone);
  const topPct = topPoolSize > 0 ? (Math.round((topDone / topPoolSize) * 1000) / 10).toFixed(1) : '100.0';
  const recentRemaining = Math.max(0, recentPoolSize - recentDone);
  const recentPct =
    recentPoolSize > 0 ? (Math.round((recentDone / recentPoolSize) * 1000) / 10).toFixed(1) : '100.0';

  const lines = [
    '📚 Bookarium Featured Quotes Sync',
    '=================================',
    '📊 Two-Tier Pool Status (Pre-Batch):',
    `  • Top Popular:    ${topDone}/${topPoolSize} ingested (${topRemaining} remaining · ${topPct}%)`,
    `  • Rolling Recent: ${recentDone}/${recentPoolSize} ingested (${recentRemaining} remaining · ${recentPct}%)`,
    `  • This Batch:     ${totalBatchCount} candidate(s) (${batchTopCount} Top · ${batchRecentCount} Recent)`,
  ];
  if (textSource) {
    lines.push(
      `  • Text Source:    ${formatTextSourceDescription()}`
    );
  }
  if (outOfWindowCount > 0) {
    lines.push(
      `  • Out-of-Window:  ${outOfWindowCount} quoted book(s) outside Top Popular / Rolling Recent (post-batch Option-A prune queued)`
    );
  }
  if (recentRemaining === 0 && recentPoolSize > 0) {
    lines.push('  • Note: Rolling Recent pool is fully ingested (100%); batch slots backfilled by Top Popular.');
  }
  return lines.join('\n');
}

function escapeMarkdownCell(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\\|`<>[\]]/g, '\\$&')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function describeQuoteSource(source) {
  if (source === 'r2') return 'Cloudflare R2';
  if (source === 'stored') return 'Database';
  if (!source || source === 'none') return '—';
  try {
    return new URL(source).hostname;
  } catch {
    return source;
  }
}

function describeQuoteCounts(entry) {
  const hasPrior = entry.existingQuoteCount > 0;
  if ((entry.outcome === 'updated' || entry.outcome === 'refreshed') && hasPrior) {
    return `${entry.existingQuoteCount} → ${entry.quoteCount}`;
  }
  if (entry.outcome === 'already-quoted') return String(entry.existingQuoteCount);
  return entry.quoteCount > 0 ? String(entry.quoteCount) : '—';
}

/**
 * Builds the Markdown run report (Tier Progress, This Run totals, Books Processed ledger)
 * printed to the console and appended to the GitHub Actions job summary.
 */
function formatRunReport(summary, context = {}) {
  const books = Array.isArray(summary.books) ? [...summary.books] : [];
  books.sort((a, b) => a.order - b.order);
  const countOutcome = (outcome) => books.filter((b) => b.outcome === outcome).length;
  const lines = ['## 📚 Featured Quotes Sync — Run Report', ''];

  if (context.dryRun) {
    lines.push('_Dry run: no database writes were made._', '');
  }
  const activeSource = context.textSource || summary.textSource;
  if (activeSource) {
    lines.push(
      `**Text Source**: \`${formatTextSourceDescription()}\``,
      ''
    );
  }

  lines.push('### Tier Progress', '');
  const progress = summary.progress;
  const pruneStats = summary.pruneStats || null;
  if (progress) {
    const row = (label, t) =>
      `| ${label} | ${t.pool} | ${t.doneNow}${t.addedThisRun > 0 ? ` (+${t.addedThisRun})` : ''} | ${t.remaining} | ${t.percent}% |`;
    const tableRows = [
      '| Tier | Pool | Done | Remaining | Progress |',
      '|---|---:|---:|---:|---:|',
      row('Top Popular', progress.top),
      row('Rolling Recent', progress.recent),
      row('**Total**', progress.total),
    ];
    if (pruneStats) {
      const pct =
        pruneStats.eligible > 0
          ? Math.round((pruneStats.purged / pruneStats.eligible) * 1000) / 10
          : 100;
      const doneCell =
        pruneStats.deferred > 0
          ? `${pruneStats.purged} purged (${pruneStats.deferred} deferred)`
          : `${pruneStats.purged} purged`;
      tableRows.push(
        `| Out-of-Window (Pruned) | ${pruneStats.eligible} | ${doneCell} | ${pruneStats.remaining} | ${pct}% |`
      );
    }
    lines.push(...tableRows, '');
    lines.push(
      progress.total.remaining === 0
        ? '✅ Both pools are fully ingested.'
        : `Estimated completion: ~${progress.etaRuns} more run(s).`
    );
    if (pruneStats && pruneStats.remaining > 0) {
      lines.push(
        `_Out-of-window purge backlog: ${pruneStats.remaining} book(s) remaining for subsequent cleanup._`
      );
    } else if (pruneStats && pruneStats.deferred > 0) {
      lines.push(
        `_Option-A backfill cushion: temporarily preserving ${pruneStats.deferred} most-popular demoted book(s) while Top Popular finishes backfilling._`
      );
    }
    lines.push('');
  } else {
    const reason = context.tierResolutionError
      ? `pool scan failed: ${escapeMarkdownCell(context.tierResolutionError)}`
      : 'pools were not scanned in this run';
    lines.push(`_Tier progress unavailable (${reason})._`, '');
  }

  lines.push('### This Run', '');
  const r2MissCount = countOutcome('r2-miss');
  const thisRunMetrics = [
    `Saved: ${countOutcome('updated')}`,
    `Refreshed: ${countOutcome('refreshed')}`,
    `No quotes (placeholder): ${countOutcome('no-quotes')}`,
    `Already quoted: ${countOutcome('already-quoted')}`,
    `Not found: ${countOutcome('not-found')}`,
    `Failed: ${countOutcome('failed')}`,
    `Pruned: ${summary.pruned || 0}`,
  ];
  if (r2MissCount > 0) {
    thisRunMetrics.push(`R2 miss (skipped): ${r2MissCount}`);
  }
  lines.push(thisRunMetrics.join(' · '), '');
  if (summary.fromR2 > 0) {
    lines.push(`**From R2**: \`${summary.fromR2}\` volume(s) (Cloudflare R2, 0 external requests)`, '');
  }

  lines.push('### Books Processed', '');
  if (books.length === 0) {
    lines.push('_No books processed in this run._', '');
  } else {
    lines.push(
      '| # | Tier | ID | Title | Source | Outcome | Quotes |',
      '|---:|---|---:|---|---|---|---:|'
    );
    for (const b of books) {
      const outcome = OUTCOME_LABELS[b.outcome] || b.outcome;
      const note = b.note ? ` — ${b.note}` : '';
      lines.push(
        `| ${b.order} | ${TIER_LABELS[b.tier] || b.tier} | ${b.id} | ${escapeMarkdownCell(b.title)} | ${describeQuoteSource(b.source)} | ${escapeMarkdownCell(outcome + note)} | ${describeQuoteCounts(b)} |`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Builds a concise, human-readable console summary printed at the end of a run
 * (avoiding duplicating the full raw Markdown table in stdout while `$GITHUB_STEP_SUMMARY`
 * receives the rich Markdown report via `writeStepSummary`).
 */
function formatConsoleSummary(summary, context = {}) {
  const books = Array.isArray(summary.books) ? summary.books : [];
  const countOutcome = (outcome) => books.filter((b) => b.outcome === outcome).length;
  const r2MissCount = countOutcome('r2-miss');
  const lines = [
    `✔ Featured Quotes Sync Complete${context.dryRun ? ' (DRY RUN)' : ''}!`,
    `  • This Run:       ${countOutcome('updated')} saved · ${countOutcome('refreshed')} refreshed · ${countOutcome('no-quotes')} placeholder · ${countOutcome('already-quoted')} skipped · ${countOutcome('failed')} failed · ${summary.pruned || 0} pruned${r2MissCount > 0 ? ` · ${r2MissCount} r2-miss` : ''}`,
  ];

  if (summary.fromR2 > 0) {
    lines.push(`  • From R2:        ${summary.fromR2} book(s) (0 external requests)`);
  }

  const progress = summary.progress;
  if (progress) {
    const fmtTier = (t) =>
      `${t.doneNow}/${t.pool} ingested (${t.remaining} remaining · ${t.percent.toFixed(1)}%${t.addedThisRun > 0 ? ` · +${t.addedThisRun} this run` : ''})`;
    lines.push(
      `  • Top Popular:    ${fmtTier(progress.top)}`,
      `  • Rolling Recent: ${fmtTier(progress.recent)}`,
      `  • Total Pool:     ${progress.total.doneNow}/${progress.total.pool} ingested (${progress.total.remaining} remaining · ${progress.total.percent.toFixed(1)}%${progress.etaRuns > 0 ? ` · ~${progress.etaRuns} run(s) left` : ' · 100% complete'})`
    );
  }

  const ps = summary.pruneStats;
  if (ps) {
    const pct = ps.eligible > 0 ? ((ps.purged / ps.eligible) * 100).toFixed(1) : '100.0';
    lines.push(
      `  • Purge Status:   ${ps.purged}/${ps.eligible} purged (${ps.remaining} remaining · ${pct}%${ps.deferred > 0 ? ` · ${ps.deferred} backfill-deferred` : ''})`
    );
  }

  return lines.join('\n');
}

/**
 * Best-effort append of the run report to the GitHub Actions job summary file.
 * Never throws: a write failure is logged and the sync result is unaffected.
 */
function writeStepSummary(filePath, markdown, logger = console, fsImpl = fs) {
  return appendStepSummaryBestEffort(filePath, markdown, {
    logger,
    logPrefix: '[Run Report]',
    fsImpl,
    trailingNewline: true,
  });
}

/**
 * Queries `public.books` for the next batch of candidate volumes to populate with quotes
 * using a Zero-Timeout Index-Aligned ID-First query sequence (<15ms total):
 * 1. Fetches `quotedIds` via `idx_books_with_quotes_popular` (`<2ms`).
 * 2. Scans Tier 1 (`Top 500 Popular`) via `idx_books_readable_download_count` without `content`/`quotes`/GIN filters (`<5ms`).
 * 3. Scans Tier 2 (`Rolling 64 Most Recent`) via Primary Key `books_pkey (id DESC)` without `content`/`quotes`/GIN filters (`<2ms`).
 * 4. Hydrates `quotes` and `content` ONLY for the `<= 50` selected batch IDs via `.in('id', selectedIds)` (`<3ms`).
 */
function loadQuoteDiffFile(diffFilePath, fsImpl = fs) {
  if (!diffFilePath || !fsImpl.existsSync(diffFilePath)) {
    return null;
  }
  try {
    const raw = fsImpl.readFileSync(diffFilePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      popularData: Array.isArray(parsed.popularData) ? parsed.popularData : null,
      recentData: Array.isArray(parsed.recentData) ? parsed.recentData : null,
      candidatePoolIds: Array.isArray(parsed.candidatePoolIds)
        ? parsed.candidatePoolIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      promotedIds: Array.isArray(parsed.promotedIds)
        ? parsed.promotedIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      demotedIds: Array.isArray(parsed.demotedIds)
        ? parsed.demotedIds.filter((id) => Number.isInteger(id) && id > 0)
        : [],
      minRecentHorizonId:
        typeof parsed.minRecentHorizonId === 'number' ? parsed.minRecentHorizonId : null,
    };
  } catch {
    return null;
  }
}

async function fetchCandidateBooksFromSupabase(supabase, options) {
  if (!supabase) {
    if (options.ids && options.ids.length > 0) {
      return options.ids.slice(0, options.limit).map((id) => ({
        id,
        title: `Gutenberg Volume #${id}`,
        authors: [],
        quotes: [],
        content: null,
      }));
    }
    return [];
  }

  if (options.ids && options.ids.length > 0) {
    const requestedIds = options.ids.slice(0, options.limit);
    const { data, error } = await supabase
      .from('books')
      .select('id, title, authors, translators, subjects, languages, copyright, quotes, download_count, content_format')
      .in('id', requestedIds);
    if (error) throw new Error(error.message);
    const byId = new Map((data || []).map((row) => [row.id, row]));
    options._missingIds = requestedIds.filter((id) => !byId.has(id));
    options._skippedCopyrightRows = requestedIds
      .filter((id) => {
        const row = byId.get(id);
        return Boolean(row && row.copyright === true);
      })
      .map((id) => byId.get(id));
    options._skippedCopyrightIds = options._skippedCopyrightRows.map((row) => row.id);
    await resolveManualRunTiers(supabase, options, requestedIds);
    return requestedIds
      .filter((id) => {
        const row = byId.get(id);
        return Boolean(
          row &&
          row.copyright !== true &&
          (!row.content_format || row.content_format === 'txt')
        );
      })
      .map((id) => byId.get(id));
  }

  let popularData = null;
  let recentData = null;
  let allScannedIds = null;
  let minRecentHorizonId = null;

  const diffData = options.diffFile
    ? loadQuoteDiffFile(options.diffFile, options._fsImpl || fs)
    : null;

  if (diffData) {
    if (diffData.promotedIds.length > 0) {
      options._promotedIds = new Set(diffData.promotedIds);
    }
    if (diffData.demotedIds.length > 0) {
      options._demotedIds = new Set(diffData.demotedIds);
    }
  }

  if (
    diffData &&
    Array.isArray(diffData.popularData) &&
    diffData.popularData.length > 0 &&
    Array.isArray(diffData.recentData)
  ) {
    const popularPoolLimit = options.popularPool || DEFAULT_POPULAR_POOL_SIZE;
    const recentPoolLimit =
      typeof options.recentPool === 'number' ? options.recentPool : DEFAULT_RECENT_POOL_SIZE;
    popularData = diffData.popularData.slice(0, popularPoolLimit);
    recentData = diffData.recentData.slice(0, recentPoolLimit);
    minRecentHorizonId = diffData.minRecentHorizonId;
    allScannedIds = new Set([
      ...PRIORITY_HERO_BOOK_IDS,
      ...diffData.candidatePoolIds,
      ...diffData.demotedIds,
      ...popularData.map((r) => r.id),
      ...recentData.map((r) => r.id),
    ]);
  } else {
    const scanned = await scanTwoTierPools(supabase, options);
    popularData = scanned.popularData;
    recentData = scanned.recentData;
    allScannedIds = scanned.allScannedIds;
    minRecentHorizonId = scanned.minRecentHorizonId;
    if (diffData && diffData.demotedIds.length > 0) {
      for (const demotedId of diffData.demotedIds) {
        allScannedIds.add(demotedId);
      }
    }
  }

  const knownBooksById = new Map();
  for (const row of [...(popularData || []), ...(recentData || [])]) {
    if (row && Number.isInteger(row.id) && typeof row.title === 'string' && row.title.trim()) {
      knownBooksById.set(row.id, row.title.trim());
    }
  }

  let quotedIds;
  const fullQuoted = await fetchAllQuotedBookIds(supabase);
  if (fullQuoted) {
    options._allQuotedIds = fullQuoted.ids;
    options._quotedDownloadCounts = fullQuoted.downloadCounts;
    quotedIds = new Set(fullQuoted.ids);
  } else {
    quotedIds = await fetchQuotedBookIds(supabase, allScannedIds);
  }

  const { candidates, popularPoolIds, recentPoolIds, allowedPoolIds, candidateTiers } =
    blendTwoTierCandidates(popularData, recentData, { ...options, quotedIds });
  options._popularPoolIds = popularPoolIds;
  options._recentPoolIds = recentPoolIds;
  options._minRecentHorizonId = minRecentHorizonId;
  options._allowedPoolIds = allowedPoolIds;
  options._quotedIds = quotedIds;
  options._candidateTiers = candidateTiers;
  options._scannedPoolIds = Array.from(allScannedIds);
  options._knownBooksById = knownBooksById;

  if (candidates.length > 0) {
    const candidateIds = candidates.map((c) => c.id);
    const detailQuery = supabase.from('books').select('id, quotes');
    if (detailQuery && typeof detailQuery.in === 'function') {
      const { data: details, error: detailErr } = await detailQuery.in('id', candidateIds);
      if (detailErr) throw new Error(detailErr.message);
      if (Array.isArray(details) && details.length > 0) {
        const detailMap = new Map(details.map((d) => [d.id, d]));
        for (const cand of candidates) {
          const d = detailMap.get(cand.id);
          if (d && d.quotes !== undefined) {
            cand.quotes = d.quotes;
          }
        }
      }
    }
  }

  return candidates;
}

/**
 * Executes the featured quotes sync pipeline with per-mirror worker pool & schedule gate.
 */
async function runFeaturedQuotesSync(customOptions = {}, deps = {}) {
  const env = deps.env || loadEnv();
  const options = { ...parseCliArgs([]), ...customOptions };
  const textSource = normalizeQuoteTextSource(options.source);
  const validatedR2Config =
    typeof deps.fetchBookFromR2 === 'function' ? true : Boolean(assertValidR2ConfigIfPresent(env));
  const r2Configured = validatedR2Config;
  if (!r2Configured) {
    throw new Error(
      'Cloudflare R2 text_source="r2" requires R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY to be configured (Project Gutenberg mirror fallback has been retired).'
    );
  }

  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const fetchFn = deps.fetchFn || globalThis.fetch;
  const sleepFn =
    deps.sleepFn || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const logger = deps.logger || console;
  const nowFn = typeof deps.nowFn === 'function' ? deps.nowFn : Date.now;

  const supabase =
    deps.supabaseClient ||
    (!options.dryRun && supabaseUrl && supabaseServiceKey
      ? createClient(supabaseUrl, supabaseServiceKey, {
          auth: { persistSession: false },
        })
      : null);

  if (!options.dryRun && !supabase) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Use --dry-run or configure credentials.'
    );
  }

  const summary = {
    textSource,
    r2Configured,
    processed: 0,
    updated: 0,
    skippedExisting: 0,
    skippedByScheduleGate: false,
    fromR2: 0,
    r2Missing: 0,
    sentinelMarked: 0,
    pruned: 0,
    pruneStats: null,
    failed: 0,
    sqlStatements: [],
    books: [],
    progress: null,
    report: '',
  };

  let scheduleGateElapsedHours = null;
  if (options.scheduleGate && supabase) {
    const gate = await evaluateScheduleGate(supabase, options, deps.nowMs);
    if (!gate.allowed) {
      summary.skippedByScheduleGate = true;
      logger.log(
        `[Schedule Gate] Last quote sync was ${gate.elapsedHours}h ago; next randomized window (${gate.requiredWindowHours}h) not reached yet. Exiting cleanly.`
      );
      return summary;
    }
    scheduleGateElapsedHours = gate.requiredWindowHours ?? 0;
  }

  const booksToProcess = await fetchCandidateBooksFromSupabase(supabase, options);
  const newlyQuotedIds = new Set();

  // Compute pre-batch pool totals and initial progress for live telemetry
  const topPoolIds = options._popularPoolIds instanceof Set ? options._popularPoolIds : new Set();
  const recentPoolIds = options._recentPoolIds instanceof Set ? options._recentPoolIds : new Set();
  const quotedIds = options._quotedIds instanceof Set ? options._quotedIds : new Set();

  const nonOverlappingRecentPoolIds = Array.from(recentPoolIds).filter((id) => !topPoolIds.has(id));

  let initialTopDone = 0;
  for (const id of topPoolIds) {
    if (quotedIds.has(id)) initialTopDone++;
  }
  let initialRecentDone = 0;
  for (const id of nonOverlappingRecentPoolIds) {
    if (quotedIds.has(id)) initialRecentDone++;
  }

  const topPoolSize = topPoolIds.size;
  const recentPoolSize = nonOverlappingRecentPoolIds.length;

  // Per-book ledger: tier provenance + position within its tier for this batch & total pool
  const candidateTiers = options._candidateTiers instanceof Map ? options._candidateTiers : new Map();
  const tierTotals = {};
  const bookPositions = new Map();
  booksToProcess.forEach((book, idx) => {
    const tier = candidateTiers.get(book.id) || 'manual';
    tierTotals[tier] = (tierTotals[tier] || 0) + 1;
    const batchPos = tierTotals[tier];

    let poolDone = 0;
    let poolTotal = 0;
    if (tier === 'top' && topPoolSize > 0) {
      poolTotal = topPoolSize;
      poolDone = Math.min(topPoolSize, initialTopDone + batchPos);
    } else if (tier === 'recent' && recentPoolSize > 0) {
      poolTotal = recentPoolSize;
      poolDone = Math.min(recentPoolSize, initialRecentDone + batchPos);
    }

    const poolPercent =
      poolTotal > 0 ? (Math.round((poolDone / poolTotal) * 1000) / 10).toFixed(1) : '0.0';

    bookPositions.set(book.id, {
      order: idx + 1,
      tier,
      pos: batchPos,
      poolDone,
      poolTotal,
      poolPercent,
    });
  });

  const bookPrefix = (bookId) => {
    const p = bookPositions.get(bookId);
    if (!p) return '[Manual]';
    const label = TIER_LABELS[p.tier] || p.tier;
    const batchTag = `${label} ${p.pos}/${tierTotals[p.tier]}`;
    if (!options._manualRun && p.poolTotal > 0) {
      return `[${batchTag} · Pool: ${p.poolDone}/${p.poolTotal} (${p.poolPercent}%)]`;
    }
    return `[${batchTag}]`;
  };

  if (!options._manualRun && topPoolSize > 0) {
    let outOfWindowCount = 0;
    if (options._allQuotedIds instanceof Set) {
      for (const id of options._allQuotedIds) {
        if (!topPoolIds.has(id) && !recentPoolIds.has(id)) {
          outOfWindowCount++;
        }
      }
    }
    const banner = formatInitialPoolBanner({
      topPoolSize,
      topDone: initialTopDone,
      recentPoolSize,
      recentDone: initialRecentDone,
      batchTopCount: tierTotals['top'] || 0,
      batchRecentCount: tierTotals['recent'] || 0,
      totalBatchCount: booksToProcess.length,
      outOfWindowCount,
      textSource,
    });
    logger.log(banner);
  } else {
    logger.log(
      `📚 Bookarium Featured Quotes Sync\n  • Text Source:    ${formatTextSourceDescription()}`
    );
  }
  const recordBook = (book, fields) => {
    const p = bookPositions.get(book.id);
    summary.books.push({
      order: p ? p.order : booksToProcess.length + summary.books.length + 1,
      id: book.id,
      title: book.title || `Gutenberg Volume #${book.id}`,
      tier: p ? p.tier : candidateTiers.get(book.id) || 'manual',
      source: 'none',
      quoteCount: 0,
      existingQuoteCount: 0,
      ...fields,
    });
  };

  for (const missingId of options._missingIds || []) {
    logger.log(`[Not Found] #${missingId} is not in public.books — skipped.`);
    recordBook({ id: missingId, title: `Gutenberg Volume #${missingId}` }, { outcome: 'not-found' });
  }

  for (const skippedRow of options._skippedCopyrightRows || []) {
    const title = skippedRow.title || `Gutenberg Volume #${skippedRow.id}`;
    logger.log(`[Copyrighted] #${skippedRow.id} "${title}" is flagged as copyrighted — skipped.`);
    recordBook(skippedRow, { outcome: 'copyrighted' });
  }

  const shouldPrune = () => Boolean(options._popularPoolIds && supabase && !options._manualRun);

  const executePostBatchPrune = async () => {
    if (!shouldPrune()) return;
    // Strip internal `_quotedIds` cache from `fetchCandidateBooksFromSupabase` only if `_allQuotedIds`
    // wasn't fetched yet; when `_allQuotedIds` exists, prune passes it so no duplicate DB scan runs.
    const pruneOptions = {
      ...options,
      newlyQuotedIds,
      sleepFn,
    };
    delete pruneOptions._quotedIds;
    const pruneRes = await pruneOutOfWindowBookQuotes(
      supabase,
      options._popularPoolIds,
      pruneOptions,
      logger
    );
    summary.pruned = pruneRes.prunedCount;
    summary.pruneStats = {
      eligible: pruneRes.eligibleCount,
      purged: pruneRes.prunedCount,
      remaining: pruneRes.remainingBacklogCount,
      deferred: pruneRes.deferredCount,
      popularDeficit: pruneRes.popularDeficit,
    };
    for (const prunedEntry of pruneRes.prunedBooks || []) {
      recordBook(
        { id: prunedEntry.id, title: prunedEntry.title },
        {
          order: booksToProcess.length + summary.books.length + 1,
          tier: prunedEntry.cause,
          source: 'stored',
          outcome: 'pruned',
          quoteCount: 0,
          existingQuoteCount: 0,
          note:
            prunedEntry.cause === 'demoted-popular'
              ? 'left Top Popular pool'
              : 'aged past Rolling Recent cap',
        }
      );
    }
  };

  const finalizeRun = () => {
    if (options._popularPoolIds instanceof Set) {
      summary.progress = computeTierProgress({
        popularPoolIds: options._popularPoolIds,
        recentPoolIds: options._recentPoolIds,
        quotedIds: options._quotedIds,
        newlyQuotedIds,
        limit: options.limit,
      });
    }
    summary.report = formatRunReport(summary, {
      dryRun: options.dryRun,
      tierResolutionError: options._tierResolutionError,
      textSource,
    });
    logger.log(formatConsoleSummary(summary, { dryRun: options.dryRun }));
    if (summary.failed > 0) {
      const warnLog =
        typeof logger.warn === 'function'
          ? logger.warn.bind(logger)
          : typeof logger.error === 'function'
            ? logger.error.bind(logger)
            : console.warn;
      warnLog(
        `::warning::Featured quotes sync completed with ${summary.failed} failed volume(s) (${summary.updated} updated).`
      );
    }
    writeStepSummary(deps.stepSummaryPath, summary.report, logger);
    return summary;
  };

  if (booksToProcess.length === 0) {
    await executePostBatchPrune();
    logger.log(
      options._manualRun
        ? options._skippedCopyrightRows &&
          options._skippedCopyrightRows.length > 0 &&
          (!options._missingIds || options._missingIds.length === 0)
          ? 'All requested IDs are flagged as copyrighted — nothing to sync.'
          : 'None of the requested IDs are eligible or present in public.books — nothing to sync.'
        : 'All eligible books in the Two-Tier pool already have quotes — nothing to sync.'
    );
    return finalizeRun();
  }

  if (options.scheduleGate && supabase) {
    const jitterMs = computeRandomDelayMs(5, 35, deps.rng);
    logger.log(
      `[Schedule Gate] Randomized window (${scheduleGateElapsedHours}h) elapsed. Applying ${(
        jitterMs / 1000
      ).toFixed(2)}s startup jitter...`
    );
    await sleepFn(jitterMs);
  }

  async function saveQuotesToDatabase(book, quotesPayload) {
    summary.sqlStatements.push(buildSqlQuoteSeedStatement(book.id, quotesPayload));
    newlyQuotedIds.add(book.id);
    if (!options.dryRun && supabase) {
      const { error: updateErr } = await supabase
        .from('books')
        .update({
          quotes: quotesPayload,
          updated_at: new Date().toISOString(),
        })
        .eq('id', book.id);
      if (updateErr) throw new Error(updateErr.message);
    }
  }

  const progressThreshold =
    typeof deps.progressThreshold === 'number' ? deps.progressThreshold : 100;
  const useCondensedProgress = booksToProcess.length > progressThreshold;
  const batchStartMs = nowFn();
  let settledBooks = 0;
  const quotesProgress = createCliProgressReporter({
    enabled: useCondensedProgress,
    total: booksToProcess.length,
    ciPercentStep: 10,
    env,
    logger,
    nowFn,
    ...(deps.progressOptions || {}),
  });
  const emitEvent = (msg, level = 'log') => {
    if (useCondensedProgress) {
      quotesProgress.logEvent(msg, level);
    } else if (level === 'error' && typeof logger.error === 'function') {
      logger.error(msg);
    } else if (typeof logger.log === 'function') {
      logger.log(msg);
    }
  };
  const tickQuotesProgress = (force = false) => {
    if (!useCondensedProgress) return;
    settledBooks++;
    const elapsedSec = Math.max(0.001, (nowFn() - batchStartMs) / 1000);
    const pct = ((settledBooks / booksToProcess.length) * 100).toFixed(1).padStart(5);
    const eta = formatEtaSuffix(settledBooks, booksToProcess.length, elapsedSec);
    quotesProgress.update(
      settledBooks,
      `[${pct}% | ${settledBooks.toLocaleString()} / ${booksToProcess.length.toLocaleString()}] updated: ${summary.updated} · skipped: ${summary.skippedExisting} · r2-miss: ${summary.r2Missing} · err: ${summary.failed} · ${formatDuration(elapsedSec)}${eta}`,
      { force }
    );
  };

  async function persistExtractedBookQuotes(book, existingQuotes, rawText, source, waitedMs = 0) {
    const extracted = extractBookQuoteSpreads(rawText, book, options.targetCount);
    const mergedQuotes = mergeDistinctQuoteSpreads(existingQuotes, extracted, 16);
    const sourceLabel = describeQuoteSource(source);
    const waitSuffix = waitedMs > 0 ? ` · waited ${(waitedMs / 1000).toFixed(1)}s` : '';

    if (mergedQuotes.length === 0) {
      const sentinel = [buildSentinelQuoteSpread(book)];
      await saveQuotesToDatabase(book, sentinel);
      summary.sentinelMarked++;
      recordBook(book, {
        outcome: 'no-quotes',
        source,
        existingQuoteCount: existingQuotes.length,
      });
      emitEvent(
        `${bookPrefix(book.id)} #${book.id} "${book.title}": no quotes extractable, placeholder saved (source: ${sourceLabel}${waitSuffix}).`
      );
      tickQuotesProgress();
      return false;
    }

    await saveQuotesToDatabase(book, mergedQuotes);
    summary.updated++;
    const isRefresh = Boolean(options.force) && existingQuotes.length > 0;
    recordBook(book, {
      outcome: isRefresh ? 'refreshed' : 'updated',
      source,
      quoteCount: mergedQuotes.length,
      existingQuoteCount: existingQuotes.length,
    });
    if (useCondensedProgress) {
      tickQuotesProgress();
    } else {
      const detail = isRefresh
        ? `refreshed ${existingQuotes.length} → ${mergedQuotes.length} quotes (force)`
        : existingQuotes.length > 0
          ? `topped up ${existingQuotes.length} → ${mergedQuotes.length} quotes`
          : `${mergedQuotes.length} quotes saved`;
      logger.log(`${bookPrefix(book.id)} #${book.id} "${book.title}": ${detail} (source: ${sourceLabel}${waitSuffix}).`);
    }
    return true;
  }

  for (const book of booksToProcess) {
    summary.processed++;
    try {
      const existingQuotes = Array.isArray(book.quotes) ? book.quotes : [];
      if (existingQuotes.length >= 10 && !options.force) {
        summary.skippedExisting++;
        recordBook(book, {
          outcome: 'already-quoted',
          source: 'stored',
          quoteCount: existingQuotes.length,
          existingQuoteCount: existingQuotes.length,
        });
        if (useCondensedProgress) {
          tickQuotesProgress();
        } else {
          logger.log(
            `${bookPrefix(book.id)} #${book.id} "${book.title}": already has ${existingQuotes.length} quotes (stored), skipped.`
          );
        }
        continue;
      }

      const r2Res =
        typeof deps.fetchBookFromR2 === 'function'
          ? await deps.fetchBookFromR2(book.id)
          : await fetchBookTextFromR2(book.id, { env, fetchFn });
      if (
        r2Res &&
        r2Res.status === 'ok' &&
        typeof r2Res.text === 'string' &&
        r2Res.text.length <= MAX_BOOK_TEXT_BYTES &&
        r2Res.text.trim().length >= 500
      ) {
        summary.fromR2++;
        await persistExtractedBookQuotes(book, existingQuotes, r2Res.text, 'r2', 0);
      } else {
        summary.r2Missing++;
        recordBook(book, {
          outcome: 'r2-miss',
          source: 'none',
          existingQuoteCount: existingQuotes.length,
          note: 'r2-only mode',
        });
        if (useCondensedProgress) {
          tickQuotesProgress();
        } else {
          logger.log(
            `${bookPrefix(book.id)} #${book.id} "${book.title}": not cached in R2 (r2-only mode), skipped cleanly without writing placeholder.`
          );
        }
      }
    } catch (err) {
      summary.failed++;
      recordBook(book, { outcome: 'failed', note: err.message });
      emitEvent(`[Error] #${book.id} "${book.title}": ${err.message}`, 'error');
      tickQuotesProgress();
    }
  }

  quotesProgress.finish();
  await executePostBatchPrune();

  if (options.dryRun && summary.sqlStatements.length > 0 && deps.writeSeedFile !== false) {
    const seedPath = path.resolve(__dirname, '..', 'supabase', 'seed_quotes.sql');
    const header = [
      '-- Bookarium Idempotent Featured Quotes Seed (Generated by scripts/sync-featured-quotes.js --dry-run)',
      "ALTER TABLE public.books ADD COLUMN IF NOT EXISTS quotes JSONB NOT NULL DEFAULT '[]'::jsonb;",
      '',
      ...summary.sqlStatements,
      '',
    ].join('\n');
    fs.writeFileSync(seedPath, header, 'utf8');
  }

  return finalizeRun();
}

function printUsageGuide(logger = console) {
  logger.log(`
Bookarium Featured Quotes Synchronization Engine
==============================================
Maintains the Two-Tier Bounded Quote Pool (500 Popular + 64 Recent) in public.books.quotes.

Options:
  --source=MODE         Text retrieval mode: r2 (Cloudflare R2 only, 0s delay; auto maps to r2)
  --limit=N             Max candidate volumes to process (default: 50)
  --popular-pool=N      Popular tier target cap (default: 500)
  --recent-pool=N       Rolling recent tier target cap (default: 64)
  --max-prune=N         Max out-of-window volumes to prune per run (default: 2000)
  --target-count=N      Target quotes per book between 10 and 16 (default: 14)
  --ids=1342,84         Comma-separated Gutenberg IDs for targeted backfill
  --diff-file=PATH      Optional quote-diff.json handoff emitted by sync-gutenberg-catalog.js
  --schedule-gate       Enforce randomized inter-run wait interval when scheduled directly
  --force               Overwrite quotes even on already-populated books
  --dry-run             Simulate extraction without writing to Supabase
  --help, -h            Show this help message
`);
}

function shouldFailFeaturedQuotesRun(summary = {}) {
  if (!summary || summary.skippedByScheduleGate) return false;
  const failed = typeof summary.failed === 'number' ? summary.failed : 0;
  if (failed <= 0) return false;
  const updated = typeof summary.updated === 'number' ? summary.updated : 0;
  if (updated === 0) return true;
  const attempted = updated + failed;
  return attempted >= 5 && failed / attempted >= 0.5;
}

/* v8 ignore start */
if (require.main === module) {
  const cliOptions = parseCliArgs(process.argv.slice(2));
  if (cliOptions.help) {
    printUsageGuide();
    process.exit(0);
  }
  runFeaturedQuotesSync(cliOptions, { stepSummaryPath: process.env.GITHUB_STEP_SUMMARY })
    .then((res) => {
      if (process.env.GITHUB_OUTPUT && !cliOptions.dryRun) {
        const quotesMutated = Boolean(
          res && ((res.updated || 0) > 0 || (res.pruned || 0) > 0)
        );
        try {
          fs.appendFileSync(
            process.env.GITHUB_OUTPUT,
            `quotes_mutated=${quotesMutated ? 'true' : 'false'}\n`,
            'utf8'
          );
        } catch {
          // Non-blocking GITHUB_OUTPUT write
        }
      }
      process.exit(shouldFailFeaturedQuotesRun(res) ? 1 : 0);
    })
    .catch((err) => {
      console.error(`Fatal error in sync-featured-quotes: ${err.message}`);
      process.exit(1);
    });
}
/* v8 ignore stop */

module.exports = {
  QUOTE_TEXT_SOURCES,
  normalizeQuoteTextSource,
  DEFAULT_POPULAR_POOL_SIZE,
  DEFAULT_RECENT_POOL_SIZE,
  DEFAULT_RECENT_BATCH_RATIO,
  DEFAULT_MAX_PRUNE_PER_RUN,
  MAX_BOOK_TEXT_BYTES,
  PRIORITY_HERO_BOOK_IDS,
  loadEnv,
  parseCliArgs,
  computeRandomDelayMs,
  computeScheduleWindowMs,
  evaluateScheduleGate,
  stripBoilerplateAndSplitParagraphs,
  wrapCleanQuote,
  extractBookQuoteSpreads,
  buildSentinelQuoteSpread,
  mergeDistinctQuoteSpreads,
  buildSqlQuoteSeedStatement,
  fetchQuotedBookIds,
  fetchAllQuotedBookIds,
  resolveBookMetadataByIds,
  blendTwoTierCandidates,
  computeOutOfWindowPrunePlan,
  pruneOutOfWindowBookQuotes,
  scanTwoTierPools,
  resolveManualRunTiers,
  computeTierProgress,
  describeQuoteSource,
  formatTextSourceDescription,
  formatInitialPoolBanner,
  formatRunReport,
  formatConsoleSummary,
  writeStepSummary,
  loadQuoteDiffFile,
  fetchCandidateBooksFromSupabase,
  printUsageGuide,
  shouldFailFeaturedQuotesRun,
  runFeaturedQuotesSync,
};
