/**
 * @module scripts/lib/schema-workflow-parser
 * @scope Deterministic PostgreSQL DDL (`extractSqlSchemaEntities` with per-table column catalogs) and GitHub Actions YAML workflow (`extractWorkflowTriggerBranches`, `parseSingleWorkflowYaml`, `extractWorkflowSpecCatalog` returning all `crons`, `push`/`pull_request` branches, `workflow_run` workflows/branches, and Dependabot `cooldownDays`) parsers extracted from `scripts/lib/ast-parser.js`.
 * @invariant Extract SQL tables, explicit per-table `tableColumns` sets, indexes, triggers (both `FOR EACH ROW` and `REFERENCING ... FOR EACH STATEMENT` transition-table triggers), functions via balanced parenthesis scanning (including per-function `params` `{ name, hasDefault }` and `RETURNS TABLE` `returnColumns`), and `delete_current_user` cascade tables cleanly from `supabase/schema.sql`; extract every `on.schedule` cron entry (`crons` alongside legacy `cron`), `on.workflow_run` (`workflowRunWorkflows`, `workflowRunBranches`), permissions, timeouts, secrets, and SHA-pinned actions across `.github/workflows/*.yml`.
 * @rationale Moving non-Babel SQL DDL and YAML workflow scanners out of `ast-parser.js` into a standalone helper cuts monolith size while consolidating schema column extraction and multi-cron parsing across generators and verifiers.
 * @adr ADR-081
 */

const fs = require('fs');
const path = require('path');
const { compareCodepoint } = require('./cli-common');

/**
 * Splits a comma-delimited SQL argument or column definition list strictly at
 * top-level parenthesis depth (outside single quotes) so types like `NUMERIC(10, 2)`
 * or `DEFAULT coalesce('a,b', '')` never break entries apart.
 */
function splitSqlTopLevelCommaList(text) {
  const input = String(text || '');
  const parts = [];
  let current = '';
  let depth = 0;
  let inSingleQuote = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      current += ch;
    } else if (!inSingleQuote) {
      if (ch === '(') {
        depth++;
        current += ch;
      } else if (ch === ')') {
        depth = Math.max(0, depth - 1);
        current += ch;
      } else if (ch === ',' && depth === 0) {
        parts.push(current);
        current = '';
      } else {
        current += ch;
      }
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) parts.push(current);
  return parts;
}

/**
 * Extracts parameter `{ name, hasDefault }` metadata from a SQL function's raw argument list.
 */
function parseSqlFunctionParams(rawArgs) {
  const params = [];
  for (const rawPart of splitSqlTopLevelCommaList(rawArgs)) {
    const stripped = rawPart.replace(/--[^\r\n]*/g, '').trim();
    if (!stripped) continue;
    const withoutMode = stripped.replace(/^(?:INOUT|VARIADIC|IN|OUT)\s+/i, '').trim();
    const nameMatch = withoutMode.match(/^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+/);
    if (!nameMatch) continue;
    params.push({
      name: nameMatch[1].toLowerCase(),
      hasDefault: /\bDEFAULT\b|:=/i.test(withoutMode),
    });
  }
  return params;
}

/**
 * Extracts lowercase column names from a SQL `RETURNS TABLE (...)` signature, or `null`
 * for non-table returns (`VOID`, `TRIGGER`, `BOOLEAN`, `TIMESTAMPTZ`, `SETOF ...`).
 */
