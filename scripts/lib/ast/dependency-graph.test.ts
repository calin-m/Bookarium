// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const depGraph = require('./dependency-graph.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-ast-dep-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/ast/dependency-graph', () => {
  it('computes LF-normalized sizes for text files and raw bytes for binaries', () => {
    const dir = makeTmpDir();
    const txtPath = path.join(dir, 'sample.ts');
    const binPath = path.join(dir, 'sample.bin');
    fs.writeFileSync(txtPath, 'a\r\nb\r\n', 'utf-8');
    fs.writeFileSync(binPath, Buffer.from([1, 2, 3, 4]));

    expect(depGraph.getDeterministicTextOrBinaryBytes(txtPath, 'sample.ts')).toBe(4);
    expect(depGraph.getDeterministicTextOrBinaryBytes(binPath, 'sample.bin')).toBe(4);
  });

  it('detects circular runtime deps, layer violations, orphans, and script requires', () => {
    const dir = makeTmpDir();
    const srcDir = path.join(dir, 'src');
    const scriptsDir = path.join(dir, 'scripts');
    fs.mkdirSync(path.join(srcDir, 'lib'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'components', 'ui'), { recursive: true });
    fs.mkdirSync(path.join(srcDir, 'stores'), { recursive: true });
    fs.mkdirSync(path.join(scriptsDir, 'data'), { recursive: true });

    fs.writeFileSync(path.join(srcDir, 'lib', 'a.ts'), "import { b } from './b'; export const a = b;\n");
    fs.writeFileSync(path.join(srcDir, 'lib', 'b.ts'), "import { a } from './a'; export const b = a;\n");
    fs.writeFileSync(
      path.join(srcDir, 'components', 'ui', 'bad.tsx'),
      "import { s } from '../../stores/s'; export const Bad = () => s;\n"
    );
    fs.writeFileSync(path.join(srcDir, 'stores', 's.ts'), 'export const s = 1;\n');
    fs.writeFileSync(path.join(srcDir, 'lib', 'orphan.ts'), 'export const o = 1;\n');
    fs.writeFileSync(path.join(scriptsDir, 'runner.js'), "const d = require('./data/x.json'); module.exports = d;\n");
    fs.writeFileSync(path.join(scriptsDir, 'data', 'x.json'), '{"ok":true}\n');

    expect(depGraph.getAllSourceFiles(srcDir).length).toBe(5);
    const graph = depGraph.analyzeDependencyGraph(srcDir, dir);
    expect(depGraph.getAstParseErrors(graph)).toEqual([]);
    expect(depGraph.detectCircularDependencies(graph).hasCycles).toBe(true);
    expect(depGraph.detectLayerViolations(graph).length).toBeGreaterThan(0);
    expect(depGraph.detectOrphanedModules(graph)).toContain('src/lib/orphan.ts');

    const scripts = depGraph.collectScriptFiles(dir);
    expect(scripts.map((s: { rel: string }) => s.rel)).toEqual(['scripts/runner.js']);
    const scriptsGraph = depGraph.analyzeScriptsDependencyGraph(dir);
    expect(scriptsGraph.nodesMap.get('scripts/runner.js')?.dataRequires).toContain('scripts/data/x.json');
  });
});
