// @vitest-environment node
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const schemaWorkflowParser = require('./schema-workflow-parser');

describe('scripts/lib/schema-workflow-parser', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('extracts tables, explicit per-table columns, indexes, triggers, functions, and delete_current_user targets', () => {
    const sampleSql = `
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY,
  username TEXT NOT NULL, -- trailing comment
  bio TEXT,
  CONSTRAINT chk_profiles_username CHECK (length(username) >= 3)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_lower ON public.profiles (lower(trim(username))) WHERE username IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_subjects ON public.books USING GIN (subjects);

CREATE OR REPLACE FUNCTION public.delete_current_user()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  DELETE FROM public.reading_progress WHERE user_id = auth.uid();
  DELETE FROM public.profiles WHERE id = auth.uid();
END;
$$;

CREATE TRIGGER trg_profiles_updated
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE POLICY "self_read" ON public.profiles FOR SELECT USING (true);
ALTER TABLE public.profiles ADD CONSTRAINT chk_bio_len CHECK (length(bio) <= 500);
ALTER TABLE public.profiles ADD CONSTRAINT chk_bio_min CHECK (length(bio) >= 0);
`;

    const entities = schemaWorkflowParser.extractSqlSchemaEntities(sampleSql);
    expect(entities.hasMigrationLedger).toBe(true);
    expect(entities.tableNames).toEqual(['profiles']);
    expect(Array.from(entities.tableColumns.get('profiles') ?? [])).toEqual([
      'id',
      'username',
      'bio',
    ]);
    expect(entities.userScopedTables).toEqual(['reading_progress', 'profiles']);
    expect(entities.indexes).toHaveLength(2);
    expect(entities.indexes[0].type).toBe('Partial Unique Index');
    expect(entities.indexes[1].type).toBe('GIN Index');
    expect(entities.triggers).toEqual([
      { name: 'trg_profiles_updated', table: 'public.profiles', functionName: 'handle_updated_at' },
    ]);
    expect(entities.functions).toEqual([
      {
        rawName: 'delete_current_user',
        returnType: 'VOID',
        params: [],
        returnColumns: null,
      },
    ]);
    expect(entities.policyCount).toBe(1);
    expect(entities.checkConstraintCount).toBe(2);
  });

  it('parses single workflows with multiple cron schedules alongside Dependabot config', () => {
    const multiCronYaml = [
      'name: Multi Cron Sync',
      'on:',
      '  schedule:',
      "    - cron: '10 2 * * 0'",
      "    - cron: '30 6 * * 3'",
      '  push:',
      '    branches:',
      '      - main',
      '      - release',
      '    tags: [v*]',
      'permissions:',
      '  contents: read',
      'jobs:',
      '  sync:',
      '    timeout-minutes: 25',
      '    steps:',
      '      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0',
      '      - run: npm ci',
      '        env:',
      '          SECRET_A: ${{ secrets.R2_ACCESS_KEY_ID }}',
    ].join('\n');

    const parsed = schemaWorkflowParser.parseSingleWorkflowYaml('multi.yml', multiCronYaml);
    expect(parsed.cron).toBe('10 2 * * 0');
    expect(parsed.crons).toEqual(['10 2 * * 0', '30 6 * * 3']);
    expect(parsed.pushBranches).toEqual(['main', 'release']);
    expect(parsed.pushTags).toEqual(['v*']);
    expect(parsed.topPermissions).toEqual(['contents: read']);
    expect(parsed.secrets).toEqual(['R2_ACCESS_KEY_ID']);
    expect(parsed.actions).toHaveLength(1);

    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookarium-wf-parser-'));
    tempDirs.push(rootDir);
    fs.mkdirSync(path.join(rootDir, '.github', 'workflows'), { recursive: true });
    fs.writeFileSync(path.join(rootDir, '.github', 'workflows', 'multi.yml'), multiCronYaml, 'utf8');
    fs.writeFileSync(
      path.join(rootDir, '.github', 'dependabot.yml'),
      [
        'version: 2',
        'updates:',
        '  - package-ecosystem: "npm"',
        '    schedule:',
        '      interval: "weekly"',
        '    cooldown:',
        '      default-days: 3',
        '    target-branch: "main"',
        '    open-pull-requests-limit: 5',
        '    commit-message:',
        '      prefix: "chore"',
        '  - package-ecosystem: "github-actions"',
        '    schedule:',
        '      interval: "monthly"',
        '    target-branch: "main"',
        '    open-pull-requests-limit: 2',
        '    commit-message:',
        '      prefix: "chore(ci)"',
      ].join('\n'),
      'utf8'
    );

    const catalog = schemaWorkflowParser.extractWorkflowSpecCatalog(rootDir);
    expect(catalog.workflows).toHaveLength(1);
    expect(catalog.workflows[0].crons).toEqual(['10 2 * * 0', '30 6 * * 3']);
    expect(catalog.dependabotUpdates).toEqual([
      {
        ecosystem: 'npm',
        interval: 'weekly',
        cooldownDays: 3,
        targetBranch: 'main',
        openPullRequestsLimit: 5,
        prefix: 'chore',
      },
      {
        ecosystem: 'github-actions',
        interval: 'monthly',
        cooldownDays: null,
        targetBranch: 'main',
        openPullRequestsLimit: 2,
        prefix: 'chore(ci)',
      },
    ]);
  });

  it('extracts SQL function params (required, defaulted, nested precision) and RETURNS TABLE columns', () => {
    const sql = `
CREATE OR REPLACE FUNCTION public.compute_score(
  IN target_user_id UUID,
  weight NUMERIC(10, 2) DEFAULT 1.5,
  label TEXT := 'default',
  OUT ignored_flag BOOLEAN -- inline comment
)
RETURNS TABLE (
  item_id INTEGER,
  score NUMERIC(10, 2),
  tags TEXT[]
) LANGUAGE plpgsql STABLE AS $$
BEGIN
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.simple_ping()
RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT true; $$;
`;
    const entities = schemaWorkflowParser.extractSqlSchemaEntities(sql);
    expect(entities.functions).toEqual([
      {
        rawName: 'compute_score',
        returnType: 'TABLE ( ITEM_ID INTEGER, SCORE NUMERIC(10, 2), TAGS TEXT[] )',
        params: [
          { name: 'target_user_id', hasDefault: false },
          { name: 'weight', hasDefault: true },
          { name: 'label', hasDefault: true },
          { name: 'ignored_flag', hasDefault: false },
        ],
        returnColumns: ['item_id', 'score', 'tags'],
      },
      {
        rawName: 'simple_ping',
        returnType: 'BOOLEAN',
        params: [],
        returnColumns: null,
      },
    ]);
  });

  it('parses all live non-TRIGGER RPCs and statement-level quota triggers in supabase/schema.sql cleanly', () => {
    const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
    const sql = fs.readFileSync(schemaPath, 'utf8');
    const entities = schemaWorkflowParser.extractSqlSchemaEntities(sql);
    const rpcs = entities.functions.filter((fn: { returnType: string }) => fn.returnType !== 'TRIGGER');
    expect(rpcs).toHaveLength(13);
    expect(rpcs.some((fn: { rawName: string }) => fn.rawName === 'cancel_account_deletion_challenge')).toBe(true);
    expect(rpcs.some((fn: { rawName: string }) => fn.rawName === 'update_scholar_username')).toBe(true);
    expect(rpcs.some((fn: { rawName: string }) => fn.rawName === 'get_public_scholar_directory')).toBe(true);
    expect(
      entities.functions.some((fn: { rawName: string }) => fn.rawName === 'enforce_bookshelf_immutability')
    ).toBe(true);
    expect(
      entities.triggers.filter((t: { functionName: string }) => t.functionName === 'enforce_user_row_quota')
    ).toHaveLength(9);
    expect(
      entities.triggers.some((t: { name: string }) => t.name === 'trg_bookshelves_immutability_guard')
    ).toBe(true);

    const facetRpc = rpcs.find((fn: { rawName: string }) => fn.rawName === 'query_books_by_facet');
    expect(facetRpc?.params).toHaveLength(10);
    expect(facetRpc?.params.every((p: { hasDefault: boolean }) => p.hasDefault)).toBe(true);
    expect(facetRpc?.returnColumns).toHaveLength(11);

    const revokeRpc = rpcs.find((fn: { rawName: string }) => fn.rawName === 'revoke_user_session');
    expect(revokeRpc?.params).toEqual([{ name: 'target_session_id', hasDefault: false }]);
    expect(revokeRpc?.returnColumns).toBeNull();
  });

  it('parses REFERENCING NEW TABLE AS ... FOR EACH STATEMENT triggers alongside FOR EACH ROW triggers', () => {
    const sampleSql = `
CREATE TRIGGER trg_items_quota
  AFTER INSERT ON public.bookshelf_items
  REFERENCING NEW TABLE AS inserted_rows
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.enforce_user_row_quota('2000');
`;
    const entities = schemaWorkflowParser.extractSqlSchemaEntities(sampleSql);
    expect(entities.triggers).toEqual([
      { name: 'trg_items_quota', table: 'public.bookshelf_items', functionName: 'enforce_user_row_quota' },
    ]);
  });

  it('CQ-22: parses zero-indented YAML block lists and strips trailing inline comments', () => {
    const yaml = [
      'name: Zero Indent',
      'on:',
      '  push:',
      '    branches:',
      '    - main # primary branch',
      '    - "release" # quoted value',
      'permissions:',
      '  contents: read',
      'jobs:',
      '  test:',
      '    steps:',
      '      - run: echo ok',
    ].join('\n');
    const parsed = schemaWorkflowParser.parseSingleWorkflowYaml('zero.yml', yaml);
    expect(parsed.pushBranches).toEqual(['main', 'release']);
  });
});
