// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const slices = require('./slice-builders.js');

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
});
