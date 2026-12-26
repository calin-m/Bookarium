// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const supply = require('./supply-chain-and-workflows.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-sast-sup-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/sast/supply-chain-and-workflows', () => {
  it('flags banned lifecycle scripts and copyleft licenses in package/lockfile fixtures', () => {
    const violations = supply.validatePackageLockAndLifecycle(
      {
        packages: {
          '': {},
          'node_modules/evil': {
            resolved: 'http://registry.npmjs.org/evil/-/evil-1.0.0.tgz',
            license: 'GPL-3.0-only',
            hasInstallScript: true,
          },
        },
      },
      {
        name: 'demo',
        scripts: { preinstall: 'echo bad' },
        dependencies: { evil: '1.0.0' },
      }
    );
    expect(violations.some((v: string) => /preinstall/i.test(v))).toBe(true);
    expect(violations.some((v: string) => /GPL/i.test(v))).toBe(true);
    expect(violations.some((v: string) => /https/i.test(v))).toBe(true);
  });

  it('flags unpinned actions and resolves live workflows directory by default', () => {
    const dir = makeTmpDir();
    const wfDir = path.join(dir, '.github', 'workflows');
    fs.mkdirSync(wfDir, { recursive: true });
    fs.writeFileSync(
      path.join(wfDir, 'ci.yml'),
      `name: CI\non: push\npermissions: write-all\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n`
    );
    const fixtureViolations = supply.validateGitHubWorkflowSecurity(wfDir, dir);
    expect(fixtureViolations.some((v: string) => /write-all/i.test(v))).toBe(true);
    expect(fixtureViolations.some((v: string) => /SHA/i.test(v))).toBe(true);

    const liveViolations = supply.validateGitHubWorkflowSecurity();
    expect(liveViolations).toEqual([]);
  });
});
