// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const reporting = require('./quote-reporting');

describe('scripts/lib/quotes/quote-reporting', () => {
  it('computes tier progress and formats source/count labels', () => {
    const progress = reporting.computeTierProgress({
      popularPoolIds: new Set([1, 2]),
      recentPoolIds: new Set([2, 3]),
      quotedIds: new Set([1, 2]),
      newlyQuotedIds: new Set(),
      limit: 50,
    });
    expect(progress.total.pool).toBe(3);
    expect(progress.total.doneNow).toBe(2);
    expect(reporting.describeQuoteSource('r2')).toBe('Cloudflare R2');
    expect(reporting.describeQuoteCounts({ existingQuoteCount: 0, quoteCount: 14, outcome: 'updated' })).toContain('14');
    expect(reporting.formatTextSourceDescription()).toContain('R2');
  });

  it('enforces shouldFailFeaturedQuotesRun thresholds accurately', () => {
    expect(reporting.shouldFailFeaturedQuotesRun({ skippedByScheduleGate: true, failed: 10, updated: 0 })).toBe(false);
    expect(reporting.shouldFailFeaturedQuotesRun({ failed: 1, updated: 0 })).toBe(true);
    expect(reporting.shouldFailFeaturedQuotesRun({ failed: 1, updated: 9 })).toBe(false);
    expect(reporting.shouldFailFeaturedQuotesRun({ failed: 3, updated: 2 })).toBe(true);
  });

  it('formats run reports, console summaries, usage guide, and writes step summaries', () => {
    const lines: string[] = [];
    reporting.printUsageGuide({ log: (m: string) => lines.push(m) });
    expect(lines.join('\n')).toContain('--source=MODE');

    const banner = reporting.formatInitialPoolBanner({
      topPoolSize: 10,
      topDone: 5,
      recentPoolSize: 2,
      recentDone: 2,
      batchTopCount: 5,
      batchRecentCount: 0,
      totalBatchCount: 5,
    });
    expect(banner).toContain('5/10');

    const summary = {
      dryRun: false,
      updated: 1,
      skipped: 0,
      failed: 0,
      pruned: 0,
      fromR2: 1,
      r2Missing: 0,
      books: [{ order: 1, id: 1342, title: 'Pride|Prejudice', tier: 'top', outcome: 'updated', source: 'r2', existingQuoteCount: 0, finalQuoteCount: 14 }],
    };
    const md = reporting.formatRunReport(summary);
    expect(md).toContain('Pride\\|Prejudice');
    expect(reporting.formatConsoleSummary(summary)).toContain('1');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-qrep-'));
    try {
      const file = path.join(tmpDir, 'summary.md');
      reporting.writeStepSummary(file, md);
      expect(fs.readFileSync(file, 'utf8')).toContain('Pride\\|Prejudice');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
