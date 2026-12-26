// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const poolWindow = require('./quote-pool-window');

describe('scripts/lib/quotes/quote-pool-window', () => {
  it('computes bounded random delays and schedule windows', () => {
    expect(poolWindow.computeRandomDelayMs(8, 16, () => 0)).toBe(8000);
    expect(poolWindow.computeRandomDelayMs(8, 16, () => 1)).toBe(16000);
    const ms = poolWindow.computeScheduleWindowMs('2026-12-25T00:00:00.000Z', 1, 2);
    expect(ms).toBeGreaterThanOrEqual(3_600_000);
    expect(ms).toBeLessThanOrEqual(7_200_000);
  });

  it('blends Two-Tier candidates without overlap and plans Option-A out-of-window pruning', () => {
    const popular = [
      { id: 1, title: 'Pop 1', download_count: 1000 },
      { id: 2, title: 'Pop 2', download_count: 900 },
    ];
    const recent = [
      { id: 2, title: 'Overlap', download_count: 900 },
      { id: 3, title: 'Rec 3', download_count: 10 },
    ];
    const blended = poolWindow.blendTwoTierCandidates(popular, recent, {
      limit: 3,
      popularPoolSize: 2,
      recentPoolSize: 2,
      quotedIds: new Set(),
    });
    const ids = blended.candidates.map((b: { id: number }) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(1);
    expect(ids).toContain(3);

    const prunePlan = poolWindow.computeOutOfWindowPrunePlan({
      currentQuotedIds: new Set([1, 2, 99]),
      popularPoolIds: new Set([1, 2]),
      minRecentHorizonId: 1000,
      maxPrunePerRun: 10,
    });
    expect(prunePlan.staleIds).toEqual([99]);
  });

  it('loads quote-diff.json files cleanly', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-qdiff-'));
    try {
      const diffPath = path.join(tmpDir, 'quote-diff.json');
      fs.writeFileSync(
        diffPath,
        JSON.stringify({
          candidatePoolIds: [1342, 84],
          promotedIds: [1342],
          demotedIds: [999],
        }),
        'utf8'
      );
      const parsed = poolWindow.loadQuoteDiffFile(diffPath);
      expect(parsed.candidatePoolIds).toEqual([1342, 84]);
      expect(parsed.promotedIds).toEqual([1342]);
      expect(parsed.demotedIds).toEqual([999]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
