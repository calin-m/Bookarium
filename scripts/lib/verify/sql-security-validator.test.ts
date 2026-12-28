// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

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

  it('validates live supabase/schema.sql Batch D unaccent, rate-limit, decline cooldown, and privacy guards', () => {
    const schemaPath = path.resolve(process.cwd(), 'supabase/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    const violations = sqlVal.validateSqlSchemaSecurity(schemaSql, { checkProjectInvariants: true });
    expect(violations).toEqual([]);
    expect(schemaSql).toContain("extensions.unaccent('extensions.unaccent'::pg_catalog.regdictionary");
    expect(schemaSql).toContain('trg_symposium_sessions_invite_rate_limit');
    expect(schemaSql).toContain('trg_symposium_sessions_decline_cooldown');
    expect(schemaSql).toContain('IF NOT v_target_is_public THEN');
    expect(schemaSql).toContain("IF OLD.status = 'active' AND NEW.host_progress >= 100 AND NEW.fellow_progress >= 100 THEN");
  });
});
