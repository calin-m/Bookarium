// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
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

  it('allows ## [Unreleased] above SemVer header, full-changelog ADR citation across MINOR bumps, and no hardcoded patch strings in workflow/issue template', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.github', 'ISSUE_TEMPLATE'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ version: '2.10.0', scripts: {} })
    );
    fs.writeFileSync(
      path.join(dir, 'package-lock.json'),
      JSON.stringify({ version: '2.10.0', packages: { '': { version: '2.10.0' } } })
    );
    fs.writeFileSync(
      path.join(dir, 'CHANGELOG.md'),
      [
        '# Changelog',
        '',
        '## [Unreleased]',
        '### Added',
        '- Pending feature.',
        '',
        '## [2.10.0] - 2026-12-27',
        '### Changed',
        '- Minor release entry.',
        '',
        '## [2.9.205] - 2026-12-26',
        '### Added',
        '- Prior feature (`ADR-093`).',
      ].join('\n')
    );
    fs.writeFileSync(
      path.join(dir, '.github', 'workflows', 'release.yml'),
      'name: Release\n# no hardcoded patch version\n'
    );
    fs.writeFileSync(
      path.join(dir, '.github', 'ISSUE_TEMPLATE', 'bug_report.yml'),
      'placeholder: "e.g. v2.x, latest master, or your deployed URL"\n'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'GITHUB_ACTIONS.md'),
      '# GitHub Actions\nNo hardcoded patch default.\n'
    );

    const violations = pass5Rel.validateReleaseAndParityGates(dir, {
      decisionsCorpus: { validAdrSet: new Set(['ADR-093']), latestAdrId: 'ADR-093' },
    });

    expect(
      violations.filter((v: string) =>
        /CHANGELOG\.md|release\.yml|bug_report\.yml|GITHUB_ACTIONS\.md|ADR-093|targetMinVersion/i.test(v)
      )
    ).toEqual([]);
  });

  it('downgrades Gate 7 changelog drift to advisory when advisoryOnly is true', () => {
    const dir = makeTmpDir();
    execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'README.md'), '# Demo\n');
    execFileSync('git', ['add', 'README.md'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
    fs.writeFileSync(path.join(dir, 'src', 'feature.ts'), 'export const x = 1;\n');

    const advisories: string[] = [];
    const advisoryViolations = pass5Rel.validateWorkingTreeFreshness(dir, {
      advisoryOnly: true,
      onAdvisory: (m: string) => advisories.push(m),
    });
    expect(advisoryViolations).toEqual([]);
    expect(advisories.some((m) => m.includes('Multi-batch drift guard'))).toBe(true);

    const strictViolations = pass5Rel.validateWorkingTreeFreshness(dir, { advisoryOnly: false });
    expect(strictViolations.some((v: string) => v.includes('Multi-batch drift guard'))).toBe(true);
  });

  it('flags edits inside decomposed scripts/lib/sast/ as behavioral freshness drift', () => {
    const dir = makeTmpDir();
    execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
    fs.mkdirSync(path.join(dir, 'scripts', 'lib', 'sast'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'scripts', 'lib', 'sast', 'demo.js'), 'module.exports = {};\n');
    execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
    fs.writeFileSync(path.join(dir, 'scripts', 'lib', 'sast', 'demo.js'), 'module.exports = { a: 1 };\n');

    const advisories: string[] = [];
    pass5Rel.validateWorkingTreeFreshness(dir, {
      advisoryOnly: true,
      onAdvisory: (m: string) => advisories.push(m),
    });
    expect(advisories.some((m) => m.includes('Existing production modules were modified'))).toBe(true);
  });
});
