// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { extractCrossBoundaryCouplingCatalog } = require('./cross-boundary-coupling.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-ast-xb-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/ast/cross-boundary-coupling', () => {
  it('maps internal API callers, storage access, and Supabase table touchpoints', () => {
    const dir = makeTmpDir();
    const srcDir = path.join(dir, 'src');
    fs.mkdirSync(path.join(srcDir, 'lib'), { recursive: true });
    fs.writeFileSync(
      path.join(srcDir, 'lib', 'client.ts'),
      `export async function load(supabase: { from: (t: string) => { select: (c: string) => unknown } }) {
  localStorage.setItem('demo-key', '1');
  await fetch('/api/books?page=1');
  return supabase.from('books').select('id');
}\n`
    );

    const catalog = extractCrossBoundaryCouplingCatalog(srcDir, dir);
    expect(catalog.parseErrors).toEqual([]);
    expect(catalog.apiRouteCallers.some((r: { route: string }) => r.route === '/api/books')).toBe(true);
    expect(catalog.dbTouchpoints.some((t: { table: string }) => t.table === 'public.books')).toBe(true);
    expect(Array.isArray(catalog.storageKeyBindings)).toBe(true);
  });
});
