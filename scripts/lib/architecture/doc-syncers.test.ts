// @vitest-environment node
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  buildCodebaseMapMarkdown,
  syncReadmeArchitectureDiagrams,
  syncPipelineGuideCiBlock,
} = require('./doc-syncers');
const { extractRuntimeSpecConstants } = require('../ast-parser');

const rootDir = path.resolve(process.cwd());

describe('scripts/lib/architecture/doc-syncers', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('builds docs/CODEBASE_MAP.md with all 12 subsystem rows, live counts, and Diagrams 18-20', () => {
    const md = buildCodebaseMapMarkdown({
      timestamp: '2026-12-25',
      appPages: new Array(20),
      routes: new Array(7),
      components: new Array(144),
      hooks: new Array(49),
      stores: new Array(10),
      utilities: new Array(76),
      dbCatalog: {
        tables: new Array(16),
        indexes: new Array(24),
        functions: new Array(18),
      },
      discoveredWorkflowCount: 11,
      testHarness: { totalSuites: 395 },
    });

    expect(md).toContain('# Bookarium Codebase Map & Subsystem Routing Index');
    expect(md).toContain('`2026-12-25`');
    expect(md).toContain('`395`');
    expect(md).toContain('`16` / `24` / `18`');
    expect(md).toContain('`11`');

    const subsystemHeaders = [
      '| **Catalog & Search** |',
      '| **Compendium Atlas** |',
      '| **Focus Reader & Rich Archives** |',
      '| **Bookshelf, Favorites & Bookmarks** |',
      '| **Commonplace Notebook** |',
      '| **Copyright & Geo-IP** |',
      '| **Auth, Sessions & Erasure** |',
      '| **Fellowship, Habits & Profiles** |',
      '| **R2 Assets & Pipelines** |',
      '| **SEO & `(public)` ISR Hubs** |',
      '| **Security, Proxy & Dual CSP** |',
      '| **Governance, Contracts & CI** |',
    ];
    for (const row of subsystemHeaders) {
      expect(md).toContain(row);
    }

    expect(md).toContain('Diagram 18');
    expect(md).toContain('Diagram 19');
    expect(md).toContain('Diagram 20');
  });

  it('updates README.md architecture directory markers idempotently on an isolated temp fixture', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-doc-syncers-'));
    tempDirs.push(tempRoot);

    fs.mkdirSync(path.join(tempRoot, 'public'), { recursive: true });
    fs.writeFileSync(
      path.join(tempRoot, 'public', 'sw.js'),
      "const CACHE_NAME = 'bookarium-app-shell-v11';\n",
      'utf8'
    );
    const readmePath = path.join(tempRoot, 'README.md');
    fs.writeFileSync(
      readmePath,
      [
        '# Temp',
        '<!-- BEGIN:architecture-diagrams -->',
        'old placeholder',
        '<!-- END:architecture-diagrams -->',
        'footer',
      ].join('\n'),
      'utf8'
    );

    const runtimeSpec = extractRuntimeSpecConstants(rootDir);
    const indexContent = [
      '### 1. End-to-End System Context & Data Flow',
      '',
      '```mermaid',
      'flowchart TD',
      '  A["Client"] --> B["Edge"]',
      '```',
    ].join('\n');
    const combinedContent = [
      ...Array.from(
        { length: 20 },
        (_, i) => `\`\`\`mermaid\nflowchart TD\n  N${i}["Node"]\n\`\`\``
      ),
      '| `diagrams.test.ts` | Validates fenced ` ```mermaid ` blocks without double-counting prose |',
    ].join('\n\n');

    syncReadmeArchitectureDiagrams({
      rootDir: tempRoot,
      runtimeSpec,
      indexContent,
      combinedContent,
    });

    const firstPass = fs.readFileSync(readmePath, 'utf8');
    expect(firstPass).toContain('Living Architecture Directory (20 Interactive Diagrams)');
    expect(firstPass).toContain('A["Client"] --> B["Edge"]');
    expect(firstPass).toContain('docs/architecture/reader-components-and-state.md');
    expect(firstPass).toContain('docs/architecture/security-and-fellowship.md');
    expect(firstPass).toContain('footer');
    expect(firstPass).not.toContain('old placeholder');

    const subdocLinks = firstPass.match(/\]\(docs\/architecture\/[^)]+\)/g) || [];
    expect(subdocLinks).toHaveLength(19);

    // Second pass must be completely idempotent
    syncReadmeArchitectureDiagrams({
      rootDir: tempRoot,
      runtimeSpec,
      indexContent,
      combinedContent,
    });
    expect(fs.readFileSync(readmePath, 'utf8')).toBe(firstPass);
  });

  it('syncs PIPELINE_GUIDE.md ci-workflow-steps marker idempotently from .github/workflows/ci.yml', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-ci-sync-'));
    tempDirs.push(tempRoot);

    fs.mkdirSync(path.join(tempRoot, '.github', 'workflows'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'docs'), { recursive: true });
    fs.writeFileSync(
      path.join(tempRoot, '.github', 'workflows', 'ci.yml'),
      [
        'name: CI',
        'jobs:',
        '  validate:',
        '    steps:',
        '      - run: npm ci --ignore-scripts',
        '      - run: npm run verify:build',
      ].join('\n'),
      'utf8'
    );
    const guidePath = path.join(tempRoot, 'docs', 'PIPELINE_GUIDE.md');
    fs.writeFileSync(
      guidePath,
      [
        '# Guide',
        '<!-- BEGIN:ci-workflow-steps -->',
        'stale',
        '<!-- END:ci-workflow-steps -->',
      ].join('\n'),
      'utf8'
    );

    syncPipelineGuideCiBlock({ rootDir: tempRoot });
    const firstPass = fs.readFileSync(guidePath, 'utf8');
    expect(firstPass).toContain('```yaml\nsteps:\n  - run: npm ci --ignore-scripts\n  - run: npm run verify:build\n```');
    expect(firstPass).not.toContain('stale');

    syncPipelineGuideCiBlock({ rootDir: tempRoot });
    expect(fs.readFileSync(guidePath, 'utf8')).toBe(firstPass);
  });
});
