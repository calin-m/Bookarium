// @vitest-environment node
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const planner = require('./r2-delta-planner');

describe('scripts/lib/r2-delta-planner', () => {
  it('evaluates PG rich-fallback eligibility accurately', () => {
    expect(planner.hasEligiblePgRichFallback({ allowEpub: true, allowHtmlZip: false, pgFormats: ['txt', 'epub'] })).toBe(true);
    expect(planner.hasEligiblePgRichFallback({ allowEpub: true, allowHtmlZip: false, pgFormats: ['txt'] })).toBe(false);
    expect(planner.hasEligiblePgRichFallback({ allowEpub: false, allowHtmlZip: true, pgFormats: ['html_zip'] })).toBe(true);
    expect(planner.hasEligiblePgRichFallback(null)).toBe(false);
  });

  it('reads checksum-verified gzipped catalog snapshot files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-r2-plan-'));
    try {
      const snapPath = path.join(tmpDir, 'catalog.json.gz');
      const gz = zlib.gzipSync(
        JSON.stringify({
          books: [{ id: 1342, title: 'Pride and Prejudice', download_count: 50000, copyright: false }],
        })
      );
      fs.writeFileSync(snapPath, gz);
      const digest = crypto.createHash('sha256').update(gz).digest('hex');
      fs.writeFileSync(`${snapPath}.sha256`, `${digest}  catalog.json.gz\n`, 'utf8');

      const books = planner.readCatalogSnapshotFile(snapPath, fs, null, { requireChecksum: true });
      expect(books).toHaveLength(1);
      expect(books[0].id).toBe(1342);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prioritizes hero classics, excludes copyrighted uploads, and enforces prune floor', () => {
    const plan = planner.buildR2DeltaPlan({
      books: [
        { id: 1342, title: 'Pride', download_count: 100, copyright: false, pg_formats: ['txt'] },
        { id: 99999, title: 'Copyrighted', download_count: 999999, copyright: true, pg_formats: ['txt'] },
      ],
      existingBookIds: new Set([99999, 88888]),
      existingTxtIds: new Set([99999, 88888]),
      existingEpubIds: new Set(),
      existingHtmlZipIds: new Set(),
      existingBookKeysById: new Map([
        [99999, ['books/99999.txt.gz']],
        [88888, ['books/88888.txt.gz']],
      ]),
      existingCoverIds: new Set(),
      syncState: { missingTexts: {}, missingCovers: {}, oversizedTexts: {}, unrecoverableTexts: {} },
      options: { syncBooks: true, syncCovers: false, formats: new Set(['txt']), autoFallback: true },
      isFullCatalog: false,
    });
    expect(plan.uploadQueue.map((item: { id: number }) => item.id)).toEqual([1342]);
    expect(plan.copyrightedDeleteCount).toBe(1);
    expect(plan.withdrawnCandidateCount).toBe(0);
  });

  it('exports aligned 256 MiB MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES ceiling', () => {
    expect(planner.MAX_CATALOG_SNAPSHOT_UNCOMPRESSED_BYTES).toBe(256 * 1024 * 1024);
  });
});
