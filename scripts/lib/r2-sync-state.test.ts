// @vitest-environment node
import zlib from 'zlib';
import { createRequire } from 'module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const stateLib = require('./r2-sync-state');

const TEST_CONFIG = {
  accountId: '0123456789abcdef0123456789abcdef',
  bucketName: 'bookarium-test-bucket',
  accessKeyId: 'test-access-key',
  secretAccessKey: 'test-secret-key',
  endpointUrl: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com',
};

describe('scripts/lib/r2-sync-state', () => {
  it('matches valid book object keys and rejects unrelated prefixes', () => {
    expect(stateLib.BOOK_OBJECT_KEY_REGEX.test('books/1342.txt.gz')).toBe(true);
    expect(stateLib.BOOK_OBJECT_KEY_REGEX.test('books/1342.epub')).toBe(true);
    expect(stateLib.BOOK_OBJECT_KEY_REGEX.test('books/1342.html.zip')).toBe(true);
    expect(stateLib.BOOK_OBJECT_KEY_REGEX.test('covers/1342.jpg')).toBe(false);
  });

  it('prunes expired entries, union-merges maps, and clears cooldowns cleanly', () => {
    const nowMs = Date.parse('2026-12-01T00:00:00.000Z');
    const freshIso = '2026-11-25T00:00:00.000Z';
    const staleIso = '2026-01-01T00:00:00.000Z';

    const pruned = stateLib.pruneExpiredStateEntries({ '1': freshIso, '2': staleIso }, nowMs, 90);
    expect(pruned).toEqual({ entries: { '1': freshIso }, pruned: 1 });

    const mergedMaps = stateLib.mergeMissingTimestampMaps(
      { '1': freshIso, '2': freshIso },
      { '2': '2026-11-28T00:00:00.000Z', '3': freshIso },
      new Set(['1'])
    );
    expect(mergedMaps).toEqual({ '2': '2026-11-28T00:00:00.000Z', '3': freshIso });

    const state = { missingTexts: { '10': freshIso }, oversizedTexts: { '10': freshIso }, unrecoverableTexts: {} };
    stateLib.clearBookTextCooldowns(state, { texts: new Set(), covers: new Set() }, '10');
    expect(state.missingTexts).toEqual({});
    expect(state.oversizedTexts).toEqual({});
  });

  it('reads gzipped sync state from R2 and handles missing/error responses safely', async () => {
    const nowMs = Date.parse('2026-12-01T00:00:00.000Z');
    const payload = zlib.gzipSync(
      JSON.stringify({
        missingTexts: { '1342': '2026-11-25T00:00:00.000Z' },
        missingCovers: {},
      })
    );
    const loaded = await stateLib.readR2SyncState(TEST_CONFIG, {
      nowMs,
      fetchFn: vi.fn().mockResolvedValue(new Response(payload, { status: 200 })),
    });
    expect(loaded.missingTexts['1342']).toBe('2026-11-25T00:00:00.000Z');

    const failed = await stateLib.readR2SyncState(TEST_CONFIG, {
      nowMs,
      fetchFn: vi.fn().mockResolvedValue(new Response('err', { status: 500 })),
    });
    expect(failed.readFailed).toBe(true);
  });
});
