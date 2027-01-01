// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pass5Docs = require('./pass5-docs-and-architecture.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-p5-doc-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/verify/pass5-docs-and-architecture', () => {
  it('counts nested .test.ts/.test.tsx suites while skipping node_modules and .next', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.next', 'cache'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'a.test.ts'), '');
    fs.writeFileSync(path.join(dir, 'sub', 'b.test.tsx'), '');
    fs.writeFileSync(path.join(dir, 'sub', 'impl.ts'), '');
    fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'ignored.test.ts'), '');
    fs.writeFileSync(path.join(dir, '.next', 'cache', 'ignored.test.ts'), '');

    expect(pass5Docs.countRepoTestSuites(dir)).toBe(2);
  });

  it('returns structured violations and suite count from validateSemanticDocsAndArchitectureParity', () => {
    const dir = makeTmpDir();
    const res = pass5Docs.validateSemanticDocsAndArchitectureParity(dir);
    expect(Array.isArray(res.docViolations)).toBe(true);
    expect(res.actualSuiteCount).toBe(0);
  });

  it('ignores inline backticked mermaid code mentions when verifying architecture diagram counts', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'docs', 'architecture'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'docs', 'ARCHITECTURE.md'),
      [
        '### 1. End-to-End System Context & Data Flow',
        '',
        '```mermaid',
        'flowchart TD',
        '  A["Client"] --> B["Edge"]',
        '```',
        '| `diagrams.test.ts` | Mentions inline ```` ```mermaid ```` in prose |',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'architecture', 'extra.md'),
      Array.from(
        { length: 19 },
        (_, i) => `\`\`\`mermaid\nflowchart TD\n  X${i}["Node"]\n\`\`\``
      ).join('\n\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'README.md'),
      [
        '<!-- BEGIN:architecture-diagrams -->',
        '### 1. End-to-End System Context & Data Flow',
        '```mermaid',
        'flowchart TD',
        '  A["Client"] --> B["Edge"]',
        '```',
        '### Living Architecture Directory (20 Interactive Diagrams)',
        '<!-- END:architecture-diagrams -->',
      ].join('\n'),
      'utf8'
    );

    const res = pass5Docs.validateSemanticDocsAndArchitectureParity(dir);
    expect(
      res.docViolations.filter((v: string) => v.includes('architecture directory count'))
    ).toEqual([]);
  });

  it('flags stale Service Worker version references in README.md and docs/INFRASTRUCTURE.md', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs', 'architecture'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'public', 'sw.js'),
      "const CACHE_NAME = 'bookarium-app-shell-v12';\n",
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'ARCHITECTURE.md'),
      'Service Worker `bookarium-app-shell-v12` (v12)\n',
      'utf8'
    );
    fs.writeFileSync(path.join(dir, 'docs', 'architecture', 'extra.md'), '# Extra\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'README.md'), 'Lean App Shell `v10` Service Worker\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'docs', 'INFRASTRUCTURE.md'),
      'Browser SPA, Service Worker (sw.js v10)\n',
      'utf8'
    );

    const res = pass5Docs.validateSemanticDocsAndArchitectureParity(dir);
    expect(
      res.docViolations.some((v: string) => v.includes('README.md') && v.includes('v10'))
    ).toBe(true);
    expect(
      res.docViolations.some((v: string) => v.includes('docs/INFRASTRUCTURE.md') && v.includes('v10'))
    ).toBe(true);
  });

  it('enforces mandatory .husky/pre-commit parity and rejects --security-only in optional .husky/pre-push', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.husky'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs', 'architecture'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'ARCHITECTURE.md'), '# Architecture\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, '.github', 'workflows', 'ci.yml'),
      'name: CI\non:\n  push:\n    branches: [master]\njobs:\n  validate:\n    steps:\n      - run: |\n          git diff --exit-code -- \\\n            docs/ARCHITECTURE.md\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'GITHUB_ACTIONS.md'),
      '# Actions\n`ci.yml`\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'PIPELINE_GUIDE.md'),
      '<!-- BEGIN:ci-workflow-steps -->\n- step\n<!-- END:ci-workflow-steps -->\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.husky', 'pre-commit'),
      'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\nnpm run typecheck\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.husky', 'pre-push'),
      'set -e\nnode scripts/approval-gate.js\nnode scripts/verify-build.js --security-only\n',
      'utf8'
    );

    const res = pass5Docs.validateSemanticDocsAndArchitectureParity(dir);
    expect(
      res.docViolations.some((v: string) => v.includes('.husky/pre-commit') && v.includes('npm run lint'))
    ).toBe(true);
    expect(
      res.docViolations.some((v: string) => v.includes('.husky/pre-push') && v.includes('--security-only'))
    ).toBe(true);
  });

  it('skips .git directories inside countRepoTestSuites', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'src', '.git'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'real.test.ts'), '// real\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'src', '.git', 'ignored.test.ts'), '// ignored\n', 'utf8');
    expect(pass5Docs.countRepoTestSuites(path.join(dir, 'src'))).toBe(1);
  });

  it('flags .github/FUNDING.yml handle drift vs SITE_CONFIG.GITHUB_PROFILE and missing README/package.json in pull_request_template.md', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src', 'config'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'docs', 'architecture'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs', 'ARCHITECTURE.md'), '# Architecture\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'docs', 'GITHUB_ACTIONS.md'),
      '# Actions\n`ci.yml`\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'PIPELINE_GUIDE.md'),
      '<!-- BEGIN:ci-workflow-steps -->\n- step\n<!-- END:ci-workflow-steps -->\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'src', 'config', 'site-config.ts'),
      "export const SITE_CONFIG = { GITHUB_PROFILE: 'https://github.com/calin-m' };\n",
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.github', 'FUNDING.yml'),
      'github: [wrong-handle]\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.github', 'workflows', 'ci.yml'),
      [
        'name: CI',
        'on:',
        '  push:',
        '    branches: [master]',
        'jobs:',
        '  validate:',
        '    steps:',
        '      - run: |',
        '          git diff --exit-code -- \\',
        '            docs/ARCHITECTURE.md \\',
        '            package.json \\',
        '            package-lock.json',
        '          git diff --exit-code -I "^foo" -- README.md',
      ].join('\n'),
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, '.github', 'pull_request_template.md'),
      'Synced docs/ARCHITECTURE.md only.\n',
      'utf8'
    );

    const res = pass5Docs.validateSemanticDocsAndArchitectureParity(dir);
    expect(
      res.docViolations.some((v: string) => v.includes('.github/FUNDING.yml') && v.includes('wrong-handle'))
    ).toBe(true);
    expect(
      res.docViolations.some((v: string) => v.includes('ci.yml tracked file "package.json"'))
    ).toBe(true);
    expect(
      res.docViolations.some((v: string) => v.includes('ci.yml tracked file "package-lock.json"'))
    ).toBe(true);
    expect(
      res.docViolations.some((v: string) => v.includes('ci.yml tracked file "README.md"'))
    ).toBe(true);
  });
});
