/**
 * @module scripts/lib/r2-sync-reporting
 * @scope Failure-ratio gating, bucket coverage banners, console summaries, and Markdown `$GITHUB_STEP_SUMMARY` formatters extracted from `scripts/sync-r2-assets.js`: `R2_MIN_ATTEMPTS_FOR_RATIO_FAIL`, `R2_MAX_FAILURE_RATIO`, `FULL_LEDGER_THRESHOLD`, `BULK_LEDGER_PREVIEW_ROWS`, `formatCompactBookTitle`, `formatActiveFormatsSummary`, `shouldFailR2SyncRun`, `formatR2CoverageBanner`, `formatR2RunReport`, `formatR2ConsoleSummary`, `appendR2StepSummary`.
 * @invariant Leaf module with zero sibling imports and zero `exec`/`execSync`; sanitizes all dynamic cells in Markdown reports via `escapeMarkdownCell` and fails non-zero via `shouldFailR2SyncRun` on total or `>= 50%` infrastructure failures across `>= 5` attempts.
 * @rationale Separates telemetry presentation and exit-status gating from SigV4 transport and `rsync` batch orchestration.
 * @adr ADR-080, ADR-083, ADR-084, ADR-085, ADR-089
 */

const fs = require('fs');
const { escapeMarkdownCell, appendStepSummary } = require('./cli-common');

const R2_MIN_ATTEMPTS_FOR_RATIO_FAIL = 5;
const R2_MAX_FAILURE_RATIO = 0.5;
const FULL_LEDGER_THRESHOLD = 100;
const BULK_LEDGER_PREVIEW_ROWS = 50;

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
    (summary.epubsDeleted || 0) +
    (summary.htmlZipsDeleted || 0) +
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

module.exports = {
  R2_MIN_ATTEMPTS_FOR_RATIO_FAIL,
  R2_MAX_FAILURE_RATIO,
  FULL_LEDGER_THRESHOLD,
  BULK_LEDGER_PREVIEW_ROWS,
  formatCompactBookTitle,
  formatActiveFormatsSummary,
  shouldFailR2SyncRun,
  formatR2CoverageBanner,
  formatR2RunReport,
  formatR2ConsoleSummary,
  appendR2StepSummary,
};
