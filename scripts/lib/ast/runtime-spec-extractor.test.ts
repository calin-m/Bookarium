// @vitest-environment node
import path from 'path';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { extractRuntimeSpecConstants } = require('./runtime-spec-extractor.js');

const repoRoot = path.resolve(__dirname, '../../..');

describe('scripts/lib/ast/runtime-spec-extractor', () => {
  it('extracts live repository runtime specs with zero missing constants', () => {
    const spec = extractRuntimeSpecConstants(repoRoot);
    expect(spec.missingRuntimeConstants).toEqual([]);
    expect(spec.queryLimits.maxCatalogOffset).toBe(48_000);
    expect(spec.epub.maxCompressedMb).toBe(25);
    expect(spec.epub.maxUnpackedMb).toBe(64);
    expect(spec.caches.offlineDbName).toBe('BookariumOfflineDB');
    expect(spec.caches.maxCachedCovers).toBe(300);
  });

  it('returns bounded defaults cleanly on empty temp root', () => {
    const emptySpec = extractRuntimeSpecConstants(path.join(repoRoot, 'nonexistent-fixture-dir'));
    expect(emptySpec.epub.maxCompressedMb).toBe(25);
    expect(emptySpec.caches.offlineDbVersion).toBe(2);
    expect(Array.isArray(emptySpec.missingRuntimeConstants)).toBe(true);
  });
});
