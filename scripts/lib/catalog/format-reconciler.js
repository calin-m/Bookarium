/**
 * @module scripts/lib/catalog/format-reconciler
 * @scope Live R2 format signal inspection, post-R2 `content_format` DB/snapshot reconciliation, and Markdown step-summary reporting extracted from `scripts/sync-gutenberg-catalog.js`: `appendFormatReconciliationStepSummary`, `fetchR2FormatSignals`, `reconcileFormatsFromReport`.
 * @invariant Layer-1 helper importing downward only from `../cli-common`, `../r2-sigv4`, and `./snapshot-cache`; enforces bounded 8 MiB `_meta/r2-sync-state.json.gz` reads, `escapeMarkdownCell` sanitization on `$GITHUB_STEP_SUMMARY` writes, and fail-closed `assertValidR2ConfigIfPresent` config checks.
 * @rationale Separates post-R2 reconciliation from streaming catalog feed acquisition while preserving identical DB and snapshot patching behavior.
 * @adr ADR-080, ADR-083, ADR-084, ADR-085, ADR-089
 */

const fs = require('fs');
const zlib = require('zlib');
const { escapeMarkdownCell, appendStepSummary } = require('../cli-common');
const {
  assertValidR2ConfigIfPresent,
  listR2PrefixKeys,
  signR2Request,
  fetchR2WithTimeout,
  readBoundedBuffer,
} = require('../r2-sigv4');
const {
  loadCatalogSnapshotCache,
  saveCatalogSnapshotCache,
} = require('./snapshot-cache');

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

module.exports = {
  appendFormatReconciliationStepSummary,
  fetchR2FormatSignals,
  reconcileFormatsFromReport,
};
