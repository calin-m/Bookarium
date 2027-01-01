import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

interface PlanImpactHit {
  file: string;
  matchedTokens: string[];
  lines: number[];
}

interface CoLocatedTestEntry {
  target: string;
  expectedTest: string | null;
  exists: boolean;
  exempt: boolean;
}

interface PlanImpactResult {
  targetPaths: string[];
  triggers: string[];
  stage4aHits: PlanImpactHit[];
  stage4cHits: PlanImpactHit[];
  subsystems: string[];
  diagrams: string[];
  adrs: string[];
  coLocatedTests: CoLocatedTestEntry[];
  touchesApiMocks: boolean;
}

interface PlanImpactModule {
  parseCliArgs: (argv: string[]) => {
    json: boolean;
    targets: string[];
    invalidTargets: string[];
  };
  normalizeTargetPath: (rawPath: string) => string | null;
  extractCiGeneratedArtifacts: (rootDir: string) => string[];
  extractStandaloneRunnerScripts: (rootDir: string) => Set<string>;
  classifyTriggers: (
    targetPaths: string[],
    opts?: { ciGeneratedArtifacts?: string[] }
  ) => string[];
  buildSearchTokens: (targetPath: string) => string[];
  analyzePlanImpact: (opts?: { rootDir?: string; targetPaths?: string[] }) => PlanImpactResult;
  formatImpactReport: (result: PlanImpactResult) => string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const planImpact = require('./plan-impact.js') as PlanImpactModule;

const tempDirs: string[] = [];

function createTempFixture(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-plan-impact-'));
  tempDirs.push(dir);
  return dir;
}

function writeFixtureFile(rootDir: string, relPath: string, content: string): void {
  const absPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, 'utf-8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('scripts/plan-impact.js', () => {
  it('parses CLI flags, deduplicates normalized paths, and flags invalid targets', () => {
    const parsed = planImpact.parseCliArgs([
      '--',
      '--json',
      '.\\src\\lib\\foo.ts',
      'src/lib/foo.ts',
      '../outside.ts',
      'package.json',
    ]);

    expect(parsed.json).toBe(true);
    expect(parsed.targets).toEqual(['src/lib/foo.ts', 'package.json']);
    expect(parsed.invalidTargets).toEqual(['../outside.ts']);
  });

  it('normalizes relative paths and rejects traversal, absolute, and drive-prefixed paths', () => {
    expect(planImpact.normalizeTargetPath('./scripts\\plan-impact.js')).toBe(
      'scripts/plan-impact.js'
    );
    expect(planImpact.normalizeTargetPath('../secret.txt')).toBeNull();
    expect(planImpact.normalizeTargetPath('/etc/passwd')).toBeNull();
    expect(planImpact.normalizeTargetPath('C:\\Windows\\System32\\cmd.exe')).toBeNull();
    expect(planImpact.normalizeTargetPath('')).toBeNull();
  });

  it('classifies T1–T6 triggers dynamically including ci.yml generated artifacts', () => {
    const triggers = planImpact.classifyTriggers(
      [
        'src/lib/sample-engine.ts',
        'docs/CODEBASE_MAP.md',
        'package.json',
        'scripts/verify-build.js',
        '.github/workflows/ci.yml',
        'supabase/schema.sql',
      ],
      { ciGeneratedArtifacts: ['docs/CODEBASE_MAP.md', 'docs/contracts'] }
    );

    expect(triggers).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
  });

  it('filters generic basenames from search tokens while keeping full relative paths', () => {
    expect(planImpact.buildSearchTokens('src/app/api/books/route.ts')).toEqual([
      'src/app/api/books/route.ts',
    ]);
    expect(planImpact.buildSearchTokens('scripts/sync-r2-assets.js')).toEqual([
      'scripts/sync-r2-assets.js',
      'sync-r2-assets.js',
    ]);
  });

  it('discovers Stage 4a/4c hits, CODEBASE_MAP metadata, @adr tags, and co-located tests in an isolated fixture', () => {
    const fixtureRoot = createTempFixture();
    writeFixtureFile(
      fixtureRoot,
      'src/app/api/books/sample-endpoint/route.ts',
      '/** @adr ADR-080 */\nexport async function GET() { return new Response("ok"); }\n'
    );
    writeFixtureFile(
      fixtureRoot,
      'scripts/sample-helper.js',
      '/** @adr ADR-079 */\nmodule.exports = {};\n'
    );
    writeFixtureFile(fixtureRoot, 'scripts/sample-helper.test.ts', 'export {};\n');
    writeFixtureFile(
      fixtureRoot,
      'scripts/generate-architecture-matrix.js',
      "const map = { 'scripts/sample-helper.js': true };\n"
    );
    writeFixtureFile(
      fixtureRoot,
      'README.md',
      'See scripts/sample-helper.js and src/app/api/books/sample-endpoint/route.ts.\n'
    );
    writeFixtureFile(
      fixtureRoot,
      'docs/CODEBASE_MAP.md',
      [
        '## 🧭 Subsystem Routing Matrix',
        '',
        '| Subsystem | Entrypoints | Core Modules | DB | Diagrams | Active ADRs | Primary Tests |',
        '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
        '| **Sample Subsystem** | `scripts/sample-helper.js` | core | tbl | [`Diagram 18`](x.md) | `ADR-081` | tests |',
        '',
        '---',
        '',
        '## 📂 Live AST-Compiled Inventory',
        '',
        '| Layer | Count | Doc |',
        '| :--- | ---: | :--- |',
        '| **Not A Subsystem** | `1` | `scripts/sample-helper.js` |',
      ].join('\n')
    );
    writeFixtureFile(
      fixtureRoot,
      '.github/workflows/ci.yml',
      [
        '      - name: Check Drift',
        '        run: |',
        '          set -euo pipefail',
        '          git diff --exit-code -- \\',
        '            docs/CODEBASE_MAP.md \\',
        '            docs/contracts/ \\',
        '            docs/PIPELINE_GUIDE.md',
        '          git diff --exit-code -I "^foo" -- README.md',
      ].join('\n')
    );
    writeFixtureFile(
      fixtureRoot,
      'scripts/verify-build.js',
      "const STANDALONE_RUNNER_SCRIPTS = new Set(['scripts/verify-build.js']);\n"
    );

    const result = planImpact.analyzePlanImpact({
      rootDir: fixtureRoot,
      targetPaths: ['src/app/api/books/sample-endpoint/route.ts', 'scripts/sample-helper.js'],
    });

    expect(result.triggers).toEqual(['T1']);
    expect(result.touchesApiMocks).toBe(true);
    expect(result.subsystems).toEqual(['Sample Subsystem']);
    expect(result.diagrams).toEqual(['Diagram 18']);
    expect(result.adrs).toEqual(['ADR-079', 'ADR-080', 'ADR-081']);
    expect(result.stage4aHits).toHaveLength(1);
    expect(result.stage4aHits[0].file).toBe('scripts/generate-architecture-matrix.js');
    expect(result.stage4cHits).toHaveLength(1);
    expect(result.stage4cHits[0].file).toBe('README.md');
    expect(result.coLocatedTests).toEqual([
      {
        target: 'scripts/sample-helper.js',
        expectedTest: 'scripts/sample-helper.test.ts',
        exists: true,
        exempt: false,
      },
      {
        target: 'src/app/api/books/sample-endpoint/route.ts',
        expectedTest: 'src/app/api/books/sample-endpoint/route.test.ts',
        exists: false,
        exempt: false,
      },
    ]);

    const ciArtifacts = planImpact.extractCiGeneratedArtifacts(fixtureRoot);
    expect(ciArtifacts).toEqual([
      'README.md',
      'docs/CODEBASE_MAP.md',
      'docs/PIPELINE_GUIDE.md',
      'docs/contracts',
    ]);

    const exemptCheck = planImpact.analyzePlanImpact({
      rootDir: fixtureRoot,
      targetPaths: ['scripts/verify-build.js', 'src/types/book.types.ts', 'src/lib/gutenberg/types.ts'],
    });
    expect(exemptCheck.coLocatedTests).toEqual([
      { target: 'scripts/verify-build.js', expectedTest: null, exists: false, exempt: true },
      { target: 'src/lib/gutenberg/types.ts', expectedTest: null, exists: false, exempt: true },
      { target: 'src/types/book.types.ts', expectedTest: null, exists: false, exempt: true },
    ]);
    expect(planImpact.formatImpactReport(exemptCheck)).toContain('`scripts/verify-build.js` (exempt)');

    const markdown = planImpact.formatImpactReport(result);
    expect(markdown).toContain('# Plan Impact Manifest (Read-Only)');
    expect(markdown).toContain('Check / update handlers');
    expect(markdown).toContain('`scripts/generate-architecture-matrix.js`');
  });

  it('smoke-tests live repo resolution for scripts/plan-impact.js, T2 ci.yml artifacts, and exempt modules', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const result = planImpact.analyzePlanImpact({
      rootDir: repoRoot,
      targetPaths: [
        'scripts/plan-impact.js',
        'package.json',
        'docs/CODEBASE_MAP.md',
        'docs/contracts/ui-components.md',
        'docs/PIPELINE_GUIDE.md',
        'scripts/verify-build.js',
        'src/types/book.types.ts',
      ],
    });

    expect(result.triggers).toContain('T1');
    expect(result.triggers).toContain('T2');
    expect(result.triggers).toContain('T3');
    expect(result.subsystems).not.toContain('Co-Located Vitest Suites');
    expect(result.coLocatedTests).toEqual([
      {
        target: 'scripts/plan-impact.js',
        expectedTest: 'scripts/plan-impact.test.ts',
        exists: true,
        exempt: false,
      },
      {
        target: 'scripts/verify-build.js',
        expectedTest: null,
        exists: false,
        exempt: true,
      },
      {
        target: 'src/types/book.types.ts',
        expectedTest: null,
        exists: false,
        exempt: true,
      },
    ]);
    expect(result.stage4aHits.some((h) => h.file === 'scripts/generate-architecture-matrix.js')).toBe(
      true
    );
  });

