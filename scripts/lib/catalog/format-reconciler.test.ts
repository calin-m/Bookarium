// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const reconciler = require('./format-reconciler');
const snapshotCache = require('./snapshot-cache');

describe('scripts/lib/catalog/format-reconciler', () => {
  it('returns null cleanly when R2 credentials are unset', async () => {
    const result = await reconciler.fetchR2FormatSignals({}, null);
    expect(result).toBeNull();
  });

  it('writes escaped Post-R2 Format Reconciliation summary markdown', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-fmt-rec-'));
    try {
      const summaryPath = path.join(tmpDir, 'summary.md');
      const ok = reconciler.appendFormatReconciliationStepSummary(
        {
          updated: 2,
          formatCounts: { txt: 1, epub: 1, html_zip: 0, none: 0 },
          dbUpdated: 2,
          cachePatched: 1,
          finalCacheSha256: 'abc|def',
        },
        { stepSummaryPath: summaryPath }
      );
      expect(ok).toBe(true);
      const md = fs.readFileSync(summaryPath, 'utf8');
      expect(md).toContain('## 🔄 Post-R2 Format Reconciliation');
      expect(md).toContain('abc\\|def');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('reconciles fallback content_format updates in Supabase and snapshot cache', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-fmt-db-'));
    try {
      const reportPath = path.join(tmpDir, 'report.json');
      const cachePath = path.join(tmpDir, 'cache.json.gz');
      fs.writeFileSync(
        reportPath,
        JSON.stringify({ formats: [{ id: 1342, content_format: 'epub' }] }),
        'utf8'
      );
      snapshotCache.saveCatalogSnapshotCache(
        cachePath,
        new Map([[1342, { id: 1342, title: 'Pride', content_format: 'txt', copyright: false }]]),
        [1342],
        { minCatalogSize: 1, logger: null }
      );
      const inFn = vi.fn().mockResolvedValue({ error: null });
      const update = vi.fn(() => ({ in: inFn }));
      const supabase = { from: vi.fn(() => ({ update })) };

      const res = await reconciler.reconcileFormatsFromReport(reportPath, {
        supabase,
        cacheFilePath: cachePath,
        requireChecksum: true,
        minCatalogSize: 1,
        logger: null,
      });
      expect(res.updated).toBe(1);
      expect(res.dbUpdated).toBe(1);
      expect(res.cachePatched).toBe(1);
      expect(update).toHaveBeenCalledWith({ content_format: 'epub' });
      expect(inFn).toHaveBeenCalledWith('id', [1342]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
