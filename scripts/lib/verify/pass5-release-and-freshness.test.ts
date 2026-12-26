// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pass5Rel = require('./pass5-release-and-freshness.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-p5-rel-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/verify/pass5-release-and-freshness', () => {
  it('compares SemVer strings accurately', () => {
    expect(pass5Rel.compareSemVer('2.9.195', '2.9.194')).toBeGreaterThan(0);
    expect(pass5Rel.compareSemVer('v2.9.194', '2.9.194')).toBe(0);
    expect(pass5Rel.compareSemVer('2.9.10', '2.10.0')).toBeLessThan(0);
  });

  it('handles non-git temp directories gracefully in freshness & release gates', () => {
    const dir = makeTmpDir();
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.0.0', scripts: {} }));
    fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n');

    expect(Array.isArray(pass5Rel.validateWorkingTreeFreshness(dir))).toBe(true);
    const releaseViolations = pass5Rel.validateReleaseAndParityGates(dir, {
      decisionsCorpus: { validAdrSet: new Set(), latestAdrId: null },
    });
    expect(Array.isArray(releaseViolations)).toBe(true);
  });
});
