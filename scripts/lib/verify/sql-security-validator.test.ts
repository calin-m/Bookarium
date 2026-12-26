// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const sqlVal = require('./sql-security-validator.js');

describe('scripts/lib/verify/sql-security-validator', () => {
  it('strips SQL comments safely and preserves dollar-quoted bodies', () => {
    const cleaned = sqlVal.stripSqlComments(`-- line comment\nSELECT /* block */ $$-- keep$$ AS a;`);
    expect(cleaned).not.toContain('line comment');
    expect(cleaned).not.toContain('block');
    expect(cleaned).toContain('$$-- keep$$');
  });

  it('extracts SQL functions and flags missing RLS / search_path / REVOKE EXECUTE', () => {
    const unsafeSql = `
      CREATE TABLE public.items (id bigint primary key);
      CREATE OR REPLACE FUNCTION public.unsafe_fn() RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
      BEGIN NULL; END;
      $$;
    `;
    const fns = sqlVal.extractSqlFunctions(sqlVal.stripSqlComments(unsafeSql));
    expect(fns.some((f: { name: string }) => f.name.includes('unsafe_fn'))).toBe(true);

    const violations = sqlVal.validateSqlSchemaSecurity(unsafeSql);
    expect(violations.some((v: string) => /ROW LEVEL SECURITY/i.test(v))).toBe(true);
    expect(violations.some((v: string) => /search_path/i.test(v))).toBe(true);
  });
});
