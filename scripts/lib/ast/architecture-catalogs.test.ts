// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const catalogs = require('./architecture-catalogs.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-ast-cat-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/ast/architecture-catalogs', () => {
  it('extracts service worker metadata, worker roles, public assets, and env consumers', () => {
    const dir = makeTmpDir();
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(path.join(srcDir, 'workers'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });

    fs.writeFileSync(path.join(dir, 'public', 'sw.js'), "const CACHE_NAME = 'bookarium-app-shell-v99';\n");
    fs.writeFileSync(path.join(dir, 'public', 'icon.svg'), '<svg></svg>\n');
    fs.writeFileSync(path.join(dir, '.env.example'), 'NEXT_PUBLIC_SITE_URL=https://example.com\n');
    fs.writeFileSync(
      path.join(srcDir, 'workers', 'demo.worker.ts'),
      'export const url = process.env.NEXT_PUBLIC_SITE_URL;\n'
    );

    const sw = catalogs.extractServiceWorkerMetadata(dir);
    expect(sw.cacheName).toBe('bookarium-app-shell-v99');

    const workers = catalogs.extractWorkerCatalog(srcDir, { 'demo.worker': 'Custom worker role' });
    expect(workers[0]).toMatchObject({ name: 'demo.worker', role: 'Custom worker role' });

    const assets = catalogs.extractPublicAssetsCatalog(dir, { 'public/icon.svg': 'Brand icon' });
    expect(assets.find((a: { file: string }) => a.file === 'public/icon.svg')?.role).toBe('Brand icon');

    expect(catalogs.extractDeclaredEnvVarNames(dir)).toContain('NEXT_PUBLIC_SITE_URL');
    const envCat = catalogs.extractEnvironmentDependencyCatalog(dir, srcDir, {
      NEXT_PUBLIC_SITE_URL: { scope: 'Public', fallback: 'None', purpose: 'Origin' },
    });
    expect(envCat.find((v: { name: string }) => v.name === 'NEXT_PUBLIC_SITE_URL')?.purpose).toBe(
      'Origin'
    );
  });

  it('extracts test titles from source AST accurately', () => {
    expect(
      catalogs.extractTestsFromSourceAst(
        `describe('Suite', () => { it('handles quoted "titles" cleanly', () => {}); });\n`
      )
    ).toEqual(['handles quoted "titles" cleanly']);
  });

  it('computes live nodeSuites and jsdomSuites dynamically from vitest.config.mts', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..');
    const harness = catalogs.extractTestHarnessCatalog(path.join(repoRoot, 'src'), repoRoot, {
      includeLayerBreakdown: false,
    });
    expect(harness.layerBreakdown).toEqual([]);
    expect(harness.nodeSuites).toBeGreaterThanOrEqual(164);
    expect(harness.jsdomSuites).toBeGreaterThan(250);
    expect(harness.nodeSuites + harness.jsdomSuites).toBe(harness.totalSuites);
    const vitestCfg = fs.readFileSync(path.join(repoRoot, 'vitest.config.mts'), 'utf-8');
    for (const explicitNodeSuite of [
      'src/app/(app)/auth/verify/layout.test.tsx',
      'src/instrumentation.test.ts',
      'src/mocks/handlers.test.ts',
      'src/workers/gutenberg.worker.test.ts',
    ]) {
      expect(vitestCfg).toContain(`'${explicitNodeSuite}'`);
    }
    const srcCatalog = fs.readFileSync(path.join(__dirname, 'architecture-catalogs.js'), 'utf-8');
    for (const explicitNodeSuite of [
      'src/app/(app)/auth/verify/layout.test.tsx',
      'src/instrumentation.test.ts',
      'src/mocks/handlers.test.ts',
      'src/workers/gutenberg.worker.test.ts',
    ]) {
      expect(srcCatalog).toContain(`rel === '${explicitNodeSuite}'`);
    }
    const vitestEntry = harness.harnessModules.find((m: { name: string }) => m.name === 'vitest.config.mts');
    expect(vitestEntry?.role).toContain(`\`node\` \`${harness.nodeSuites}\` suites`);
    expect(vitestEntry?.role).toContain(`\`jsdom\` 31 \`${harness.jsdomSuites}\` suites`);
    expect(vitestEntry?.role).not.toContain('`99`');
    expect(vitestEntry?.role).not.toContain('`255`');
  });

  it('computes layerBreakdown test counts from source AST on default includeLayerBreakdown', () => {
    const dir = makeTmpDir();
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(path.join(srcDir, 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'lib', 'sample.test.ts'),
      `import { describe, it } from 'vitest';\ndescribe('s', () => { it('a', () => {}); it('b', () => {}); });\n`
    );

    const harness = catalogs.extractTestHarnessCatalog(srcDir, dir);
    expect(harness.totalSuites).toBe(1);
    const libLayer = harness.layerBreakdown.find(
      (entry: { scope: string }) => entry.scope === '`src/lib/**/*.test.ts`'
    );
    expect(libLayer).toMatchObject({ suites: 1, tests: 2 });
  });
});
