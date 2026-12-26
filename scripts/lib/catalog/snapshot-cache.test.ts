// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const snapshotCache = require('./snapshot-cache');

describe('scripts/lib/catalog/snapshot-cache', () => {
  it('computes SHA-256 digests, parses sidecars, and compares timing-safely', () => {
    const digest = snapshotCache.computeSha256Hex(Buffer.from('bookarium'));
    expect(snapshotCache.parseSha256SidecarText(`${digest}  gutenberg-catalog-cache.json.gz\n`)).toBe(digest);
    expect(snapshotCache.isSha256TimingSafeEqual(digest, digest)).toBe(true);
    expect(snapshotCache.isSha256TimingSafeEqual(digest, '0'.repeat(64))).toBe(false);
  });

  it('round-trips catalog snapshot cache with checksum verification', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-snap-'));
    try {
      const cachePath = path.join(tmpDir, 'catalog.json.gz');
      const booksById = new Map([
        [
          1342,
          snapshotCache.extractCacheableBookRecord({
            id: 1342,
            title: 'Pride and Prejudice',
            download_count: 50000,
            copyright: false,
            content_format: 'txt',
          }),
        ],
      ]);
      const saved = snapshotCache.saveCatalogSnapshotCache(cachePath, booksById, [1342], {
        minCatalogSize: 1,
        logger: null,
      });
      expect(saved.sha256).toMatch(/^[0-9a-f]{64}$/);

      const loaded = snapshotCache.loadCatalogSnapshotCache(cachePath, {
        requireChecksum: true,
        logger: null,
      });
      expect(loaded.loaded).toBe(true);
      expect(loaded.booksById.get(1342)?.title).toBe('Pride and Prejudice');
      expect(Array.from(loaded.candidatePoolIds)).toEqual([1342]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('computes Two-Tier quote pool promoted and demoted IDs', () => {
    const booksById = new Map([
      [1342, { id: 1342, download_count: 50000, copyright: false, content_format: 'txt' }],
      [84, { id: 84, download_count: 40000, copyright: false, content_format: 'txt' }],
      [999, { id: 999, download_count: 5, copyright: true, content_format: 'txt' }],
    ]);
    const diff = snapshotCache.computeCatalogQuotePoolDiff(booksById, [84, 777], {
      popularPoolSize: 2,
      recentPoolSize: 1,
      logger: null,
    });
    expect(diff.promotedIds).toContain(1342);
    expect(diff.demotedIds).toContain(777);
    expect(diff.candidatePoolIds).not.toContain(999);
  });
});
