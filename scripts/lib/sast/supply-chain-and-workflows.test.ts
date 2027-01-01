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

  it('CQ-21: rejects commented or sibling-only head_repository guards on workflow_run checkout jobs', () => {
    const dir = makeTmpDir();
    const wfDir = path.join(dir, '.github', 'workflows');
    fs.mkdirSync(wfDir, { recursive: true });
    fs.writeFileSync(
      path.join(wfDir, 'wr.yml'),
      [
        'name: WR',
        'on:',
        '  workflow_run:',
        '    workflows: ["CI"]',
        '    types: [completed]',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  safe:',
        '    if: github.event.workflow_run.head_repository.full_name == github.repository',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: echo ok',
        '  checkout:',
        '    # github.event.workflow_run.head_repository.full_name == github.repository',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
        '        with:',
        '          ref: ${{ github.event.workflow_run.head_sha }}',
        '          persist-credentials: false',
      ].join('\n')
    );
    const violations = supply.validateGitHubWorkflowSecurity(wfDir, dir);
    expect(violations.some((v: string) => v.includes('checkout') && v.includes('head_repository'))).toBe(true);
  });

  it('SEC-H2: rejects unguarded or comment-masked secret-bearing workflow_dispatch jobs lacking refs/heads/master if:', () => {
    const dir = makeTmpDir();
    const wfDir = path.join(dir, '.github', 'workflows');
    fs.mkdirSync(wfDir, { recursive: true });
    fs.writeFileSync(
      path.join(wfDir, 'dispatch-secret.yml'),
      [
        'name: Secret Dispatch',
        'on:',
        '  workflow_dispatch:',
        'permissions:',
        '  contents: read',
        'jobs:',
        '  unguarded_job:',
        "    # if: github.ref == 'refs/heads/master'",
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - env:',
        '          KEY: ${{ secrets.SUPABASE_SERVICE_ROLE_KEY }}',
        '        run: echo ok',
        '  master_guarded_job:',
        "    if: github.ref == 'refs/heads/master'",
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - env:',
        '          TOKEN: ${{ secrets.VERCEL_API_TOKEN }}',
        '        run: echo ok',
      ].join('\n')
    );
    const violations = supply.validateGitHubWorkflowSecurity(wfDir, dir);
    expect(violations.some((v: string) => v.includes('"unguarded_job"') && v.includes('refs/heads/master'))).toBe(true);
    expect(violations.some((v: string) => v.includes('"master_guarded_job"'))).toBe(false);
  });
});