  it('prefers scripts/lib/verify/pass5-schema-and-graph.js over scripts/verify-build.js for STANDALONE_RUNNER_SCRIPTS', () => {
    const tmpDir = createTempFixture();
    writeFixtureFile(
      tmpDir,
      'scripts/lib/verify/pass5-schema-and-graph.js',
      "const STANDALONE_RUNNER_SCRIPTS = new Set(['scripts/verify-build.js']);\n"
    );
    writeFixtureFile(
      tmpDir,
      'scripts/verify-build.js',
      "const STANDALONE_RUNNER_SCRIPTS = new Set(['scripts/other-runner.js']);\n"
    );
    const res = planImpact.analyzePlanImpact({
      rootDir: tmpDir,
      targetPaths: ['scripts/verify-build.js', 'scripts/other-runner.js'],
    });
    expect(res.coLocatedTests).toEqual([
      { target: 'scripts/other-runner.js', expectedTest: 'scripts/other-runner.test.ts', exists: false, exempt: false },
      { target: 'scripts/verify-build.js', expectedTest: null, exists: false, exempt: true },
    ]);
  });

  it('classifies decomposed scripts/lib/{verify,sast,architecture}/ and approval-gate.js as T4 and dependabot.yml as T5', () => {
    for (const rel of [
      'scripts/lib/verify/sql-security-validator.js',
      'scripts/lib/sast/runtime-boundaries.js',
      'scripts/lib/architecture/diagrams.js',
      'scripts/approval-gate.js',
      'scripts/lib/schema-workflow-parser.js',
      'scripts/lib/mermaid-validator.js',
    ]) {
      expect(planImpact.classifyTriggers([rel])).toContain('T4');
    }
    expect(planImpact.classifyTriggers(['.github/dependabot.yml'])).toContain('T5');
  });

  it('scans .github/ISSUE_TEMPLATE/*.yml and .github/FUNDING.yml as Stage 4c guide hits', () => {
    const tmpDir = createTempFixture();
    writeFixtureFile(
      tmpDir,
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      'See scripts/sample-helper.js\n'
    );
    writeFixtureFile(
      tmpDir,
      '.github/FUNDING.yml',
      'github: [sample-helper.js]\n'
    );
    writeFixtureFile(tmpDir, 'scripts/sample-helper.js', 'module.exports = {};\n');

    const res = planImpact.analyzePlanImpact({
      rootDir: tmpDir,
      targetPaths: ['scripts/sample-helper.js'],
    });
    expect(res.stage4cHits.map((h) => h.file)).toEqual([
      '.github/ISSUE_TEMPLATE/bug_report.yml',
      '.github/FUNDING.yml',
    ]);
  });
});