function parseSqlReturnTableColumns(rawReturnType) {
  const trimmed = String(rawReturnType || '').trim();
  const tableMatch = trimmed.match(/^TABLE\s*\(/i);
  if (!tableMatch) return null;
  const openIdx = tableMatch[0].length - 1;
  let cursor = openIdx + 1;
  let depth = 1;
  let inSingleQuote = false;
  while (cursor < trimmed.length && depth > 0) {
    const ch = trimmed[cursor];
    if (ch === "'" && trimmed[cursor - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
    } else if (!inSingleQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
    }
    cursor++;
  }
  if (depth !== 0) return null;
  const inner = trimmed.slice(openIdx + 1, cursor - 1);
  const cols = [];
  for (const rawCol of splitSqlTopLevelCommaList(inner)) {
    const stripped = rawCol.replace(/--[^\r\n]*/g, '').trim();
    if (!stripped) continue;
    const colMatch = stripped.match(/^"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s+/);
    if (colMatch) cols.push(colMatch[1].toLowerCase());
  }
  return cols;
}

/**
 * Extracts table names, per-table column sets (`tableColumns`), indexes, triggers,
 * functions, and deletion targets from idempotent `supabase/schema.sql` DDL using
 * balanced parameter scanning.
 */
function extractSqlSchemaEntities(schemaSql) {
  const content = String(schemaSql || '');
  const hasMigrationLedger = content.includes(
    'CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations'
  );

  const tableNames = [];
  const tableColumns = new Map();
  const tableRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?public\.(\w+)\s*\(([\s\S]*?)\r?\n[ \t]*\);/gi;
  let tableMatch;
  while ((tableMatch = tableRegex.exec(content)) !== null) {
    const tableName = tableMatch[1];
    const body = tableMatch[2];
    tableNames.push(tableName);

    const cols = new Set();
    for (const rawLine of body.split(/\r?\n/)) {
      const cleaned = rawLine.replace(/--.*$/, '').trim();
      if (!cleaned) continue;
      if (/^(?:PRIMARY\s+KEY|UNIQUE\b|CHECK\b|FOREIGN\s+KEY|CONSTRAINT\b|\))/i.test(cleaned)) {
        continue;
      }
      const colMatch = cleaned.match(/^([a-z0-9_]+)\s+[A-Za-z]/i);
      if (colMatch) {
        cols.add(colMatch[1]);
      }
    }
    tableColumns.set(tableName, cols);
  }

  const indexes = [];
  const idxRegex =
    /CREATE\s+(UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+(\w+)\s+ON\s+(public\.\w+)\s*(?:USING\s+(GIN)\s*)?\(([^;]+?)\)(?:\s+WHERE\s+([^;]+?))?;/gi;
  let idxMatch;
  while ((idxMatch = idxRegex.exec(content)) !== null) {
    const isUnique = Boolean(idxMatch[1]);
    const idxName = idxMatch[2];
    const targetTable = idxMatch[3];
    const isGin = Boolean(idxMatch[4]);
    const expr = idxMatch[5].replace(/\s+/g, ' ').trim();
    const whereClause = idxMatch[6] ? ` WHERE ${idxMatch[6].replace(/\s+/g, ' ').trim()}` : '';
    let idxType = 'B-Tree Index';
    if (isGin) idxType = 'GIN Index';
    else if (isUnique && whereClause) idxType = 'Partial Unique Index';
    else if (isUnique) idxType = 'Unique B-Tree Index';
    else if (whereClause) idxType = 'Partial B-Tree Index';

    indexes.push({
      name: idxName,
      type: idxType,
      table: targetTable,
      definition: `\`(${expr})${whereClause}\``,
    });
  }

  const triggers = [];
  const triggersByFunction = new Map();
  const triggerRegex =
    /CREATE\s+TRIGGER\s+(\w+)\s+[\s\S]*?ON\s+([\w.]+)(?:\s+REFERENCING(?:\s+(?:NEW|OLD)\s+TABLE\s+AS\s+\w+)+)?\s+FOR\s+EACH\s+(?:ROW|STATEMENT)(?:\s+WHEN\s*\([\s\S]*?\))?\s+EXECUTE\s+FUNCTION\s+public\.(\w+)\s*\([^)]*\)\s*;/gi;
  let trgMatch;
  while ((trgMatch = triggerRegex.exec(content)) !== null) {
    const trgName = trgMatch[1];
    const trgTable = trgMatch[2];
    const fnName = trgMatch[3];
    triggers.push({ name: trgName, table: trgTable, functionName: fnName });
    if (!triggersByFunction.has(fnName)) {
      triggersByFunction.set(fnName, []);
    }
    triggersByFunction.get(fnName).push({ name: trgName, table: trgTable });
  }

  // Balanced parenthesis scan on CREATE OR REPLACE FUNCTION so defaults/types like numeric(10, 2) or DEFAULT now() never clip
  const functions = [];
  const fnHeaderRegex = /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(\w+)\s*\(/gi;
  let fnHeaderMatch;
  while ((fnHeaderMatch = fnHeaderRegex.exec(content)) !== null) {
    const fnName = fnHeaderMatch[1];
    let cursor = fnHeaderRegex.lastIndex;
    let depth = 1;
    let inSingleQuote = false;
    while (cursor < content.length && depth > 0) {
      const ch = content[cursor];
      if (ch === "'" && content[cursor - 1] !== '\\') {
        inSingleQuote = !inSingleQuote;
      } else if (!inSingleQuote) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
      }
      cursor++;
    }
    if (depth !== 0) continue;
    const rawArgs = content.slice(fnHeaderRegex.lastIndex, cursor - 1);
    const afterArgs = content.slice(cursor, cursor + 1500);
    const returnsMatch = afterArgs.match(/^\s*RETURNS\s+([\s\S]+?)\s+LANGUAGE\b/i);
    if (!returnsMatch) continue;
    const returnType = returnsMatch[1].replace(/\s+/g, ' ').trim().toUpperCase();
    functions.push({
      rawName: fnName,
      returnType,
      params: parseSqlFunctionParams(rawArgs),
      returnColumns: parseSqlReturnTableColumns(returnsMatch[1]),
    });
  }

  const userScopedTables = [];
  const delFnStart = content.indexOf('public.delete_current_user');
  if (delFnStart !== -1) {
    const bodyStart = content.indexOf('$$', delFnStart);
    const bodyEnd = bodyStart !== -1 ? content.indexOf('$$', bodyStart + 2) : -1;
    if (bodyStart !== -1 && bodyEnd !== -1) {
      const delFnBody = content.slice(bodyStart + 2, bodyEnd);
      const delMatches = delFnBody.matchAll(/DELETE\s+FROM\s+public\.([a-z0-9_]+)/gi);
      for (const dm of delMatches) {
        if (dm[1] && !userScopedTables.includes(dm[1])) {
          userScopedTables.push(dm[1]);
        }
      }
    }
  }

  const hasRlsAutoEnable = content.includes("p.proname = 'rls_auto_enable'");
  const policyCount = (content.match(/CREATE\s+POLICY\s+/gi) || []).length;
  const checkConstraintCount = (content.match(/ADD\s+CONSTRAINT\s+chk_\w+/gi) || []).length;

  return {
    hasMigrationLedger,
    tableNames,
    tableColumns,
    userScopedTables,
    indexes,
    triggers,
    triggersByFunction,
    functions,
    hasRlsAutoEnable,
    policyCount,
    checkConstraintCount,
  };
}

/**
 * Extracts branch names from an inline (`branches: [main]`) or multi-line YAML trigger block.
 */
function stripInlineYamlComment(value) {
  let inSingle = false;
  let inDouble = false;
  for (let idx = 0; idx < value.length; idx++) {
    const ch = value[idx];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && value[idx - 1] !== '\\') {
      inDouble = !inDouble;
    } else if (ch === '#' && !inSingle && !inDouble && (idx === 0 || /\s/.test(value[idx - 1]))) {
      return value.slice(0, idx).trim();
    }
  }
  return value.trim();
}

function extractWorkflowTriggerBranches(wfText) {
  const lines = String(wfText || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const inlineMatch = line.match(/^\s*branches:\s*\[([^\]]+)\]/);
    if (inlineMatch) {
      return inlineMatch[1]
        .split(',')
        .map((b) => b.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    }
    const blockHeader = line.match(/^(\s*)branches:\s*(?:#.*)?$/);
    if (blockHeader) {
      const baseIndent = blockHeader[1].length;
      const collected = [];
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j];
        if (!nextLine.trim() || nextLine.trim().startsWith('#')) continue;
        const itemMatch = nextLine.match(/^(\s*)-\s+(.+?)\s*$/);
        if (itemMatch && itemMatch[1].length >= baseIndent) {
          const branchName = stripInlineYamlComment(itemMatch[2]).replace(/^['"]|['"]$/g, '').trim();
          if (branchName) collected.push(branchName);
          continue;
        }
        break;
      }
      if (collected.length > 0) return collected;
    }
  }
  return [];
}

function extractPermissionsPairsFromYamlLines(lines, startIndex, headerIndent) {
  const pairs = [];
  for (let i = startIndex + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.search(/\S/);
    if (indent <= headerIndent) break;
    const kv = raw.trim().match(/^([a-z0-9_-]+):\s*([a-z0-9_-]+)\s*(?:#.*)?$/i);
    if (kv) {
      pairs.push(`${kv[1]}: ${kv[2]}`);
    }
  }
  return pairs;
}

/**
 * Parses a single GitHub Actions workflow YAML file into triggers, schedules (`cron` + all `crons`),
 * permissions, concurrency, timeouts, secret references, and SHA-pinned actions.
 */
function parseSingleWorkflowYaml(wfFile, wfText) {
  const lines = String(wfText || '').split(/\r?\n/);
  const cleanVal = (raw) => String(raw || '').trim().replace(/^['"]|['"]$/g, '');

  let name = wfFile;
  for (const line of lines) {
    const nm = line.match(/^name:\s*(.+?)\s*(?:#.*)?$/);
    if (nm) {
      name = cleanVal(nm[1]);
      break;
    }
  }

  const crons = [];
  let hasWorkflowDispatch = false;
  let pushBranches = [];
  let pushTags = [];
  let pullRequestBranches = [];
  let workflowRunWorkflows = [];
  let workflowRunBranches = [];
  const dispatchInputs = [];

  const parseInlineOrBlockList = (lineText, startIdx, listIndent) => {
    const inlineMatch = lineText.match(/^[a-z0-9_-]+:\s*\[([^\]]+)\]/i);
    if (inlineMatch) {
      return inlineMatch[1].split(',').map((item) => cleanVal(item)).filter(Boolean);
    }
    const items = [];
    for (let j = startIdx + 1; j < lines.length; j++) {
      const nl = lines[j];
      const nlTrimmed = nl.trim();
      if (!nlTrimmed || nlTrimmed.startsWith('#')) continue;
      const nlIndent = nl.search(/\S/);
      const isListItem = /^-\s+/.test(nlTrimmed);
      if (nlIndent < listIndent || (nlIndent === listIndent && !isListItem)) break;
      const itemMatch = nlTrimmed.match(/^-\s+(.+?)\s*$/);
      if (itemMatch) items.push(cleanVal(stripInlineYamlComment(itemMatch[1])));
    }
    return items;
  };

  let inOnBlock = false;
  let currentOnSub = '';
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.search(/\S/);
    const trimmed = raw.trim();

    if (indent === 0) {
      inOnBlock = /^on:\s*(?:#.*)?$/.test(trimmed);
      currentOnSub = '';
      continue;
    }
    if (!inOnBlock) continue;

    if (indent === 2) {
      const subMatch = trimmed.match(/^(schedule|push|pull_request|workflow_run|workflow_dispatch):\s*(?:#.*)?$/);
      currentOnSub = subMatch ? subMatch[1] : '';
      if (currentOnSub === 'workflow_dispatch') hasWorkflowDispatch = true;
      continue;
    }

    if (currentOnSub === 'schedule') {
      const cm = trimmed.match(/^-\s*cron:\s*['"]([^'"]+)['"]/);
      if (cm) crons.push(cm[1].trim());
    } else if (currentOnSub === 'push') {
      if (trimmed.startsWith('branches:')) {
        pushBranches = extractWorkflowTriggerBranches(lines.slice(i).join('\n'));
      } else if (trimmed.startsWith('tags:')) {
        pushTags = parseInlineOrBlockList(trimmed, i, indent);
      }
    } else if (currentOnSub === 'pull_request' && trimmed.startsWith('branches:')) {
      pullRequestBranches = extractWorkflowTriggerBranches(lines.slice(i).join('\n'));
    } else if (currentOnSub === 'workflow_run') {
      if (trimmed.startsWith('workflows:')) {
        workflowRunWorkflows = parseInlineOrBlockList(trimmed, i, indent);
      } else if (trimmed.startsWith('branches:')) {
        workflowRunBranches = parseInlineOrBlockList(trimmed, i, indent);
      }
    } else if (currentOnSub === 'workflow_dispatch' && indent === 6) {
      const inpMatch = trimmed.match(/^([a-z0-9_-]+):\s*$/i);
      if (inpMatch) {
        let defaultVal = null;
        for (let j = i + 1; j < lines.length; j++) {
          const nl = lines[j];
          if (!nl.trim() || nl.trim().startsWith('#')) continue;
          if (nl.search(/\S/) <= indent) break;
          const dm = nl.trim().match(/^default:\s*(.+?)\s*$/);
          if (dm) {
            defaultVal = cleanVal(dm[1]);
            break;
          }
        }
        dispatchInputs.push({ name: inpMatch[1], defaultValue: defaultVal });
      }
    }
  }

  let topPermissions = [];
  const jobPermissions = [];
  let concurrencyGroup = null;
  let concurrencyCancelInProgress = null;
  let timeoutMinutes = null;
  const jobTimeouts = [];
  let nodeVersion = null;
  let usesNpmCache = false;
  let usesNpmCi = false;
  let usesFetchDepthZero = false;
  const secretsSet = new Set();
  const actions = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const indent = raw.search(/\S/);
    const trimmed = raw.trim();

    if (/^permissions:\s*$/.test(trimmed)) {
      const pairs = extractPermissionsPairsFromYamlLines(lines, i, indent);
      if (indent === 0) topPermissions = pairs;
      else if (pairs.length > 0) jobPermissions.push(...pairs);
    } else if (indent === 0 && /^concurrency:\s*$/.test(trimmed)) {
      for (let j = i + 1; j < lines.length; j++) {
        const nl = lines[j];
        if (!nl.trim() || nl.trim().startsWith('#')) continue;
        if (nl.search(/\S/) === 0) break;
        const gm = nl.trim().match(/^group:\s*(.+?)\s*$/);
        if (gm) concurrencyGroup = cleanVal(gm[1]);
        const cm = nl.trim().match(/^cancel-in-progress:\s*(.+?)\s*$/);
        if (cm) concurrencyCancelInProgress = cleanVal(cm[1]);
      }
    } else if (trimmed.startsWith('timeout-minutes:')) {
      const tm = trimmed.match(/^timeout-minutes:\s*(\d+)/);
      if (tm) {
        const mins = Number(tm[1]);
        jobTimeouts.push(mins);
        if (timeoutMinutes === null) timeoutMinutes = mins;
      }
    } else if (trimmed.startsWith('node-version:')) {
      const nvm = trimmed.match(/^node-version:\s*['"]?([0-9.]+)['"]?/);
      if (nvm && nodeVersion === null) nodeVersion = nvm[1];
    } else if (/^cache:\s*['"]?npm['"]?/.test(trimmed)) {
      usesNpmCache = true;
    } else if (/^(?:-\s+)?run:\s*npm ci\b/.test(trimmed)) {
      usesNpmCi = true;
    } else if (/^fetch-depth:\s*0\b/.test(trimmed)) {
      usesFetchDepthZero = true;
    } else {
      const usesMatch = trimmed.match(/^(?:-\s+)?uses:\s*([^\s@]+)@([0-9a-f]{40})(?:\s*#\s*(.+))?$/);
      if (usesMatch) {
        actions.push({
          repo: usesMatch[1],
          sha: usesMatch[2],
          versionTag: usesMatch[3] ? usesMatch[3].trim() : null,
        });
      }
    }

    for (const exprMatch of raw.matchAll(/\$\{\{([\s\S]*?)\}\}/g)) {
      for (const sm of exprMatch[1].matchAll(/\bsecrets\.([A-Z0-9_]+)\b/g)) {
        secretsSet.add(sm[1]);
      }
    }
  }

  return {
    file: `.github/workflows/${wfFile}`,
    filename: wfFile,
    name,
    cron: crons[0] || null,
    crons,
    hasWorkflowDispatch,
    pushBranches,
    pushTags,
    pullRequestBranches,
    workflowRunWorkflows,
    workflowRunBranches,
    dispatchInputs,
    topPermissions,
    jobPermissions,
    concurrencyGroup,
    concurrencyCancelInProgress,
    timeoutMinutes,
    jobTimeouts,
    nodeVersion,
    usesNpmCache,
    usesNpmCi,
    usesFetchDepthZero,
    secrets: [...secretsSet].sort(compareCodepoint),
    actions,
  };
}

/**
 * Parses all `.github/workflows/*.yml` files and `.github/dependabot.yml` into a deterministic catalog
 * covering triggers, cron schedules, permissions, concurrency, timeouts, secret bindings, and SHA-pinned actions.
 */
function extractWorkflowSpecCatalog(rootDirPath) {
  const workflowsDir = path.join(rootDirPath, '.github', 'workflows');
  const workflows = [];
  if (fs.existsSync(workflowsDir)) {
    const wfFiles = fs
      .readdirSync(workflowsDir)
      .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
      .sort(compareCodepoint);
    for (const wfFile of wfFiles) {
      const wfText = fs.readFileSync(path.join(workflowsDir, wfFile), 'utf-8');
      workflows.push(parseSingleWorkflowYaml(wfFile, wfText));
    }
  }

  const dependabotUpdates = [];
  const depPath = path.join(rootDirPath, '.github', 'dependabot.yml');
  if (fs.existsSync(depPath)) {
    const depLines = fs.readFileSync(depPath, 'utf-8').split(/\r?\n/);
    const cleanVal = (raw) => String(raw || '').trim().replace(/^['"]|['"]$/g, '');
    let current = null;
    for (const raw of depLines) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const ecoMatch = trimmed.match(/^-\s*package-ecosystem:\s*(.+)$/);
      if (ecoMatch) {
        if (current) dependabotUpdates.push(current);
        current = {
          ecosystem: cleanVal(ecoMatch[1]),
          interval: null,
          cooldownDays: null,
          targetBranch: null,
          openPullRequestsLimit: null,
          prefix: null,
        };
        continue;
      }
      if (!current) continue;
      const iv = trimmed.match(/^interval:\s*(.+)$/);
      if (iv) current.interval = cleanVal(iv[1]);
      const cd = trimmed.match(/^default-days:\s*(\d+)/);
      if (cd) current.cooldownDays = Number(cd[1]);
      const tb = trimmed.match(/^target-branch:\s*(.+)$/);
      if (tb) current.targetBranch = cleanVal(tb[1]);
      const lim = trimmed.match(/^open-pull-requests-limit:\s*(\d+)/);
      if (lim) current.openPullRequestsLimit = Number(lim[1]);
      const pf = trimmed.match(/^prefix:\s*(.+)$/);
      if (pf) current.prefix = cleanVal(pf[1]);
    }
    if (current) dependabotUpdates.push(current);
  }

  return { workflows, dependabotUpdates };
}

module.exports = {
  extractSqlSchemaEntities,
  extractWorkflowTriggerBranches,
  parseSingleWorkflowYaml,
  extractWorkflowSpecCatalog,
};
