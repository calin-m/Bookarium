/**
 * @module scripts/lib/quotes/quote-reporting
 * @scope Progress labels, initial pool banners, Markdown `$GITHUB_STEP_SUMMARY` tables, console summaries, usage help, and failure gating extracted from `scripts/sync-featured-quotes.js`: `TIER_LABELS`, `OUTCOME_LABELS`, `computeTierProgress`, `formatTextSourceDescription`, `formatInitialPoolBanner`, `describeQuoteSource`, `describeQuoteCounts`, `formatRunReport`, `formatConsoleSummary`, `writeStepSummary`, `printUsageGuide`, `shouldFailFeaturedQuotesRun`.
 * @invariant Leaf module with zero sibling imports and zero `child_process`; reuses `escapeMarkdownCell` and `appendStepSummaryBestEffort` from `../cli-common` and fails non-zero via `shouldFailFeaturedQuotesRun` when `failed > 0 && (updated === 0 || failed / (updated + failed) >= 0.5)`.
 * @rationale Separates presentation, progress formatting, and exit-status policy from R2 retrieval and Supabase mutation orchestration.
 * @adr ADR-074, ADR-080, ADR-081, ADR-083, ADR-084
 */

const fs = require('fs');
const { escapeMarkdownCell, appendStepSummaryBestEffort } = require('../cli-common');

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

module.exports = {
  TIER_LABELS,
  OUTCOME_LABELS,
  computeTierProgress,
  formatTextSourceDescription,
  formatInitialPoolBanner,
  describeQuoteSource,
  describeQuoteCounts,
  formatRunReport,
  formatConsoleSummary,
  writeStepSummary,
  printUsageGuide,
  shouldFailFeaturedQuotesRun,
};
