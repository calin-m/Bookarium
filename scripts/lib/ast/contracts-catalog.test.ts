// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const contracts = require('./contracts-catalog.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-ast-ctr-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/ast/contracts-catalog', () => {
  it('preserves exact protection tiers and parses JSDoc contract tags', () => {
    expect(contracts.PROTECTED_CONTRACTED_MODULES.length).toBe(263);
    expect(contracts.CONTRACT_LAYER_ORDER.length).toBeGreaterThan(0);

    const parsed = contracts.parseJsDocContractTags(`/**
 * @module src/lib/demo
 * @scope Demo scope
 * @invariant Keep deterministic ordering
 * @rationale Avoid flaky builds
 * @adr ADR-079, ADR-080
 */`);
    expect(parsed.scope).toBe('Demo scope');
    expect(parsed.invariants).toEqual(['Keep deterministic ordering']);
    expect(parsed.adrs).toEqual(['ADR-079', 'ADR-080']);
  });

  it('extracts contracts catalog cleanly from a synthetic fixture', () => {
    const dir = makeTmpDir();
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(path.join(srcDir, 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'lib', 'widget.ts'),
      `/**\n * @module src/lib/widget\n * @scope Widget helper\n * @invariant Never throw on empty input\n * @adr ADR-080\n */\nexport function runWidget() { return true; }\n`
    );

    const catalog = contracts.extractBehavioralContractsCatalog(srcDir, dir);
    expect(catalog.parseErrors).toEqual([]);
    expect(catalog.summary.contractedModules).toBe(1);
    expect(catalog.modules[0].file).toBe('src/lib/widget.ts');
  });
});
