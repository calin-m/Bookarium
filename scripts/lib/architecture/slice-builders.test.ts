// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const slices = require('./slice-builders.js');
const { extractRuntimeSpecConstants } = require('../ast-parser.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-arch-slice-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/architecture/slice-builders', () => {
  it('defines all 7 modular architecture subdoc specs', () => {
    expect(slices.ARCH_SUBDOC_SPECS.length).toBe(7);
    expect(slices.ARCH_SUBDOC_SPECS.every((s: { file: string }) => s.file.startsWith('docs/architecture/'))).toBe(
      true
    );
  });

  it('relativizes repo-root links accurately for docs/architecture/* targets', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'index.ts'), '');

    const rewritten = slices.relativizeArchitectureLinks(
      '[entry](src/index.ts) [ext](https://example.com)',
      'docs/architecture/sample.md',
      dir
    );
    expect(rewritten).toContain('../../src/index.ts');
    expect(rewritten).toContain('https://example.com');
    expect(typeof slices.buildArchitectureSlices).toBe('function');
  });

  it('derives script test suite layer and role from companion @scope without scriptSuiteMetaMap', () => {
    const dir = makeTmpDir();
    const emptyDiagram = ['```mermaid', 'flowchart TD', '  A --> B', '```'];
    const result = slices.buildArchitectureSlices({
      rootDir: dir,
      timestamp: '2026-12-28',
      runtimeSpec: extractRuntimeSpecConstants(path.resolve(__dirname, '../../..')),
      securityRuleCount: 9,
      graph: new Map(),
      totalLinks: 0,
      circularHealth: { hasCycles: false, cycleCount: 0, cycles: [] },
      layerViolations: [],
      orphans: [],
      crossBoundary: {
        dbTouchpoints: [],
        rpcCallers: [],
        apiRouteCallers: [],
        signalChannels: [],
        storageKeyBindings: [],
        storageKeys: [],
        cookies: [],
        indexedDbStores: [],
      },
      scriptsGraph: { nodes: [], nodesMap: new Map(), parseErrors: [] },
      components: [],
      stores: [],
      routes: [],
      appPages: [],
      hooks: [],
      utilities: [],
      configs: [],
      typeDefs: [],
      swMeta: { cacheName: 'bookarium-app-shell-v12', versionLabel: 'v12' },
      workers: [],
      testHarness: {
        harnessModules: [],
        totalSuites: 1,
        nodeSuites: 1,
        jsdomSuites: 0,
        srcSuiteCount: 0,
        scriptSuites: ['scripts/lib/verify/sample-gate.test.ts'],
        testSuites: ['scripts/lib/verify/sample-gate.test.ts'],
        layerBreakdown: [],
      },
      harnessAstDeps: [],
      publicAssets: [],
      workspaceConfigs: [],
      envCatalog: [],
      dbCatalog: {
        tables: [],
        userScopedTables: [],
        indexes: [],
        seedArtifacts: [],
        functions: [],
        triggers: [],
        checkConstraints: [],
        policyCount: 0,
        hasMigrationLedger: false,
      },
      contractScopeByFile: new Map([
        ['scripts/lib/verify/sample-gate.js', 'Validates synthetic verification gates.'],
      ]),
      nodeScripts: [],
      workflowCatalog: { workflows: [], dependabotUpdates: [] },
      discoveredWorkflowCount: 0,
      repoTopology: { directories: [], livingDocs: [] },
      nodeEcosystem: { engines: { node: '>=24.0.0', npm: '>=10.0.0' }, packages: [] },
      diagrams: Object.fromEntries(
        Array.from({ length: 20 }, (_, i) => [`diagram${i + 1}`, emptyDiagram])
      ),
      lookupMaps: {
        signalMetaMap: {},
        utilityDescriptions: {},
        workflowResponsibilityMap: {},
        globalsCssDescription: '',
      },
    });
    const combined = Array.from(result.subFiles.values()).join('\n');
    expect(combined).toContain('Verification Engine Test Suite');
    expect(combined).toContain('Validates synthetic verification gates.');
  });
});
