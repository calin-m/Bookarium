// @vitest-environment node
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const pass5 = require('./pass5-schema-and-graph.js');

const tmpDirs: string[] = [];
function makeTmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-p5-sg-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    fs.rmSync(tmpDirs.pop()!, { recursive: true, force: true });
  }
});

describe('scripts/lib/verify/pass5-schema-and-graph', () => {
  it('flags missing governance docs, missing co-located tests, and SQL<->TS table drift', () => {
    const dir = makeTmpDir();
    fs.mkdirSync(path.join(dir, 'src', 'lib'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'supabase'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'src', 'types'), { recursive: true });

    const gov = pass5.validateGovernanceAndAdrLedger(dir);
    expect(gov.fatalError).toBeTruthy();

    fs.writeFileSync(path.join(dir, 'src', 'lib', 'untested.ts'), 'export const x = 1;\n');
    const colocationViolations = pass5.validateCoLocatedTestSuites(dir);
    expect(colocationViolations.some((v: string) => v.includes('src/lib/untested.ts'))).toBe(true);

    fs.writeFileSync(
      path.join(dir, 'supabase', 'schema.sql'),
      `CREATE TABLE IF NOT EXISTS public.alpha (\n  id INTEGER PRIMARY KEY\n);\n`
    );
    fs.writeFileSync(
      path.join(dir, 'src', 'types', 'database.types.ts'),
      'export interface Database { public: { Tables: {}; Functions: {}; }; }\n'
    );
    const parityViolations = pass5.validateSqlTsSchemaParity(dir);
    expect(parityViolations.some((v: string) => v.includes('public.alpha'))).toBe(true);
  });

  it('exposes validateGraphContractsAndTouchpoints cleanly', () => {
    expect(typeof pass5.validateGraphContractsAndTouchpoints).toBe('function');
  });
});
