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
      "const CACHE_NAME = 'bookarium-app-shell-v11';\n",
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'docs', 'ARCHITECTURE.md'),
      'Service Worker `bookarium-app-shell-v11` (v11)\n',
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
});
