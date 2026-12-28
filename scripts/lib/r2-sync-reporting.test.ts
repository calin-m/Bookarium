// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const reporting = require('./r2-sync-reporting');

describe('scripts/lib/r2-sync-reporting', () => {
  it('compacts titles and summarizes active format modes', () => {
    expect(reporting.formatCompactBookTitle('  Hello\n\tWorld  ', 20)).toBe('Hello World');
    expect(reporting.formatCompactBookTitle('A'.repeat(60), 10).length).toBe(10);
    expect(reporting.formatActiveFormatsSummary({ syncBooks: false })).toBe('covers-only');
    expect(
      reporting.formatActiveFormatsSummary({ syncBooks: true, formats: new Set(['txt']), autoFallback: true })
    ).toBe('txt + auto-fallback (epub, html_zip)');
  });

  it('enforces failure-ratio threshold via shouldFailR2SyncRun', () => {
    expect(reporting.shouldFailR2SyncRun({ failedCount: 0, textsUploaded: 0 })).toBe(false);
    expect(reporting.shouldFailR2SyncRun({ failedCount: 3, textsUploaded: 0 })).toBe(true);
    expect(reporting.shouldFailR2SyncRun({ failedCount: 2, textsUploaded: 8 })).toBe(false);
    expect(reporting.shouldFailR2SyncRun({ failedCount: 3, textsUploaded: 2 })).toBe(true);
    expect(reporting.shouldFailR2SyncRun({ failedCount: 1, epubsDeleted: 4, htmlZipsDeleted: 1 })).toBe(false);
  });

  it('formats coverage banner, run report, console summary, and appends step summary', () => {
    const banner = reporting.formatR2CoverageBanner(
      {
        eligibleBookCount: 90,
        existingTextsCount: 50,
        existingEpubsCount: 20,
        existingHtmlZipsCount: 10,
        existingCoversCount: 60,
        totalMissingTexts: 10,
        cooldownSkippedTexts: 0,
        totalMissingCovers: 30,
        cooldownSkippedCovers: 0,
        copyrightedDeleteCount: 0,
        withdrawnCandidateCount: 0,
        uploadQueue: [{ id: 1342 }],
        queuedTextsCount: 1,
        queuedCoversCount: 0,
        queuedRichFallbackCount: 0,
      },
      { engine: 'rsync', rsyncHostOrder: ['ftp.ibiblio.org'] }
    );
    expect(banner).toContain('Cloudflare R2 Inventory Status');

    const report = reporting.formatR2RunReport({
      mode: 'rsync',
      catalogSource: 'snapshot',
      eligibleBookCount: 90,
      existingTextsBefore: 50,
      existingCoversBefore: 60,
      textsUploaded: 1,
      epubsUploaded: 0,
      htmlZipsUploaded: 0,
      coversUploaded: 1,
      textsDeleted: 0,
      coversDeleted: 0,
      knownMissingTextsCount: 0,
      knownMissingCoversCount: 0,
      missingTextsRecorded: 0,
      missingCoversRecorded: 0,
      skippedCopyrightCount: 0,
      deletedCopyrightedCount: 0,
      deletedWithdrawnCount: 0,
      r2ApiCalls: 5,
      elapsedSeconds: 1.5,
      failedCount: 0,
      changedBooks: [{ id: 1342, title: 'Pride|Prejudice', action: 'uploaded', asset: 'txt' }],
    });
    expect(report).toContain('Pride\\|Prejudice');

    const line = reporting.formatR2ConsoleSummary({
      textsUploaded: 1,
      coversUploaded: 1,
      textsDeleted: 0,
      coversDeleted: 0,
      knownMissingTextsCount: 0,
      knownMissingCoversCount: 0,
      r2ApiCalls: 5,
      elapsedSeconds: 1.5,
      failedCount: 0,
    });
    expect(typeof line).toBe('string');
    expect(line.length).toBeGreaterThan(0);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-r2-rep-'));
    try {
      const p = path.join(tmpDir, 'summary.md');
      reporting.appendR2StepSummary(p, report);
      expect(fs.readFileSync(p, 'utf8')).toContain('Pride\\|Prejudice');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
