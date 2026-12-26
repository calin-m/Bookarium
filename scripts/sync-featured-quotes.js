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
 * @scope Bounded Two-Tier quote extraction orchestrator delegating extraction, pool windowing, and reporting to `scripts/lib/quotes/{quote-extractor,quote-pool-window,quote-reporting}.js` to maintain the `Top 500 Popular + Rolling 64 Most Recent` JSONB spread pool in `public.books.quotes`.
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
  loadEnv,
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
const {
  stripBoilerplateAndSplitParagraphs,
  wrapCleanQuote,
  extractBookQuoteSpreads,
  buildSentinelQuoteSpread,
  mergeDistinctQuoteSpreads,
  buildSqlQuoteSeedStatement,
} = require('./lib/quotes/quote-extractor');
const {
  computeRandomDelayMs,
  computeScheduleWindowMs,
  evaluateScheduleGate,
  fetchQuotedBookIds,
  fetchAllQuotedBookIds,
  resolveBookMetadataByIds,
  blendTwoTierCandidates,
  computeOutOfWindowPrunePlan,
  pruneOutOfWindowBookQuotes,
  scanTwoTierPools,
  resolveManualRunTiers,
  loadQuoteDiffFile,
  fetchCandidateBooksFromSupabase,
} = require('./lib/quotes/quote-pool-window');
const {
  TIER_LABELS,
  computeTierProgress,
  formatTextSourceDescription,
  formatInitialPoolBanner,
  describeQuoteSource,
  formatRunReport,
  formatConsoleSummary,
  writeStepSummary,
  printUsageGuide,
  shouldFailFeaturedQuotesRun,
} = require('./lib/quotes/quote-reporting');

const DEFAULT_POPULAR_POOL_SIZE = 500;
const DEFAULT_RECENT_POOL_SIZE = 64;
const DEFAULT_RECENT_BATCH_RATIO = 0.2;
// Retained directly here for runtime-spec-extractor.js AST literal verification (Lock #1).
const DEFAULT_MAX_PRUNE_PER_RUN = 2000;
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
